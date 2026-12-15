<!--
  DashboardUnassignedCard — "Zu verteilen" (ADR-0005): das freie Geld des
  Haushalts als Hauptzahl, darunter was fuer den Rest des Monats schon
  vorgemerkt ist. Ersetzt die fruehere Liquiditaets-Karte: Was in Umschlaegen
  liegt, zeigen die Umschlaege selbst; offen ist die Frage "Wie viel kann ich
  noch verteilen?". Ein Klick oeffnet direkt die Umbuchung.
-->
<script setup lang="ts">
import { computed } from 'vue'
import { UNASSIGNED_ENVELOPE } from '~/utils/envelope-options'

const props = defineProps<{
  unassigned: { balance: number; reserved: number; free: number }
  formatMoney: (cents: number) => string
}>()

// #207: Der Screenreader liest den Betrag mit, nicht nur die Aktion.
const ariaLabel = computed(() => {
  const reserved = props.unassigned.reserved > 0 ? `, ${props.formatMoney(props.unassigned.reserved)} vorgemerkt bis Monatsende` : ''
  return `Zu verteilen: ${props.formatMoney(props.unassigned.free)} frei${reserved}. Umbuchen`
})

const quickCapture = useQuickCapture()
// Von der "Zu verteilen"-Karte: Von = Zu verteilen, Nach leer (#203).
const openTransfer = () => quickCapture.open('transfer', { fromEnvelopeId: UNASSIGNED_ENVELOPE })
</script>

<template>
  <button type="button" class="unassigned" :aria-label="ariaLabel" @click="openTransfer">
    <div class="unassigned__head">
      <span class="unassigned__label">Zu verteilen</span>
      <i class="pi pi-arrow-right unassigned__chevron" aria-hidden="true" />
    </div>
    <div class="unassigned__value" :class="{ 'is-negative': unassigned.free < 0 }">{{ formatMoney(unassigned.free) }} frei</div>
    <div v-if="unassigned.reserved > 0" class="unassigned__breakdown">
      <span class="unassigned__part">
        <i class="pi pi-clock unassigned__part-icon" aria-hidden="true" />
        {{ formatMoney(unassigned.reserved) }} vorgemerkt bis Monatsende
      </span>
    </div>
  </button>
</template>

<style scoped>
.unassigned {
  display: block;
  width: 100%;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
  padding: 1rem 1.2rem;
  margin-bottom: 1.25rem;
  background: linear-gradient(135deg, var(--color-accent-primary-soft), var(--color-accent-success-soft));
  border: 1px solid color-mix(in srgb, var(--color-accent-primary) 24%, transparent);
  border-radius: 16px;
  text-decoration: none;
  color: inherit;
  transition: background 0.15s ease, border-color 0.15s ease, transform 0.15s ease;
}

.unassigned:hover {
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--color-accent-primary) 22%, transparent),
    color-mix(in srgb, var(--color-accent-success) 16%, transparent)
  );
  border-color: color-mix(in srgb, var(--color-accent-primary) 36%, transparent);
  transform: translateY(-1px);
}

.unassigned__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.35rem;
}

.unassigned__label {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--color-text-muted);
}

.unassigned__chevron {
  font-size: 0.85rem;
  color: var(--color-text-muted);
  opacity: 0.7;
  transition: opacity 0.15s ease, transform 0.15s ease;
}

.unassigned:hover .unassigned__chevron {
  opacity: 1;
  transform: translateX(2px);
}

.unassigned__value {
  font-size: 1.65rem;
  font-weight: 800;
  letter-spacing: -0.01em;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}

.unassigned__breakdown {
  margin-top: 0.55rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 0.7rem;
  font-size: 0.8rem;
  color: var(--color-text-secondary);
  font-variant-numeric: tabular-nums;
}

.unassigned__part {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.unassigned__part-icon {
  font-size: 0.78rem;
  color: var(--color-accent-primary-text);
}

.unassigned__sep {
  color: var(--color-text-muted);
}

@media (max-width: 640px) {
  .unassigned {
    padding: 0.9rem 1rem;
  }
  .unassigned__value {
    font-size: 1.4rem;
  }
  .unassigned__breakdown {
    font-size: 0.78rem;
  }
}
.unassigned__value.is-negative {
  color: var(--color-accent-danger-text);
}
</style>
