/**
 * Editing bezier paths point by point (the canvas path edit mode).
 *
 * Path values use Lottie's layout: `v` vertices, `i` / `o` in and out tangents relative to their
 * vertex, `c` closed. Value operations are pure (they return a new path); property operations
 * MUTATE the property they receive and are meant for immer recipes, like ./keyframes.ts.
 *
 * Rectangles, ellipses and stars become paths before their points can move, exactly as lottie-web
 * draws them (see shapeToBezier). Animated ones keep their animation: each keyframe of their
 * properties becomes a path keyframe with that keyframe's easing.
 */
import { shapeToBezier } from './bounds'
import { KEY_TIME_EPSILON, findKeyframeAt, setValueAtFrame, valueAt } from './keyframes'
import { getKeyframes, hasExpression, isAnimated, type AnyProperty } from './property'
import { getAt, setAt, type NodePath } from './path'
import type {
  BezierPath,
  EasingHandle,
  EllipseShape,
  Keyframe,
  PathShape,
  RectShape,
  ShapeItem,
  ShapePathProperty,
  StarShape,
} from './types'

export type ParametricShape = RectShape | EllipseShape | StarShape
export type PathCapableShape = PathShape | ParametricShape

/** Shape items that draw a path whose points can be edited (directly, or once converted). */
export function isPathCapable(item: unknown): item is PathCapableShape {
  const ty = (item as ShapeItem | null)?.ty
  return ty === 'sh' || ty === 'rc' || ty === 'el' || ty === 'sr'
}

export function isParametricShape(item: unknown): item is ParametricShape {
  const ty = (item as ShapeItem | null)?.ty
  return ty === 'rc' || ty === 'el' || ty === 'sr'
}

/** Decimals kept in edited coordinates (a thousandth of a pixel). */
const DECIMALS = 3
const round = (v: number) => {
  const f = 10 ** DECIMALS
  const r = Math.round(v * f) / f
  return Object.is(r, -0) ? 0 : r
}
const roundPoint = (p: readonly number[]) => [round(p[0] ?? 0), round(p[1] ?? 0)]

const pick = (list: number[][] | undefined, k: number) => roundPoint(list?.[k] ?? [0, 0])

/** A deep copy of a path with numbers rounded and missing tangents filled with zeros. */
export function normalizePath(path: BezierPath): BezierPath {
  const n = path.v.length
  return {
    c: !!path.c,
    v: path.v.map((p) => roundPoint(p)),
    i: Array.from({ length: n }, (_, k) => pick(path.i, k)),
    o: Array.from({ length: n }, (_, k) => pick(path.o, k)),
  }
}

/* -------------------------------------------------------------------------- */
/*                          Rectangles, ellipses, stars                       */
/* -------------------------------------------------------------------------- */

/** Properties that shape each parametric item (their keyframes become path keyframes). */
function geometryProps(item: ParametricShape): (AnyProperty | undefined)[] {
  switch (item.ty) {
    case 'rc':
      return [item.p, item.s, item.r]
    case 'el':
      return [item.p, item.s]
    case 'sr':
      return [item.p, item.or, item.os, item.ir, item.is, item.pt, item.r]
  }
}

const first = (v: number | number[]) => (Array.isArray(v) ? (v[0] ?? 0) : v)

/** Path keyframes carry one easing curve: the first dimension of a per-dimension handle. */
function scalarHandle(h: EasingHandle): EasingHandle {
  return { x: first(h.x), y: first(h.y) }
}

const LINEAR_OUT: EasingHandle = { x: 0.167, y: 0.167 }
const LINEAR_IN: EasingHandle = { x: 0.833, y: 0.833 }

/**
 * The path a rectangle, ellipse or star draws, as a path item (same name and flags). Static
 * shapes give a static path; animated ones a keyframe at each of their keyframes' times, eased
 * like the property keyed there. Null when it cannot be converted faithfully: expressions, or a
 * number of points that changes over time (rounded corners appearing, star points animated).
 */
export function parametricToPath(item: ParametricShape): PathShape | null {
  const props = geometryProps(item).filter((p): p is AnyProperty => !!p)
  if (props.some((p) => hasExpression(p))) return null
  const animated = props.filter((p) => isAnimated(p))
  const times: number[] = []
  for (const prop of animated) {
    for (const kf of getKeyframes(prop) ?? []) {
      if (!Number.isFinite(kf.t)) continue
      if (!times.some((t) => Math.abs(t - kf.t) < KEY_TIME_EPSILON)) times.push(kf.t)
    }
  }
  times.sort((a, b) => a - b)

  const out: PathShape = { ty: 'sh', ks: { a: 0, k: { c: true, v: [], i: [], o: [] } } }
  if (item.nm !== undefined) out.nm = item.nm
  if (item.mn !== undefined) out.mn = 'ADBE Vector Shape - Group'
  if (item.hd !== undefined) out.hd = item.hd
  if (item.ix !== undefined) out.ix = item.ix
  if (item.cl !== undefined) out.cl = item.cl
  if (item.ln !== undefined) out.ln = item.ln

  if (times.length === 0) {
    const path = shapeToBezier(item, 0)
    if (!path) return null
    out.ks = { a: 0, k: normalizePath(path) }
    return out
  }

  const keyframes: Keyframe<BezierPath[]>[] = []
  for (const [index, t] of times.entries()) {
    const path = shapeToBezier(item, t)
    if (!path) return null
    const kf: Keyframe<BezierPath[]> = { t, s: [normalizePath(path)] }
    const last = index === times.length - 1
    // The easing of the segment starting here is the one of a property keyed at this time.
    const source = animated
      .map((p) => getKeyframes(p)?.[findKeyframeAt(p, t)])
      .find((k): k is Keyframe<unknown> => !!k)
    if (source?.h === 1) kf.h = 1
    else if (!last) {
      kf.o = scalarHandle(source?.o ?? LINEAR_OUT)
      kf.i = scalarHandle(source?.i ?? LINEAR_IN)
    }
    keyframes.push(kf)
  }
  const count = keyframes[0].s?.[0].v.length ?? 0
  if (keyframes.some((kf) => kf.s?.[0].v.length !== count)) return null
  out.ks = { a: 1, k: keyframes }
  return out
}

