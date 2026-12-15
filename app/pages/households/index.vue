<!--
  Haushalt (#206): eine Seite mit Reitern statt drei Seiten mit
  Ueberschneidungen. Allgemein | Mitglieder | Einstellungen | Mein Profil.
  Der Reiter steht in der URL (?tab=), damit die alten Routen
  /households/members und /households/settings darauf umleiten und Links
  direkt auf einen Reiter zeigen koennen. Der Haushaltswechsel bleibt im Kopf.
-->
<script setup lang="ts">
import { computed } from 'vue'
import Tabs from 'primevue/tabs'
import TabList from 'primevue/tablist'
import Tab from 'primevue/tab'

definePageMeta({ layout: 'default' })

const TABS = [
  { value: 'allgemein', label: 'Allgemein' },
  { value: 'mitglieder', label: 'Mitglieder' },
  { value: 'einstellungen', label: 'Einstellungen' },
  { value: 'profil', label: 'Mein Profil' },
] as const
type TabValue = (typeof TABS)[number]['value']

const route = useRoute()
const router = useRouter()

const activeTab = computed<TabValue>(() => {
  const value = route.query.tab
  return TABS.some((tab) => tab.value === value) ? (value as TabValue) : 'allgemein'
})

function selectTab(value: string | number) {
  // replace: Reiterwechsel sind keine eigenen Verlaufsschritte.
  router.replace({ query: { ...route.query, tab: value === 'allgemein' ? undefined : String(value) } })
}
</script>

<template>
  <ListPageShell title="Haushalt">
    <template #segment>
      <!-- scrollable als Rueckfall fuer sehr schmale Displays (< 360px). -->
      <Tabs :value="activeTab" scrollable class="household-tabs" @update:value="selectTab">
        <TabList>
          <Tab v-for="tab in TABS" :key="tab.value" :value="tab.value">{{ tab.label }}</Tab>
        </TabList>
      </Tabs>
    </template>

    <div class="household-page">
      <HouseholdGeneralTab v-if="activeTab === 'allgemein'" />
      <HouseholdMembersTab v-else-if="activeTab === 'mitglieder'" />
      <HouseholdSettingsTab v-else-if="activeTab === 'einstellungen'" />
      <HouseholdProfileTab v-else />
    </div>
  </ListPageShell>
</template>

<!-- Nicht scoped: gemeinsame Karten der Reiter-Komponenten (vorher auf
     /households/settings). -->
<style>
/* Mobil alle vier Reiter in einer Zeile (bei 343px Inhaltsbreite). */
@media (max-width: 639px) {
  .household-tabs .p-tab {
    padding: 0.7rem 0.55rem;
    font-size: 0.82rem;
  }
}

.household-page .household-tab {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.household-page .settings-card {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  padding: 1.25rem;
  border-radius: 24px;
  border: 1px solid var(--color-border-subtle);
  background: linear-gradient(180deg, var(--color-bg-panel), var(--color-bg-panel-soft));
  box-shadow: 0 18px 40px rgba(2, 6, 23, 0.22);
}

.household-page .settings-row {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  align-items: center;
  padding: 0.7rem 1rem;
  border-radius: 14px;
  background: var(--color-bg-panel-soft);
  border: 1px solid var(--color-border-subtle);
}

.household-page .settings-label {
  color: var(--color-text-muted);
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.household-page .settings-value {
  color: var(--color-text-primary);
  font-size: 1rem;
  font-weight: 600;
}

.household-page .settings-help-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  color: var(--color-text-primary);
}

.household-page .settings-help-text {
  margin: 0;
  font-size: 0.85rem;
  color: var(--color-text-muted);
  line-height: 1.5;
}

.household-page .settings-help-text a {
  color: var(--color-accent-primary-text);
  font-weight: 600;
}
</style>
