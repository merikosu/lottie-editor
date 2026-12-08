/**
 * Dragging points and tangent handles in path edit mode, and the other point edits (add, delete,
 * nudge).
 *
 * Like moving layers (move-gesture.ts), a drag only changes the preview while the pointer moves
 * and writes the document once, on release: one undo step, and Esc leaves nothing behind. Points
 * snap to the other points and to the artboard's edges and center (⌘/Ctrl bypasses snapping).
 * Edits are written at the playhead: an animated path gets a keyframe there.
 */
import { produce } from 'immer'
import { getT } from '@/i18n'
import { findKeyframeAt, insertKeyframe, makeAnimated, removeKeyframes } from '@/lottie/keyframes'
import { getAt, type NodePath } from '@/lottie/path'
import {
  deleteVertices,
  ensurePathItem,
  insertVertex,
  moveVertices,
  setTangent,
  tangentMode,
  writePathAt,
  type TangentMode,
} from '@/lottie/path-edit'
import { isAnimated, type AnyProperty } from '@/lottie/property'
import type { Animation, BezierPath, ShapeItem } from '@/lottie/types'
import { updateDoc, useDocument } from '@/store/document'
import { applyToPoint, invert, type Mat2D, type Point } from '../lib/matrix'
import {
  artboardLines,
  mergeLines,
  snapOffset,
  type SnapLine,
  type SnapLines,
  type SnapResult,
} from '../lib/snap'
import type { PathTarget } from './geometry'
import { parseVertexKey, vertexKey } from './state'

export type PathGrab =
  /** A point: every selected point moves along. */
  | { kind: 'points'; target: number; index: number }
  /** One tangent handle of a point. */
  | { kind: 'tangent'; target: number; index: number; which: 'i' | 'o' }

/** A path to write: the item, the frame its keys are written at, and its new path. */
interface PathWrite {
  path: NodePath
  frame: number
  value: BezierPath
}

/** Writes paths into a draft, turning rectangles, ellipses and stars into paths first. */
function applyWrites(d: Animation, writes: readonly PathWrite[]): void {
  for (const w of writes) {
    const item = ensurePathItem(d, w.path)
    if (item) writePathAt(item.ks, w.frame, w.value)
  }
}

/** A document vector in an item's coordinates. */
function toLocalVector(matrix: Mat2D, dx: number, dy: number): [number, number] {
  const inv = invert(matrix)
  if (!inv) return [0, 0]
  return [inv[0] * dx + inv[2] * dy, inv[1] * dx + inv[3] * dy]
}

/** Points grouped by path: target index → vertex indices. */
function groupPoints(keys: Iterable<string>): Map<number, number[]> {
  const groups = new Map<number, number[]>()
  for (const key of keys) {
    const { target, index } = parseVertexKey(key)
    if (!Number.isInteger(target) || !Number.isInteger(index)) continue
    const list = groups.get(target) ?? []
    list.push(index)
    groups.set(target, list)
  }
  return groups
}

/** The writes that move points by a document offset. */
function moveWrites(
  targets: readonly PathTarget[],
  points: Map<number, number[]>,
  dx: number,
  dy: number,
): PathWrite[] {
  const writes: PathWrite[] = []
  for (const t of targets) {
    const indices = points.get(t.index)?.filter((k) => k >= 0 && k < t.local.v.length)
    if (!indices?.length) continue
    const [lx, ly] = toLocalVector(t.matrix, dx, dy)
    writes.push({ path: t.path, frame: t.frame, value: moveVertices(t.local, indices, lx, ly) })
  }
  return writes
}

interface Drag {
  base: Animation
  grab: PathGrab
  targets: PathTarget[]
  /** Points that move (points drag). */
  points: Map<number, number[]>
  /** Pointer at the start (document coordinates). */
  start: Point
  /** The grabbed point or handle at the start (document coordinates). */
  anchor: Point
  lines: SnapLines
  /** How the other tangent follows (tangent drag; Alt makes it free). */
  mode: TangentMode
  offset: Point
  writes: PathWrite[]
  preview: Animation | null
  guides: SnapResult['guides']
}

export class PathEditGesture {
  private drag: Drag | null = null

  get active(): boolean {
    return this.drag !== null
  }

  /** The document the drag started from; the drag is void once the document changes under it. */
  get base(): Animation | null {
    return this.drag?.base ?? null
  }

  /** The previewed document (null before the first move). */
  get preview(): Animation | null {
    return this.drag?.preview ?? null
  }

  get guides(): SnapResult['guides'] | null {
    return this.drag?.guides ?? null
  }