/**
 * Makes the item at `itemPath` a path item, converting a rectangle, ellipse or star in place.
 * Returns the path item, or null when the node is not path-capable or cannot be converted.
 */
export function ensurePathItem(root: unknown, itemPath: NodePath): PathShape | null {
  const item = getAt<ShapeItem>(root, itemPath)
  if (!item) return null
  if (item.ty === 'sh') return item
  if (!isParametricShape(item)) return null
  const converted = parametricToPath(item)
  if (!converted) return null
  setAt(root, itemPath, converted)
  return getAt<PathShape>(root, itemPath) ?? null
}

/** True when the item's points can be edited (paths, and shapes that convert faithfully). */
export function canEditPoints(item: unknown): boolean {
  if (!isPathCapable(item)) return false
  if (item.ty === 'sh') return !hasExpression(item.ks as AnyProperty)
  return parametricToPath(item) !== null
}

/* -------------------------------------------------------------------------- */
/*                                Path values                                 */
/* -------------------------------------------------------------------------- */

/** Moves vertices (their tangents are relative and come along). */
export function moveVertices(
  path: BezierPath,
  indices: Iterable<number>,
  dx: number,
  dy: number,
): BezierPath {
  const next = normalizePath(path)
  for (const k of new Set(indices)) {
    const v = next.v[k]
    if (!v) continue
    next.v[k] = roundPoint([v[0] + dx, v[1] + dy])
  }
  return next
}

/** How dragging one tangent of a vertex affects the other one. */
export type TangentMode =
  /** Only the dragged tangent changes (a corner). */
  | 'free'
  /** The other tangent stays opposite, keeping its own length (a smooth point). */
  | 'angle'
  /** The other tangent mirrors the dragged one exactly (a symmetric point). */
  | 'mirror'

const ANGLE_TOLERANCE = Math.sin((2 * Math.PI) / 180)

/**
 * The tangent mode a vertex has: opposite tangents in a straight line are smooth (mirrored when
 * they also have the same length); a vertex with one or no tangent is a corner.
 */
export function tangentMode(path: BezierPath, index: number): TangentMode {
  const a = path.i[index] ?? [0, 0]
  const b = path.o[index] ?? [0, 0]
  const la = Math.hypot(a[0], a[1])
  const lb = Math.hypot(b[0], b[1])
  if (la < 1e-6 || lb < 1e-6) return 'free'
  const cross = (a[0] * b[1] - a[1] * b[0]) / (la * lb)
  const dot = (a[0] * b[0] + a[1] * b[1]) / (la * lb)
  if (dot > 0 || Math.abs(cross) > ANGLE_TOLERANCE) return 'free'
  return Math.abs(la - lb) <= Math.max(la, lb) * 0.01 ? 'mirror' : 'angle'
}

/** Sets one tangent of a vertex (relative to it); the other one follows `mode`. */
export function setTangent(
  path: BezierPath,
  index: number,
  which: 'i' | 'o',
  tangent: readonly number[],
  mode: TangentMode,
): BezierPath {
  const next = normalizePath(path)
  if (!next.v[index]) return next
  const [x, y] = [tangent[0] ?? 0, tangent[1] ?? 0]
  next[which][index] = roundPoint([x, y])
  const other = which === 'i' ? 'o' : 'i'
  const length = Math.hypot(x, y)
  if (mode === 'mirror') next[other][index] = roundPoint([-x, -y])
  else if (mode === 'angle' && length > 1e-6) {
    const [ox, oy] = next[other][index]
    const keep = Math.hypot(ox, oy)
    next[other][index] = roundPoint([(-x / length) * keep, (-y / length) * keep])
  }
  return next
}

/** Number of segments: closed paths also join the last vertex to the first. */
export function segmentCount(path: BezierPath): number {
  const n = path.v.length
  if (n < 2) return 0
  return path.c ? n : n - 1
}

