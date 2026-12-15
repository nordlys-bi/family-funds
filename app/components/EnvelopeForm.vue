<!--
  EnvelopeForm — Felder eines Umschlags (ADR-0005).

  Die Gruppe beschreibt den Anwendungsfall und setzt beim Anlegen Vorgaben
  (im Dialog, der das Formular umgibt), verbietet aber keine Eigenschaft: Ein
  Sparziel darf eine Zuteilung haben, eine Ruecklage ein Ziel.

  #205: Sichtbar sind nur Name, Gruppe und die zur Gruppe passenden Felder
  (laufend: Betrag und Rhythmus; Fixkosten: Hinweis auf Plaene; Sparen:
  Ziel, Zieldatum, Rate). Alles andere — die Zuteilungsart selbst, ein Ziel
  ausserhalb von Sparzielen, Konten, "Gueltig ab" — steht eingeklappt unter
  "Mehr". Ein neuer laufender Umschlag braucht so nur Name, Gruppe, Betrag.

  `frequencyLocked`: Beim Bearbeiten sind Frequenz und Start fest — eine andere
  Periodizitaet heisst neuer Umschlag, in den der alte geschlossen wird.

  `accounts` (ADR-0006, issue #190): Mit Konten laesst sich der Umschlag an
  Konten binden. Die Bindung filtert nur "Bezahlt mit" bei der Erfassung;
  ohne Bindung bietet die Erfassung alle Konten an.
-->
<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Frequency } from '~/types/planning'
import { ENVELOPE_GROUPS, type AllocationSource, type EnvelopeGroup } from '~/utils/envelope-options'
import { perPeriodLabel, suggestSavingsRate } from '~/utils/savings-rate'

export type EnvelopeFormData = {
  name: string
  group: EnvelopeGroup
  allocationSource: AllocationSource
  amount: number | null
  targetAmount: number | null
  /** Zieldatum eines Sparziels, nur fuer den Raten-Vorschlag. */
  targetDate: Date | null
  frequency: Frequency
  validFrom: Date
  /** Gebundene Konten; leer = keine Bindung. */
  accountIds: string[]
  primaryAccountId: string | null
}

const props = defineProps<{
  modelValue: EnvelopeFormData
  currency: string
  frequencyLocked?: boolean
  accounts?: Array<{ id: string; name: string; closedAt?: string | Date | null }>
  /** Aktueller Saldo in Cent (Bearbeiten) — der Raten-Vorschlag zieht ihn ab. */
  balance?: number
}>()

const emit = defineEmits<{
  'update:modelValue': [value: EnvelopeFormData]
}>()

const groupOptions = ENVELOPE_GROUPS.map((group) => ({ label: group.label, value: group.value }))
const allocationOptions = [
  { label: 'Keine', value: 'NONE' },
  { label: 'Fester Betrag', value: 'FIXED' },
  { label: 'Aus Fixkosten-Plänen', value: 'PLANS' },
]
// "Einmalig" ist kein Rhythmus fuer eine Zuteilung (#205). Ein alter
// Umschlag mit ONCE behaelt die Option, damit das gesperrte Feld etwas zeigt.
const frequencyOptions = computed(() =>
  frequencySelectOptions().filter((option) => option.value !== 'ONCE' || props.modelValue.frequency === 'ONCE'),
)

const isSavings = computed(() => props.modelValue.group === 'SAVINGS')
const hasAccounts = computed(() => (props.accounts?.length ?? 0) > 0)

// "Mehr" startet offen, wenn dort schon etwas vom Ueblichen abweicht —
// sonst saehe man beim Bearbeiten nicht, was gesetzt ist.
const moreOpen = ref(
  (!isSavings.value && Boolean(props.modelValue.targetAmount))
  || props.modelValue.accountIds.length > 0
  || props.modelValue.allocationSource !== (ENVELOPE_GROUPS.find((group) => group.value === props.modelValue.group)?.defaultAllocation ?? 'NONE')
    && !(isSavings.value && props.modelValue.allocationSource === 'FIXED'),
)

// Geschlossene Konten nur, solange sie noch gebunden sind: neu binden ergibt
// keinen Sinn, still entfernen soll das Formular sie aber auch nicht.
const accountOptions = computed(() =>
  (props.accounts ?? [])
    .filter((account) => !account.closedAt || props.modelValue.accountIds.includes(account.id))
    .map((account) => ({ label: account.name, value: account.id })),
)
const primaryOptions = computed(() => accountOptions.value.filter((option) => props.modelValue.accountIds.includes(option.value)))

// Das Hauptkonto ist immer eines der gebundenen; faellt es heraus, wird das
// erste gebundene Hauptkonto.
function patchAccounts(ids: string[] | null) {
  const accountIds = ids ?? []
  const primaryAccountId = props.modelValue.primaryAccountId && accountIds.includes(props.modelValue.primaryAccountId)
    ? props.modelValue.primaryAccountId
    : accountIds[0] ?? null
  emit('update:modelValue', { ...props.modelValue, accountIds, primaryAccountId })
}

