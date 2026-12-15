<!--
  /budgeting/plans — Seite "Planung" (issue #201, ADR-0005 Nachtrag 15.12.2026).

  Beantwortet "Was muss diesen Monat raus oder rein?": standardmaessig die
  Monatsansicht mit den im Monat faelligen Fixkosten und Einnahmen, abhakbar mit
  einem Klick oder ueber den vorbelegten Dialog. "Alle Pläne" zeigt jeden Plan
  mit seiner naechsten Faelligkeit zum Verwalten.

  Monat und Ansicht stehen in der URL (`?month=YYYY-MM&view=all`), damit der
  Handlungsbedarf im Dashboard direkt hierher verlinken kann.
-->
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { currentMonthYYYYMM, isValidMonthYYYYMM } from '~/utils/month-filter'
import {
  allPlans,
  frequencyUnit,
  monthPlans,
  openAmount,
  partialText,
  type PlanKind,
  type PlanMonthItem,
} from '~/utils/plan-month'

type PlanResponse = { month: string; hasAccounts: boolean; plans: PlanMonthItem[] }
type View = 'month' | 'all'

const route = useRoute()
const router = useRouter()
const { activeHousehold, canManageHousehold } = useHousehold()
// Swipe (rechts = bearbeiten, links = loeschen) nur mobil und nur fuer Owner (issue #132).
const { swipeDisabled } = useListSwipe()

const householdId = computed(() => activeHousehold.value?.id ?? null)
const currency = computed(() => activeHousehold.value?.currency ?? 'EUR')
const formatMoney = (value: number) => formatMoneyFromCents(value, currency.value)

const month = ref(isValidMonthYYYYMM(route.query.month) ? String(route.query.month) : currentMonthYYYYMM())
const view = ref<View>(route.query.view === 'all' ? 'all' : 'month')
const viewOptions = [
  { value: 'month' as const, label: 'Monat' },
  { value: 'all' as const, label: 'Alle Pläne' },
]

const data = ref<PlanResponse | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)
const dialogs = ref<{
  openCreate: (kind: PlanKind) => void
  openEdit: (plan: PlanMonthItem) => void
  openMark: (plan: PlanMonthItem) => void
  bookNow: (plan: PlanMonthItem) => void
  remove: (plan: PlanMonthItem) => void
  canBookNow: (plan: PlanMonthItem) => boolean
  bookingId: string | null
} | null>(null)

async function load() {
  if (!householdId.value) {
    loading.value = false
    return
  }
  loadError.value = null
  try {
    data.value = await $fetch<PlanResponse>(`/api/households/${householdId.value}/plans`, { query: { month: month.value } })
  } catch (error: any) {
    loadError.value = 'Pläne konnten nicht geladen werden: ' + (error.statusMessage || error.message)
  } finally {
    loading.value = false
  }
}

onMounted(load)
watch(householdId, load)
// Der globale Erfassen-Dialog kann eine Buchung zu einem Plan anlegen.
watch(useQuickCapture().savedTick, load)

function syncQuery() {
  router.replace({ query: { ...(month.value !== currentMonthYYYYMM() ? { month: month.value } : {}), ...(view.value === 'all' ? { view: 'all' } : {}) } })
}

function onMonthChange(value: string) {
  month.value = value
  syncQuery()
  load()
}

function onViewChange(value: View) {
  view.value = value
  syncQuery()
}

const sections = computed(() => {
  const plans = data.value?.plans ?? []
  const pick = view.value === 'month' ? monthPlans : allPlans
  return [
    { kind: 'fixedCost' as const, title: 'Fixkosten', sign: '−', empty: view.value === 'month' ? 'In diesem Monat sind keine Fixkosten fällig.' : 'Noch keine Fixkostenpläne angelegt.', items: pick(plans, 'fixedCost') },
    { kind: 'income' as const, title: 'Einnahmen', sign: '+', empty: view.value === 'month' ? 'In diesem Monat ist keine Einnahme fällig.' : 'Noch keine Einnahmenpläne angelegt.', items: pick(plans, 'income') },
  ]
})

const hasPlans = computed(() => (data.value?.plans.length ?? 0) > 0)

function openBadge(items: PlanMonthItem[], kind: PlanKind) {
  if (view.value !== 'month') return `${items.length}`
  const open = openAmount(items)
  if (open === 0) return items.length > 0 ? (kind === 'income' ? 'alles erhalten' : 'alles bezahlt') : ''
  return `noch offen ${formatMoney(open)}`
}

const shortDate = (value: string) => new Date(value).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })

/** Rhythmus-Text: "1.200,00 € / Monat"; bei nicht-monatlichen Plaenen mit Monatsbetrag. */
function rhythmText(plan: PlanMonthItem) {
  if (plan.frequency === 'MONTHLY') return null
  if (plan.frequency === 'ONCE') return 'Einmalig'
  const perMonth = Math.round(plan.amount * monthlyFrequencyFactor(plan.frequency))
  return `${frequencyLabel(plan.frequency)} · ${formatMoney(perMonth)} / Monat`
}

