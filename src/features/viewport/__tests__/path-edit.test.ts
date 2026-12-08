import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getAt } from '@/lottie/path'
import type { Animation, BezierPath, Keyframe, Layer, PathShape } from '@/lottie/types'
import { loadDocument, selectNodes, updateDoc, useDocument } from '@/store/document'
import { useUi } from '@/store/ui'

let locked = false
vi.mock('../locks', () => ({ isLockedOnCanvas: () => locked }))

const { pathTargetsAt, viewPaths, hitPaths, shownHandles, pointsInRect } =
  await import('../path-edit/geometry')
const { PathEditGesture, addPoint, deletePoints, nudgePoints, pathKeyStatus, togglePathKeys } =
  await import('../path-edit/gesture')
const {
  canEnterPathEdit,
  enterPathEdit,
  exitPathEdit,
  installPathEditGuards,
  pathEditTargets,
  usePathEdit,
  vertexKey,
} = await import('../path-edit/state')

const stat = <T>(k: T) => ({ a: 0 as const, k })

const transform = (p: number[]) => ({
  ty: 'tr',
  p: stat(p),
  a: stat([0, 0]),
  s: stat([100, 100]),
  r: stat(0),
  o: stat(100),
})

/**
 * A shape layer at (100, 100) scaled 200%, with a 40×40 ellipse in a group at (10, 0), a hidden
 * rectangle and a fill; a second layer holds a text-like null (no paths).
 */
function doc(): Animation {
  const shapes = {
    ty: 4,
    nm: 'Shapes',
    ip: 0,
    op: 60,
    st: 0,
    ks: {
      a: stat([0, 0, 0]),
      p: stat([100, 100, 0]),
      s: stat([200, 200, 100]),
      r: stat(0),
      o: stat(100),
    },
    shapes: [
      {
        ty: 'gr',
        nm: 'G',
        it: [
          { ty: 'el', nm: 'Ellipse', d: 1, p: stat([0, 0]), s: stat([40, 40]) },
          { ty: 'rc', nm: 'Hidden', hd: true, p: stat([0, 0]), s: stat([10, 10]), r: stat(0) },
          { ty: 'fl', c: stat([1, 0, 0, 1]), o: stat(100) },
          transform([10, 0]),
        ],
      },
    ],
  }
  const empty = { ty: 3, nm: 'Null', ip: 0, op: 60, st: 0, ks: shapes.ks }
  return {
    v: '5.7.0',
    fr: 30,
    ip: 0,
    op: 60,
    w: 512,
    h: 512,
    layers: [shapes as unknown as Layer, empty as unknown as Layer],
  }
}

const ELLIPSE = ['layers', 0, 'shapes', 0, 'it', 0] as const
const current = () => useDocument.getState().doc as Animation
const history = () => useDocument.getState().past.map((e) => e.label)
const item = () => getAt<PathShape>(current(), ELLIPSE)
const staticPath = () => item()?.ks.k as BezierPath
const targets = () => pathTargetsAt(current(), [ELLIPSE], 0)

beforeEach(() => {
  locked = false
  exitPathEdit()
  loadDocument(doc(), { fileName: 'a.json' })
})

