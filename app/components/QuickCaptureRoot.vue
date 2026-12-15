<!--
  QuickCaptureRoot — globaler Mount-Point fuer useQuickCapture (issue #91).

  Wird EINMAL in `app/app.vue` eingebunden (neben <ConfirmSheetRoot />).
  Rendert den Erfassen-Dialog nur, wenn useQuickCapture().isOpen true ist,
  und macht den POST auf /api/households/{id}/transactions selbst.

  Architektur: useQuickCapture haelt den State, diese Root-Komponente ist
  die Bruecke zum FormDialog + der API. Nach Erfolg bumpt sie savedTick,
  damit Listen-Seiten (expenses/income/index) neu laden koennen.

  Warum hier und nicht als Page-Dialog: die Aktion soll von jeder Seite
  aus verfuegbar sein (Header-Button, Tastenkuerzel "e", Mobile-FAB) —
  ohne vorher zu /transactions/* zu navigieren.
-->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { UNASSIGNED_ENVELOPE } from '~/utils/envelope-options'
import type { QuickCaptureKind } from '~/composables/useQuickCapture'
import { useToast } from 'primevue/usetoast'
import { todayDateHelperText } from '~/utils/form-helpers'
import { accountErrorText, isAccountBookableOn } from '~/utils/account-options'

const { isOpen, kind, envelopeId: prefillEnvelopeId, accountId: prefillAccountId, prefill, close, setKind, markSaved } = useQuickCapture()
const { activeHousehold } = useHousehold()

// PrimeVue useToast wirft ohne ToastService-Provide (SSR / Tests). Der
// try/catch-Fallback haelt die Komponente robust — analog useUndoableDelete.
const toast: { add: (msg: unknown) => void } = (() => {
  try {
    return useToast() as unknown as { add: (msg: unknown) => void }
  } catch {
    return { add: () => {} }
  }
})()

const activeHouseholdId = computed(() => activeHousehold.value?.id ?? null)
const currencyCode = computed(() => activeHousehold.value?.currency ?? 'EUR')

const isExpense = computed(() => kind.value === 'expense')
const isTransfer = computed(() => kind.value === 'transfer')
const isAccountTransfer = computed(() => kind.value === 'accountTransfer')
// Ausgabe und Einnahme: die Felder fuer Umschlag und "Bezahlt mit".
const isBooking = computed(() => kind.value === 'expense' || kind.value === 'income')
const header = computed(() => ({ expense: 'Neue Ausgabe', income: 'Neue Einnahme', transfer: 'Neue Umbuchung', accountTransfer: 'Neuer Kontoübertrag' })[kind.value])
const submitLabel = computed(() => ({ expense: 'Ausgabe anlegen', income: 'Einnahme anlegen', transfer: 'Umbuchen', accountTransfer: 'Übertragen' })[kind.value])
const submitSeverity = computed<'success'>(() => 'success')

// "Kontoübertrag" erst mit Konten (ADR-0006).
const kindOptions = computed(() => [
  { label: 'Ausgabe', value: 'expense' as const },
  { label: 'Einnahme', value: 'income' as const },
  { label: 'Umbuchung', value: 'transfer' as const },
  ...(hasAccounts.value ? [{ label: 'Kontoübertrag', value: 'accountTransfer' as const }] : []),
])

// Umschlag-Felder (#203): `null` = noch nicht gewaehlt, `UNASSIGNED_ENVELOPE`
// = bewusst "Zu verteilen". Ausgaben und Umbuchungen starten leer, damit kein
// uebersehenes Feld aufs freie Geld bucht; Einnahmen starten bei "Zu verteilen".
const form = ref({
  amount: null as number | null,
  description: '',
  date: new Date() as Date,
  envelopeId: null as string | null,
  fromEnvelopeId: null as string | null,
  toEnvelopeId: null as string | null,
  accountId: null as string | null,
  fromAccountId: null as string | null,
  toAccountId: null as string | null,
})
const saving = ref(false)
const errorMessage = ref<string | null>(null)
// Fehler direkt am Feld: welches Umschlag-Feld noch fehlt.
const fieldErrors = ref<{ envelope?: string; from?: string; to?: string }>({})
const toServerEnvelope = (id: string | null) => (id === UNASSIGNED_ENVELOPE ? null : id)

const { envelopes, unassignedFree, ledgerSince, loaded: envelopesLoaded, failed: envelopesFailed, load: loadEnvelopes, bindingOf } = useEnvelopeOptions()
// ADR-0006: "Bezahlt mit", sobald der Haushalt Konten hat.
const { accounts, memberDefaultId, loaded: accountsLoaded, load: loadAccounts } = useAccountOptions()
const hasAccounts = computed(() => accounts.value.length > 0)
const binding = computed(() => bindingOf(toServerEnvelope(form.value.envelopeId)))
// Neu je Oeffnen: Die Vorauswahl soll wieder greifen, auch wenn beim letzten
// Mal jemand selbst gewaehlt hat.
const paidWithKey = ref(0)

// Kontoübertrag (issue #191): beide Konten muessen am Tag laufen.
const transferAccountOptions = computed(() =>
  accounts.value
    .filter((account) => !form.value.date || isAccountBookableOn(account, form.value.date))
    .map((account) => ({ label: account.name, value: account.id })),
)
// Erst nach dem Laden: Vorher ist die Liste leer, und ein vorbelegtes
// Von-Konto (Kontoseite) wuerde sofort wieder geleert.
watch(transferAccountOptions, (options) => {
  if (!accountsLoaded.value) return
  const isOffered = (id: string | null) => !id || options.some((option) => option.value === id)
  if (!isOffered(form.value.fromAccountId)) form.value.fromAccountId = null
  if (!isOffered(form.value.toAccountId)) form.value.toAccountId = null
})
// ADR-0005: Nur Umschlaege anbieten, die am Buchungsdatum Buchungen annehmen.
// "Zu verteilen" steht unten: eine bewusste Wahl, nicht der Weg des geringsten
// Widerstands (#203).
const envelopeSelectOptions = computed(() => [
  ...envelopesBookableOn(envelopes.value, form.value.date).map((envelope) => ({ label: envelope.name, value: envelope.id, group: envelope.group })),
  { label: 'Zu verteilen', value: UNASSIGNED_ENVELOPE },
])

// Faellt der gewaehlte Umschlag durch einen Datumswechsel weg, das Feld leeren
// statt eine Auswahl zu behalten, die der Server mit 400 ablehnt. Erst nach dem
// Laden: Vorher fehlen die Umschlaege, und ein vorausgewaehlter Umschlag
// (Dashboard-Karte) wuerde beim ersten Oeffnen sofort wieder geleert.
watch(envelopeSelectOptions, (options) => {
  if (!envelopesLoaded.value) return
  const isOffered = (id: string | null) => id === null || options.some((option) => option.value === id)
  if (!isOffered(form.value.envelopeId)) form.value.envelopeId = null
  if (!isOffered(form.value.fromEnvelopeId)) form.value.fromEnvelopeId = null
  if (!isOffered(form.value.toEnvelopeId)) form.value.toEnvelopeId = null
})

// Eine Feldmeldung gilt nur, bis dort etwas gewaehlt ist.
watch(() => form.value.envelopeId, (value) => { if (value !== null) fieldErrors.value.envelope = undefined })
watch(() => form.value.fromEnvelopeId, (value) => { if (value !== null) fieldErrors.value.from = undefined })
watch(() => form.value.toEnvelopeId, (value) => { if (value !== null) fieldErrors.value.to = undefined })

// Ein Umbuchen-Modell (#203): Von/Nach, der Knopf tauscht beide Seiten.
function swapTransferSides() {
  const { fromEnvelopeId, toEnvelopeId } = form.value
  form.value.fromEnvelopeId = toEnvelopeId
  form.value.toEnvelopeId = fromEnvelopeId
}

// Kein Limit auf den verfuegbaren Saldo (ADR-0005), aber ein Hinweis, wenn die
// Quelle dadurch ins Minus rutscht. Bei "Zu verteilen" zaehlt das freie Geld.
const transferSourceBalance = computed(() => {
  if (form.value.fromEnvelopeId === null) return null
  if (form.value.fromEnvelopeId === UNASSIGNED_ENVELOPE) return unassignedFree.value
  return envelopes.value.find((envelope) => envelope.id === form.value.fromEnvelopeId)?.balance.balance ?? null
})
// Betrag startet leer; "alles" uebernimmt den Saldo der Quelle mit einem Klick.
const transferAllCents = computed(() => (isTransfer.value && (transferSourceBalance.value ?? 0) > 0 ? transferSourceBalance.value : null))
function takeAll() {
  if (transferAllCents.value != null) form.value.amount = transferAllCents.value / 100
}
const transferOverdraws = computed(() =>
  isTransfer.value
  && form.value.amount != null
  && transferSourceBalance.value != null
  && Math.round(form.value.amount * 100) > transferSourceBalance.value,
)

// ADR-0005: Vor dem Start von "Zu verteilen" zaehlt eine Buchung ohne Umschlag
// nur in den Auswertungen; eine Umbuchung lehnt der Server dort ab.
const beforeLedger = computed(() => Boolean(ledgerSince.value && form.value.date && isBeforeLedger(form.value.date, ledgerSince.value)))
const ledgerStartLabel = computed(() => formatPlanningDate(ledgerSince.value))
const transferBeforeLedger = computed(() =>
  isTransfer.value && beforeLedger.value && (form.value.fromEnvelopeId === UNASSIGNED_ENVELOPE || form.value.toEnvelopeId === UNASSIGNED_ENVELOPE),
)
const bookingBeforeLedger = computed(() => isBooking.value && beforeLedger.value && form.value.envelopeId === UNASSIGNED_ENVELOPE)

/** Vorbelegung des Umschlag-Felds je Art: Einnahme "Zu verteilen", Ausgabe leer. */
function defaultEnvelopeFor(value: QuickCaptureKind): string | null {
  if (prefillEnvelopeId.value) return prefillEnvelopeId.value
  return value === 'income' ? UNASSIGNED_ENVELOPE : null
}

function resetForm() {
  form.value = { amount: null, description: '', date: new Date(), envelopeId: null, fromEnvelopeId: null, toEnvelopeId: null, accountId: null, fromAccountId: null, toAccountId: null }
  errorMessage.value = null
  fieldErrors.value = {}
  paidWithKey.value += 1
}

watch(isOpen, (open) => {
  if (open) {
    resetForm()
    // Vorbelegung NACH dem Reset setzen, sonst wird sie sofort wieder geleert.
    form.value.envelopeId = defaultEnvelopeFor(kind.value)
    // Umbuchung: aus einem Umschlag heraus Nach = dieser, Von leer; von der
    // "Zu verteilen"-Karte Von = Zu verteilen, Nach leer.
    form.value.fromEnvelopeId = prefill.value.fromEnvelopeId
    form.value.toEnvelopeId = prefill.value.toEnvelopeId
    // Vom Konto aus (Kontoseite, Abgleich): Von-Konto eines Uebertrags bzw.
    // "Bezahlt mit" einer nacherfassten Buchung.
    if (prefillAccountId.value) {
      form.value.fromAccountId = prefillAccountId.value
      form.value.accountId = prefillAccountId.value
    }
    // Vorschlag aus der Deckung (#198): Uebertrag mit Betrag und Notiz.
    if (prefill.value.toAccountId) form.value.toAccountId = prefill.value.toAccountId
    if (prefill.value.amountCents != null) form.value.amount = prefill.value.amountCents / 100
    if (prefill.value.note) form.value.description = prefill.value.note
    loadEnvelopes(activeHouseholdId.value)
    loadAccounts(activeHouseholdId.value)
  }
})

function onKindChange(value: QuickCaptureKind | null) {
  if (!value) return
  // Stand das Umschlag-Feld noch auf der Vorbelegung der alten Art, die der
  // neuen uebernehmen; eine bewusste Wahl bleibt.
  if (form.value.envelopeId === defaultEnvelopeFor(kind.value)) form.value.envelopeId = defaultEnvelopeFor(value)
  fieldErrors.value = {}
  setKind(value)
}

function onDialogVisible(value: boolean) {
  if (!value) close()
}

function bookingRequest() {
  const householdPath = `/api/households/${activeHouseholdId.value}`
  if (isAccountTransfer.value) {
    return {
      url: `${householdPath}/account-transfers`,
      body: {
        fromAccountId: form.value.fromAccountId,
        toAccountId: form.value.toAccountId,
        amount: form.value.amount,
        note: form.value.description,
        date: formatDateToInputString(form.value.date),
      },
    }
  }
  if (isTransfer.value) {
    return {
      url: `${householdPath}/transfers`,
      body: {
        fromEnvelopeId: toServerEnvelope(form.value.fromEnvelopeId),
        toEnvelopeId: toServerEnvelope(form.value.toEnvelopeId),
        amount: form.value.amount,
        note: form.value.description,
        date: formatDateToInputString(form.value.date),
      },
    }
  }
  return {
    url: `${householdPath}/transactions`,
    body: {
      kind: kind.value,
      amount: form.value.amount,
      description: form.value.description,
      date: formatDateToInputString(form.value.date),
      envelopeId: toServerEnvelope(form.value.envelopeId),
      accountId: form.value.accountId,
    },
  }
}

function savedToast() {
  if (isTransfer.value) return { summary: 'Umbuchung erfasst', detail: 'Umbuchung gespeichert.' }
  if (isAccountTransfer.value) return { summary: 'Kontoübertrag erfasst', detail: 'Übertrag gespeichert.' }
  const label = isExpense.value ? 'Ausgabe' : 'Einnahme'
  return { summary: `${label} erfasst`, detail: `${form.value.description || label} gespeichert.` }
}

async function save() {
  if (!activeHouseholdId.value) {
    errorMessage.value = 'Kein aktiver Haushalt.'
    return
  }
  if (form.value.amount == null || form.value.amount <= 0) {
    errorMessage.value = 'Betrag muss groesser als 0 sein.'
    return
  }
  // Kein Umschlag-Feld darf unbemerkt leer bleiben (#203).
  const missing = isBooking.value
    ? { envelope: form.value.envelopeId === null ? 'Bitte einen Umschlag wählen – oder bewusst „Zu verteilen“.' : undefined }
    : isTransfer.value
      ? {
          from: form.value.fromEnvelopeId === null ? 'Bitte wählen, woher das Geld kommt.' : undefined,
          to: form.value.toEnvelopeId === null ? 'Bitte wählen, wohin das Geld geht.' : undefined,
        }
      : {}
  if (Object.values(missing).some(Boolean)) {
    fieldErrors.value = missing
    return
  }
  if (isTransfer.value && form.value.fromEnvelopeId === form.value.toEnvelopeId) {
    errorMessage.value = 'Quelle und Ziel müssen sich unterscheiden.'
    return
  }
  if (isAccountTransfer.value) {
    if (!form.value.fromAccountId || !form.value.toAccountId) {
      errorMessage.value = 'Bitte beide Konten wählen.'
      return
    }
    if (form.value.fromAccountId === form.value.toAccountId) {
      errorMessage.value = 'Von- und Nach-Konto müssen sich unterscheiden.'
      return
    }
  }
  if (transferBeforeLedger.value) {
    errorMessage.value = `„Zu verteilen“ startet am ${ledgerStartLabel.value}. Bitte ein späteres Datum wählen.`
    return
  }
  saving.value = true
  errorMessage.value = null
  try {
    const { url, body } = bookingRequest()
    await $fetch(url, { method: 'POST', body })
    toast.add({ severity: 'success', ...savedToast(), life: 3000 })
    markSaved()
    close()
    resetForm()
  } catch (error: any) {
    errorMessage.value = accountErrorText(error) || 'Buchung konnte nicht gespeichert werden.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <FormDialog
    v-if="isOpen"
    :visible="isOpen"
    :header="header"
    :submit-label="submitLabel"
    :submit-severity="submitSeverity"
    :saving="saving"
    width="min(40rem, 94vw)"
    @update:visible="onDialogVisible"
    @save="save"
    @cancel="close"
  >
    <div class="quick-capture__kind">
      <SelectButton
        :model-value="kind"
        :options="kindOptions"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        aria-label="Art der Buchung"
        @update:model-value="onKindChange"
      />
    </div>

    <Message v-if="errorMessage" severity="error" variant="simple" class="quick-capture__error">
      {{ errorMessage }}
    </Message>

    <FormFieldRow label="Betrag" html-for="quick-capture-amount">
      <MoneyInput
        id="quick-capture-amount"
        v-model="form.amount"
        :currency="currencyCode"
        :min="0"
        autofocus
      />
      <button v-if="transferAllCents != null" type="button" class="quick-capture__all" @click="takeAll">
        alles ({{ formatMoneyFromCents(transferAllCents, currencyCode) }})
      </button>
    </FormFieldRow>

    <!-- Betrag und Beschreibung fuellt man bei jeder Buchung aus, also
         stehen sie zusammen oben; der Rest hat meist schon Vorgaben. -->
    <FormFieldRow v-if="isBooking" label="Beschreibung" html-for="quick-capture-description" wide>
      <InputText
        id="quick-capture-description"
        v-model="form.description"
        :placeholder="isExpense ? 'z. B. Einkauf bei Rewe' : 'z. B. Gehalt'"
      />
    </FormFieldRow>

    <template v-if="isAccountTransfer">
      <FormFieldRow label="Von" html-for="quick-capture-from-account" wide>
        <Select
          input-id="quick-capture-from-account"
          v-model="form.fromAccountId"
          :options="transferAccountOptions"
          option-label="label"
          option-value="value"
          placeholder="Konto wählen"
          fluid
        />
      </FormFieldRow>
      <FormFieldRow label="Nach" html-for="quick-capture-to-account" wide>
        <Select
          input-id="quick-capture-to-account"
          v-model="form.toAccountId"
          :options="transferAccountOptions"
          option-label="label"
          option-value="value"
          placeholder="Konto wählen"
          fluid
        />
      </FormFieldRow>
      <small class="form-field-helper">Ändert nur, wo das Geld liegt. Umschläge bleiben, wie sie sind.</small>
    </template>
    <template v-else-if="isTransfer">
      <FormFieldRow label="Von" html-for="quick-capture-from" wide>
        <EnvelopeSelect
          id="quick-capture-from"
          v-model="form.fromEnvelopeId"
          :options="envelopeSelectOptions"
          option-label="label"
          option-value="value"
          placeholder="Umschlag wählen"
          :invalid="Boolean(fieldErrors.from)"
        />
        <small v-if="fieldErrors.from" class="form-field-error">{{ fieldErrors.from }}</small>
      </FormFieldRow>
      <div class="quick-capture__swap">
        <Button
          icon="pi pi-arrow-right-arrow-left"
          size="small"
          text
          rounded
          severity="secondary"
          class="quick-capture__swap-button"
          aria-label="Von und Nach tauschen"
          title="Von und Nach tauschen"
          @click="swapTransferSides"
        />
      </div>
      <FormFieldRow label="Nach" html-for="quick-capture-to" wide>
        <EnvelopeSelect
          id="quick-capture-to"
          v-model="form.toEnvelopeId"
          :options="envelopeSelectOptions"
          option-label="label"
          option-value="value"
          placeholder="Umschlag wählen"
          :invalid="Boolean(fieldErrors.to)"
        />
        <small v-if="fieldErrors.to" class="form-field-error">{{ fieldErrors.to }}</small>
      </FormFieldRow>
      <Message v-if="transferOverdraws" severity="warn" variant="simple" class="quick-capture__error">
        Die Quelle rutscht dadurch ins Minus.
      </Message>
      <Message v-if="transferBeforeLedger" severity="warn" variant="simple" class="quick-capture__error">
        „Zu verteilen“ startet am {{ ledgerStartLabel }}. Umbuchungen damit sind erst ab diesem Tag möglich.
      </Message>
    </template>
    <FormFieldRow v-else label="Umschlag" html-for="quick-capture-envelope" wide>
      <EnvelopeSelect
        id="quick-capture-envelope"
        v-model="form.envelopeId"
        :options="envelopeSelectOptions"
        option-label="label"
        option-value="value"
        placeholder="Umschlag wählen"
        :invalid="Boolean(fieldErrors.envelope)"
      />
      <small v-if="fieldErrors.envelope" class="form-field-error">{{ fieldErrors.envelope }}</small>
    </FormFieldRow>

    <FormFieldRow
      v-if="isBooking && hasAccounts"
      :label="isExpense ? 'Bezahlt mit' : 'Eingang auf'"
      html-for="quick-capture-account"
      wide
    >
      <PaidWithSelect
        :key="paidWithKey"
        v-model="form.accountId"
        input-id="quick-capture-account"
        :accounts="accounts"
        :date="form.date"
        :binding="binding"
        :member-default-id="memberDefaultId"
        :auto-default="!prefillAccountId"
      />
    </FormFieldRow>

    <Message v-if="envelopesFailed" severity="warn" variant="simple" class="quick-capture__error">
      Umschläge konnten nicht geladen werden.
    </Message>
    <Message v-if="bookingBeforeLedger" severity="info" variant="simple" class="quick-capture__error">
      „Zu verteilen“ startet am {{ ledgerStartLabel }}. Diese Buchung zählt nur in den Auswertungen.
    </Message>

    <!-- Bei Umbuchungen ist es nur eine Notiz: weiter unten. -->
    <FormFieldRow v-if="!isBooking" label="Notiz" html-for="quick-capture-description" wide>
      <InputText
        id="quick-capture-description"
        v-model="form.description"
        :placeholder="kind === 'accountTransfer' ? 'z. B. Geld abheben' : 'z. B. Rest vom Monat'"
      />
    </FormFieldRow>

    <FormFieldRow label="Datum" html-for="quick-capture-date" subtle>
      <DatePicker
        id="quick-capture-date"
        v-model="form.date"
        dateFormat="dd.mm.yy"
        showIcon
        inputClass="w-full"
      />
      <small class="form-field-helper">{{ todayDateHelperText }}</small>
    </FormFieldRow>
  </FormDialog>
</template>

<style scoped>
.quick-capture__kind {
  display: flex;
  justify-content: center;
  margin-bottom: 0.25rem;
}

/* Mit "Kontoübertrag" sind es vier Arten; nebeneinander passen sie auf dem
   Handy nicht in den Dialog. Dort zwei mal zwei. */
@media (max-width: 520px) {
  .quick-capture__kind :deep(.p-selectbutton) {
    display: grid;
    grid-template-columns: 1fr 1fr;
    width: 100%;
  }
}

.quick-capture__error {
  margin-bottom: 0.25rem;
}

.form-field-error {
  color: var(--color-accent-danger-text);
  font-size: 0.78rem;
}

.quick-capture__all {
  align-self: flex-start;
  margin-top: 0.3rem;
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-text-secondary);
  font-size: 0.8rem;
  text-decoration: underline;
  cursor: pointer;
}

.quick-capture__swap {
  display: flex;
  justify-content: center;
  margin: -0.4rem 0;
}

.quick-capture__swap-button {
  transform: rotate(90deg);
}
</style>