  /**
   * Starts dragging `grab` from the document point `start`. `targets` are the paths as drawn at
   * the playhead, `selected` the selected points (a points drag moves all of them).
   */
  begin(
    doc: Animation,
    targets: readonly PathTarget[],
    grab: PathGrab,
    selected: ReadonlySet<string>,
    start: Point,
  ): boolean {
    const target = targets.find((t) => t.index === grab.target)
    const v = target?.local.v[grab.index]
    if (!target || !v) return false
    let anchor = applyToPoint(target.matrix, v[0], v[1])
    let mode: TangentMode = 'free'
    const points =
      grab.kind === 'points'
        ? groupPoints(selected.size ? selected : [vertexKey(grab.target, grab.index)])
        : new Map<number, number[]>()
    if (grab.kind === 'tangent') {
      const rel = target.local[grab.which][grab.index] ?? [0, 0]
      anchor = applyToPoint(target.matrix, v[0] + rel[0], v[1] + rel[1])
      mode = tangentMode(target.local, grab.index)
    }
    // Points snap to the points that stay where they are (and to the artboard).
    const x: SnapLine[] = []
    const y: SnapLine[] = []
    if (grab.kind === 'points') {
      for (const t of targets) {
        const moving = new Set(points.get(t.index) ?? [])
        t.local.v.forEach((p, k) => {
          if (moving.has(k)) return
          const q = applyToPoint(t.matrix, p[0], p[1])
          x.push({ at: q.x, from: q.y, to: q.y })
          y.push({ at: q.y, from: q.x, to: q.x })
        })
      }
    }
    this.drag = {
      base: doc,
      grab,
      targets: [...targets],
      points,
      start,
      anchor,
      lines: mergeLines(artboardLines(doc.w, doc.h), { x, y }),
      mode,
      offset: { x: 0, y: 0 },
      writes: [],
      preview: null,
      guides: { x: null, y: null },
    }
    return true
  }

  /**
   * Follows the pointer (document point). `shift`: points move along one axis, handles turn in
   * 45° steps; `alt`: a handle moves alone (breaks a smooth point); `snapThreshold`: snapping
   * distance in document units, null to not snap. Returns the document to preview, or null when
   * nothing changed.
   */
  update(
    point: Point,
    opts: { shift: boolean; alt: boolean },
    snapThreshold: number | null,
  ): Animation | null {
    const drag = this.drag
    if (!drag) return null
    let dx = point.x - drag.start.x
    let dy = point.y - drag.start.y
    drag.guides = { x: null, y: null }
    let writes: PathWrite[]
    if (drag.grab.kind === 'points') {
      let lock: 'x' | 'y' | null = null
      if (opts.shift) {
        if (Math.abs(dx) >= Math.abs(dy)) {
          dy = 0
          lock = 'y'
        } else {
          dx = 0
          lock = 'x'
        }
      }
      if (snapThreshold !== null) {
        const at = { x: drag.anchor.x, y: drag.anchor.y, width: 0, height: 0 }
        const snapped = snapOffset(at, { x: dx, y: dy }, drag.lines, snapThreshold, lock)
        dx = snapped.offset.x
        dy = snapped.offset.y
        drag.guides = snapped.guides
      }
      writes = moveWrites(drag.targets, drag.points, dx, dy)
    } else {
      const { grab } = drag
      const target = drag.targets.find((t) => t.index === grab.target)
      const inv = target ? invert(target.matrix) : null
      if (!target || !inv) return null
      const v = target.local.v[grab.index]
      const vertex = applyToPoint(target.matrix, v[0], v[1])
      let tip = { x: drag.anchor.x + dx, y: drag.anchor.y + dy }
      if (opts.shift) {
        // Turn in 45° steps on screen, keeping the length.
        const vx = tip.x - vertex.x
        const vy = tip.y - vertex.y
        const length = Math.hypot(vx, vy)
        const angle = Math.round(Math.atan2(vy, vx) / (Math.PI / 4)) * (Math.PI / 4)
        tip = { x: vertex.x + Math.cos(angle) * length, y: vertex.y + Math.sin(angle) * length }
      }
      dx = tip.x - drag.anchor.x
      dy = tip.y - drag.anchor.y
      const local = applyToPoint(inv, tip.x, tip.y)
      const rel = [local.x - v[0], local.y - v[1]]
      const mode = opts.alt ? 'free' : drag.mode
      writes = [
        {
          path: target.path,
          frame: target.frame,
          value: setTangent(target.local, grab.index, grab.which, rel, mode),
        },
      ]
    }
    if (dx === drag.offset.x && dy === drag.offset.y && drag.preview) return null
    drag.offset = { x: dx, y: dy }
    drag.writes = writes
    drag.preview = produce(drag.base, (d) => void applyWrites(d as Animation, writes))
    return drag.preview
  }

