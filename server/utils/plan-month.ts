/**
 * Daten der Seite "Planung" (issue #201): alle Plaene eines Haushalts mit ihrem
 * Stand in einem Monat. Die Regeln dafuer liegen in `plan-schedule.ts`.
 */
import type { Frequency, PrismaClient } from '@prisma/client'
import { prisma } from './prisma'
import { nextPlanDueDate, summarizePlanMonth, type PlanMonthStatus } from './plan-schedule'

type PlanMonthDb = Pick<PrismaClient, 'fixedCostPlan' | 'incomePlan' | 'expenseTransaction' | 'incomeTransaction' | 'account'>

export type PlanKind = 'fixedCost' | 'income'

export type PlanMonthItem = {
  kind: PlanKind
  id: string
  name: string
  amount: number
  frequency: Frequency
  startDate: Date
  endDate: Date | null
  envelopeId: string | null
  envelopeName: string | null
  accountId: string | null
  /** Naechste Faelligkeit ab heute, unabhaengig vom angezeigten Monat. */
  nextDueDate: Date | null
  /** Stand im angezeigten Monat. */
  dueDates: Date[]
  paid: number
  nextOpenDate: Date | null
  status: PlanMonthStatus
}

export type PlanMonthResponse = {
  /** 'YYYY-MM' des angezeigten Monats. */
  month: string
  /** Ohne Konten braucht eine Buchung keins; dann geht Abhaken immer sofort. */
  hasAccounts: boolean
  plans: PlanMonthItem[]
}

const planSelect = {
  id: true,
  name: true,
  amount: true,
  frequency: true,
  startDate: true,
  endDate: true,
  envelopeId: true,
  accountId: true,
  envelope: { select: { name: true } },
} as const

/** `month` ist irgendein Tag im gewuenschten Monat. */
export async function loadPlanMonth(householdId: string, month: Date, today: Date, db: PlanMonthDb = prisma): Promise<PlanMonthResponse> {
  const monthStart = new Date(month.getFullYear(), month.getMonth(), 1, 12)
  const monthEnd = new Date(month.getFullYear(), month.getMonth() + 1, 1, 12)
  // Wie `getMonthWindow`: Buchungen liegen auf 12:00, `lt` auf den 1. des Folgemonats.
  const booked = { householdId, deletedAt: null, date: { gte: monthStart, lt: monthEnd } }

  const [fixedCostPlans, incomePlans, expenses, incomes, accountCount] = await Promise.all([
    db.fixedCostPlan.findMany({ where: { householdId }, select: planSelect, orderBy: { name: 'asc' } }),
    db.incomePlan.findMany({ where: { householdId }, select: planSelect, orderBy: { name: 'asc' } }),
    db.expenseTransaction.findMany({ where: { ...booked, fixedCostPlanId: { not: null } }, select: { date: true, fixedCostPlanId: true }, orderBy: { date: 'asc' } }),
    db.incomeTransaction.findMany({ where: { ...booked, incomePlanId: { not: null } }, select: { date: true, incomePlanId: true }, orderBy: { date: 'asc' } }),
    db.account.count({ where: { householdId } }),
  ])

  const datesByPlan = new Map<string, Date[]>()
  const addDate = (planId: string | null, date: Date) => {
    if (!planId) return
    const list = datesByPlan.get(planId) ?? []
    list.push(date)
    datesByPlan.set(planId, list)
  }
  for (const tx of expenses) addDate(tx.fixedCostPlanId, tx.date)
  for (const tx of incomes) addDate(tx.incomePlanId, tx.date)

  const toItem = (kind: PlanKind) => (plan: (typeof fixedCostPlans)[number]): PlanMonthItem => {
    const { envelope, ...fields } = plan
    return {
      kind,
      ...fields,
      envelopeName: envelope?.name ?? null,
      nextDueDate: nextPlanDueDate(plan, today),
      ...summarizePlanMonth(plan, datesByPlan.get(plan.id) ?? [], monthStart, monthEnd, today),
    }
  }

  return {
    month: `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, '0')}`,
    hasAccounts: accountCount > 0,
    plans: [...fixedCostPlans.map(toItem('fixedCost')), ...incomePlans.map(toItem('income'))],
  }
}
