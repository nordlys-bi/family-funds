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
  monthPlans,
  openAmount,
  type PlanKind,
  type PlanMonthItem,
} from '~/utils/plan-month'

type PlanResponse = { month: string; hasAccounts: boolean; plans: PlanMonthItem[] }
type View = 'month' | 'all'

const route = useRoute()
const router = useRouter()
const { activeHousehold, canManageHousehold } = useHousehold()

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

        <PlanRow
          v-for="plan in section.items"
          :key="plan.id"
          :plan="plan"
          :mode="view"
          :currency="currency"
          :can-manage="canManageHousehold"
          :can-book-now="dialogs?.canBookNow(plan) ?? false"
          :booking="dialogs?.bookingId === plan.id"
          @book-now="dialogs?.bookNow($event)"
          @mark="dialogs?.openMark($event)"
          @edit="dialogs?.openEdit($event)"
          @remove="dialogs?.remove($event)"
        />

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

.plan-empty {
  padding: 16px;
  border-radius: 10px;
  border: 1px dashed var(--color-border-default);
  color: var(--color-text-muted);
  text-align: center;
  font-size: 0.85rem;
}
</style>