  /** Ends the drag and writes it to the document (one undo step). */
  finish(): void {
    const drag = this.drag
    this.drag = null
    if (!drag || !drag.preview || (drag.offset.x === 0 && drag.offset.y === 0)) return
    // The document changed during the drag (it should not): what was computed no longer applies.
    if (useDocument.getState().doc !== drag.base) return
    const t = getT().viewport.path
    const label = drag.grab.kind === 'tangent' ? t.historyHandle : t.historyMove
    updateDoc(label, (d) => applyWrites(d as Animation, drag.writes))
  }

  /** Ends the drag without changing the document (Esc). */
  cancel(): void {
    this.drag = null
  }
}

/* -------------------------------------------------------------------------- */
/*                                  Point edits                               */
/* -------------------------------------------------------------------------- */

/** Moves the selected points by a document offset (arrow keys); nudges merge into one step. */
export function nudgePoints(
  targets: readonly PathTarget[],
  selected: Iterable<string>,
  dx: number,
  dy: number,
): boolean {
  const writes = moveWrites(targets, groupPoints(selected), dx, dy)
  if (!writes.length) return false
  return updateDoc(getT().viewport.path.historyMove, (d) => applyWrites(d as Animation, writes), {
    coalesceKey: 'path-edit-nudge',
  })
}

/**
 * Adds a point on segment `seg` of a path at `t`, in every keyframe. Returns the new point's
 * index, or null when nothing changed.
 */
export function addPoint(target: PathTarget, seg: number, t: number): number | null {
  let added = false
  updateDoc(getT().viewport.path.historyAdd, (d) => {
    const item = ensurePathItem(d, target.path)
    if (!item) return
    insertVertex(item.ks, seg, t)
    added = true
  })
  return added ? seg + 1 : null
}

/**
 * Deletes the selected points from their paths (every keyframe). A path keeps at least two
 * points: paths that would have fewer are left alone. Returns the number of points deleted.
 */
export function deletePoints(targets: readonly PathTarget[], selected: Iterable<string>): number {
  const groups = groupPoints(selected)
  let deleted = 0
  const plan = targets.filter((t) => groups.get(t.index)?.length)
  if (!plan.length) return 0
  const count = [...groups.values()].reduce((n, list) => n + list.length, 0)
  updateDoc(getT().viewport.path.historyDelete(count), (d) => {
    for (const t of plan) {
      const indices = groups.get(t.index) ?? []
      // Only paths that keep enough points become paths (a converted shape must change).
      if (t.local.v.length - new Set(indices).size < 2) continue
      const item = ensurePathItem(d, t.path)
      if (item && deleteVertices(item.ks, indices)) deleted += indices.length
    }
  })
  return deleted
}

/* -------------------------------------------------------------------------- */
/*                                   Keyframes                                */
/* -------------------------------------------------------------------------- */

export type PathKeyStatus = 'static' | 'animated' | 'key'

/**
 * Key status of the edited paths at the playhead, like a property's key button: static (no
 * path animated; rectangles, ellipses and stars count as static), animated, or key (every path
 * has a keyframe here).
 */
export function pathKeyStatus(doc: Animation, targets: readonly PathTarget[]): PathKeyStatus {
  let animated = 0
  let keyed = 0
  for (const t of targets) {
    const item = getAt<ShapeItem>(doc, t.path)
    if (item?.ty !== 'sh' || !isAnimated(item.ks as AnyProperty)) continue
    animated++
    if (findKeyframeAt(item.ks as AnyProperty, t.frame) >= 0) keyed++
  }
  if (animated === 0) return 'static'
  return keyed === targets.length ? 'key' : 'animated'
}

/**
 * The key button of path edit mode: static → the paths start animating (a keyframe at the
 * playhead, rectangles, ellipses and stars become paths); animated → a keyframe at the playhead;
 * key → the keyframes at the playhead are removed.
 */
export function togglePathKeys(targets: readonly PathTarget[], status: PathKeyStatus): boolean {
  if (!targets.length) return false
  const h = getT().inspector.history
  const label = status === 'key' ? h.removeKey : status === 'animated' ? h.addKey : h.animate
  return updateDoc(label, (d) => {
    for (const t of targets) {
      if (status === 'key') {
        const item = getAt<ShapeItem>(d, t.path)
        if (item?.ty !== 'sh') continue
        const index = findKeyframeAt(item.ks as AnyProperty, t.frame)
        if (index >= 0) removeKeyframes(item.ks as AnyProperty, [index])
        continue
      }
      const item = ensurePathItem(d, t.path)
      if (!item) continue
      const ks = item.ks as AnyProperty
      if (isAnimated(ks)) insertKeyframe(ks, t.frame)
      else makeAnimated(ks, t.frame)
    }
  })
}
