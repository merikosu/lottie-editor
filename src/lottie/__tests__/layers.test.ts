/** Layer helpers: the next free `ind` of a composition. */
import { describe, expect, it } from 'vitest'
import { nextLayerInd } from '../layers'
import type { Layer } from '../types'

const layer = (extra: Partial<Layer>) =>
  ({ ty: 3, ip: 0, op: 60, st: 0, ks: {}, ...extra }) as Layer

describe('nextLayerInd', () => {
  it('is one above the highest ind', () => {
    expect(nextLayerInd([])).toBe(1)
    expect(nextLayerInd([layer({ ind: 1 }), layer({ ind: 5 }), layer({ ind: 2 })])).toBe(6)
  })

  it('never takes an ind a dangling parent or matte reference points to', () => {
    // Layer 3 was deleted: its child must not start following the next new layer.
    expect(nextLayerInd([layer({ ind: 1 }), layer({ ind: 2, parent: 3 })])).toBe(4)
    expect(nextLayerInd([layer({ ind: 1 }), layer({ ind: 2, tp: 7 })])).toBe(8)
  })

  it('stays a whole number and ignores layers without a numeric ind', () => {
    expect(nextLayerInd([layer({ ind: 2.5 })])).toBe(3)
    expect(nextLayerInd([layer({}), layer({ ind: Number.NaN })])).toBe(1)
  })
})
