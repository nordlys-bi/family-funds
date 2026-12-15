<!--
  PlanRow — eine Planzeile mit Status und den zwei Wegen zum Abhaken (issue #201,
  Entscheidung Q3), genutzt auf der Seite "Planung" und auf der
  Umschlag-Detailseite (#202).

  mode "month": Status im Monat (offen/ueberfaellig/bezahlt); Plaene ohne
  Faelligkeit im Monat (Status "none") zeigen ihre naechste Faelligkeit.
  mode "all": naechste Faelligkeit und Betrag je Rhythmus, keine Haekchen.

  Bearbeiten/Loeschen: ab 640px als Buttons, mobil per Swipe (#132).
  Die Dialoge selbst liegen in PlanDialogs; die Zeile meldet nur Events.
-->
<script setup lang="ts">
import { computed } from 'vue'
import { frequencyUnit, partialText, type PlanMonthItem } from '~/utils/plan-month'

const props = withDefaults(defineProps<{
  plan: PlanMonthItem
  mode: 'month' | 'all'
  currency: string
  canManage: boolean
  canBookNow: boolean
  booking?: boolean
  /** Umschlag-Link ausblenden, wenn die Zeile schon auf dessen Seite steht. */
  showEnvelope?: boolean
}>(), { booking: false, showEnvelope: true })

const emit = defineEmits<{
  bookNow: [plan: PlanMonthItem]
  mark: [plan: PlanMonthItem]
  edit: [plan: PlanMonthItem]
  remove: [plan: PlanMonthItem]
}>()

const { swipeDisabled } = useListSwipe()

const formatMoney = (value: number) => formatMoneyFromCents(value, props.currency)
const shortDate = (value: string) => new Date(value).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })

const sign = computed(() => (props.plan.kind === 'income' ? '+' : '−'))
const isOpen = computed(() => props.plan.status === 'open' || props.plan.status === 'overdue')
const showMonthStatus = computed(() => props.mode === 'month' && props.plan.status !== 'none')

/** Rhythmus-Text bei nicht-monatlichen Plaenen, mit Monatsbetrag. */
const rhythmText = computed(() => {
  const plan = props.plan
  if (plan.frequency === 'MONTHLY') return null
  if (plan.frequency === 'ONCE') return 'Einmalig'
  const perMonth = Math.round(plan.amount * monthlyFrequencyFactor(plan.frequency))
  return `${frequencyLabel(plan.frequency)} · ${formatMoney(perMonth)} / Monat`
})

const statusText = computed(() => {
  const plan = props.plan
  if (plan.status === 'paid') return plan.kind === 'income' ? 'erhalten' : 'bezahlt'
  if (!plan.nextOpenDate) return null
  return plan.status === 'overdue' ? `überfällig seit ${shortDate(plan.nextOpenDate)}` : `fällig ${shortDate(plan.nextOpenDate)}`
})

const nextText = computed(() => (props.plan.nextDueDate ? `nächste Fälligkeit ${formatPlanningDate(props.plan.nextDueDate)}` : 'ausgelaufen'))

const amountUnit = computed(() => {
  const unit = frequencyUnit(props.plan.frequency)
  return props.mode === 'all' && unit ? ` / ${unit}` : ''
})

const bookNowTitle = computed(() => (props.canBookNow
  ? `${props.plan.name} sofort ${props.plan.kind === 'income' ? 'als erhalten' : 'als bezahlt'} buchen`
  : `Für „Sofort buchen“ braucht der Plan ein Konto („${props.plan.kind === 'income' ? 'Eingang auf' : 'Bezahlt mit'}“). Über den Stift geht es auch so.`))
</script>

<template>
  <SwipeableListItem
    :disabled="swipeDisabled || !canManage"
    swipe-right-icon="pi pi-pen-to-square"
    swipe-right-label="Bearbeiten"
    swipe-left-icon="pi pi-trash"
    swipe-left-label="Löschen"
    swipe-left-severity="danger"
    @swipe-right="emit('edit', plan)"
    @swipe-left="emit('remove', plan)"
  >
    <ItemCard :hover-actions="false" :class="{ 'plan-row--done': mode === 'month' && plan.status === 'paid' }">
      <template #main>
        <span class="plan-row__title">{{ plan.name }}</span>
        <span class="plan-row__sub">
          <template v-if="showEnvelope">
            <NuxtLink v-if="plan.envelopeId" :to="`/budgeting/envelopes/${plan.envelopeId}`" class="plan-row__envelope">{{ plan.envelopeName }}</NuxtLink>
            <span v-else>Zu verteilen</span>
          </template>
          <template v-if="showMonthStatus">
            <span v-if="statusText" class="plan-row__status" :class="`plan-row__status--${plan.status}`">
              <i v-if="plan.status === 'paid'" class="pi pi-check" aria-hidden="true" />
              {{ statusText }}
            </span>
            <span v-if="partialText(plan)">{{ partialText(plan) }}</span>
          </template>
          <span v-else :class="{ 'plan-row__ended': !plan.nextDueDate }">{{ nextText }}</span>
          <span v-if="rhythmText">{{ rhythmText }}</span>
        </span>
      </template>
      <!-- Betrag und Haekchen gemeinsam im Aside: als #actions landeten die
           Haekchen mobil in einer eigenen Fusszeile unter dem Betrag. -->
      <template #aside>
        <span class="plan-row__aside">
          <span class="plan-row__amount">{{ sign }} {{ formatMoney(plan.amount) }}{{ amountUnit }}</span>
          <span v-if="mode === 'month' && isOpen" class="plan-row__ticks">
            <Button
              icon="pi pi-check"
              rounded
              outlined
              size="small"
              :severity="plan.status === 'overdue' ? 'warn' : 'secondary'"
              :disabled="!canBookNow"
              :loading="booking"
              :aria-label="bookNowTitle"
              :title="bookNowTitle"
              @click="emit('bookNow', plan)"
            />
            <Button
              rounded
              text
              size="small"
              severity="secondary"
              class="plan-row__tick-edit"
              :aria-label="`${plan.name}: vor dem Buchen anpassen`"
              title="Vor dem Buchen anpassen"
              @click="emit('mark', plan)"
            >
              <i class="pi pi-check" aria-hidden="true" />
              <i class="pi pi-pencil plan-row__pen" aria-hidden="true" />
            </Button>
          </span>
        </span>
      </template>
      <template v-if="canManage" #actions-desktop>
        <Button icon="pi pi-pen-to-square" severity="secondary" size="small" text :aria-label="`${plan.name} bearbeiten`" @click="emit('edit', plan)" />
        <Button icon="pi pi-trash" severity="danger" size="small" text :aria-label="`${plan.name} löschen`" @click="emit('remove', plan)" />
      </template>
    </ItemCard>
  </SwipeableListItem>
</template>

<style scoped>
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
</style>
