/** Text typed into number fields: arithmetic, decimal commas, and the units fields display. */
import { describe, expect, it } from 'vitest'
import { evaluateExpression } from '../math-expression'

describe('evaluateExpression', () => {
  it('evaluates arithmetic', () => {
    expect(evaluateExpression('100+20')).toBe(120)
    expect(evaluateExpression('50 * 2')).toBe(100)
    expect(evaluateExpression('(1+2)/3')).toBe(1)
    expect(evaluateExpression('-5')).toBe(-5)
    expect(evaluateExpression('7 % 4')).toBe(3)
  })

  it('reads decimal commas and grouped digits (Russian input)', () => {
    expect(evaluateExpression('12,5')).toBe(12.5)
    expect(evaluateExpression('1 000')).toBe(1000)
  })

  it('accepts the unit a field shows after the value', () => {
    expect(evaluateExpression('50%')).toBe(50)
    expect(evaluateExpression('45°')).toBe(45)
    expect(evaluateExpression('10px')).toBe(10)
    expect(evaluateExpression('10 PX')).toBe(10)
    expect(evaluateExpression('20+30%')).toBe(50)
  })

  it('accepts the typographic minus, × and ÷', () => {
    expect(evaluateExpression('−20')).toBe(-20)
    expect(evaluateExpression('3×4')).toBe(12)
    expect(evaluateExpression('8÷2')).toBe(4)
  })

  it('rejects anything else', () => {
    expect(evaluateExpression('')).toBeNull()
    expect(evaluateExpression('%')).toBeNull()
    expect(evaluateExpression('abc')).toBeNull()
    expect(evaluateExpression('5+')).toBeNull()
    expect(evaluateExpression('(5')).toBeNull()
  })
})
