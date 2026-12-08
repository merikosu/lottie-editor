/**
 * Path edit mode (Figma's vector edit mode): Enter on a selected shape shows the points of its
 * paths on the canvas instead of the transform box, and they can be dragged.
 *
 * The mode edits the paths of the selection when it started (a layer's or group's paths, or the
 * selected path items). Rectangles, ellipses and stars are shown as the paths they draw and only
 * become paths when a point is first edited, so entering and leaving changes nothing. The mode
 * ends with Enter or Esc, or as soon as the selection moves elsewhere. While it is on, the
 * timeline shows the edited paths' Path rows even before their first keyframe.
 */
import { create } from 'zustand'
import {
  getAt,
  isLayerPath,
  isPathPrefix,
  isShapePath,
  pathEquals,
  type NodePath,
} from '@/lottie/path'
import { canEditPoints, isPathCapable } from '@/lottie/path-edit'
import type { Animation, GroupShape, Layer, ShapeItem } from '@/lottie/types'
import { isShapeLayer } from '@/lottie/types'
import { getDoc, useDocument } from '@/store/document'
import { setPinnedPathItems } from '@/store/ui'
import { isLockedOnCanvas } from '../locks'

/** Paths edited at once at most (a layer with hundreds of paths stays responsive). */
export const MAX_PATH_TARGETS = 64

export interface PathEditSession {
  /** The selection when the mode started: the mode ends when the selection leaves it. */
  owners: readonly NodePath[]
  /** Path-capable shape items whose points are shown (rect, ellipse, star or path). */
  targets: readonly NodePath[]
  /** Document id the session belongs to. */
  docId: string | null
}

interface PathEditState {
  session: PathEditSession | null
  /** Selected points as vertex keys (see vertexKey). */
  selected: readonly string[]
}

export const usePathEdit = create<PathEditState>(() => ({ session: null, selected: [] }))

/** Key of a point: the index of its path among the session's targets, then its vertex index. */
export function vertexKey(target: number, index: number): string {
  return `${target}:${index}`
}

export function parseVertexKey(key: string): { target: number; index: number } {
  const [target, index] = key.split(':').map(Number)
  return { target, index }
}

/** Hidden items draw nothing: their points are not shown. */
const isHidden = (item: ShapeItem | undefined) => !item || item.hd === true

/** Path-capable items inside a list of shape items (groups included, hidden ones skipped). */
function collectPaths(items: unknown, base: NodePath, out: NodePath[]): void {
  if (!Array.isArray(items)) return
  items.forEach((item: ShapeItem, k) => {
    if (out.length >= MAX_PATH_TARGETS || isHidden(item)) return
    const path = [...base, k]
    if (item.ty === 'gr') collectPaths((item as GroupShape).it, [...path, 'it'], out)
    else if (isPathCapable(item)) out.push(path)
  })
}

/**
 * The paths whose points a selection edits: every path of a selected shape layer or group, and
 * selected rectangles, ellipses, stars and paths (locked nodes and shapes that cannot become
 * paths excluded).
 */
export function pathEditTargets(doc: Animation, nodes: readonly NodePath[]): NodePath[] {
  const found: NodePath[] = []
  for (const node of nodes) {
    if (found.length >= MAX_PATH_TARGETS) break
    if (isLockedOnCanvas(node)) continue
    if (isLayerPath(node)) {
      const layer = getAt<Layer>(doc, node)
      if (layer && isShapeLayer(layer) && layer.hd !== true)
        collectPaths(layer.shapes, [...node, 'shapes'], found)
    } else if (isShapePath(node)) {
      const item = getAt<ShapeItem>(doc, node)
      if (isHidden(item)) continue
      if (item?.ty === 'gr') collectPaths(item.it, [...node, 'it'], found)
      else if (isPathCapable(item)) found.push(node)
    }
  }
  const unique = found.filter((p, k) => found.findIndex((q) => pathEquals(p, q)) === k)
  return unique.filter((p) => canEditPoints(getAt(doc, p))).slice(0, MAX_PATH_TARGETS)
}

/** Hook: true while path edit mode is on. */
export function usePathEditing(): boolean {
  return usePathEdit((s) => s.session !== null)
}

export function isPathEditing(): boolean {
  return usePathEdit.getState().session !== null
}

/** True when the selection has paths whose points can be edited. */
export function canEnterPathEdit(): boolean {
  const doc = getDoc()
  const nodes = useDocument.getState().selection.nodes
  return !!doc && nodes.length > 0 && pathEditTargets(doc, nodes).length > 0
}

/** Starts editing the points of the selection's paths. False when it has none. */
export function enterPathEdit(): boolean {
  const doc = getDoc()
  const state = useDocument.getState()
  if (!doc) return false
  const owners = [...state.selection.nodes]
  const targets = pathEditTargets(doc, owners)
  if (targets.length === 0) return false
  usePathEdit.setState({
    session: { owners, targets, docId: state.meta?.id ?? null },
    selected: [],
  })
  return true
}

export function exitPathEdit(): void {
  if (usePathEdit.getState().session) usePathEdit.setState({ session: null, selected: [] })
}

export function setSelectedPoints(keys: readonly string[]): void {
  const current = usePathEdit.getState().selected
  if (current.length === keys.length && current.every((k, i) => k === keys[i])) return
  usePathEdit.setState({ selected: [...new Set(keys)] })
}

/**
 * True when a selection stays on what the session edits: each node is one of its owners or lies
 * between an owner and an edited path (e.g. the shape item selected from its timeline row).
 */
function withinSession(session: PathEditSession, nodes: readonly NodePath[]): boolean {
  return (
    nodes.length > 0 &&
    nodes.every(
      (node) =>
        session.owners.some((o) => pathEquals(o, node)) ||
        (session.owners.some((o) => isPathPrefix(o, node)) &&
          session.targets.some((t) => isPathPrefix(node, t))),
    )
  )
}

/**
 * Keeps the mode in step with the document: it ends when what it edits goes away (a selection
 * elsewhere, another document, none of its paths left after an undo or a deletion), and the
 * timeline is told which Path rows to show. Returns the unsubscribe function.
 */
export function installPathEditGuards(): () => void {
  const offSelection = useDocument.subscribe(
    (s) => s.selection.nodes,
    (nodes) => {
      const session = usePathEdit.getState().session
      if (session && !withinSession(session, nodes)) exitPathEdit()
    },
  )
  const offPins = usePathEdit.subscribe((state, previous) => {
    if (state.session !== previous.session) setPinnedPathItems([...(state.session?.targets ?? [])])
  })
  const offDoc = useDocument.subscribe(
    (s) => s.doc,
    (doc) => {
      const session = usePathEdit.getState().session
      if (!session) return
      const id = useDocument.getState().meta?.id ?? null
      if (!doc || id !== session.docId) {
        exitPathEdit()
        return
      }
      if (!session.targets.some((p) => isPathCapable(getAt(doc, p)))) exitPathEdit()
    },
  )
  return () => {
    offSelection()
    offPins()
    offDoc()
    setPinnedPathItems([])
  }
}
