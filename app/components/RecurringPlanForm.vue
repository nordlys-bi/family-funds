<!--
  RecurringPlanForm — Sub-Form für Income- und Fixed-Cost-Pläne.

  Verwendung:
  <RecurringPlanForm
    v-model="planForm"
    id-prefix="income"
    :currency="currencyCode"
    :envelopes="envelopes"
    :accounts="accounts"
    kind="income"
    name-placeholder="z. B. Gehalt"
  />

  Felder:
  - name (string)
  - amount (number | null, EUR)
  - frequency (Frequency)
  - startDate (Date | null) — bei "Einmalig" das Fälligkeitsdatum
  - endDate (Date | null) — entfällt bei "Einmalig"
  - envelopeId (string | null) — Umschlag des Plans (ADR-0005). Buchungen aus
    dem Plan erben ihn, ein Fixkosten-Umschlag mit Zuteilung aus Plaenen teilt
    daraus zu. `null` = noch nicht gewaehlt, `UNASSIGNED_ENVELOPE` = bewusst
    "Zu verteilen" (issue #201: sonst landet ein uebersehenes Feld unbemerkt im
    freien Geld).
  - accountId (string | null) — "Bezahlt mit" / "Eingang auf" fuers Abhaken mit
    einem Klick (issue #201). Nur sichtbar, wenn der Haushalt Konten hat.
-->
<script setup lang="ts">
import { computed } from 'vue'
import type { Frequency } from '~/types/planning'
import type { EnvelopeGroup } from '~/utils/envelope-options'
import { UNASSIGNED_ENVELOPE } from '~/utils/envelope-options'

export type RecurringPlanFormData = {
  name: string
  amount: number | null
  frequency: Frequency
  startDate: Date | null
  endDate: Date | null
  envelopeId: string | null
  accountId: string | null
}

const props = defineProps<{
  modelValue: RecurringPlanFormData
  /** Prefix für input-IDs (z. B. 'income' / 'fixed'). */
  idPrefix: string
  /** ISO-Currency-Code (EUR/USD). */
  currency: string
  /** Placeholder für das Name-Feld. */
  namePlaceholder: string
  kind: 'fixedCost' | 'income'
  /** Umschlaege des Haushalts fuer die Auswahl; geschlossene nur, wenn der Plan schon daran haengt. */
  envelopes: Array<{ id: string; name: string; group: EnvelopeGroup; closedAt?: string | Date | null }>
  /** Konten des Haushalts; geschlossene nur, wenn der Plan schon daran haengt. */
  accounts: Array<{ id: string; name: string; closedAt?: string | Date | null }>
  /** Fehlermeldung am Umschlag-Feld (Pflichtfeld bei Fixkosten). */
  envelopeError?: string | null
}>()

const emit = defineEmits<{
  'update:modelValue': [value: RecurringPlanFormData]
}>()

function update<K extends keyof RecurringPlanFormData>(
  key: K,
  value: RecurringPlanFormData[K],
) {
  emit('update:modelValue', { ...props.modelValue, [key]: value })
}

const isOnce = computed(() => props.modelValue.frequency === 'ONCE')

// "Zu verteilen" steht unten: Es soll eine bewusste Wahl sein, nicht der Weg
// des geringsten Widerstands.
const envelopeOptions = computed(() => [
  ...props.envelopes
    .filter((envelope) => !envelope.closedAt || envelope.id === props.modelValue.envelopeId)
    .map((envelope) => ({ label: envelope.name, value: envelope.id, group: envelope.group })),
  { label: 'Zu verteilen', value: UNASSIGNED_ENVELOPE },
])

const accountOptions = computed(() => [
  { label: 'Kein Konto – beim Abhaken wählen', value: null as string | null },
  ...props.accounts
    .filter((account) => !account.closedAt || account.id === props.modelValue.accountId)
    .map((account) => ({ label: account.name, value: account.id as string | null })),
])

function updateFrequency(value: Frequency | null | undefined) {
  const frequency = value ?? 'MONTHLY'
  // Einmalig hat nur ein Datum; ein altes Enddatum wuerde sonst unsichtbar mitgeschickt.
  emit('update:modelValue', { ...props.modelValue, frequency, endDate: frequency === 'ONCE' ? null : props.modelValue.endDate })
}
</script>

<template>
  <FormFieldRow label="Name" :htmlFor="`${idPrefix}-name`" wide>
    <InputText
      :id="`${idPrefix}-name`"
      :modelValue="modelValue.name"
      @update:modelValue="(v) => update('name', v ?? '')"
      :placeholder="namePlaceholder"
    />
  </FormFieldRow>
  <FormFieldRow label="Betrag" :htmlFor="`${idPrefix}-amount`">
    <MoneyInput
      :id="`${idPrefix}-amount`"
      :modelValue="modelValue.amount"
      @update:modelValue="(v) => update('amount', v)"
      :currency="currency"
    />
  </FormFieldRow>
  <FormFieldRow label="Rhythmus" :htmlFor="`${idPrefix}-frequency`">
    <Select
      :id="`${idPrefix}-frequency`"
      :modelValue="modelValue.frequency"
      @update:modelValue="updateFrequency"
      :options="frequencySelectOptions()"
      optionLabel="label"
      optionValue="value"
    />
  </FormFieldRow>
  <!-- Buchungen aus dem Plan erben den Umschlag (issue #59). -->
  <FormFieldRow label="Umschlag" :htmlFor="`${idPrefix}-envelope`" wide>
    <EnvelopeSelect
      :id="`${idPrefix}-envelope`"
      :modelValue="modelValue.envelopeId"
      @update:modelValue="(v) => update('envelopeId', v ?? null)"
      :options="envelopeOptions"
      optionLabel="label"
      optionValue="value"
      placeholder="Umschlag wählen"
      :invalid="Boolean(envelopeError)"
    />
    <small v-if="envelopeError" class="form-field-error">{{ envelopeError }}</small>
  </FormFieldRow>
  <FormFieldRow v-if="accounts.length > 0" :label="kind === 'fixedCost' ? 'Bezahlt mit' : 'Eingang auf'" :htmlFor="`${idPrefix}-account`" wide>
    <Select
      :id="`${idPrefix}-account`"
      :modelValue="modelValue.accountId"
      @update:modelValue="(v) => update('accountId', v ?? null)"
      :options="accountOptions"
      optionLabel="label"
      optionValue="value"
    />
    <small class="form-field-helper">Mit Konto lässt sich der Plan mit einem Klick abhaken.</small>
  </FormFieldRow>
  <FormFieldRow :label="isOnce ? 'Fällig am' : 'Start'" :htmlFor="`${idPrefix}-start`">
    <DatePicker
      :id="`${idPrefix}-start`"
      :modelValue="modelValue.startDate"
      @update:modelValue="(v) => update('startDate', v as Date | null)"
      showIcon
      dateFormat="dd.mm.yy"
    />
  </FormFieldRow>
  <FormFieldRow v-if="!isOnce" label="Ende (optional)" :htmlFor="`${idPrefix}-end`">
    <DatePicker
      :id="`${idPrefix}-end`"
      :modelValue="modelValue.endDate"
      @update:modelValue="(v) => update('endDate', v as Date | null)"
      showIcon
      dateFormat="dd.mm.yy"
    />
  </FormFieldRow>
</template>

<style scoped>
.form-field-error {
  color: var(--color-accent-danger-text);
  font-size: 0.78rem;
}
</style>
