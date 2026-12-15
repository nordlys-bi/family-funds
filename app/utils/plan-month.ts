/*
 * Reine Helfer fuer die Seite "Planung" (issue #201). Die Faelligkeiten und
 * der Status kommen fertig vom Server (`server/utils/plan-schedule.ts`); hier
 * geht es nur um Reihenfolge, Summen, Texte und das Datum beim Abhaken.
 */
import type { Frequency } from '~/types/planning'

export type PlanKind = 'fixedCost' | 'income'
export type PlanMonthStatus = 'none' | 'open' | 'overdue' | 'paid'

export type PlanMonthItem = {
  kind: PlanKind
  id: string
  name: string
  amount: number
  frequency: Frequency
  startDate: string
  endDate: string | null
  envelopeId: string | null
  envelopeName: string | null
  accountId: string | null
  nextDueDate: string | null
  dueDates: string[]
  paid: number
  nextOpenDate: string | null
  status: PlanMonthStatus
}

const STATUS_ORDER: Record<PlanMonthStatus, number> = { overdue: 0, open: 1, paid: 2, none: 3 }

/**
 * Monatsansicht: nur, was im Monat faellig ist. Ueberfaellig zuerst, dann
 * offen nach Faelligkeit, bezahlt ans Ende (beim Abhaken rutscht die Zeile weg).
 */
export function monthPlans(plans: PlanMonthItem[], kind: PlanKind): PlanMonthItem[] {
  return plans
    .filter((plan) => plan.kind === kind && plan.status !== 'none')
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
      || (a.nextOpenDate ?? a.dueDates[0] ?? '').localeCompare(b.nextOpenDate ?? b.dueDates[0] ?? '')
      || a.name.localeCompare(b.name, 'de'))
}

/** "Alle Pläne": laufende nach naechster Faelligkeit, ausgelaufene am Ende. */
export function allPlans(plans: PlanMonthItem[], kind: PlanKind): PlanMonthItem[] {
  return plans
    .filter((plan) => plan.kind === kind)
    .sort((a, b) => {
      if (!a.nextDueDate || !b.nextDueDate) return a.nextDueDate ? -1 : b.nextDueDate ? 1 : a.name.localeCompare(b.name, 'de')
      return a.nextDueDate.localeCompare(b.nextDueDate) || a.name.localeCompare(b.name, 'de')
    })
}

/** Summe der noch offenen Faelligkeiten im Monat, in Cent. */
export function openAmount(plans: PlanMonthItem[]): number {
  return plans.reduce((sum, plan) => sum + plan.amount * Math.max(0, plan.dueDates.length - plan.paid), 0)
}

/** Einheit fuer "1.200,00 € / Monat"; null bei einmaligen Plaenen. */
export function frequencyUnit(frequency: Frequency): string | null {
  switch (frequency) {
    case 'WEEKLY': return 'Woche'
    case 'MONTHLY': return 'Monat'
    case 'QUARTERLY': return 'Quartal'
    case 'YEARLY': return 'Jahr'
    case 'ONCE': return null
  }
}

/** Teilzahlung als Klartext, nur wenn es im Monat mehr als eine Faelligkeit gibt. */
export function partialText(plan: Pick<PlanMonthItem, 'dueDates' | 'paid'>): string | null {
  return plan.dueDates.length > 1 ? `${plan.paid} von ${plan.dueDates.length}` : null
}

/**
 * Buchungsdatum beim Abhaken: die offene Faelligkeit. Liegt sie noch in der
 * Zukunft desselben Monats, gilt heute, denn bezahlt wird gerade jetzt.
 */
export function markDate(nextOpenDate: string | null, today: Date = new Date()): Date {
  if (!nextOpenDate) return today
  const due = new Date(nextOpenDate)
  const sameMonth = due.getFullYear() === today.getFullYear() && due.getMonth() === today.getMonth()
  return due > today && sameMonth ? today : due
}

/**
 * Wert fuer "Zu verteilen" im Umschlag-Feld des Plan-Formulars. `null` heisst
 * dort "noch nicht gewaehlt"; der Server bekommt fuer beides `null`.
 */
export const UNASSIGNED_ENVELOPE = 'unassigned'

/**
 * Plaene eines Umschlags (Detailseite, #202): erst was im Monat faellig ist
 * (wie in der Monatsansicht), danach die uebrigen nach naechster Faelligkeit.
 * Fixkosten vor Einnahmen.
 */
export function envelopePlans(plans: PlanMonthItem[], envelopeId: string): PlanMonthItem[] {
  const own = plans.filter((plan) => plan.envelopeId === envelopeId)
  return (['fixedCost', 'income'] as const).flatMap((kind) => [
    ...monthPlans(own, kind),
    ...allPlans(own.filter((plan) => plan.status === 'none'), kind),
  ])
}

/**
 * Kurzer Hinweis in der Umschlagliste (#202), z. B. "3 Pläne · 1 offen".
 * Zaehlt nur laufende Plaene; null, wenn der Umschlag keine hat.
 */
export function envelopePlanHint(plans: PlanMonthItem[], envelopeId: string): string | null {
  const running = plans.filter((plan) => plan.envelopeId === envelopeId && plan.nextDueDate !== null)
  if (running.length === 0) return null
  const open = running.filter((plan) => plan.status === 'open' || plan.status === 'overdue').length
  const label = `${running.length} ${running.length === 1 ? 'Plan' : 'Pläne'}`
  return open > 0 ? `${label} · ${open} offen` : label
}
