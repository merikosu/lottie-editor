/** Precision reduction: coordinates round, colors and easing handles keep their detail. */
import { describe, expect, it } from 'vitest'
import { roundNumbers } from '../precision'

describe('roundNumbers', () => {
  it('rounds coordinates and keeps small values (colors) at 3 decimals', () => {
    expect(roundNumbers({ p: [12.3456, 7.891], c: [0.12345, 0.5, 1] }, { decimals: 1 })).toEqual({
      p: [12.3, 7.9],
      c: [0.123, 0.5, 1],
    })
  })

  it('keeps overshooting easing handles fine (back / elastic curves)', () => {
    const key = { t: 0, s: [0], o: { x: [0.34], y: [1.56] }, i: { x: [0.64], y: [-0.567] } }
    expect(roundNumbers(key, { decimals: 1 })).toEqual({
      t: 0,
      s: [0],
      o: { x: [0.34], y: [1.56] },
      i: { x: [0.64], y: [-0.567] },
    })
  })

  it('rounds path tangents, which share the i / o keys, as coordinates', () => {
    const path = { c: true, v: [[10.26, 4.44]], i: [[-3.333, 1.666]], o: [[3.333, -1.666]] }
    expect(roundNumbers(path, { decimals: 1 })).toEqual({
      c: true,
      v: [[10.3, 4.4]],
      i: [[-3.3, 1.7]],
      o: [[3.3, -1.7]],
    })
  })
})
