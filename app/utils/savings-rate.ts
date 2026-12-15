/**
 * Raten-Vorschlag fuer ein Sparziel mit Zieldatum (#205): Was noch fehlt,
 * verteilt auf die Zuteilungen bis zum Zieldatum, aufgerundet auf volle Euro.
 *
 * Gezaehlt werden die Periodenanfaenge bis einschliesslich Zieldatum, denn
 * Zuteilungen werden am Periodenanfang gebucht (ADR-0005). Beim Anlegen zaehlt
 * die laufende Periode mit (sie wird beim Anlegen gebucht); beim Bearbeiten
 * nicht, weil ein neuer Betrag erst ab der naechsten Periode gilt.
 */
import type { Frequency } from '~/types/planning'
import { getNextPeriodStartDate, getPeriodStartDate } from './planning-format'

export type SavingsRateInput = {
  targetCents: number
  balanceCents: number
  targetDate: Date | null
  today: Date
  frequency: Frequency
  includeCurrentPeriod: boolean
}

/** Vorschlag in Cent je Periode, oder null, wenn es nichts vorzuschlagen gibt. */
export function suggestSavingsRate(input: SavingsRateInput): number | null {
  const { targetCents, balanceCents, targetDate, today, frequency, includeCurrentPeriod } = input
  if (!targetDate || frequency === 'ONCE') return null
  const missing = targetCents - Math.max(0, balanceCents)
  if (missing <= 0) return null

  const end = new Date(targetDate)
  end.setHours(12, 0, 0, 0)
  let start = includeCurrentPeriod ? getPeriodStartDate(today, frequency) : getNextPeriodStartDate(today, frequency)
  let periods = 0
  while (start.getTime() <= end.getTime()) {
    periods += 1
    start = getNextPeriodStartDate(start, frequency)
  }
  if (periods === 0) return null
  return Math.ceil(missing / periods / 100) * 100
}

const PER_PERIOD: Record<Exclude<Frequency, 'ONCE'>, string> = {
  WEEKLY: 'Woche',
  MONTHLY: 'Monat',
  QUARTERLY: 'Quartal',
  YEARLY: 'Jahr',
}

/** "Monat", "Woche" … fuer "85 €/Monat". */
export function perPeriodLabel(frequency: Frequency): string {
  return frequency === 'ONCE' ? 'Periode' : PER_PERIOD[frequency]
}
