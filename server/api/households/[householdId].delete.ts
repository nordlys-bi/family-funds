import { defineEventHandler } from 'h3'
import { prisma } from '../../utils/prisma'
import { requireHouseholdOwner } from '../../utils/household-access'
import { defineApiResponse } from '../../utils/api-response'
import { parseUuidParam } from '../../utils/validation'

/*
 * Haushalt endgueltig loeschen (#206), nur OWNER. Alles, was am Haushalt
 * haengt (Umschlaege, Buchungen, Konten, Plaene, Mitgliedschaften,
 * Einladungen), geht per `onDelete: Cascade` in derselben Anweisung mit; die
 * Verweise untereinander (NoAction/SetNull) stoeren dabei nicht, weil
 * Postgres sie erst am Ende der Anweisung prueft. Die Rueckfrage mit dem
 * Haushaltsnamen macht die Oberflaeche, DELETE nimmt keinen Body.
 */
export default defineEventHandler(async (event) => {
  const householdId = parseUuidParam(event, 'householdId')

  await requireHouseholdOwner(event, householdId)

  await prisma.household.delete({ where: { id: householdId } })

  return defineApiResponse({ id: householdId })
})
