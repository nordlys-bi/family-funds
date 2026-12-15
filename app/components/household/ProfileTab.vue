<!--
  Reiter "Mein Profil" der Haushalt-Seite (#206): was nur fuer mich in diesem
  Haushalt gilt. "Mein Standardkonto" (issue #190) lag vorher auf der
  Konten-Seite; jedes Mitglied stellt es selbst ein, nicht nur der Owner.
-->
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { accountErrorText } from '~/utils/account-options'

type ProfileAccount = { id: string; name: string; closedAt: string | null }

const { user } = useAppAuth()
const { activeHousehold, activeHouseholdId } = useHousehold()

const accounts = ref<ProfileAccount[]>([])
const defaultAccountId = ref<string | null>(null)
const loading = ref(false)
const saving = ref(false)
const message = ref<{ severity: 'success' | 'error'; text: string } | null>(null)

async function load() {
  if (!activeHouseholdId.value) return
  loading.value = true
  try {
    const data = await $fetch<{ accounts: ProfileAccount[]; defaultAccountId: string | null }>(
      `/api/households/${activeHouseholdId.value}/accounts`,
    )
    accounts.value = data.accounts
    defaultAccountId.value = data.defaultAccountId
  } catch (error: any) {
    message.value = { severity: 'error', text: 'Konten konnten nicht geladen werden: ' + accountErrorText(error) }
  } finally {
    loading.value = false
  }
}

// Geschlossene Konten nur, wenn eins davon noch als Standard gesetzt ist.
const options = computed(() => [
  { label: 'Keins', value: null as string | null },
  ...accounts.value
    .filter((account) => !account.closedAt || account.id === defaultAccountId.value)
    .map((account) => ({ label: account.name, value: account.id as string | null })),
])

async function saveDefault(accountId: string | null) {
  if (!activeHouseholdId.value) return
  const previous = defaultAccountId.value
  defaultAccountId.value = accountId
  saving.value = true
  try {
    await $fetch(`/api/households/${activeHouseholdId.value}/accounts/default`, { method: 'PATCH', body: { accountId } })
    message.value = { severity: 'success', text: 'Standardkonto gespeichert.' }
  } catch (error: any) {
    defaultAccountId.value = previous
    message.value = { severity: 'error', text: 'Standardkonto konnte nicht gespeichert werden: ' + accountErrorText(error) }
  } finally {
    saving.value = false
  }
}

onMounted(load)
watch(activeHouseholdId, load)
</script>

<template>
  <div class="household-tab">
    <Message v-if="message" :severity="message.severity" variant="simple">{{ message.text }}</Message>

    <article class="settings-card">
      <h3 class="settings-help-title">{{ user?.displayName || user?.email || 'Ich' }}</h3>
      <div class="settings-row">
        <span class="settings-label">Rolle</span>
        <span class="settings-value">{{ activeHousehold ? roleLabel(activeHousehold.role) : '–' }}</span>
      </div>
    </article>

    <article class="settings-card">
      <h3 class="settings-help-title">Mein Standardkonto</h3>
      <p class="settings-help-text">
        Bei der Erfassung vorausgewählt, wenn der Umschlag an kein Konto gebunden ist. Gilt nur für dich.
      </p>
      <p v-if="!loading && accounts.length === 0" class="settings-help-text">
        Dieser Haushalt hat noch keine Konten.
        <NuxtLink to="/households/accounts">Konten einführen</NuxtLink>
      </p>
      <Select
        v-else
        input-id="default-account"
        :model-value="defaultAccountId"
        :options="options"
        option-label="label"
        option-value="value"
        :loading="loading || saving"
        placeholder="Keins"
        aria-label="Mein Standardkonto"
        class="default-account__select"
        @update:model-value="saveDefault"
      />
    </article>
  </div>
</template>

<style scoped>
.default-account__select {
  max-width: 20rem;
}
</style>