describe('path edit targets', () => {
  it('finds the visible paths of a selected shape layer, group or shape', () => {
    expect(pathEditTargets(current(), [['layers', 0]])).toEqual([ELLIPSE])
    expect(pathEditTargets(current(), [['layers', 0, 'shapes', 0]])).toEqual([ELLIPSE])
    expect(pathEditTargets(current(), [ELLIPSE])).toEqual([ELLIPSE])
    expect(pathEditTargets(current(), [['layers', 1]])).toEqual([])
    locked = true
    expect(pathEditTargets(current(), [['layers', 0]])).toEqual([])
  })

  it('enters from the selection and leaves when the selection changes', () => {
    const off = installPathEditGuards()
    selectNodes([['layers', 1]])
    expect(canEnterPathEdit()).toBe(false)
    expect(enterPathEdit()).toBe(false)
    selectNodes([['layers', 0]])
    expect(enterPathEdit()).toBe(true)
    expect(usePathEdit.getState().session?.targets).toEqual([ELLIPSE])
    // Entering changes nothing in the document.
    expect(history()).toEqual([])
    selectNodes([['layers', 1]])
    expect(usePathEdit.getState().session).toBeNull()
    off()
  })

  it('pins its paths in the timeline and stays on while the selection stays on them', () => {
    const off = installPathEditGuards()
    selectNodes([['layers', 0]])
    enterPathEdit()
    expect(useUi.getState().pinnedPathItems).toEqual([ELLIPSE])
    // The timeline's Path row selects its shape; its group row selects the group.
    selectNodes([ELLIPSE])
    expect(usePathEdit.getState().session).not.toBeNull()
    selectNodes([['layers', 0, 'shapes', 0]])
    expect(usePathEdit.getState().session).not.toBeNull()
    // The fill is not edited: the mode ends and the rows go.
    selectNodes([['layers', 0, 'shapes', 0, 'it', 2]])
    expect(usePathEdit.getState().session).toBeNull()
    expect(useUi.getState().pinnedPathItems).toEqual([])
    off()
  })
})

describe('geometry', () => {
  it('places the path through the layer and group transforms', () => {
    const [t] = targets()
    // Ellipse top point (0, -20) → group (10, -20) → layer ×2 + (100, 100).
    const top = t.local.v[0]
    const x = t.matrix[0] * top[0] + t.matrix[2] * top[1] + t.matrix[4]
    const y = t.matrix[1] * top[0] + t.matrix[3] * top[1] + t.matrix[5]
    expect([x, y]).toEqual([120, 60])
  })

  it('hits handles, then points, then segments', () => {
    const layout = { left: 0, top: 0, width: 512, height: 512, scaleX: 1, scaleY: 1 }
    const paths = viewPaths(targets(), layout as never)
    const none = new Set<string>()
    expect(hitPaths(paths, { x: 121, y: 61 }, none)).toEqual({
      kind: 'vertex',
      target: 0,
      index: 0,
    })
    // The right point is at (160, 100): a press on the circle between top and right is a segment.
    const seg = hitPaths(paths, { x: 120 + 40 * Math.SQRT1_2, y: 100 - 40 * Math.SQRT1_2 }, none)
    expect(seg).toMatchObject({ kind: 'segment', target: 0, seg: 0 })
    // Handles only count when shown (a selected point and its neighbours).
    const handles = shownHandles(paths, new Set([vertexKey(0, 0)]))
    expect([...handles].sort()).toEqual(['0:0', '0:1', '0:3'])
    const outTip = paths[0].vertices[0].out
    expect(hitPaths(paths, outTip ?? { x: 0, y: 0 }, handles)).toMatchObject({
      kind: 'tangent',
      index: 0,
      which: 'o',
    })
    expect(pointsInRect(paths, { x: 110, y: 50, width: 60, height: 60 }).sort()).toEqual([
      '0:0',
      '0:1',
    ])
  })
})

