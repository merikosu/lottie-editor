/**
 * Geometry of the paths being edited: where each one is drawn (its placement on the artboard,
 * from the document, so it works with any renderer) and what the pointer is over in view pixels.
 */
import { chainKey, instanceChainFor } from '@/features/layers/instances'
import { shapeToBezier } from '@/lottie/bounds'
import { getAt, type NodePath } from '@/lottie/path'
import { isPathCapable, segmentCount } from '@/lottie/path-edit'
import type { Animation, BezierPath } from '@/lottie/types'
import { docToLayout, type ArtboardLayout } from '../lib/camera'
import { applyToPoint, invert, type Mat2D, type Point } from '../lib/matrix'
import { nodePlacements } from '../lib/transforms'
import { vertexKey } from './state'

/** A path being edited, as drawn at the current frame. */
export interface PathTarget {
  /** Index among the session's targets (the first part of its vertex keys). */
  index: number
  /** The shape item (rect, ellipse, star or path). */
  path: NodePath
  /** Its path at `frame`, in the item's coordinates. */
  local: BezierPath
  /** Item coordinates → document (artboard) coordinates. */
  matrix: Mat2D
  /** Frame of the composition containing the item (its keyframe time base). */
  frame: number
}

/**
 * The session's paths at a root frame, in the precomp instance the user works in. Paths outside
 * their time range, without points or with a matrix that does not invert are left out.
 */
export function pathTargetsAt(
  doc: Animation,
  targets: readonly NodePath[],
  rootFrame: number,
): PathTarget[] {
  const out: PathTarget[] = []
  targets.forEach((path, index) => {
    const item = getAt(doc, path)
    if (!isPathCapable(item)) return
    const placements = nodePlacements(doc, path, rootFrame).filter(
      (p) => p.inRange && invert(p.matrix) !== null,
    )
    const working = instanceChainFor(doc, path)
    const key = working ? chainKey(working) : null
    const placement = placements.find((p) => chainKey(p.chain) === key) ?? placements[0]
    if (!placement) return
    let local: BezierPath | null
    try {
      local = shapeToBezier(item, placement.frame)
    } catch {
      local = null
    }
    if (!local || !Array.isArray(local.v) || local.v.length === 0) return
    out.push({ index, path, local, matrix: placement.matrix, frame: placement.frame })
  })
  return out
}

/* -------------------------------------------------------------------------- */
/*                                  View space                                */
/* -------------------------------------------------------------------------- */

/** A point of a path on screen, with its tangent handles (absent when zero or not drawn). */
export interface ViewVertex {
  key: string
  target: number
  index: number
  at: Point
  in: Point | null
  out: Point | null
}

/** A path on screen: its points and its segments as cubic control points. */
export interface ViewPath {
  target: number
  closed: boolean
  vertices: ViewVertex[]
  /** Per segment: start, out handle, in handle, end (view pixels). */
  segments: [Point, Point, Point, Point][]
}

/** Paths in view pixels for the artboard layout. */
export function viewPaths(targets: readonly PathTarget[], layout: ArtboardLayout): ViewPath[] {
  return targets.map((t) => {
    const { local, matrix } = t
    const n = local.v.length
    const toView = (x: number, y: number) => docToLayout(layout, applyToPoint(matrix, x, y))
    const abs = (k: number, rel: number[][] | undefined): Point | null => {
      const d = rel?.[k]
      if (!d || (Math.abs(d[0]) < 1e-9 && Math.abs(d[1]) < 1e-9)) return null
      return toView(local.v[k][0] + d[0], local.v[k][1] + d[1])
    }
    const vertices = local.v.map<ViewVertex>((v, k) => ({
      key: vertexKey(t.index, k),
      target: t.index,
      index: k,
      at: toView(v[0], v[1]),
      // Open paths do not draw the tangents before the first point and after the last one.
      in: !local.c && k === 0 ? null : abs(k, local.i),
      out: !local.c && k === n - 1 ? null : abs(k, local.o),
    }))
    const segments: ViewPath['segments'] = []
    for (let s = 0; s < segmentCount(local); s++) {
      const a = vertices[s]
      const b = vertices[(s + 1) % n]
      segments.push([a.at, a.out ?? a.at, b.in ?? b.at, b.at])
    }
    return { target: t.index, closed: local.c, vertices, segments }
  })
}

const f = (p: Point) => `${round2(p.x)},${round2(p.y)}`

/** SVG path data of a view path. */
export function viewPathData(path: ViewPath): string {
  if (path.vertices.length === 0) return ''
  let d = `M${f(path.vertices[0].at)}`
  for (const [, c1, c2, end] of path.segments) d += `C${f(c1)} ${f(c2)} ${f(end)}`
  if (path.closed) d += 'Z'
  return d
}

