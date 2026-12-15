<!--
  PlanDialogs — alle Aktionen an Fixkosten- und Einnahmen-Plaenen (issue #201):
  anlegen, bearbeiten, loeschen, abhaken per Dialog und mit einem Klick.

  Die Seite "Planung" rendert die Zeilen selbst und ruft die Aktionen ueber das
  Template-Ref auf (`openCreate`, `openEdit`, `openMark`, `bookNow`, `remove`).
  So kann die Umschlag-Detailseite (#202) dieselben Dialoge nutzen.

  Plaene anlegen, aendern und loeschen ist Owner-only (issue #128), abhaken ist
  eine normale Buchung und bleibt fuer alle da. Nach jeder Aenderung kommt
  `changed`: Zuteilung und Salden koennen sich geaendert haben.
-->
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { Frequency } from '~/types/planning'
import type { RecurringPlanFormData } from '~/components/RecurringPlanForm.vue'
import { accountErrorText } from '~/utils/account-options'
import { markDate, type PlanKind, type PlanMonthItem } from '~/utils/plan-month'
import { UNASSIGNED_ENVELOPE } from '~/utils/envelope-options'

const props = defineProps<{
  /** Ohne Konten im Haushalt braucht eine Buchung keins. */
  hasAccounts: boolean
}>()

const emit = defineEmits<{
  changed: []
}>()

const { activeHousehold } = useHousehold()
const confirm = useAskConfirm()
const { envelopes, load: loadEnvelopes, bindingOf } = useEnvelopeOptions()
const { accounts, memberDefaultId, load: loadAccounts } = useAccountOptions()

const householdId = computed(() => activeHousehold.value?.id ?? null)
const currency = computed(() => activeHousehold.value?.currency ?? 'EUR')
const formatMoney = (value: number) => formatMoneyFromCents(value, currency.value)

const COPY = {
  fixedCost: { plan: 'Fixkostenplan', namePlaceholder: 'z. B. Miete', markLabel: 'Bezahlt markieren', markHeader: 'Fixkosten als bezahlt markieren', markedVerb: 'bezahlt markiert', planningKind: 'fixedCostPlan', path: 'fixed-cost-plans', txKind: 'expense', txPath: 'expenses', planField: 'fixedCostPlanId' },
  income: { plan: 'Einnahmenplan', namePlaceholder: 'z. B. Gehalt', markLabel: 'Erhalten markieren', markHeader: 'Einnahme als erhalten markieren', markedVerb: 'erhalten markiert', planningKind: 'incomePlan', path: 'income-plans', txKind: 'income', txPath: 'incomes', planField: 'incomePlanId' },
} as const

const notice = ref<{ severity: 'success' | 'error'; text: string } | null>(null)

function loadOptions() {
  return Promise.all([loadEnvelopes(householdId.value), loadAccounts(householdId.value)])
}

// === Anlegen / Bearbeiten ==============================================
const planDialogOpen = ref(false)
const planSaving = ref(false)
const planKind = ref<PlanKind>('fixedCost')
const planEdit = ref<PlanMonthItem | null>(null)
const planError = ref<string | null>(null)
const envelopeError = ref<string | null>(null)
const planForm = ref<RecurringPlanFormData>(blankForm('fixedCost'))
const planCopy = computed(() => COPY[planKind.value])
// Die Meldung am Umschlag-Feld gilt nur, bis etwas gewaehlt ist.
watch(() => planForm.value.envelopeId, (value) => { if (value !== null) envelopeError.value = null })

function blankForm(kind: PlanKind, envelopeId: string | null = null): RecurringPlanFormData {
  return {
    name: '',
    amount: null,
    frequency: 'MONTHLY',
    startDate: new Date(),
    endDate: null,
    // Einnahmen landen normalerweise in "Zu verteilen"; bei Fixkosten muss der
    // Umschlag gewaehlt werden, sonst speist der Plan keine Zuteilung.
    envelopeId: envelopeId ?? (kind === 'income' ? UNASSIGNED_ENVELOPE : null),
    accountId: null,
  }
}

function openCreate(kind: PlanKind, envelopeId: string | null = null) {
  loadOptions()
  planKind.value = kind
  planEdit.value = null
  planError.value = null
  envelopeError.value = null
  planForm.value = blankForm(kind, envelopeId)
  planDialogOpen.value = true
}

function openEdit(plan: PlanMonthItem) {
  loadOptions()
  planKind.value = plan.kind
  planEdit.value = plan
  planError.value = null
  envelopeError.value = null
  planForm.value = {
    name: plan.name,
    amount: plan.amount / 100,
    frequency: plan.frequency,
    startDate: new Date(plan.startDate),
    // Der Server liefert ISO-Zeitstempel. `parseDateInputString` kennt nur
    // 'YYYY-MM-DD' und ergaebe null, das Speichern loeschte dann das Enddatum.
    endDate: plan.endDate ? new Date(plan.endDate) : null,
    envelopeId: plan.envelopeId ?? UNASSIGNED_ENVELOPE,
    accountId: plan.accountId,
  }
  planDialogOpen.value = true
}

// Hinweis mit Knopf (issue #201): Ein Fixkosten-Plan an einem Umschlag, der
// seine Zuteilung nicht aus Plaenen bekommt, bewegt dort kein Geld.
const chosenEnvelope = computed(() => envelopes.value.find((envelope) => envelope.id === planForm.value.envelopeId) ?? null)
const needsPlanSource = computed(() => planKind.value === 'fixedCost' && chosenEnvelope.value !== null && chosenEnvelope.value.allocationSource !== 'PLANS')
const switchingSource = ref(false)

async function switchToPlanSource() {
  const envelope = chosenEnvelope.value
  if (!householdId.value || !envelope) return
  switchingSource.value = true
  planError.value = null
  try {
    await $fetch(`/api/households/${householdId.value}/envelopes/${envelope.id}`, { method: 'PATCH', body: { allocationSource: 'PLANS' } })
    await loadEnvelopes(householdId.value)
  } catch (error: any) {
    planError.value = `Zuteilung von „${envelope.name}“ konnte nicht umgestellt werden: ${error.statusMessage || error.message}`
  } finally {
    switchingSource.value = false
  }
}

async function savePlan() {
  if (!householdId.value) return
  envelopeError.value = null
  if (planForm.value.envelopeId === null) {
    envelopeError.value = 'Bitte einen Umschlag wählen – oder bewusst „Zu verteilen“.'
    return
  }
  planSaving.value = true
  planError.value = null
  try {
    const isEdit = planEdit.value !== null
    const envelopeId = planForm.value.envelopeId === UNASSIGNED_ENVELOPE ? null : planForm.value.envelopeId
    await $fetch(`/api/households/${householdId.value}/planning`, {
      method: isEdit ? 'PATCH' : 'POST',
      body: {
        kind: planCopy.value.planningKind,
        ...(isEdit ? { id: planEdit.value!.id } : {}),
        name: planForm.value.name,
        amount: planForm.value.amount,
        frequency: planForm.value.frequency,
        startDate: planForm.value.startDate ? formatDateToInputString(planForm.value.startDate) : undefined,
        endDate: planForm.value.endDate ? formatDateToInputString(planForm.value.endDate) : null,
        envelopeId,
        accountId: planForm.value.accountId,
      },
    })
    planDialogOpen.value = false
    const addedTo = !isEdit || planEdit.value!.envelopeId !== envelopeId ? envelopeId : null
    const form = planForm.value
    const hint = alreadyAllocatedHint(addedTo, form.frequency, form.startDate, form.endDate)
    await finish(`${planCopy.value.plan} ${isEdit ? 'aktualisiert' : 'angelegt'}.${hint}`)
  } catch (error: any) {
    const reason = error.data?.data?.reason === 'active-plans'
      ? 'Der Plan läuft über den Stichtag des geschlossenen Umschlags hinaus. Bitte ein früheres Enddatum oder einen anderen Umschlag wählen.'
      : error.statusMessage || error.message
    planError.value = `${planCopy.value.plan} konnte nicht gespeichert werden: ${reason}`
  } finally {
    planSaving.value = false
  }
}

// ADR-0005, Regel 1: Eine begonnene Periode ist gebucht, ein neuer Plan aendert
// sie nicht; die App weist beim Speichern darauf hin. Laeuft vor dem Neuladen
// der Umschlaege, `currentPeriod` stammt aus dem Oeffnen des Dialogs.
function alreadyAllocatedHint(envelopeId: string | null, frequency: Frequency, startDate: Date | null, endDate: Date | null) {
  const envelope = envelopes.value.find((item) => item.id === envelopeId)
  const period = envelope?.currentPeriod
  if (planKind.value !== 'fixedCost' || !period || envelope?.allocationSource !== 'PLANS' || !startDate) return ''
  const start = new Date(period.start)
  const end = new Date(period.end)
  const once = frequency === 'ONCE'
  if (startDate >= end || (endDate && endDate < start) || (once && startDate < start)) return ''
  return once
    ? ` Die laufende Periode von „${envelope.name}“ ist schon zugeteilt: Für den einmaligen Betrag kommt dort kein Geld dazu.`
    : ` Die laufende Periode von „${envelope.name}“ ist schon zugeteilt: Das Geld fließt ab der nächsten Periode.`
}

async function remove(plan: PlanMonthItem) {
  if (!householdId.value) return
  const copy = COPY[plan.kind]
  // ConfirmSheet (issue #51): Plaene haben kein Undo.
  const ok = await confirm.ask({
    title: `${copy.plan} löschen?`,
    message: `„${plan.name}“ wird endgültig entfernt. Vergangene Buchungen und Zuteilungen bleiben unberührt.`,
    tone: 'danger',
    confirmLabel: 'Endgültig löschen',
  })
  if (!ok) return
  notice.value = null
  try {
    await $fetch(`/api/households/${householdId.value}/${copy.path}/${plan.id}`, { method: 'DELETE' })
    await finish(`„${plan.name}“ wurde gelöscht.`)
  } catch (error: any) {
    notice.value = { severity: 'error', text: 'Plan konnte nicht gelöscht werden: ' + (error.statusMessage || error.message) }
  }
}

// === Abhaken per Dialog (issue #59) ====================================
// Der Umschlag kommt vom Plan: Der Server erbt ihn, sobald der Plan-FK gesetzt
// ist. Abweichungen gehen nachtraeglich im Inline-Editor der Buchungsliste.
const markPlan = ref<PlanMonthItem | null>(null)
const markSaving = ref(false)
const markError = ref<string | null>(null)
const markForm = ref({ amount: null as number | null, date: new Date() as Date | null, description: '', accountId: null as string | null })
const markBinding = computed(() => bindingOf(markPlan.value?.envelopeId))
const markCopy = computed(() => COPY[markPlan.value?.kind ?? 'fixedCost'])
const markDialogOpen = computed({
  get: () => markPlan.value !== null,
  set: (open) => { if (!open) markPlan.value = null },
})

function openMark(plan: PlanMonthItem) {
  loadOptions()
  markPlan.value = plan
  // Notiz mit dem Plannamen vorbelegen, damit die Buchung wiedererkennbar ist.
  markForm.value = { amount: plan.amount / 100, date: markDate(plan.nextOpenDate), description: plan.name, accountId: plan.accountId }
  markError.value = null
}

async function submitMark() {
  const plan = markPlan.value
  if (!householdId.value || !plan) return
  if (!markForm.value.amount || markForm.value.amount <= 0) {
    markError.value = 'Betrag muss größer als 0 sein.'
    return
  }
  markSaving.value = true
  markError.value = null
  try {
    await book(plan, {
      amount: markForm.value.amount,
      date: markForm.value.date ?? new Date(),
      description: markForm.value.description.trim() || null,
      accountId: markForm.value.accountId,
    })
    markPlan.value = null
  } catch (error: any) {
    markError.value = accountErrorText(error)
  } finally {
    markSaving.value = false
  }
}

// === Abhaken mit einem Klick (issue #201) ==============================
/** Sofort abhaken geht, wenn der Plan ein Konto hat oder der Haushalt keins braucht. */
function canBookNow(plan: PlanMonthItem) {
  return Boolean(plan.accountId) || !props.hasAccounts
}

const bookingId = ref<string | null>(null)

async function bookNow(plan: PlanMonthItem) {
  if (!canBookNow(plan) || bookingId.value) return
  bookingId.value = plan.id
  notice.value = null
  try {
    await book(plan, { amount: plan.amount / 100, date: markDate(plan.nextOpenDate), description: plan.name, accountId: plan.accountId })
  } catch (error: any) {
    notice.value = { severity: 'error', text: `„${plan.name}“ konnte nicht gebucht werden: ${accountErrorText(error)}` }
  } finally {
    bookingId.value = null
  }
}

type Booked = { id: string; plan: PlanMonthItem }
const lastBooked = ref<Booked | null>(null)
let undoTimer: ReturnType<typeof setTimeout> | null = null

function clearUndo() {
  if (undoTimer) clearTimeout(undoTimer)
  undoTimer = null
  lastBooked.value = null
}
onBeforeUnmount(clearUndo)

async function book(plan: PlanMonthItem, values: { amount: number; date: Date; description: string | null; accountId: string | null }) {
  const copy = COPY[plan.kind]
  const response = await $fetch<{ data: { item: { id: string } } }>(`/api/households/${householdId.value}/transactions`, {
    method: 'POST',
    body: {
      kind: copy.txKind,
      amount: values.amount,
      date: formatDateToInputString(values.date),
      description: values.description,
      accountId: values.accountId,
      [copy.planField]: plan.id,
    },
  })
  clearUndo()
  lastBooked.value = { id: response.data.item.id, plan }
  undoTimer = setTimeout(clearUndo, 10_000)
  await finish(`„${plan.name}“ wurde als ${copy.markedVerb}.`)
}

const undoing = ref(false)

async function undoBooking() {
  const booked = lastBooked.value
  if (!householdId.value || !booked) return
  undoing.value = true
  try {
    await $fetch(`/api/households/${householdId.value}/${COPY[booked.plan.kind].txPath}/${booked.id}`, { method: 'DELETE' })
    clearUndo()
    await finish(`Buchung für „${booked.plan.name}“ zurückgenommen.`)
  } catch (error: any) {
    notice.value = { severity: 'error', text: 'Rückgängig ging nicht: ' + (error.statusMessage || error.message) }
  } finally {
    undoing.value = false
  }
}

async function finish(text: string) {
  notice.value = { severity: 'success', text }
  emit('changed')
}

defineExpose({ openCreate, openEdit, openMark, bookNow, remove, canBookNow, bookingId })
</script>

<template>
  <div v-if="notice" class="plan-notice" role="status">
    <Message :severity="notice.severity" variant="simple" closable @close="notice = null">
      {{ notice.text }}
      <Button
        v-if="notice.severity === 'success' && lastBooked"
        label="Rückgängig"
        icon="pi pi-undo"
        size="small"
        text
        :loading="undoing"
        class="plan-notice__undo"
        @click="undoBooking"
      />
    </Message>
  </div>

  <FormDialog
    v-model:visible="planDialogOpen"
    :header="`${planCopy.plan} ${planEdit ? 'bearbeiten' : 'anlegen'}`"
    :submit-label="planEdit ? 'Speichern' : `${planCopy.plan} anlegen`"
    :saving="planSaving"
    @save="savePlan"
    @cancel="planDialogOpen = false"
  >
    <Message v-if="planError" severity="error" variant="simple" class="dialog-message">{{ planError }}</Message>
    <RecurringPlanForm
      v-model="planForm"
      :id-prefix="planKind"
      :kind="planKind"
      :currency="currency"
      :envelopes="envelopes"
      :accounts="accounts"
      :name-placeholder="planCopy.namePlaceholder"
      :envelope-error="envelopeError"
    />
    <Message v-if="needsPlanSource" severity="info" variant="simple" class="dialog-message">
      „{{ chosenEnvelope?.name }}“ bekommt seine Zuteilung nicht aus Plänen. Dieser Plan bewegt dort dann kein Geld.
      <Button label="Auf Pläne umstellen" size="small" text :loading="switchingSource" @click="switchToPlanSource" />
    </Message>
  </FormDialog>

  <FormDialog
    v-model:visible="markDialogOpen"
    :header="markCopy.markHeader"
    :submit-label="markCopy.markLabel"
    :saving="markSaving"
    width="min(38rem, 94vw)"
    @save="submitMark"
    @cancel="markPlan = null"
  >
    <p v-if="markPlan" class="mark-context">
      <strong>{{ markPlan.name }}</strong> · {{ formatMoney(markPlan.amount) }}
    </p>
    <Message v-if="markError" severity="error" variant="simple" class="dialog-message">{{ markError }}</Message>
    <FormFieldRow label="Betrag" html-for="mark-amount">
      <MoneyInput id="mark-amount" v-model="markForm.amount" :currency="currency" :min="0" />
    </FormFieldRow>
    <FormFieldRow label="Datum" html-for="mark-date">
      <DatePicker id="mark-date" v-model="markForm.date" showIcon dateFormat="dd.mm.yy" />
      <small class="form-field-helper">Voreinstellung: Fälligkeit, oder heute, wenn sie noch bevorsteht.</small>
    </FormFieldRow>
    <FormFieldRow v-if="accounts.length > 0" :label="markPlan?.kind === 'income' ? 'Eingang auf' : 'Bezahlt mit'" html-for="mark-account" wide>
      <!-- `key`: je Plan neu, damit die Vorauswahl wieder greift. Mit Konto am
           Plan ist es vorbelegt; sonst Umschlag-Bindung, dann Standardkonto. -->
      <PaidWithSelect
        :key="markPlan?.id"
        v-model="markForm.accountId"
        input-id="mark-account"
        :accounts="accounts"
        :date="markForm.date"
        :binding="markBinding"
        :member-default-id="memberDefaultId"
        :auto-default="!markPlan?.accountId"
      />
    </FormFieldRow>
    <FormFieldRow label="Notiz (optional)" html-for="mark-note" wide>
      <InputText id="mark-note" v-model="markForm.description" placeholder="z. B. Miete + Nebenkosten" maxlength="500" />
    </FormFieldRow>
  </FormDialog>
</template>

<style scoped>
.plan-notice {
  margin-bottom: 0.75rem;
}

.plan-notice__undo {
  margin-left: 0.25rem;
}

.mark-context {
  margin: 0 0 0.4rem;
  color: var(--color-text-muted);
  font-size: 0.86rem;
}

.dialog-message {
  margin-bottom: 0.6rem;
}
</style>