describe('PathEditGesture', () => {
  it('previews a point drag, then converts the ellipse and moves the point in one step', () => {
    const g = new PathEditGesture()
    const selected = new Set([vertexKey(0, 0)])
    expect(
      g.begin(current(), targets(), { kind: 'points', target: 0, index: 0 }, selected, {
        x: 120,
        y: 60,
      }),
    ).toBe(true)
    const preview = g.update({ x: 120, y: 80 }, { shift: false, alt: false }, null)
    expect(getAt(preview, [...ELLIPSE, 'ty'])).toBe('sh')
    // Untouched until release.
    expect(item()?.ty).toBe('el')
    g.finish()
    expect(item()?.ty).toBe('sh')
    // 20 document pixels are 10 in the layer scaled 200%.
    expect(staticPath().v[0]).toEqual([0, -10])
    expect(staticPath().v[1]).toEqual([20, 0])
    expect(history()).toEqual(['Move path points'])
  })

  it('snaps to other points and keeps one axis with Shift', () => {
    const g = new PathEditGesture()
    g.begin(current(), targets(), { kind: 'points', target: 0, index: 0 }, new Set(), {
      x: 120,
      y: 60,
    })
    // Near the right point's height (y = 100): snaps there.
    g.update({ x: 121, y: 98 }, { shift: true, alt: false }, 4)
    expect(g.guides?.y?.at).toBe(100)
    g.finish()
    expect(staticPath().v[0]).toEqual([0, 0])
  })

  it('drags a handle, mirroring the other one on a symmetric point (Alt breaks it)', () => {
    const tip = () => {
      const [t] = targets()
      const o = t.local.o[0]
      return { x: 120 + o[0] * 2, y: 60 + o[1] * 2 }
    }
    const g = new PathEditGesture()
    const start = tip()
    g.begin(
      current(),
      targets(),
      { kind: 'tangent', target: 0, index: 0, which: 'o' },
      new Set(),
      start,
    )
    g.update({ x: start.x, y: start.y + 20 }, { shift: false, alt: false }, null)
    g.finish()
    const p = staticPath()
    expect(p.i[0][0]).toBeCloseTo(-p.o[0][0], 3)
    expect(p.i[0][1]).toBeCloseTo(-p.o[0][1], 3)
    expect(history()).toEqual(['Edit path handle'])

    const before = staticPath().i[0]
    const h = new PathEditGesture()
    const again = tip()
    h.begin(
      current(),
      targets(),
      { kind: 'tangent', target: 0, index: 0, which: 'o' },
      new Set(),
      again,
    )
    h.update({ x: again.x + 10, y: again.y }, { shift: false, alt: true }, null)
    h.finish()
    expect(staticPath().i[0]).toEqual(before)
  })

  it('leaves nothing behind when cancelled', () => {
    const g = new PathEditGesture()
    g.begin(current(), targets(), { kind: 'points', target: 0, index: 0 }, new Set(), {
      x: 120,
      y: 60,
    })
    g.update({ x: 140, y: 60 }, { shift: false, alt: false }, null)
    g.cancel()
    g.finish()
    expect(item()?.ty).toBe('el')
    expect(history()).toEqual([])
  })
})

describe('point edits and keys', () => {
  it('keys the path, then an edit at another frame adds a keyframe', () => {
    expect(pathKeyStatus(current(), targets())).toBe('static')
    togglePathKeys(targets(), 'static')
    expect(pathKeyStatus(current(), targets())).toBe('key')
    const at20 = pathTargetsAt(current(), [ELLIPSE], 20)
    expect(pathKeyStatus(current(), at20)).toBe('animated')
    nudgePoints(at20, [vertexKey(0, 0)], 0, 10)
    const kfs = item()?.ks.k as Keyframe<BezierPath[]>[]
    expect(kfs.map((k) => k.t)).toEqual([0, 20])
    expect(kfs[0].s?.[0].v[0]).toEqual([0, -20])
    expect(kfs[1].s?.[0].v[0]).toEqual([0, -15])
    expect(history()).toEqual(['Animate property', 'Move path points'])
    // Removing the only other key leaves a static path.
    togglePathKeys(at20, 'key')
    expect(pathKeyStatus(current(), targets())).toBe('key')
  })

  it('adds a point on a segment and deletes points (a path keeps two)', () => {
    const [t] = targets()
    expect(addPoint(t, 0, 0.5)).toBe(1)
    expect(staticPath().v).toHaveLength(5)
    const after = targets()
    expect(deletePoints(after, [vertexKey(0, 1), vertexKey(0, 2)])).toBe(2)
    expect(staticPath().v).toHaveLength(3)
    expect(deletePoints(targets(), [vertexKey(0, 0), vertexKey(0, 1)])).toBe(0)
    expect(staticPath().v).toHaveLength(3)
  })

  it('ends the mode when its paths are gone', () => {
    const off = installPathEditGuards()
    selectNodes([['layers', 0]])
    enterPathEdit()
    updateDoc('Remove shapes', (d) => {
      ;(d.layers[0] as unknown as { shapes: unknown[] }).shapes = []
    })
    expect(usePathEdit.getState().session).toBeNull()
    off()
  })
})
