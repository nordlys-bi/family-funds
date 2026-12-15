<!--
  Reiter "Einstellungen" der Haushalt-Seite (#206): was nur dieses Geraet
  bzw. die eigene Bedienung betrifft (Darstellung, Onboarding-Tour).
  Vorher unten auf /households/settings.
-->
<script setup lang="ts">
import { ref } from 'vue'
import { useTheme, type ThemePreference } from '~/composables/useTheme'

const THEME_OPTIONS: { label: string; value: ThemePreference }[] = [
  { label: 'System', value: 'system' },
  { label: 'Hell', value: 'light' },
  { label: 'Dunkel', value: 'dark' },
]

const onboarding = useOnboarding()
const { preference: themePreference, setPreference: setThemePreference } = useTheme()
const message = ref<{ severity: 'success'; text: string } | null>(null)

// Issue #16: Tour jederzeit erneut starten (Reset von skipped + completedSteps).
async function restartOnboarding() {
  await onboarding.restartTour()
  message.value = { severity: 'success', text: 'Onboarding-Tour wird erneut gestartet.' }
}
</script>

<template>
  <div class="household-tab">
    <Message v-if="message" :severity="message.severity" variant="simple">{{ message.text }}</Message>

    <article class="settings-card">
      <h3 class="settings-help-title">Darstellung</h3>
      <p class="settings-help-text">
        Folgt standardmäßig dem Farbschema deines Geräts. Du kannst Hell oder
        Dunkel aber auch fest einstellen – die Wahl gilt nur auf diesem Gerät.
      </p>
      <SelectButton
        :model-value="themePreference"
        :options="THEME_OPTIONS"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        aria-label="Darstellung"
        @update:model-value="setThemePreference"
      />
    </article>

    <article class="settings-card">
      <h3 class="settings-help-title">Hilfe</h3>
      <p class="settings-help-text">
        Du kannst die 4-Schritte-Onboarding-Tour jederzeit erneut durchlaufen, um
        die wichtigsten Funktionen von Family Funds kennenzulernen.
      </p>
      <div>
        <Button label="Onboarding-Tour wiederholen" icon="pi pi-replay" severity="secondary" outlined size="small" @click="restartOnboarding" />
      </div>
    </article>
  </div>
</template>
