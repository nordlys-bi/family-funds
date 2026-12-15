import { describe, expect, it } from 'vitest'
import { allPlans, envelopePlanHint, envelopePlans, frequencyUnit, markDate, monthPlans, openAmount, partialText, type PlanMonthItem } from '../plan-month'

function plan(overrides: Partial<PlanMonthItem> = {}): PlanMonthItem {
  return {
    kind: 'fixedCost', id: 'p', name: 'Miete', amount: 100000, frequency: 'MONTHLY',
    startDate: '2026-01-01T11:00:00.000Z', endDate: null, envelopeId: null, envelopeName: null, accountId: null,
    nextDueDate: '2027-01-01T11:00:00.000Z', dueDates: ['2026-12-01T11:00:00.000Z'], paid: 0,
    nextOpenDate: '2026-12-01T11:00:00.000Z', status: 'open',
    ...overrides,
  }
}

describe('monthPlans', () => {
  it('shows only due plans of a kind: overdue first, then open by date, paid last', () => {
    const list = monthPlans([
      plan({ id: 'paid', status: 'paid', nextOpenDate: null }),
      plan({ id: 'late', nextOpenDate: '2026-12-20T11:00:00.000Z' }),
      plan({ id: 'over', status: 'overdue' }),
      plan({ id: 'early', nextOpenDate: '2026-12-05T11:00:00.000Z' }),
      plan({ id: 'none', status: 'none' }),
      plan({ id: 'income', kind: 'income' }),
    ], 'fixedCost')
    expect(list.map((item) => item.id)).toEqual(['over', 'early', 'late', 'paid'])
  })
})

describe('allPlans', () => {
  it('sorts by next due date and puts plans that ran out last', () => {
    const list = allPlans([
      plan({ id: 'ended', nextDueDate: null }),
      plan({ id: 'july', nextDueDate: '2027-07-01T11:00:00.000Z' }),
      plan({ id: 'jan', nextDueDate: '2027-01-01T11:00:00.000Z' }),
    ], 'fixedCost')
    expect(list.map((item) => item.id)).toEqual(['jan', 'july', 'ended'])
  })
})

describe('openAmount', () => {
  it('sums the unpaid due dates', () => {
    expect(openAmount([
      plan({ amount: 1000, dueDates: ['a', 'b', 'c', 'd'], paid: 1 }),
      plan({ amount: 500, paid: 1, status: 'paid' }),
    ])).toBe(3000)
  })
})

describe('texts', () => {
  it('names the unit of a frequency', () => {
    expect(frequencyUnit('MONTHLY')).toBe('Monat')
    expect(frequencyUnit('ONCE')).toBeNull()
  })

  it('shows partial payments only with several due dates', () => {
    expect(partialText({ dueDates: ['a', 'b', 'c', 'd'], paid: 2 })).toBe('2 von 4')
    expect(partialText({ dueDates: ['a'], paid: 0 })).toBeNull()
  })
})

describe('markDate', () => {
  const today = new Date(2026, 11, 15, 12)

  it('books on the due date when it has passed', () => {
    expect(markDate(new Date(2026, 11, 1, 12).toISOString(), today)).toEqual(new Date(2026, 11, 1, 12))
  })

  it('books today when the due date is still ahead this month', () => {
    expect(markDate(new Date(2026, 11, 28, 12).toISOString(), today)).toBe(today)
  })

  it('keeps a due date in another month', () => {
    expect(markDate(new Date(2027, 0, 5, 12).toISOString(), today)).toEqual(new Date(2027, 0, 5, 12))
  })
})

describe('envelopePlans', () => {
  it('lists due plans first, then the rest by next due date, fixed costs before income', () => {
    const list = envelopePlans([
      plan({ id: 'later', envelopeId: 'e', status: 'none', nextDueDate: '2027-03-01T11:00:00.000Z' }),
      plan({ id: 'soon', envelopeId: 'e', status: 'none', nextDueDate: '2027-01-15T11:00:00.000Z' }),
      plan({ id: 'paid', envelopeId: 'e', status: 'paid', nextOpenDate: null }),
      plan({ id: 'over', envelopeId: 'e', status: 'overdue' }),
      plan({ id: 'salary', envelopeId: 'e', kind: 'income' }),
      plan({ id: 'other', envelopeId: 'x' }),
    ], 'e')
    expect(list.map((item) => item.id)).toEqual(['over', 'paid', 'soon', 'later', 'salary'])
  })
})

describe('envelopePlanHint', () => {
  it('counts running plans and open ones', () => {
    const plans = [
      plan({ id: 'a', envelopeId: 'e', status: 'overdue' }),
      plan({ id: 'b', envelopeId: 'e', status: 'paid' }),
      plan({ id: 'c', envelopeId: 'e', status: 'none' }),
      plan({ id: 'ended', envelopeId: 'e', status: 'none', nextDueDate: null }),
      plan({ id: 'x', envelopeId: 'x' }),
    ]
    expect(envelopePlanHint(plans, 'e')).toBe('3 Pläne · 1 offen')
    expect(envelopePlanHint([plan({ envelopeId: 'e', status: 'paid' })], 'e')).toBe('1 Plan')
    expect(envelopePlanHint(plans, 'none')).toBeNull()
  })
})
