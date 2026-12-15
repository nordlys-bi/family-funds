/**
 * Umschlag-Auswahl beim Buchen (ADR-0005): Ein Umschlag nimmt Buchungen nur
 * in `[balanceSince, closedAt)` an. Die Auswahl wird deshalb nach
 * Buchungsdatum gefiltert — der Server prueft dasselbe, hier geht es nur
 * darum, gar nicht erst eine Option anzubieten, die mit 400 endet.
 */
export type EnvelopeGroup = 'RUNNING' | 'FIXED' | 'RESERVE' | 'SAVINGS' | 'PERSONAL'

export type AllocationSource = 'NONE' | 'FIXED' | 'PLANS'

/**
 * Die Gruppen in Anzeigereihenfolge, mit der Vorgabe beim Anlegen. Nur eine
 * Vorgabe — jede Gruppe darf jede Zuteilung haben (ADR-0005, "Gruppen").
 */
export const ENVELOPE_GROUPS: Array<{ value: EnvelopeGroup; label: string; hint: string; defaultAllocation: AllocationSource }> = [
  { value: 'RUNNING', label: 'Laufende Ausgaben', hint: 'Regelmäßig gefüllt, zum Ausgeben: Lebensmittel, Tanken, Kinder.', defaultAllocation: 'FIXED' },
  { value: 'FIXED', label: 'Fixkosten', hint: 'Reserviert für Verträge und Rechnungen: Wohnen, Abos, Versicherungen.', defaultAllocation: 'PLANS' },
  { value: 'RESERVE', label: 'Rücklagen', hint: 'Ein Polster für Ausgaben, die sicher kommen: Autoreparatur, Kleidung, Weihnachten.', defaultAllocation: 'FIXED' },
  { value: 'SAVINGS', label: 'Sparziele', hint: 'Sparen auf einen Zielbetrag: Urlaub, Notgroschen.', defaultAllocation: 'NONE' },
  { value: 'PERSONAL', label: 'Persönlich', hint: 'Wächst nur durch Gutschriften und Umbuchungen, zum Beispiel je Elternteil.', defaultAllocation: 'NONE' },
]

export function isEnvelopeGroup(value: unknown): value is EnvelopeGroup {
  return ENVELOPE_GROUPS.some((group) => group.value === value)
}

export type EnvelopeOption = {
  id: string
  name: string
  group: EnvelopeGroup
  balanceSince: string | Date
  closedAt?: string | Date | null
}

const GROUP_ORDER = ENVELOPE_GROUPS.map((group) => group.value)

export function dayKey(value: string | Date) {
  // Reines 'YYYY-MM-DD' (Formular-Format) als LOKALEN Tag lesen — `new Date`
  // interpretiert es sonst als UTC-Mitternacht und westlich von UTC als Vortag.
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00`)
    : new Date(value)
  date.setHours(12, 0, 0, 0)
  return date.getTime()
}

/** Nimmt der Umschlag am Tag `date` Buchungen an? Tagesgenau, Stichtag exklusiv. */
export function isEnvelopeBookableOn(
  envelope: Pick<EnvelopeOption, 'balanceSince' | 'closedAt'>,
  date: string | Date,
): boolean {
  const key = dayKey(date)
  return key >= dayKey(envelope.balanceSince) && (!envelope.closedAt || key < dayKey(envelope.closedAt))
}

/**
 * Ist der Umschlag am Tag `date` noch offen? Tagesgenau wie der Server: Am
 * Stichtag selbst ist er schon geschlossen, auch vor 12:00.
 */
export function isEnvelopeOpenOn(envelope: Pick<EnvelopeOption, 'closedAt'>, date: string | Date = new Date()): boolean {
  return !envelope.closedAt || dayKey(date) < dayKey(envelope.closedAt)
}

/** Liegt `date` vor dem Start von "Zu verteilen" (`ledgerSince`)? */
export function isBeforeLedger(date: string | Date, ledgerSince: string | Date): boolean {
  return dayKey(date) < dayKey(ledgerSince)
}

/** Die am Buchungsdatum buchbaren Umschlaege; ohne Datum alle offenen. */
export function envelopesBookableOn<T extends EnvelopeOption>(envelopes: T[], date: string | Date | null | undefined): T[] {
  if (!date) return envelopes.filter((envelope) => !envelope.closedAt)
  return envelopes.filter((envelope) => isEnvelopeBookableOn(envelope, date))
}

/** Reihenfolge fuer Dropdowns: nach Gruppe, darin nach Name. */
export function sortEnvelopes<T extends EnvelopeOption>(envelopes: T[]): T[] {
  return [...envelopes].sort((left, right) =>
    GROUP_ORDER.indexOf(left.group) - GROUP_ORDER.indexOf(right.group) || left.name.localeCompare(right.name, 'de'),
  )
}

/**
 * Wert fuer "Zu verteilen" in Umschlag-Feldern (Plan-Formular, Erfassen-Dialog,
 * #201/#203). `null` heisst dort "noch nicht gewaehlt"; der Server bekommt fuer
 * beides `null`. So bleibt "Zu verteilen" eine bewusste Wahl.
 */
export const UNASSIGNED_ENVELOPE = 'unassigned'
