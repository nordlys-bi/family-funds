import { describe, expect, it } from 'vitest'
import { perPeriodLabel, suggestSavingsRate } from '../savings-rate'

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12)
const base = {
  targetCents: 120000,
  balanceCents: 0,
  targetDate: day(2027, 12, 31),
  today: day(2026, 12, 15),
  frequency: 'MONTHLY' as const,
  includeCurrentPeriod: true,
}

describe('suggestSavingsRate', () => {
  it('spreads the missing amount over the period starts up to the target date', () => {
    // Dez. 2026 bis Dez. 2027 = 13 Monatsanfaenge, 1.200 € / 13 = 92,31 € → 93 €
    expect(suggestSavingsRate(base)).toBe(9300)
  })

  it('skips the running period when editing', () => {
    // Jan. bis Dez. 2027 = 12 Monate, glatt 100 €
    expect(suggestSavingsRate({ ...base, includeCurrentPeriod: false })).toBe(10000)
  })

  it('subtracts what is already saved, but not a negative balance', () => {
    expect(suggestSavingsRate({ ...base, includeCurrentPeriod: false, balanceCents: 60000 })).toBe(5000)
    expect(suggestSavingsRate({ ...base, includeCurrentPeriod: false, balanceCents: -5000 })).toBe(10000)
  })

  it('counts the period that starts on the target date', () => {
    expect(suggestSavingsRate({ ...base, targetDate: day(2027, 1, 1), includeCurrentPeriod: false })).toBe(120000)
  })

  it('works for other rhythms', () => {
    // Quartalsanfaenge 1.1., 1.4., 1.7., 1.10.2027
    expect(suggestSavingsRate({ ...base, frequency: 'QUARTERLY', includeCurrentPeriod: false })).toBe(30000)
  })

  it('suggests nothing without date, when reached, or when no period is left', () => {
    expect(suggestSavingsRate({ ...base, targetDate: null })).toBeNull()
    expect(suggestSavingsRate({ ...base, balanceCents: 120000 })).toBeNull()
    expect(suggestSavingsRate({ ...base, targetDate: day(2026, 12, 20), includeCurrentPeriod: false })).toBeNull()
    expect(suggestSavingsRate({ ...base, frequency: 'ONCE' })).toBeNull()
  })
})

describe('perPeriodLabel', () => {
  it('names the period', () => {
    expect(perPeriodLabel('MONTHLY')).toBe('Monat')
    expect(perPeriodLabel('WEEKLY')).toBe('Woche')
  })
})
