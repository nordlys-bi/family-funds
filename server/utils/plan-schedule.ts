/**
 * Faelligkeiten der Plaene je Monat (issue #201, Seite "Planung").
 *
 * Grundlage ist dieselbe Faelligkeit wie bei der Zuteilung (`planDueDate`,
 * ADR-0005): Monatsbasierte Plaene behalten ihren Tag, im kuerzeren Monat gilt
 * der Monatsletzte; ein einmaliger Plan ist an seinem `startDate` faellig. So
 * stimmt "diesen Monat faellig" mit dem ueberein, was der Umschlag zugeteilt
 * bekommt.
 *
 * Bezahlt wird gezaehlt, nicht zugeordnet: Jede Buchung mit dem Plan-FK im
 * Monat deckt die naechste offene Faelligkeit, in Datumsreihenfolge. Eine
 * Miete, die am 3. statt am 1. abgeht, ist damit bezahlt; ein Wochenplan mit
 * zwei Buchungen ist "2 von 4". Mehr Buchungen als Faelligkeiten zaehlen nicht
 * doppelt.
 */
import type { Frequency } from '@prisma/client'
import { planDueDate } from './envelope-allocations'
import { dayKey } from './period'

export type SchedulePlan = {
  frequency: Frequency
  startDate: Date
  endDate: Date | null
}

/** none = im Monat nicht faellig; overdue = eine offene Faelligkeit liegt vor heute. */
export type PlanMonthStatus = 'none' | 'open' | 'overdue' | 'paid'

export type PlanMonth = {
  /** Faelligkeiten im Monat, aufsteigend (12:00 lokal). */
  dueDates: Date[]
  /** Gedeckte Faelligkeiten, hoechstens `dueDates.length`. */
  paid: number
  /** Erste offene Faelligkeit, null wenn alles bezahlt oder nichts faellig. */
  nextOpenDate: Date | null
  status: PlanMonthStatus
}

/** Schutz gegen kaputte Daten (Startdatum weit in der Vergangenheit, Wochenplan). */
const MAX_OCCURRENCES = 5000

/** Faelligkeiten in `[from, to)`, begrenzt auf `startDate` bis einschliesslich `endDate`. */
export function listPlanDueDates(plan: SchedulePlan, from: Date, to: Date): Date[] {
  const fromKey = dayKey(from)
  const toKey = dayKey(to)
  const endKey = plan.endDate ? dayKey(plan.endDate) : Number.POSITIVE_INFINITY

  if (plan.frequency === 'ONCE') {
    const due = dayKey(plan.startDate)
    return due >= fromKey && due < toKey ? [new Date(due)] : []
  }

  const dates: Date[] = []
  for (let index = 0; index < MAX_OCCURRENCES; index++) {
    const due = planDueDate(plan, index)
    const key = due.getTime()
    if (key >= toKey || key > endKey) break
    if (key >= fromKey) dates.push(due)
  }
  return dates
}

/** Naechste Faelligkeit ab heute (einschliesslich), null wenn der Plan ausgelaufen ist. */
export function nextPlanDueDate(plan: SchedulePlan, today: Date): Date | null {
  const todayKey = dayKey(today)
  const endKey = plan.endDate ? dayKey(plan.endDate) : Number.POSITIVE_INFINITY

  if (plan.frequency === 'ONCE') {
    const due = dayKey(plan.startDate)
    return due >= todayKey ? new Date(due) : null
  }

  for (let index = 0; index < MAX_OCCURRENCES; index++) {
    const due = planDueDate(plan, index)
    const key = due.getTime()
    if (key > endKey) return null
    if (key >= todayKey) return due
  }
  return null
}

/**
 * Stand eines Plans im Monat `[monthStart, monthEnd)`. `bookedDates` sind die
 * Daten der nicht geloeschten Buchungen mit diesem Plan-FK im selben Monat.
 */
export function summarizePlanMonth(
  plan: SchedulePlan,
  bookedDates: Date[],
  monthStart: Date,
  monthEnd: Date,
  today: Date,
): PlanMonth {
  const dueDates = listPlanDueDates(plan, monthStart, monthEnd)
  const paid = Math.min(bookedDates.length, dueDates.length)
  const nextOpenDate = dueDates[paid] ?? null

  let status: PlanMonthStatus = 'none'
  if (dueDates.length > 0) {
    if (!nextOpenDate) status = 'paid'
    else status = nextOpenDate.getTime() < dayKey(today) ? 'overdue' : 'open'
  }

  return { dueDates, paid, nextOpenDate, status }
}
