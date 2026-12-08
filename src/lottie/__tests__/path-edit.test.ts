import { describe, expect, it } from 'vitest'
import { shapeToBezier } from '../bounds'
import {
  canEditPoints,
  deleteVertices,
  ensurePathItem,
  insertVertex,
  moveVertices,
  parametricToPath,
  pathAt,
  pointOnSegment,
  setTangent,
  splitSegment,
  tangentMode,
  writePathAt,
} from '../path-edit'
import { evaluatePath, getKeyframes } from '../property'
import type {
  BezierPath,
  EllipseShape,
  Keyframe,
  PathShape,
  RectShape,
  ShapePathProperty,
  StarShape,
} from '../types'

const ellipse = (over: Partial<EllipseShape> = {}): EllipseShape => ({
  ty: 'el',
  nm: 'Ellipse Path 1',
  d: 1,
  p: { a: 0, k: [10, 20] },
  s: { a: 0, k: [100, 60] },
  ...over,
})

const square: BezierPath = {
  c: true,
  v: [
    [0, 0],
    [100, 0],
    [100, 100],
    [0, 100],
  ],
  i: [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ],
  o: [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ],
}

const closeTo = (a: number[][], b: number[][], digits = 2) => {
  expect(a.length).toBe(b.length)
  a.forEach((p, k) => {
    expect(p[0]).toBeCloseTo(b[k][0], digits)
    expect(p[1]).toBeCloseTo(b[k][1], digits)
  })
}

describe('parametricToPath', () => {
  it('turns a static ellipse into the same static path lottie-web draws', () => {
    const item = ellipse()
    const path = parametricToPath(item) as PathShape
    expect(path.ty).toBe('sh')
    expect(path.nm).toBe('Ellipse Path 1')
    expect(path.ks.a).toBe(0)
    const drawn = shapeToBezier(item, 0) as BezierPath
    const k = path.ks.k as BezierPath
    expect(k.c).toBe(true)
    closeTo(k.v, drawn.v)
    closeTo(k.i, drawn.i)
    closeTo(k.o, drawn.o)
    // Top, right, bottom, left.
    closeTo(k.v, [
      [10, -10],
      [60, 20],
      [10, 50],
      [-40, 20],
    ])
  })

  it('keeps an animated size as path keyframes with the same times and easing', () => {
    const ease = { o: { x: [0.4, 0.4], y: [0, 0] }, i: { x: [0.2, 0.2], y: [1, 1] } }
    const item = ellipse({
      s: {
        a: 1,
        k: [
          { t: 0, s: [100, 100], ...ease },
          { t: 30, s: [200, 50] },
        ],
      },
    })
    const path = parametricToPath(item) as PathShape
    expect(path.ks.a).toBe(1)
    const kfs = path.ks.k as Keyframe<BezierPath[]>[]
    expect(kfs.map((k) => k.t)).toEqual([0, 30])
    expect(kfs[0].o).toEqual({ x: 0.4, y: 0 })
    expect(kfs[0].i).toEqual({ x: 0.2, y: 1 })
    closeTo(kfs[1].s?.[0].v ?? [], (shapeToBezier(item, 30) as BezierPath).v)
    // In between, the path follows the size exactly (vertices are linear in the size).
    const mid = evaluatePath(path.ks, 12) as BezierPath
    closeTo(mid.v, (shapeToBezier(item, 12) as BezierPath).v)
  })

  it('refuses shapes it cannot convert faithfully', () => {
    expect(parametricToPath(ellipse({ s: { a: 0, k: [10, 10], x: 'value' } }))).toBeNull()
    // Rounded corners appear over time: 4 corners become 8 points.
    const rect: RectShape = {
      ty: 'rc',
      p: { a: 0, k: [0, 0] },
      s: { a: 0, k: [100, 100] },
      r: {
        a: 1,
        k: [
          { t: 0, s: [0], o: { x: 0.2, y: 0.2 }, i: { x: 0.8, y: 0.8 } },
          { t: 10, s: [20] },
        ],
      },
    }
    expect(parametricToPath(rect)).toBeNull()
    expect(canEditPoints(rect)).toBe(false)
  })

  it('converts stars and polygons', () => {
    const star: StarShape = {
      ty: 'sr',
      sy: 2,
      p: { a: 0, k: [0, 0] },
      or: { a: 0, k: 50 },
      os: { a: 0, k: 0 },
      pt: { a: 0, k: 6 },
      r: { a: 0, k: 0 },
    }
    const path = parametricToPath(star) as PathShape
    expect((path.ks.k as BezierPath).v).toHaveLength(6)
  })
})

describe('ensurePathItem', () => {
  it('replaces the shape in its group and keeps paths as they are', () => {
    const doc = { shapes: [ellipse(), { ty: 'sh', ks: { a: 0, k: square } }] }
    const converted = ensurePathItem(doc, ['shapes', 0])
    expect(converted?.ty).toBe('sh')
    expect(doc.shapes[0]).toBe(converted)
    const kept = doc.shapes[1]
    expect(ensurePathItem(doc, ['shapes', 1])).toBe(kept)
    expect(ensurePathItem(doc, ['shapes', 5])).toBeNull()
  })
})

