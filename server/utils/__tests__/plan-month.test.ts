import { describe, expect, it, vi } from 'vitest'

vi.mock('../prisma', () => ({ prisma: {} }))

const { loadPlanMonth } = await import('../plan-month')

function day(year: number, month: number, date: number) {
  return new Date(year, month - 1, date, 12, 0, 0, 0)
}

function plan(overrides: Record<string, unknown> = {}) {
  return { id: 'miete', name: 'Miete', amount: 95000, frequency: 'MONTHLY', startDate: day(2026, 1, 1), endDate: null, envelopeId: 'wohnen', accountId: 'giro', envelope: { name: 'Wohnen' }, ...overrides }
}

function makeDb({ fixed = [plan()], income = [] as unknown[], expenses = [] as unknown[], incomes = [] as unknown[], accounts = 1 } = {}) {
  return {
    fixedCostPlan: { findMany: vi.fn().mockResolvedValue(fixed) },
    incomePlan: { findMany: vi.fn().mockResolvedValue(income) },
    expenseTransaction: { findMany: vi.fn().mockResolvedValue(expenses) },
    incomeTransaction: { findMany: vi.fn().mockResolvedValue(incomes) },
    account: { count: vi.fn().mockResolvedValue(accounts) },
  }
}

describe('loadPlanMonth', () => {
  it('returns both kinds with their state in the month', async () => {
    const db = makeDb({
      income: [plan({ id: 'gehalt', name: 'Gehalt', startDate: day(2026, 1, 28), envelopeId: null, envelope: null, accountId: null })],
      expenses: [{ date: day(2026, 12, 2), fixedCostPlanId: 'miete' }],
    })
    const result = await loadPlanMonth('h1', day(2026, 12, 20), day(2026, 12, 15), db as never)

    expect(result.month).toBe('2026-12')
    expect(result.hasAccounts).toBe(true)
    expect(result.plans).toEqual([
      expect.objectContaining({ kind: 'fixedCost', id: 'miete', envelopeName: 'Wohnen', accountId: 'giro', status: 'paid', paid: 1, nextDueDate: day(2027, 1, 1) }),
      expect.objectContaining({ kind: 'income', id: 'gehalt', envelopeName: null, status: 'open', nextOpenDate: day(2026, 12, 28) }),
    ])
    expect(result.plans[0]).not.toHaveProperty('envelope')
  })

  it('only counts non-deleted bookings of the month', async () => {
    const db = makeDb({ accounts: 0 })
    await loadPlanMonth('h1', day(2026, 2, 10), day(2026, 12, 15), db as never)
    expect(db.expenseTransaction.findMany.mock.calls[0]![0].where).toMatchObject({
      householdId: 'h1',
      deletedAt: null,
      date: { gte: day(2026, 2, 1), lt: day(2026, 3, 1) },
    })
  })
})
