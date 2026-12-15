/*
 * Tests fuer `DELETE /api/households/:householdId` (#206): nur OWNER, loescht
 * den Haushalt (der Rest geht per Cascade mit).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createError, type H3Event } from 'h3'

const prismaMocks = vi.hoisted(() => ({ household: { delete: vi.fn() } }))
const authMocks = vi.hoisted(() => ({ requireHouseholdOwner: vi.fn() }))

vi.mock('../../../utils/prisma', () => ({ prisma: prismaMocks }))
vi.mock('../../../utils/household-access', () => authMocks)

import deleteHousehold from '../[householdId].delete'

const HH_ID = '9bff8d9f-7d2e-4f1a-b3c8-1234567890ab'

function makeEvent(householdId = HH_ID): H3Event {
  return {
    context: { params: { householdId } },
    method: 'DELETE',
    node: { req: { url: '', headers: {}, method: 'DELETE' }, res: {} },
  } as unknown as H3Event
}

describe('DELETE /api/households/:householdId', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMocks.household.delete.mockResolvedValue({ id: HH_ID })
  })

  it('deletes the household for its owner', async () => {
    const result = await deleteHousehold(makeEvent())
    expect(authMocks.requireHouseholdOwner).toHaveBeenCalledWith(expect.anything(), HH_ID)
    expect(prismaMocks.household.delete).toHaveBeenCalledWith({ where: { id: HH_ID } })
    expect(result).toMatchObject({ data: { id: HH_ID } })
  })

  it('refuses non-owners and deletes nothing', async () => {
    authMocks.requireHouseholdOwner.mockRejectedValueOnce(createError({ statusCode: 403 }))
    await expect(deleteHousehold(makeEvent())).rejects.toMatchObject({ statusCode: 403 })
    expect(prismaMocks.household.delete).not.toHaveBeenCalled()
  })

  it('rejects an id that is not a UUID', async () => {
    await expect(deleteHousehold(makeEvent('nope'))).rejects.toMatchObject({ statusCode: 400 })
    expect(prismaMocks.household.delete).not.toHaveBeenCalled()
  })
})