function patch<K extends keyof EnvelopeFormData>(
  key: K,
  value: EnvelopeFormData[K],
) {
  emit('update:modelValue', { ...props.modelValue, [key]: value })
}

// Bei Sparzielen ist die Rate optional: Mit Rate wird fest zugeteilt, ohne
// keine Zuteilung. Plaene als Quelle bleiben unangetastet.
function patchRate(amount: number | null) {
  const source = props.modelValue.allocationSource
  const allocationSource = source === 'PLANS' ? source : amount ? 'FIXED' : 'NONE'
  emit('update:modelValue', { ...props.modelValue, amount, allocationSource })
}

const rateSuggestion = computed(() => {
  if (!isSavings.value || !props.modelValue.targetAmount) return null
  const cents = suggestSavingsRate({
    targetCents: Math.round(props.modelValue.targetAmount * 100),
    balanceCents: props.balance ?? 0,
    targetDate: props.modelValue.targetDate,
    today: new Date(),
    frequency: props.modelValue.frequency,
    includeCurrentPeriod: !props.frequencyLocked,
  })
  if (cents === null || (props.modelValue.amount !== null && Math.round(props.modelValue.amount * 100) === cents)) return null
  return {
    amount: cents / 100,
    label: `Rate übernehmen: ${formatMoneyFromCents(cents, props.currency)}/${perPeriodLabel(props.modelValue.frequency)}`,
  }
})

const today = new Date()
</script>

