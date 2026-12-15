import { createError, defineEventHandler, getQuery } from 'h3'
import { requireHouseholdMembership } from '../../../utils/household-access'
import { parseUuidParam } from '../../../utils/validation'
import { loadPlanMonth } from '../../../utils/plan-month'

/**
 * GET /api/households/:householdId/plans?month=YYYY-MM (issue #201)
 *
 * Fixkosten- und Einnahmen-Plaene fuer die Seite "Planung": jeder Plan mit
 * seinem Stand im Monat (Faelligkeiten, bezahlt, offen/ueberfaellig) und der
 * naechsten Faelligkeit ab heute. Ohne `month` gilt der aktuelle Monat. Lesen
 * duerfen alle Mitglieder; Abhaken ist eine normale Buchung.
 */
export default defineEventHandler(async (event) => {
  const householdId = parseUuidParam(event, 'householdId')
  await requireHouseholdMembership(event, householdId)

  const raw = getQuery(event).month
  const today = new Date()
  let month = new Date(today.getFullYear(), today.getMonth(), 1, 12)
  if (raw !== undefined && raw !== '') {
    const match = typeof raw === 'string' ? /^(\d{4})-(\d{2})$/.exec(raw) : null
    const monthIndex = match ? Number(match[2]) - 1 : -1
    if (!match || monthIndex < 0 || monthIndex > 11) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid month: expected YYYY-MM' })
    }
    month = new Date(Number(match[1]), monthIndex, 1, 12)
  }

  return loadPlanMonth(householdId, month, today)
})
