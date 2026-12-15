<!--
  EnvelopeActionDialogs — Anlegen/Bearbeiten, Schließen und Löschen
  eines Umschlags (ADR-0005). Umbuchen laeuft seit #203 ueber den
  Erfassen-Dialog (ein Modell: Von/Nach). Ausgelagert aus der frueheren Umschlag-Seite,
  weil Liste (Anlegen, Swipe-Bearbeiten/-Loeschen, #140) und Detailseite
  (alle Aktionen) dieselben Dialoge brauchen.

  Die Seite oeffnet die Dialoge ueber die exponierten Methoden und laedt
  nach `changed` neu; Erfolgsmeldungen kommen als `notice`. Fehler beim
  Speichern bleiben im offenen Dialog (#205) — dahinter sieht sie niemand. Owner-only (#128) entscheidet die Seite — hier wird
  nur ausgefuehrt, der Server prueft ohnehin.
-->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Frequency, Notice } from '~/types/planning'
import type { EnvelopeItem } from '~/types/envelope'
import { ENVELOPE_GROUPS, isEnvelopeOpenOn, type EnvelopeGroup } from '~/utils/envelope-options'

const props = defineProps<{
  householdId: string
  /** Alle Umschlaege des Haushalts (auch geschlossene) — fuer Ziel-Auswahl und Namen. */
  envelopes: EnvelopeItem[]
  currency: string
}>()

const emit = defineEmits<{
  /** Daten haben sich geaendert, Seite soll neu laden. */
  changed: []
  notice: [notice: Notice]
  /** Umschlag wurde geloescht (Detailseite navigiert dann zur Liste). */
  deleted: [envelopeId: string]
}>()

const confirm = useAskConfirm()
const formatMoney = (value: number) => formatMoneyFromCents(value, props.currency)
const balanceOf = (envelope: EnvelopeItem | null) => envelope?.balance.balance ?? 0
const envelopesById = computed(() => new Map(props.envelopes.map((envelope) => [envelope.id, envelope] as const)))

// === Anlegen / Bearbeiten =============================================
const envelopeDialogOpen = ref(false)
const envelopeSaving = ref(false)
const envelopeError = ref<string | null>(null)
const envelopeEditId = ref<string | null>(null)
const editBalance = computed(() => (envelopeEditId.value ? balanceOf(envelopesById.value.get(envelopeEditId.value) ?? null) : 0))
const blankForm = (group: EnvelopeGroup) => ({
  name: '',
  group,
  allocationSource: defaultAllocationOf(group),
  amount: null as number | null,
  targetAmount: null as number | null,
  targetDate: null as Date | null,
  frequency: 'MONTHLY' as Frequency,
  validFrom: getPeriodStartDate(new Date(), 'MONTHLY'),
  accountIds: [] as string[],
  primaryAccountId: null as string | null,
})
// ADR-0006: Kontobindung im Formular, sobald der Haushalt Konten hat.
const { accounts, load: loadAccounts } = useAccountOptions()
const envelopeForm = ref(blankForm('RUNNING'))

function defaultAllocationOf(group: EnvelopeGroup) {
  return ENVELOPE_GROUPS.find((item) => item.value === group)?.defaultAllocation ?? 'NONE'
}

function openCreate(group: EnvelopeGroup = 'RUNNING') {
  envelopeEditId.value = null
  envelopeForm.value = blankForm(group)
  envelopeError.value = null
  loadAccounts(props.householdId)
  envelopeDialogOpen.value = true
}

function openEdit(envelope: EnvelopeItem) {
  envelopeEditId.value = envelope.id
  envelopeForm.value = {
    name: envelope.name,
    group: envelope.group,
    allocationSource: envelope.allocationSource,
    amount: envelope.allocationAmount === null ? null : envelope.allocationAmount / 100,
    targetAmount: envelope.targetAmount === null ? null : envelope.targetAmount / 100,
    targetDate: envelope.targetDate ? new Date(envelope.targetDate) : null,
    frequency: envelope.frequency,
    validFrom: new Date(envelope.balanceSince),
    accountIds: [...(envelope.accountIds ?? [])],
    primaryAccountId: envelope.primaryAccountId ?? null,
  }
  envelopeError.value = null
  loadAccounts(props.householdId)
  envelopeDialogOpen.value = true
}

// Die Gruppe setzt beim Anlegen die Zuteilung vor (ADR-0005); danach darf man
// sie frei aendern. Beim Bearbeiten aendert ein Gruppenwechsel nichts daran.
watch(
  () => envelopeForm.value.group,
  (group) => {
    if (envelopeEditId.value) return
    // Sparziele: Eine schon eingetragene Rate bleibt eine feste Zuteilung.
    envelopeForm.value.allocationSource = group === 'SAVINGS' && envelopeForm.value.amount
      ? 'FIXED'
      : defaultAllocationOf(group)
  },
)

watch(
  () => envelopeForm.value.frequency,
  (frequency) => {
    if (!envelopeEditId.value) {
      envelopeForm.value.validFrom = getPeriodStartDate(new Date(), frequency)
    }
  },
)

// Eine Meldung gilt fuer den Stand, auf den sie sich bezog; wer weiter
// tippt, soll keine veraltete sehen.
watch(envelopeForm, () => { envelopeError.value = null }, { deep: true })

function validateEnvelope(): string | null {
  const form = envelopeForm.value
  if (!form.name.trim()) return 'Bitte einen Namen eingeben.'
  if (form.allocationSource === 'FIXED' && !form.amount) {
    return form.group === 'SAVINGS' ? 'Bitte eine Rate eingeben oder unter „Mehr“ die Zuteilung ausschalten.' : 'Bitte einen Betrag je Periode eingeben.'
  }
  return null
}

async function saveEnvelope() {
  envelopeError.value = validateEnvelope()
  if (envelopeError.value) return
  envelopeSaving.value = true
  try {
    const isEdit = Boolean(envelopeEditId.value)
    // Ein neuer Betrag wirkt ab der naechsten noch nicht gebuchten Periode
    // (ADR-0005); Frequenz und Start sind nach dem Anlegen fest.
    const rule = {
      name: envelopeForm.value.name.trim(),
      group: envelopeForm.value.group,
      allocationSource: envelopeForm.value.allocationSource,
      allocationAmount: envelopeForm.value.allocationSource === 'FIXED' ? envelopeForm.value.amount : null,
      targetAmount: envelopeForm.value.targetAmount || null,
      targetDate: envelopeForm.value.targetAmount && envelopeForm.value.targetDate
        ? formatDateToInputString(envelopeForm.value.targetDate)
        : null,
      // Ohne Konten nicht mitschicken: Die Bindung bleibt dann, wie sie ist.
      ...(accounts.value.length > 0
        ? { accountIds: envelopeForm.value.accountIds, primaryAccountId: envelopeForm.value.primaryAccountId }
        : {}),
    }
    if (envelopeEditId.value) {
      await $fetch(`/api/households/${props.householdId}/envelopes/${envelopeEditId.value}`, { method: 'PATCH', body: rule })
    } else {
      await $fetch(`/api/households/${props.householdId}/envelopes`, {
        method: 'POST',
        body: {
          ...rule,
          frequency: envelopeForm.value.allocationSource === 'NONE' ? 'MONTHLY' : envelopeForm.value.frequency,
          balanceSince: formatDateToInputString(
            envelopeForm.value.allocationSource === 'NONE'
              ? getPeriodStartDate(envelopeForm.value.validFrom, 'MONTHLY')
              : envelopeForm.value.validFrom,
          ),
        },
      })
    }
    envelopeDialogOpen.value = false
    emit('changed')
    emit('notice', { severity: 'success', text: isEdit ? 'Umschlag wurde aktualisiert.' : 'Umschlag wurde angelegt.' })
  } catch (error: any) {
    envelopeError.value = 'Umschlag konnte nicht gespeichert werden: ' + (error.statusMessage || error.message)
  } finally {
    envelopeSaving.value = false
  }
}

// === Löschen ==========================================================
const deletingId = ref<string | null>(null)

async function remove(envelope: EnvelopeItem) {
  // ConfirmSheet (issue #51): kein Undo fuer Umschläge, also ist der Sheet
  // die einzige Sicherung gegen Fehlklicks.
  const ok = await confirm.ask({
    title: 'Umschlag löschen?',
    message: `„${envelope.name}" wird endgültig entfernt. Das geht nur, solange noch nichts darauf gebucht wurde — sonst den Umschlag stattdessen schließen.`,
    tone: 'danger',
    confirmLabel: 'Endgültig löschen',
  })
  if (!ok) return

  deletingId.value = envelope.id
  try {
    await $fetch(`/api/households/${props.householdId}/envelopes/${envelope.id}`, { method: 'DELETE' })
    emit('deleted', envelope.id)
    emit('changed')
    emit('notice', { severity: 'success', text: `„${envelope.name}" wurde gelöscht.` })
  } catch (error: any) {
    // ADR-0004: 409 = Umschlag hat Buchungen, Umbuchungen oder Vorgaenger.
    emit('notice', error.statusCode === 409
      ? { severity: 'warn', text: `„${envelope.name}" hat bereits Buchungen und kann nicht gelöscht werden. Schließe ihn stattdessen.` }
      : { severity: 'error', text: 'Umschlag konnte nicht gelöscht werden: ' + (error.statusMessage || error.message) })
  } finally {
    deletingId.value = null
  }
}

// === Schließen ========================================================
// Stichtag (Periodenbeginn) + Pflicht-Ziel, auch "Zu verteilen" (ADR-0005).
// Default ist der naechste
// Periodenbeginn, damit die laufende Periode noch genutzt wird.
const closeDialogOpen = ref(false)
const closeSaving = ref(false)
const closeError = ref<string | null>(null)
const closeForm = ref({
  envelopeId: '',
  closedAt: new Date() as Date | null,
  targetId: null as string | null,
})
const closingEnvelope = computed(() => envelopesById.value.get(closeForm.value.envelopeId) ?? null)
const closeDialogHeader = computed(() => `„${closingEnvelope.value?.name ?? ''}“ schließen`)
// Ziel: "Zu verteilen" oder ein anderer Umschlag, der am Stichtag noch offen
// ist; Zyklen lehnt der Server ab. Eigener Wert statt '', weil das Ziel bewusst gewaehlt
// sein muss und '' im Select wie "nichts gewaehlt" aussaehe.
const UNASSIGNED_TARGET = 'unassigned'
const closeTargetOptions = computed(() => [
  { label: 'Zu verteilen', value: UNASSIGNED_TARGET },
  ...props.envelopes
    .filter((envelope) => envelope.id !== closeForm.value.envelopeId && (!envelope.closedAt || (closeForm.value.closedAt && isEnvelopeOpenOn(envelope, closeForm.value.closedAt))))
    .map((envelope) => ({ label: envelope.name, value: envelope.id, group: envelope.group })),
])

function openClose(envelope: EnvelopeItem) {
  closeForm.value = {
    envelopeId: envelope.id,
    closedAt: getNextPeriodStartDate(new Date(), envelope.frequency),
    targetId: null,
  }
  closeError.value = null
  closeDialogOpen.value = true
}

async function saveClose() {
  if (!closingEnvelope.value) return
  if (!closeForm.value.closedAt) {
    closeError.value = 'Bitte ein Datum wählen, zu dem geschlossen wird.'
    return
  }
  if (!closeForm.value.targetId) {
    closeError.value = 'Bitte ein Ziel wählen — der Saldo darf nicht verschwinden.'
    return
  }
  closeSaving.value = true
  closeError.value = null
  try {
    await $fetch(`/api/households/${props.householdId}/envelopes/${closingEnvelope.value.id}/close`, {
      method: 'POST',
      body: {
        closedAt: formatDateToInputString(closeForm.value.closedAt),
        carryoverToEnvelopeId: closeForm.value.targetId === UNASSIGNED_TARGET ? null : closeForm.value.targetId,
      },
    })
    closeDialogOpen.value = false
    emit('changed')
    emit('notice', { severity: 'success', text: `„${closingEnvelope.value?.name ?? 'Umschlag'}" wurde geschlossen.` })
  } catch (error: any) {
    const reason = error.data?.data?.reason
    closeError.value = reason === 'active-plans'
      ? 'An diesem Umschlag hängen noch Pläne, die über dieses Datum hinaus laufen. Bitte zuerst umhängen oder beenden.'
      : reason === 'carryover-cycle'
        ? 'Das Ziel fließt selbst schon in diesen Umschlag. Bitte ein anderes Ziel wählen.'
        : error.statusCode === 409
          ? 'Es gibt Buchungen ab diesem Datum. Bitte zuerst auf einen anderen Umschlag umhängen oder ein späteres Datum wählen.'
          : 'Umschlag konnte nicht geschlossen werden: ' + (error.statusMessage || error.message)
  } finally {
    closeSaving.value = false
  }
}

defineExpose({ openCreate, openEdit, openClose, remove, deletingId })
</script>

<template>
  <FormDialog
    v-model:visible="envelopeDialogOpen"
    :header="envelopeEditId ? 'Umschlag bearbeiten' : 'Umschlag anlegen'"
    :submit-label="envelopeEditId ? 'Umschlag aktualisieren' : 'Umschlag anlegen'"
    :saving="envelopeSaving"
    @save="saveEnvelope"
    @cancel="envelopeDialogOpen = false"
  >
    <EnvelopeForm
      v-model="envelopeForm"
      :currency="currency"
      :frequency-locked="Boolean(envelopeEditId)"
      :accounts="accounts"
      :balance="editBalance"
    />
    <Message v-if="envelopeError" severity="error" variant="simple" role="alert">{{ envelopeError }}</Message>
  </FormDialog>

  <!-- ADR-0004: Umschlag schließen — Saldo fließt per Verweis ins Ziel. -->
  <FormDialog
    v-model:visible="closeDialogOpen"
    :header="closeDialogHeader"
    submit-label="Umschlag schließen"
    submit-severity="danger"
    :saving="closeSaving"
    @save="saveClose"
    @cancel="closeDialogOpen = false"
  >
    <!-- ADR-0004: Wiederoeffnen ist nicht vorgesehen — das muss vor dem Klick klar sein. -->
    <Message severity="warn" variant="simple" class="dialog-irreversible">
      Schließen ist nicht umkehrbar: Ein geschlossener Umschlag lässt sich nicht wieder öffnen.
    </Message>
    <p class="dialog-hint">
      Ab diesem Tag bekommt der Umschlag keine Zuteilungen mehr und nimmt keine Buchungen mehr an.
      Sein Saldo ({{ formatMoney(balanceOf(closingEnvelope)) }}) fließt ins Ziel — auch spätere Korrekturen von Buchungen davor.
      Für einen Wechsel der Frequenz zuerst den neuen Umschlag anlegen, dann den alten hinein schließen.
    </p>
    <FormFieldRow label="Schließen zum" html-for="close-date">
      <DatePicker id="close-date" v-model="closeForm.closedAt" show-icon date-format="dd.mm.yy" />
    </FormFieldRow>
    <FormFieldRow label="Ziel" html-for="close-target" wide>
      <EnvelopeSelect
        id="close-target"
        v-model="closeForm.targetId"
        :options="closeTargetOptions"
        option-label="label"
        option-value="value"
        placeholder="Ziel wählen"
      />
    </FormFieldRow>
    <Message v-if="closeError" severity="error" variant="simple">{{ closeError }}</Message>
  </FormDialog>
</template>

<style scoped>
.dialog-hint {
  margin: 0 0 12px;
  color: var(--color-text-muted);
  font-size: 0.85rem;
}

.dialog-irreversible {
  margin-bottom: 8px;
}
</style>