<template>
  <FormFieldRow label="Name" htmlFor="envelope-name" wide>
    <InputText
      id="envelope-name"
      :modelValue="modelValue.name"
      @update:modelValue="(v) => patch('name', v ?? '')"
      placeholder="z. B. Lebensmittel"
      autofocus
    />
  </FormFieldRow>
  <FormFieldRow label="Gruppe" htmlFor="envelope-group" wide>
    <Select
      inputId="envelope-group"
      :modelValue="modelValue.group"
      @update:modelValue="(v) => patch('group', v ?? 'RUNNING')"
      :options="groupOptions"
      optionLabel="label"
      optionValue="value"
    />
  </FormFieldRow>

  <!-- Sparziele: Ziel, Zieldatum, Rate -->
  <template v-if="isSavings">
    <FormFieldRow label="Sparziel" htmlFor="envelope-target">
      <MoneyInput
        id="envelope-target"
        :modelValue="modelValue.targetAmount"
        @update:modelValue="(v) => patch('targetAmount', v)"
        :currency="currency"
      />
    </FormFieldRow>
    <FormFieldRow label="Zieldatum (optional)" htmlFor="envelope-target-date">
      <DatePicker
        inputId="envelope-target-date"
        :modelValue="modelValue.targetDate"
        @update:modelValue="(v) => patch('targetDate', (v as Date | null) ?? null)"
        :minDate="today"
        showIcon
        showButtonBar
        dateFormat="dd.mm.yy"
      />
    </FormFieldRow>
    <FormFieldRow
      v-if="modelValue.allocationSource !== 'PLANS'"
      :label="`Rate je ${perPeriodLabel(modelValue.frequency)} (optional)`"
      htmlFor="envelope-amount"
      wide
    >
      <MoneyInput id="envelope-amount" :modelValue="modelValue.amount" @update:modelValue="patchRate" :currency="currency" />
      <Button
        v-if="rateSuggestion"
        :label="rateSuggestion.label"
        icon="pi pi-sparkles"
        size="small"
        text
        class="envelope-form__suggest"
        @click="patchRate(rateSuggestion.amount)"
      />
      <small v-if="frequencyLocked" class="envelope-form__hint">Eine neue Rate gilt ab der nächsten Periode.</small>
    </FormFieldRow>
  </template>

  <!-- Alle anderen Gruppen: Zuteilung nach ihrer Art -->
  <template v-else>
    <FormFieldRow v-if="modelValue.allocationSource === 'FIXED'" label="Betrag je Periode" htmlFor="envelope-amount">
      <MoneyInput
        id="envelope-amount"
        :modelValue="modelValue.amount"
        @update:modelValue="(v) => patch('amount', v)"
        :currency="currency"
      />
      <small v-if="frequencyLocked" class="envelope-form__hint">Ein neuer Betrag gilt ab der nächsten Periode.</small>
    </FormFieldRow>
    <FormFieldRow v-if="modelValue.allocationSource !== 'NONE'" label="Rhythmus" htmlFor="envelope-frequency">
      <Select
        inputId="envelope-frequency"
        :modelValue="modelValue.frequency"
        @update:modelValue="(v) => patch('frequency', v ?? 'MONTHLY')"
        :options="frequencyOptions"
        optionLabel="label"
        optionValue="value"
        :disabled="frequencyLocked"
      />
    </FormFieldRow>
    <p v-if="modelValue.allocationSource === 'PLANS'" class="envelope-form__note">
      <i class="pi pi-info-circle" aria-hidden="true" />
      Die Zuteilung ergibt sich aus den Fixkosten-Plänen dieses Umschlags. Pläne fügst du danach auf der Umschlagseite hinzu.
    </p>
  </template>
  <small v-if="frequencyLocked && modelValue.allocationSource !== 'NONE'" class="envelope-form__hint">
    Rhythmus ist fest. Für einen anderen Rhythmus einen neuen Umschlag anlegen und diesen hinein schließen.
  </small>

  <button
    type="button"
    class="envelope-form__more"
    :aria-expanded="moreOpen"
    aria-controls="envelope-form-more"
    @click="moreOpen = !moreOpen"
  >
    <i :class="moreOpen ? 'pi pi-chevron-down' : 'pi pi-chevron-right'" aria-hidden="true" />
    Mehr
  </button>
  <div v-show="moreOpen" id="envelope-form-more" class="envelope-form__more-body">
    <FormFieldRow label="Zuteilung" htmlFor="envelope-allocation-source" wide>
      <Select
        inputId="envelope-allocation-source"
        :modelValue="modelValue.allocationSource"
        @update:modelValue="(v) => patch('allocationSource', v ?? 'NONE')"
        :options="allocationOptions"
        optionLabel="label"
        optionValue="value"
      />
    </FormFieldRow>
    <FormFieldRow v-if="isSavings && modelValue.allocationSource !== 'NONE'" label="Rhythmus" htmlFor="envelope-frequency">
      <Select
        inputId="envelope-frequency"
        :modelValue="modelValue.frequency"
        @update:modelValue="(v) => patch('frequency', v ?? 'MONTHLY')"
        :options="frequencyOptions"
        optionLabel="label"
        optionValue="value"
        :disabled="frequencyLocked"
      />
    </FormFieldRow>
    <FormFieldRow v-if="!isSavings" label="Sparziel (optional)" htmlFor="envelope-target">
      <MoneyInput
        id="envelope-target"
        :modelValue="modelValue.targetAmount"
        @update:modelValue="(v) => patch('targetAmount', v)"
        :currency="currency"
      />
    </FormFieldRow>
    <template v-if="hasAccounts">
      <FormFieldRow label="Konten" htmlFor="envelope-accounts" wide>
        <MultiSelect
          inputId="envelope-accounts"
          :modelValue="modelValue.accountIds"
          @update:modelValue="patchAccounts"
          :options="accountOptions"
          optionLabel="label"
          optionValue="value"
          display="chip"
          placeholder="Alle Konten"
          :showToggleAll="false"
          fluid
        />
        <small class="envelope-form__hint">
          Bei der Erfassung stehen diese Konten oben; andere bleiben über „Anderes Konto…“ wählbar.
        </small>
      </FormFieldRow>
      <FormFieldRow v-if="modelValue.accountIds.length > 1" label="Hauptkonto" htmlFor="envelope-primary-account" wide>
        <Select
          inputId="envelope-primary-account"
          :modelValue="modelValue.primaryAccountId"
          @update:modelValue="(v) => patch('primaryAccountId', v)"
          :options="primaryOptions"
          optionLabel="label"
          optionValue="value"
        />
        <small class="envelope-form__hint">Bei der Erfassung vorausgewählt.</small>
      </FormFieldRow>
    </template>
    <FormFieldRow v-if="!frequencyLocked" label="Gültig ab" htmlFor="envelope-valid-from">
      <DatePicker
        inputId="envelope-valid-from"
        :modelValue="modelValue.validFrom"
        @update:modelValue="(v) => patch('validFrom', (v as Date | null) ?? new Date())"
        showIcon
        dateFormat="dd.mm.yy"
      />
    </FormFieldRow>
  </div>
</template>

<style scoped>
.envelope-form__hint {
  display: block;
  margin-top: 4px;
  color: var(--color-text-muted);
  font-size: 0.75rem;
}

.envelope-form__note {
  display: flex;
  gap: 0.5rem;
  margin: 0;
  padding: 0.6rem 0.75rem;
  border-radius: var(--radius-md);
  background: var(--color-accent-primary-soft);
  color: var(--color-text-secondary);
  font-size: 0.85rem;
}

.envelope-form__note .pi {
  margin-top: 0.15rem;
  color: var(--color-accent-primary-text);
}

.envelope-form__suggest {
  align-self: flex-start;
  margin-top: 4px;
}

.envelope-form__more {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  gap: 0.4rem;
  padding: 0.25rem 0;
  border: none;
  background: none;
  color: var(--color-accent-primary-text);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}

.envelope-form__more .pi {
  font-size: 0.7rem;
}

.envelope-form__more:focus-visible {
  outline: 2px solid var(--color-border-focus);
  outline-offset: 2px;
  border-radius: 4px;
}

/* Dasselbe Raster wie der Dialog, damit die Felder darin gleich stehen. */
.envelope-form__more-body {
  display: grid;
  gap: 0.95rem;
}
</style>
