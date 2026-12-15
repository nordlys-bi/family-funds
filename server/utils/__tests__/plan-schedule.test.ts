import { describe, expect, it } from 'vitest'
import { listPlanDueDates, nextPlanDueDate, summarizePlanMonth, type SchedulePlan } from '../plan-schedule'

/** Lokales Datum, 12:00 — wie `parseDateInput`. */
function day(year: number, month: number, date: number) {
  return new Date(year, month - 1, date, 12, 0, 0, 0)
}

const DEC = [day(2026, 12, 1), day(2027, 1, 1)] as const

function plan(overrides: Partial<SchedulePlan> = {}): SchedulePlan {
  return { frequency: 'MONTHLY', startDate: day(2026, 1, 15), endDate: null, ...overrides }
}

describe('listPlanDueDates', () => {
  it('keeps the day of a monthly plan and falls back to the last day of the month', () => {
    expect(listPlanDueDates(plan(), ...DEC)).toEqual([day(2026, 12, 15)])
    expect(listPlanDueDates(plan({ startDate: day(2026, 1, 31) }), day(2027, 2, 1), day(2027, 3, 1))).toEqual([day(2027, 2, 28)])
  })

  it('lists every week of a weekly plan', () => {
    expect(listPlanDueDates(plan({ frequency: 'WEEKLY', startDate: day(2026, 11, 30) }), ...DEC)).toEqual([
      day(2026, 12, 7), day(2026, 12, 14), day(2026, 12, 21), day(2026, 12, 28),
    ])
  })

  it('is due only in the anchor months of quarterly and yearly plans', () => {
    expect(listPlanDueDates(plan({ frequency: 'QUARTERLY', startDate: day(2026, 3, 10) }), ...DEC)).toEqual([day(2026, 12, 10)])
    expect(listPlanDueDates(plan({ frequency: 'QUARTERLY', startDate: day(2026, 2, 10) }), ...DEC)).toEqual([])
    expect(listPlanDueDates(plan({ frequency: 'YEARLY', startDate: day(2025, 7, 1) }), ...DEC)).toEqual([])
  })

  it('respects start, end and one-off plans', () => {
    expect(listPlanDueDates(plan({ startDate: day(2027, 1, 15) }), ...DEC)).toEqual([])
    expect(listPlanDueDates(plan({ endDate: day(2026, 12, 14) }), ...DEC)).toEqual([])
    expect(listPlanDueDates(plan({ endDate: day(2026, 12, 15) }), ...DEC)).toEqual([day(2026, 12, 15)])
    expect(listPlanDueDates(plan({ frequency: 'ONCE', startDate: day(2026, 12, 20) }), ...DEC)).toEqual([day(2026, 12, 20)])
    expect(listPlanDueDates(plan({ frequency: 'ONCE', startDate: day(2026, 11, 20) }), ...DEC)).toEqual([])
  })
})

describe('nextPlanDueDate', () => {
  it('returns the first due date from today on', () => {
    expect(nextPlanDueDate(plan(), day(2026, 12, 15))).toEqual(day(2026, 12, 15))
    expect(nextPlanDueDate(plan(), day(2026, 12, 16))).toEqual(day(2027, 1, 15))
    expect(nextPlanDueDate(plan({ frequency: 'YEARLY', startDate: day(2025, 7, 1) }), day(2026, 12, 16))).toEqual(day(2027, 7, 1))
  })

  it('is null once a plan has run out', () => {
    expect(nextPlanDueDate(plan({ endDate: day(2026, 12, 1) }), day(2026, 12, 16))).toBeNull()
    expect(nextPlanDueDate(plan({ frequency: 'ONCE', startDate: day(2026, 12, 1) }), day(2026, 12, 16))).toBeNull()
  })
})

describe('summarizePlanMonth', () => {
  const weekly = plan({ frequency: 'WEEKLY', startDate: day(2026, 11, 30) })

  it('is none when nothing is due', () => {
    expect(summarizePlanMonth(plan({ frequency: 'YEARLY', startDate: day(2026, 7, 1) }), [], ...DEC, day(2026, 12, 16)).status).toBe('none')
  })

  it('is open before the due date and overdue after it', () => {
    expect(summarizePlanMonth(plan(), [], ...DEC, day(2026, 12, 15))).toMatchObject({ status: 'open', paid: 0, nextOpenDate: day(2026, 12, 15) })
    expect(summarizePlanMonth(plan(), [], ...DEC, day(2026, 12, 16)).status).toBe('overdue')
  })

  it('counts a late booking as paid', () => {
    expect(summarizePlanMonth(plan(), [day(2026, 12, 18)], ...DEC, day(2026, 12, 20))).toMatchObject({ status: 'paid', paid: 1, nextOpenDate: null })
  })

  it('counts partial payments of a weekly plan and never more than is due', () => {
    expect(summarizePlanMonth(weekly, [day(2026, 12, 7), day(2026, 12, 14)], ...DEC, day(2026, 12, 16))).toMatchObject({
      status: 'open', paid: 2, nextOpenDate: day(2026, 12, 21),
    })
    expect(summarizePlanMonth(plan(), [day(2026, 12, 1), day(2026, 12, 2)], ...DEC, day(2026, 12, 16)).paid).toBe(1)
  })

  it('judges past months by their open due dates', () => {
    expect(summarizePlanMonth(plan(), [], day(2026, 11, 1), day(2026, 12, 1), day(2026, 12, 16)).status).toBe('overdue')
  })
})
