<!--
  EnvelopeEventRow — eine Zeile der Ereignisliste auf der Umschlag-Detailseite
  (#204). Zuteilungen, Umbuchungen, Ausgaben und Einnahmen sind gleich
  aufgebaut; automatische Eintraege (Uebertrag) sind gedaempft und ohne Aktionen.

  Bedienung wie auf der Buchungsseite (expenses.vue): ab 640px Icon-Buttons
  Bearbeiten/Loeschen, mobil Tippen → Menue (die Seite haelt EIN geteiltes
  Menue, die Zeile meldet nur `menu`) und Wischen (rechts bearbeiten, links
  loeschen). Was "Loeschen" heisst, bestimmt die Seite (`removeLabel`): bei
  Zuteilungen "Aussetzen (0 €)", denn die werden nie geloescht (ADR-0005).
-->
<script setup lang="ts">
import { computed } from 'vue'
import { MOBILE_LIST_QUERY } from '~/composables/useListSwipe'
import type { EnvelopeHistoryEntry } from '~/types/envelope'

const props = withDefaults(defineProps<{
  entry: EnvelopeHistoryEntry
  title: string
  /** Zweite Zeile: Notiz, Umschlag der Kette o. Ae. */
  detail?: string | null
  amountText: string
  canEdit?: boolean
  canRemove?: boolean
  removeLabel?: string
  highlighted?: boolean
}>(), { detail: null, canEdit: false, canRemove: false, removeLabel: 'Löschen', highlighted: false })

const emit = defineEmits<{
  edit: [entry: EnvelopeHistoryEntry]
  remove: [entry: EnvelopeHistoryEntry]
  menu: [event: Event, entry: EnvelopeHistoryEntry]
}>()

const ICONS: Record<EnvelopeHistoryEntry['type'], string> = {
  allocation: 'pi pi-plus-circle',
  income: 'pi pi-plus',
  expense: 'pi pi-shopping-cart',
  transfer: 'pi pi-arrow-right-arrow-left',
  carryover: 'pi pi-link',
}

const isMobile = useMediaQuery(MOBILE_LIST_QUERY)
const hasActions = computed(() => props.canEdit || props.canRemove)
const isAutomatic = computed(() => props.entry.type === 'carryover')
const shortDate = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })

function onTap(event: Event) {
  if (isMobile.value && hasActions.value) emit('menu', event, props.entry)
}
</script>

<template>
  <SwipeableListItem
    :disabled="!isMobile || !hasActions"
    swipe-right-icon="pi pi-pen-to-square"
    swipe-right-label="Bearbeiten"
    :swipe-left-icon="entry.type === 'allocation' ? 'pi pi-pause' : 'pi pi-trash'"
    :swipe-left-label="removeLabel"
    @swipe-right="canEdit && emit('edit', entry)"
    @swipe-left="canRemove && emit('remove', entry)"
  >
    <div
      class="event-row"
      :class="[`event-row--${entry.type}`, { 'is-automatic': isAutomatic, 'is-highlighted': highlighted, 'is-tappable': isMobile && hasActions }]"
      :role="isMobile && hasActions ? 'button' : undefined"
      :tabindex="isMobile && hasActions ? 0 : undefined"
      :aria-label="isMobile && hasActions ? `Optionen für ${title} anzeigen` : undefined"
      @click="onTap"
      @keydown.enter="onTap"
      @keydown.space.prevent="onTap"
    >
      <i :class="ICONS[entry.type]" class="event-row__icon" aria-hidden="true" />
      <span class="event-row__text">
        <span class="event-row__title">
          <span class="event-row__date">{{ shortDate(entry.date) }}</span>
          <template v-if="entry.type === 'carryover' && entry.counterpartId">
            Übertrag aus
            <NuxtLink :to="`/budgeting/envelopes/${entry.counterpartId}`" @click.stop>{{ entry.counterpartName ?? 'Vorgänger' }}</NuxtLink>
          </template>
          <template v-else>{{ title }}</template>
        </span>
        <span v-if="detail" class="event-row__detail">{{ detail }}</span>
      </span>
      <span class="event-row__amount" :class="{ 'is-negative': entry.amount < 0 }">{{ amountText }}</span>
      <span v-if="hasActions && !isMobile" class="event-row__actions">
        <Button
          v-if="canEdit"
          icon="pi pi-pen-to-square"
          size="small"
          text
          severity="secondary"
          :aria-label="`${title} bearbeiten`"
          :title="`${title} bearbeiten`"
          @click="emit('edit', entry)"
        />
        <Button
          v-if="canRemove"
          :icon="entry.type === 'allocation' ? 'pi pi-pause' : 'pi pi-trash'"
          size="small"
          text
          :severity="entry.type === 'allocation' ? 'secondary' : 'danger'"
          :aria-label="`${title}: ${removeLabel}`"
          :title="removeLabel"
          @click="emit('remove', entry)"
        />
      </span>
    </div>
  </SwipeableListItem>
</template>

<style scoped>
.event-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.6rem;
  padding: 0.15rem 0.5rem;
  border-radius: var(--radius-md);
  transition: background 0.15s ease;
}

/* Mobil wird die ganze Zeile angetippt: dort volle Touch-Hoehe. Am Desktop
   kompakt, die Icon-Buttons sind die Ziele. */
.event-row.is-tappable {
  min-height: var(--touch-target-min);
  padding-block: 0.35rem;
  cursor: pointer;
}

.event-row.is-highlighted {
  background: var(--color-accent-primary-soft);
}

.event-row.is-automatic {
  opacity: 0.7;
}

.event-row__icon {
  width: 1.1rem;
  text-align: center;
  font-size: 0.85rem;
  color: var(--color-text-muted);
}

.event-row--allocation .event-row__icon {
  color: var(--color-accent-primary-text);
}

.event-row__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.event-row__title {
  font-size: 0.88rem;
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
}

.event-row__title a {
  color: var(--color-accent-primary-text);
}

.event-row__date {
  margin-right: 0.4rem;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-muted);
}

.event-row__detail {
  font-size: 0.78rem;
  color: var(--color-text-muted);
  overflow-wrap: anywhere;
}

.event-row__amount {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: var(--color-accent-success-text);
}

.event-row__amount.is-negative {
  color: var(--color-text-primary);
}

.event-row__actions {
  display: inline-flex;
  gap: 0.1rem;
}

/* Nur am Desktop sichtbar (mobil Tippen/Wischen): kompakter als das globale
   Touch-Minimum, damit die Zeilen niedrig bleiben. */
.event-row__actions :deep(.p-button) {
  width: 1.9rem;
  height: 1.9rem;
  min-width: 0;
  min-height: 0;
  padding: 0;
}
</style>