function statusText(plan: PlanMonthItem) {
  const verb = plan.kind === 'income' ? 'erhalten' : 'bezahlt'
  if (plan.status === 'paid') return verb
  if (!plan.nextOpenDate) return null
  return plan.status === 'overdue' ? `überfällig seit ${shortDate(plan.nextOpenDate)}` : `fällig ${shortDate(plan.nextOpenDate)}`
}

function nextText(plan: PlanMonthItem) {
  return plan.nextDueDate ? `nächste Fälligkeit ${formatPlanningDate(plan.nextDueDate)}` : 'ausgelaufen'
}

function amountUnit(plan: PlanMonthItem) {
  const unit = frequencyUnit(plan.frequency)
  return view.value === 'all' && unit ? ` / ${unit}` : ''
}

const bookNowTitle = (plan: PlanMonthItem) => (dialogs.value?.canBookNow(plan)
  ? `${plan.name} sofort ${plan.kind === 'income' ? 'als erhalten' : 'als bezahlt'} buchen`
  : `Für „Sofort buchen“ braucht der Plan ein Konto („${plan.kind === 'income' ? 'Eingang auf' : 'Bezahlt mit'}“). Über den Stift geht es auch so.`)
</script>

<template>
  <ListPageShell title="Planung">
    <template #segment>
      <SelectButton
        :model-value="view"
        :options="viewOptions"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        aria-label="Ansicht"
        @update:model-value="onViewChange"
      />
    </template>
    <template #toolbar>
      <MonthSwitcher v-if="view === 'month'" :model-value="month" :loading="loading" @update:model-value="onMonthChange" />
      <span v-else />
      <!-- Issue #99: ein Anlegen-Button pro Seite; ohne Plaene hat der im EmptyState Vorrang. -->
      <Button v-if="canManageHousehold && hasPlans" label="Plan anlegen" icon="pi pi-plus" @click="dialogs?.openCreate('fixedCost')" />
    </template>

    <p v-if="activeHousehold && !canManageHousehold" class="role-hint">
      Pläne anlegen und ändern kann nur der Owner. Abhaken geht für alle.
    </p>

    <Message v-if="loadError" severity="error" variant="simple">{{ loadError }}</Message>

    <PlanDialogs ref="dialogs" :has-accounts="data?.hasAccounts ?? false" @changed="load" />

    <EmptyState
      :loading="loading"
      :no-household="!loading && !activeHousehold"
      loading-title="Pläne werden geladen"
      loading-text="Wir holen Fixkosten, Einnahmen und was davon fällig ist."
    />

    <EmptyState
      v-if="!loading && activeHousehold && data && !hasPlans"
      variant="first-time"
      icon="pi pi-calendar"
      icon-tone="accent"
      headline="Noch keine Pläne"
      :description="canManageHousehold
        ? 'Lege wiederkehrende Fixkosten und Einnahmen an – Miete, Strom, Gehalt. Hier hakst du sie dann jeden Monat ab.'
        : 'Ein Owner des Haushalts kann Fixkosten und Einnahmen als Pläne anlegen.'"
      :cta="canManageHousehold ? { label: 'Plan anlegen', onClick: () => dialogs?.openCreate('fixedCost'), severity: 'primary' } : undefined"
    />

    <template v-if="!loading && data && hasPlans">
      <ListPanel
        v-for="section in sections"
        :key="section.kind"
        :title="section.title"
        :badge="openBadge(section.items, section.kind)"
        compact
      >
        <template v-if="canManageHousehold" #actions>
          <Button
            :label="section.kind === 'income' ? 'Einnahme' : 'Fixkosten'"
            icon="pi pi-plus"
            size="small"
            severity="secondary"
            text
            :aria-label="section.kind === 'income' ? 'Einnahmenplan anlegen' : 'Fixkostenplan anlegen'"
            @click="dialogs?.openCreate(section.kind)"
          />
        </template>

        <SwipeableListItem
          v-for="plan in section.items"
          :key="plan.id"
          :disabled="swipeDisabled"
          swipe-right-icon="pi pi-pen-to-square"
          swipe-right-label="Bearbeiten"
          swipe-left-icon="pi pi-trash"
          swipe-left-label="Löschen"
          swipe-left-severity="danger"
          @swipe-right="dialogs?.openEdit(plan)"
          @swipe-left="dialogs?.remove(plan)"
        >
          <ItemCard :hover-actions="false" :class="{ 'plan-row--done': view === 'month' && plan.status === 'paid' }">
            <template #main>
              <span class="plan-row__title">{{ plan.name }}</span>
              <span class="plan-row__sub">
                <NuxtLink v-if="plan.envelopeId" :to="`/budgeting/envelopes/${plan.envelopeId}`" class="plan-row__envelope">{{ plan.envelopeName }}</NuxtLink>
                <span v-else>Zu verteilen</span>
                <template v-if="view === 'month'">
                  <span
                    v-if="statusText(plan)"
                    class="plan-row__status"
                    :class="`plan-row__status--${plan.status}`"
                  >
                    <i v-if="plan.status === 'paid'" class="pi pi-check" aria-hidden="true" />
                    {{ statusText(plan) }}
                  </span>
                  <span v-if="partialText(plan)">{{ partialText(plan) }}</span>
                </template>
                <span v-else :class="{ 'plan-row__ended': !plan.nextDueDate }">{{ nextText(plan) }}</span>
                <span v-if="rhythmText(plan)">{{ rhythmText(plan) }}</span>
              </span>
            </template>
            <!-- Betrag und die zwei Wege zum Abhaken (Entscheidung Q3) stehen gemeinsam
                 im Aside: Haekchen bucht sofort, Haekchen mit Stift oeffnet den
                 vorbelegten Dialog. Als #actions landeten sie mobil in einer eigenen
                 Fusszeile unter dem Betrag und verdoppelten die Zeilenhoehe. -->
            <template #aside>
              <span class="plan-row__aside">
                <span class="plan-row__amount">{{ section.sign }} {{ formatMoney(plan.amount) }}{{ amountUnit(plan) }}</span>
                <span v-if="view === 'month' && (plan.status === 'open' || plan.status === 'overdue')" class="plan-row__ticks">
                  <Button
                    icon="pi pi-check"
                    rounded
                    outlined
                    size="small"
                    :severity="plan.status === 'overdue' ? 'warn' : 'secondary'"
                    :disabled="!dialogs?.canBookNow(plan)"
                    :loading="dialogs?.bookingId === plan.id"
                    :aria-label="bookNowTitle(plan)"
                    :title="bookNowTitle(plan)"
                    @click="dialogs?.bookNow(plan)"
                  />
                  <Button
                    rounded
                    text
                    size="small"
                    severity="secondary"
                    class="plan-row__tick-edit"
                    :aria-label="`${plan.name}: vor dem Buchen anpassen`"
                    title="Vor dem Buchen anpassen"
                    @click="dialogs?.openMark(plan)"
                  >
                    <i class="pi pi-check" aria-hidden="true" />
                    <i class="pi pi-pencil plan-row__pen" aria-hidden="true" />
                  </Button>
                </span>
              </span>
            </template>
            <!-- Bearbeiten/Loeschen nur ab 640px als Buttons; mobil per Swipe (#132). -->
            <template v-if="canManageHousehold" #actions-desktop>
              <Button icon="pi pi-pen-to-square" severity="secondary" size="small" text :aria-label="`${plan.name} bearbeiten`" @click="dialogs?.openEdit(plan)" />
              <Button icon="pi pi-trash" severity="danger" size="small" text :aria-label="`${plan.name} löschen`" @click="dialogs?.remove(plan)" />
            </template>
          </ItemCard>
        </SwipeableListItem>

        <div v-if="section.items.length === 0" class="plan-empty">{{ section.empty }}</div>
      </ListPanel>
    </template>
  </ListPageShell>
</template>

<style scoped>
.role-hint {
  margin: 0 0 0.75rem;
  color: var(--color-text-muted);
  font-size: 0.85rem;
}

.plan-row__title {
  font-weight: 600;
  font-size: 0.92rem;
  color: var(--color-text-primary);
}

.plan-row__sub {
  display: flex;
  flex-wrap: wrap;
  gap: 0 0.6rem;
  align-items: center;
  color: var(--color-text-muted);
  font-size: 0.8rem;
}

.plan-row__envelope {
  color: inherit;
  text-decoration: underline;
  text-decoration-color: var(--color-border-default);
  text-underline-offset: 2px;
}

.plan-row__status--overdue {
  color: var(--color-accent-warning-text);
  font-weight: 600;
}

.plan-row__status--paid {
  color: var(--color-accent-success-text);
}

.plan-row__ended {
  font-style: italic;
}

.plan-row__amount {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-primary);
  white-space: nowrap;
}

.plan-row--done {
  opacity: 0.6;
}

.plan-row__aside {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.5rem;
}

.plan-row__ticks {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.plan-row__tick-edit {
  position: relative;
}

.plan-row__pen {
  position: absolute;
  right: 0.15rem;
  bottom: 0.15rem;
  font-size: 0.55rem;
}

.plan-empty {
  padding: 16px;
  border-radius: 10px;
  border: 1px dashed var(--color-border-default);
  color: var(--color-text-muted);
  text-align: center;
  font-size: 0.85rem;
}
</style>