/**
 * Points whose tangent handles are shown: the selected ones and their neighbours (the handles
 * shaping the segments next to a selected point), like Figma.
 */
export function shownHandles(
  paths: readonly ViewPath[],
  selected: ReadonlySet<string>,
): Set<string> {
  const shown = new Set<string>()
  for (const path of paths) {
    const n = path.vertices.length
    path.vertices.forEach((v, k) => {
      if (!selected.has(v.key)) return
      shown.add(v.key)
      if (path.closed || k > 0) shown.add(path.vertices[(k - 1 + n) % n].key)
      if (path.closed || k < n - 1) shown.add(path.vertices[(k + 1) % n].key)
    })
  }
  return shown
}

export type PathHit =
  | { kind: 'tangent'; target: number; index: number; which: 'i' | 'o' }
  | { kind: 'vertex'; target: number; index: number }
  | { kind: 'segment'; target: number; seg: number; t: number }

/** Pointer reach around points and handles, and around segments (view pixels). */
export const POINT_REACH = 7
export const SEGMENT_REACH = 5

function cubicAt(c: readonly Point[], t: number): Point {
  const u = 1 - t
  const a = u * u * u
  const b = 3 * u * u * t
  const d = 3 * u * t * t
  const e = t * t * t
  return {
    x: a * c[0].x + b * c[1].x + d * c[2].x + e * c[3].x,
    y: a * c[0].y + b * c[1].y + d * c[2].y + e * c[3].y,
  }
}

/** Nearest point of a cubic to `p`: parameter and distance (sampled, then refined). */
export function nearestOnCubic(c: readonly Point[], p: Point): { t: number; distance: number } {
  const dist = (t: number) => {
    const q = cubicAt(c, t)
    return Math.hypot(q.x - p.x, q.y - p.y)
  }
  const steps = 48
  let best = 0
  let bestD = Infinity
  for (let k = 0; k <= steps; k++) {
    const d = dist(k / steps)
    if (d < bestD) {
      bestD = d
      best = k / steps
    }
  }
  let lo = Math.max(0, best - 1 / steps)
  let hi = Math.min(1, best + 1 / steps)
  for (let k = 0; k < 30; k++) {
    const m1 = lo + (hi - lo) / 3
    const m2 = hi - (hi - lo) / 3
    if (dist(m1) < dist(m2)) hi = m2
    else lo = m1
  }
  const t = (lo + hi) / 2
  return { t, distance: dist(t) }
}

/**
 * What a press at `p` (view pixels) grabs: a shown tangent handle first, then a point, then a
 * segment (the nearest of each within reach).
 */
export function hitPaths(
  paths: readonly ViewPath[],
  p: Point,
  handles: ReadonlySet<string>,
): PathHit | null {
  const near = (q: Point | null) => (q ? Math.hypot(q.x - p.x, q.y - p.y) : Infinity)
  let tangent: { d: number; hit: PathHit } | null = null
  let vertex: { d: number; hit: PathHit } | null = null
  for (const path of paths) {
    for (const v of path.vertices) {
      if (handles.has(v.key)) {
        for (const which of ['i', 'o'] as const) {
          const d = near(which === 'i' ? v.in : v.out)
          if (d <= POINT_REACH && (!tangent || d < tangent.d))
            tangent = { d, hit: { kind: 'tangent', target: v.target, index: v.index, which } }
        }
      }
      const d = near(v.at)
      if (d <= POINT_REACH && (!vertex || d < vertex.d))
        vertex = { d, hit: { kind: 'vertex', target: v.target, index: v.index } }
    }
  }
  // A point on top of its own handle (a corner) is grabbed as the point.
  if (vertex && (!tangent || vertex.d <= tangent.d)) return vertex.hit
  if (tangent) return tangent.hit
  let segment: { d: number; hit: PathHit } | null = null
  for (const path of paths) {
    for (let seg = 0; seg < path.segments.length; seg++) {
      const { t, distance } = nearestOnCubic(path.segments[seg], p)
      if (distance <= SEGMENT_REACH && (!segment || distance < segment.d))
        segment = { d: distance, hit: { kind: 'segment', target: path.target, seg, t } }
    }
  }
  return segment?.hit ?? null
}

/** Keys of the points inside a view rectangle. */
export function pointsInRect(
  paths: readonly ViewPath[],
  rect: { x: number; y: number; width: number; height: number },
): string[] {
  const keys: string[] = []
  for (const path of paths) {
    for (const v of path.vertices) {
      const { x, y } = v.at
      if (x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height)
        keys.push(v.key)
    }
  }
  return keys
}

function round2(v: number): number {
  return Math.round(v * 100) / 100
}