describe('path values', () => {
  it('moves vertices with their tangents', () => {
    const moved = moveVertices(square, [0, 2], 5, -5)
    expect(moved.v).toEqual([
      [5, -5],
      [100, 0],
      [105, 95],
      [0, 100],
    ])
    // The input is untouched.
    expect(square.v[0]).toEqual([0, 0])
  })

  it('detects corner, smooth and symmetric points', () => {
    const p: BezierPath = {
      c: false,
      v: [
        [0, 0],
        [10, 0],
        [20, 0],
      ],
      i: [
        [0, 0],
        [-5, 0],
        [-3, 3],
      ],
      o: [
        [0, 0],
        [5, 0],
        [3, 3],
      ],
    }
    expect(tangentMode(p, 0)).toBe('free')
    expect(tangentMode(p, 1)).toBe('mirror')
    expect(tangentMode(p, 2)).toBe('free')
    const angle = { ...p, o: [p.o[0], [10, 0], p.o[2]] }
    expect(tangentMode(angle, 1)).toBe('angle')
  })

  it('moves the opposite tangent according to the mode', () => {
    const p = parametricToPath(ellipse())?.ks.k as BezierPath
    const mirrored = setTangent(p, 0, 'o', [40, 10], 'mirror')
    expect(mirrored.o[0]).toEqual([40, 10])
    expect(mirrored.i[0]).toEqual([-40, -10])
    const angled = setTangent(p, 0, 'o', [0, 40], 'angle')
    const keep = Math.hypot(p.i[0][0], p.i[0][1])
    expect(angled.i[0][0]).toBeCloseTo(0, 3)
    expect(angled.i[0][1]).toBeCloseTo(-keep, 2)
    const free = setTangent(p, 0, 'o', [0, 40], 'free')
    expect(free.i[0]).toEqual(p.i[0])
  })

  it('splits a segment without changing the curve', () => {
    const p = parametricToPath(ellipse())?.ks.k as BezierPath
    const split = splitSegment(p, 1, 0.3)
    expect(split.v).toHaveLength(5)
    const at = pointOnSegment(p, 1, 0.3)
    expect(split.v[2][0]).toBeCloseTo(at[0], 2)
    expect(split.v[2][1]).toBeCloseTo(at[1], 2)
    // The two halves trace the original segment.
    for (const u of [0.1, 0.5, 0.9]) {
      const original = pointOnSegment(p, 1, 0.3 * u)
      const half = pointOnSegment(split, 1, u)
      expect(half[0]).toBeCloseTo(original[0], 1)
      expect(half[1]).toBeCloseTo(original[1], 1)
    }
    // The closing segment (last → first) splits too: the vertex is appended.
    const closing = splitSegment(p, 3, 0.5)
    expect(closing.v).toHaveLength(5)
    expect(closing.v[4][0]).toBeCloseTo(pointOnSegment(p, 3, 0.5)[0], 2)
  })
})

const animated = (): ShapePathProperty => ({
  a: 1,
  k: [
    { t: 0, s: [square], o: { x: 0.3, y: 0 }, i: { x: 0.7, y: 1 } },
    { t: 20, s: [moveVertices(square, [1], 50, 0)] },
  ],
})

describe('path properties', () => {
  it('writes a static path in place', () => {
    const prop: ShapePathProperty = { a: 0, k: square }
    writePathAt(prop, 7, moveVertices(pathAt(prop, 7), [0], 1, 1))
    expect(prop.a).toBe(0)
    expect((prop.k as BezierPath).v[0]).toEqual([1, 1])
  })

  it('keys an animated path at the playhead', () => {
    const prop = animated()
    writePathAt(prop, 10, moveVertices(pathAt(prop, 10), [3], 0, 30))
    const kfs = getKeyframes<BezierPath[]>(prop) ?? []
    expect(kfs.map((k) => k.t)).toEqual([0, 10, 20])
    expect(kfs[1].s?.[0].v[3]).toEqual([0, 130])
  })

  it('inserts and deletes points in every keyframe', () => {
    const prop = animated()
    insertVertex(prop, 0, 0.5)
    const kfs = getKeyframes<BezierPath[]>(prop) ?? []
    expect(kfs.map((k) => k.s?.[0].v.length)).toEqual([5, 5])
    expect(kfs[0].s?.[0].v[1]).toEqual([50, 0])
    expect(kfs[1].s?.[0].v[1]).toEqual([75, 0])
    expect(deleteVertices(prop, [1])).toBe(true)
    expect(kfs.map((k) => k.s?.[0].v.length)).toEqual([4, 4])
    // A path keeps at least two points.
    expect(deleteVertices(prop, [0, 1, 2])).toBe(false)
    expect((getKeyframes<BezierPath[]>(prop) ?? [])[0].s?.[0].v).toHaveLength(4)
  })
})