/** The cubic of segment `seg` as absolute control points (start, out, in, end). */
export function segmentPoints(path: BezierPath, seg: number): number[][] {
  const n = path.v.length
  const a = seg
  const b = (seg + 1) % n
  const p0 = path.v[a]
  const p3 = path.v[b]
  const o = path.o[a] ?? [0, 0]
  const i = path.i[b] ?? [0, 0]
  return [
    [p0[0], p0[1]],
    [p0[0] + o[0], p0[1] + o[1]],
    [p3[0] + i[0], p3[1] + i[1]],
    [p3[0], p3[1]],
  ]
}

/** Point of segment `seg` at parameter `t` (0…1). */
export function pointOnSegment(path: BezierPath, seg: number, t: number): [number, number] {
  const [p0, p1, p2, p3] = segmentPoints(path, seg)
  const u = 1 - t
  const a = u * u * u
  const b = 3 * u * u * t
  const c = 3 * u * t * t
  const d = t * t * t
  return [
    a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
    a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
  ]
}

/**
 * Splits segment `seg` at `t` with de Casteljau: a new vertex appears there and the curve keeps
 * its exact shape. The new vertex is at index `seg + 1`.
 */
export function splitSegment(path: BezierPath, seg: number, t: number): BezierPath {
  const next = normalizePath(path)
  if (seg < 0 || seg >= segmentCount(next)) return next
  const tt = Math.min(1, Math.max(0, t))
  const [p0, p1, p2, p3] = segmentPoints(next, seg)
  const lerp = (a: number[], b: number[]) => [a[0] + (b[0] - a[0]) * tt, a[1] + (b[1] - a[1]) * tt]
  const p01 = lerp(p0, p1)
  const p12 = lerp(p1, p2)
  const p23 = lerp(p2, p3)
  const p012 = lerp(p01, p12)
  const p123 = lerp(p12, p23)
  const m = lerp(p012, p123)
  const end = (seg + 1) % next.v.length
  next.o[seg] = roundPoint([p01[0] - p0[0], p01[1] - p0[1]])
  next.i[end] = roundPoint([p23[0] - p3[0], p23[1] - p3[1]])
  const at = seg + 1
  next.v.splice(at, 0, roundPoint(m))
  next.i.splice(at, 0, roundPoint([p012[0] - m[0], p012[1] - m[1]]))
  next.o.splice(at, 0, roundPoint([p123[0] - m[0], p123[1] - m[1]]))
  return next
}

/** Removes vertices; the remaining ones keep their tangents. */
export function removeVertices(path: BezierPath, indices: Iterable<number>): BezierPath {
  const drop = new Set(indices)
  const next = normalizePath(path)
  const keep = (_: unknown, k: number) => !drop.has(k)
  return { c: next.c, v: next.v.filter(keep), i: next.i.filter(keep), o: next.o.filter(keep) }
}

/* -------------------------------------------------------------------------- */
/*                               Path properties                              */
/* -------------------------------------------------------------------------- */

/** The path at `frame` (a copy, safe to change). */
export function pathAt(prop: ShapePathProperty, frame: number): BezierPath {
  return normalizePath(valueAt(prop as AnyProperty, frame) as BezierPath)
}

/**
 * Writes a path at `frame`: a static path is replaced; an animated one gets (or updates) a
 * keyframe there, like any property edited at the playhead.
 */
export function writePathAt(prop: ShapePathProperty, frame: number, path: BezierPath): void {
  setValueAtFrame(prop as AnyProperty, frame, normalizePath(path))
}

/** Applies `fn` to the static path and to every keyframe's path (and legacy end values). */
function mapAllPaths(prop: ShapePathProperty, fn: (path: BezierPath) => BezierPath): void {
  const kfs = getKeyframes<BezierPath[]>(prop as AnyProperty)
  if (!kfs) {
    prop.k = fn(prop.k as BezierPath)
    return
  }
  for (const kf of kfs) {
    if (Array.isArray(kf.s) && kf.s[0]) kf.s = [fn(kf.s[0])]
    if (Array.isArray(kf.e) && kf.e[0]) kf.e = [fn(kf.e[0])]
  }
}

/**
 * Adds a vertex on segment `seg` at `t` in every keyframe (an animated path must keep the same
 * number of points throughout). The new vertex is at index `seg + 1`.
 */
export function insertVertex(prop: ShapePathProperty, seg: number, t: number): void {
  mapAllPaths(prop, (p) => splitSegment(p, seg, t))
}

/** Fewest vertices a path keeps when points are deleted. */
export const MIN_VERTICES = 2

/**
 * Removes vertices from the path and every keyframe. False (and nothing changes) when fewer than
 * MIN_VERTICES would remain.
 */
export function deleteVertices(prop: ShapePathProperty, indices: readonly number[]): boolean {
  const current = getKeyframes<BezierPath[]>(prop as AnyProperty)?.[0]?.s?.[0] ?? prop.k
  const count = (current as BezierPath | undefined)?.v?.length ?? 0
  const drop = new Set(indices.filter((k) => k >= 0 && k < count))
  if (drop.size === 0 || count - drop.size < MIN_VERTICES) return false
  mapAllPaths(prop, (p) => removeVertices(p, drop))
  return true
}
