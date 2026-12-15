<!--
  DashboardEnvelopeGrid — die oberste Uebersicht des Dashboards: die laufenden
  Ausgaben. Jede Karte bezieht sich auf die eigene, aktuell laufende Periode
  des Umschlags (Woche/Monat/Quartal/Jahr), nicht auf den Kalendermonat.

  #207 (Variante "B2"): Eine Karte zeigt genau Saldo, Trend und
  Periodenstand. Oben Name und ein kleines ＋ (Ausgabe erfassen, Umschlag
  vorbelegt, useQuickCapture), darunter der Saldo gross mit kleinem Verlauf,
  dann ein flacher Balken mit "273 € von 400 € ausgegeben" (bei Sparzielen
  "… gespart"). Ring, Rechenzeile und "kommen bis Monatsende" sind entfallen;
  die Details stehen auf der Detailseite, die ein Klick auf die Karte oeffnet.

  ADR-0005: Die Farbe kommt aus der Bewertung nach Saldo (`severity`), rot
  ist der Saldo nur, wenn er negativ ist.

  2 Karten pro Reihe auf Mobile, mehr auf breiteren Viewports.
-->
<script setup lang="ts">
import { computed } from 'vue'
import type { EnvelopeItem } from '~/types/envelope'

const props = defineProps<{
  envelopes: EnvelopeItem[]
  formatMoney: (cents: number) => string
}>()

const quickCapture = useQuickCapture()

function captureExpense(envelopeId: string) {
  quickCapture.open('expense', { envelopeId })
}

type CardProgress = { percent: number | null; tone: 'ok' | 'warning' | 'over' | 'accent'; text: string }

// Sparziel vor Periode: Wer ein Ziel hat, will wissen, wie weit er ist.
function progressOf(envelope: EnvelopeItem): CardProgress | null {
  const target = envelope.targetAmount ?? 0
  if (envelope.group === 'SAVINGS' && target > 0) {
    const saved = Math.max(0, envelope.balance.balance)
    const percent = Math.round((saved / target) * 100)
    return {
      percent: Math.min(100, percent),
      tone: percent >= 100 ? 'ok' : 'accent',
      text: `${props.formatMoney(saved)} von ${props.formatMoney(target)} gespart`,
    }
  }
  const period = envelope.currentPeriod
  if (!period) return null
  return {
    percent: period.percentUsed ?? null,
    tone: envelope.severity,
    text: `${props.formatMoney(period.spent)} von ${props.formatMoney(period.available)} ausgegeben`,
  }
}

const cards = computed(() => props.envelopes.map((envelope) => ({ envelope, progress: progressOf(envelope) })))
</script>

<template>
  <div v-if="envelopes.length === 0" class="empty">
    Noch keine laufenden Ausgaben — lege einen Umschlag an, um den aktuellen Stand zu sehen.
  </div>
  <div v-else class="grid">
    <article v-for="{ envelope, progress } in cards" :key="envelope.id" class="card" :class="`card--${envelope.severity}`">
      <div class="card__head">
        <!-- Der Link spannt per ::after ueber die ganze Karte; das ＋ liegt darueber. -->
        <NuxtLink :to="`/budgeting/envelopes/${envelope.id}`" class="card__name">{{ envelope.name }}</NuxtLink>
        <button
          type="button"
          class="card__add"
          :aria-label="`Ausgabe für ${envelope.name} erfassen`"
          :title="`Ausgabe für ${envelope.name} erfassen`"
          @click="captureExpense(envelope.id)"
        >
          <i class="pi pi-plus" aria-hidden="true" />
        </button>
      </div>
      <div class="card__balance-row">
        <span class="card__balance" :class="{ 'is-negative': envelope.balance.balance < 0 }">
          <span class="sr-only">Saldo </span>{{ formatMoney(envelope.balance.balance) }}
        </span>
        <EnvelopeBalanceSparkline :values="envelope.balanceTrend" :width="56" :height="22" class="card__trend" />
      </div>
      <div v-if="progress" class="card__progress">
        <ListProgressBar :percent="progress.percent" :tone="progress.tone" />
        <span class="card__progress-text">{{ progress.text }}</span>
      </div>
    </article>
  </div>
</template>

<style scoped>
.empty {
  color: var(--color-text-muted);
  font-size: 0.9rem;
  padding: 0.5rem 0;
}

.grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}

@media (min-width: 640px) {
  .grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (min-width: 1024px) {
  .grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-width: 0;
  padding: 0.65rem 0.7rem 0.7rem;
  background: var(--color-bg-panel-soft);
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-lg);
  transition: border-color 0.15s ease;
}

.card:hover {
  border-color: var(--color-border-strong);
}

.card:focus-within {
  outline: 2px solid var(--color-border-focus);
  outline-offset: 2px;
}

.card--warning {
  border-color: color-mix(in srgb, var(--color-accent-warning) 30%, transparent);
}

.card--over {
  border-color: color-mix(in srgb, var(--color-accent-danger) 32%, transparent);
}

.card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.35rem;
  min-width: 0;
}

.card__name {
  min-width: 0;
  font-weight: 600;
  font-size: 0.85rem;
  line-height: 1.25;
  color: var(--color-text-primary);
  text-decoration: none;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  outline: none;
}

/* Ganze Karte klickbar, ohne den ＋-Button in den Link zu schachteln. */
.card__name::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
}

.card:hover .card__name {
  color: var(--color-accent-primary-text);
}

.card__add {
  position: relative;
  z-index: 1;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.75rem;
  height: 1.75rem;
  margin: -0.2rem -0.25rem 0 0;
  padding: 0;
  border: 1px solid var(--color-border-subtle);
  border-radius: 999px;
  background: var(--color-bg-panel);
  color: var(--color-accent-success-text);
  cursor: pointer;
}

/* Groessere Trefferflaeche als das sichtbare Icon (Touch). */
.card__add::before {
  content: '';
  position: absolute;
  inset: -0.5rem;
}

.card__add:hover {
  background: var(--color-accent-success-soft);
}

.card__add:focus-visible {
  outline: 2px solid var(--color-border-focus);
  outline-offset: 2px;
}

.card__add .pi {
  font-size: 0.7rem;
}

.card__balance-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  min-width: 0;
}

.card__balance {
  min-width: 0;
  font-size: 1.2rem;
  font-weight: 700;
  line-height: 1.1;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card__balance.is-negative {
  color: var(--color-accent-danger-text);
}

.card__trend {
  flex-shrink: 0;
}

.card__progress {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.card__progress-text {
  font-size: 0.72rem;
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}
</style>
