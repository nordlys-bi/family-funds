<!--
  Reiter "Allgemein" der Haushalt-Seite (#206): Name, Startwert von
  "Zu verteilen", die eigenen Haushalte mit "Neuen Haushalt anlegen" und das
  Loeschen. Vorher verteilt auf /households und /households/settings.
  Gewechselt wird der aktive Haushalt weiter im Kopf; die Liste hier zeigt
  nur, welche es gibt, und erlaubt den Wechsel als Abkuerzung.
-->
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import type { HouseholdInfo } from '~/composables/useHousehold'

type HouseholdDetail = {
  id: string
  name: string
  currency: string
  ledgerSince: string
  openingBalance: number
  // ADR-0006: Mit Konten ist der Startwert abgeleitet, nicht eingegeben.
  _count: { accounts: number }
  members: { id: string }[]
}

const { households, activeHouseholdId, canManageHousehold, fetchHouseholds, setActiveHousehold } = useHousehold()

const currentHousehold = ref<HouseholdDetail | null>(null)
const hasAccounts = computed(() => (currentHousehold.value?._count.accounts ?? 0) > 0)
const currentLoading = ref(false)
const message = ref<{ severity: 'success' | 'warn' | 'error'; text: string } | null>(null)

// Issue #81: Waehrung fest auf EUR. Multi-Currency-Support ist Over-Engineering
// fuer die aktuelle Phase; sie wird hart im Payload gesetzt und im Formular
// nur als Hinweis gezeigt.
const FIXED_CURRENCY = 'EUR'

const loadCurrentHousehold = async () => {
  currentLoading.value = true
  try {
    const data = await $fetch<{ household: HouseholdDetail | null }>('/api/households/current')
    currentHousehold.value = data.household
  } catch (error: any) {
    message.value = { severity: 'error', text: 'Haushalt konnte nicht geladen werden: ' + (error.statusMessage || error.message) }
  } finally {
    currentLoading.value = false
  }
}

// === Name ===================================================================
const editDialogOpen = ref(false)
const editName = ref('')
const saveHouseholdLoading = ref(false)

function openEditDialog() {
  if (!currentHousehold.value) return
  editName.value = currentHousehold.value.name
  editDialogOpen.value = true
}

async function handleSaveHousehold() {
  if (!currentHousehold.value) return
  saveHouseholdLoading.value = true
  message.value = null
  try {
    await $fetch(`/api/households/${currentHousehold.value.id}`, {
      method: 'PATCH',
      body: { name: editName.value, currency: FIXED_CURRENCY },
    })
    await fetchHouseholds()
    await loadCurrentHousehold()
    editDialogOpen.value = false
    message.value = { severity: 'success', text: 'Haushalt wurde aktualisiert.' }
  } catch (error: any) {
    message.value = { severity: 'error', text: 'Haushalt konnte nicht gespeichert werden: ' + (error.statusMessage || error.message) }
  } finally {
    saveHouseholdLoading.value = false
  }
}

// === Startwert "Zu verteilen" ===============================================
// ADR-0005: Der Anfangsbestand ist das freie Geld zum Stichtag. Den Stichtag
// selbst bietet die Maske bewusst nicht an: Ein frueherer Tag wuerde die beim
// Umstieg migrierten Zuteilungen von "Zu verteilen" abziehen.
const openingDialogOpen = ref(false)
const openingForm = ref<number | null>(null)
const saveOpeningLoading = ref(false)

function openOpeningDialog() {
  if (!currentHousehold.value) return
  openingForm.value = currentHousehold.value.openingBalance / 100
  openingDialogOpen.value = true
}

async function handleSaveOpening() {
  if (!currentHousehold.value) return
  saveOpeningLoading.value = true
  message.value = null
  try {
    await $fetch(`/api/households/${currentHousehold.value.id}/unassigned`, {
      method: 'PATCH',
      body: { openingBalance: openingForm.value ?? 0 },
    })
    await loadCurrentHousehold()
    openingDialogOpen.value = false
    message.value = { severity: 'success', text: 'Anfangsbestand wurde aktualisiert.' }
  } catch (error: any) {
    message.value = { severity: 'error', text: 'Anfangsbestand konnte nicht gespeichert werden: ' + (error.statusMessage || error.message) }
  } finally {
    saveOpeningLoading.value = false
  }
}

// === Haushalte ================================================================
const createDialogOpen = ref(false)
const createName = ref('')
const createLoading = ref(false)

function openCreateDialog() {
  createName.value = ''
  createDialogOpen.value = true
}

async function handleCreateHousehold() {
  createLoading.value = true
  message.value = null
  try {
    const data = await $fetch<{ household: HouseholdInfo }>('/api/households', {
      method: 'POST',
      body: { name: createName.value, currency: FIXED_CURRENCY },
    })
    await fetchHouseholds()
    if (data.household?.id) setActiveHousehold(data.household.id)
    createDialogOpen.value = false
    message.value = { severity: 'success', text: 'Haushalt wurde erstellt und ist jetzt aktiv.' }
  } catch (error: any) {
    message.value = { severity: 'error', text: 'Haushalt konnte nicht erstellt werden: ' + (error.statusMessage || error.message) }
  } finally {
    createLoading.value = false
  }
}

useDesktopShortcut('n', () => {
  if (!createDialogOpen.value) openCreateDialog()
})

// === Loeschen =================================================================
// Endgueltig und fuer alle Mitglieder: Bestaetigt wird durch Eintippen des
// Namens, nicht durch einen Klick, der aus Versehen passieren kann.
const deleteDialogOpen = ref(false)
const deleteConfirmName = ref('')
const deleteLoading = ref(false)
const deleteNameMatches = computed(() => deleteConfirmName.value.trim() === currentHousehold.value?.name)

function openDeleteDialog() {
  deleteConfirmName.value = ''
  deleteDialogOpen.value = true
}

async function handleDeleteHousehold() {
  if (!currentHousehold.value || !deleteNameMatches.value) return
  deleteLoading.value = true
  message.value = null
  const name = currentHousehold.value.name
  try {
    await $fetch(`/api/households/${currentHousehold.value.id}`, { method: 'DELETE' })
    deleteDialogOpen.value = false
    // Waehlt den naechsten Haushalt als aktiven (oder keinen).
    await fetchHouseholds()
    message.value = { severity: 'success', text: `Haushalt „${name}“ wurde gelöscht.` }
  } catch (error: any) {
    message.value = { severity: 'error', text: 'Haushalt konnte nicht gelöscht werden: ' + (error.statusMessage || error.message) }
  } finally {
    deleteLoading.value = false
  }
}

onMounted(loadCurrentHousehold)
watch(activeHouseholdId, loadCurrentHousehold)
</script>

<template>
  <div class="household-tab">
    <Message v-if="message" :severity="message.severity" variant="simple">{{ message.text }}</Message>

    <EmptyState
      :loading="currentLoading && !currentHousehold"
      :no-household="!currentLoading && !currentHousehold"
      loading-title="Haushalt wird geladen"
      no-household-title="Noch kein Haushalt"
      no-household-text="Lege einen Haushalt an, um Umschläge, Buchungen und Mitglieder zu verwalten."
    />

    <article v-if="currentHousehold" class="settings-card">
      <div class="settings-card__head">
        <h3 class="settings-help-title">{{ currentHousehold.name }}</h3>
        <Button
          label="Umbenennen"
          icon="pi pi-pen-to-square"
          severity="secondary"
          outlined
          size="small"
          :disabled="!canManageHousehold"
          @click="openEditDialog"
        />
      </div>
      <div class="settings-row">
        <span class="settings-label">Währung</span>
        <span class="settings-value">{{ currentHousehold.currency }}</span>
      </div>
      <div class="settings-row">
        <span class="settings-label">Mitglieder</span>
        <span class="settings-value">{{ currentHousehold.members.length }}</span>
      </div>
      <Message v-if="!canManageHousehold" severity="warn" variant="simple">
        Nur Owner können den Haushalt ändern.
      </Message>
    </article>

    <article v-if="currentHousehold" class="settings-card">
      <h3 class="settings-help-title">Startwert „Zu verteilen“</h3>
      <p v-if="hasAccounts" class="settings-help-text">
        Der Startwert ergibt sich aus den Konten: das Geld auf allen Konten am
        Stichtag, abzüglich dessen, was schon in Umschlägen lag.
        <NuxtLink to="/households/accounts">Zu den Konten</NuxtLink>
      </p>
      <p v-else class="settings-help-text">
        Der Anfangsbestand ist das freie Geld zu Beginn, zusätzlich zu dem, was
        schon in Umschlägen liegt. Er kann auch negativ sein.
      </p>
      <div class="settings-row">
        <span class="settings-label">Zählt ab</span>
        <span class="settings-value">{{ formatPlanningDate(currentHousehold.ledgerSince) }}</span>
      </div>
      <div v-if="!hasAccounts" class="settings-row">
        <span class="settings-label">Anfangsbestand</span>
        <span class="settings-value">{{ formatMoneyFromCents(currentHousehold.openingBalance, currentHousehold.currency) }}</span>
      </div>
      <div v-if="canManageHousehold && !hasAccounts">
        <Button label="Anfangsbestand ändern" icon="pi pi-pen-to-square" severity="secondary" outlined size="small" @click="openOpeningDialog" />
      </div>
    </article>

    <article class="settings-card">
      <div class="settings-card__head">
        <h3 class="settings-help-title">Deine Haushalte</h3>
        <Button label="Neuen Haushalt anlegen" icon="pi pi-plus" severity="secondary" outlined size="small" @click="openCreateDialog" />
      </div>
      <ul v-if="households.length > 1" class="household-list">
        <li v-for="household in households" :key="household.id" class="settings-row">
          <span class="settings-value">
            {{ household.name }}
            <small class="household-list__role">{{ roleLabel(household.role) }}</small>
          </span>
          <span v-if="household.id === activeHouseholdId" class="household-list__active">aktiv</span>
          <Button v-else label="Wechseln" size="small" text @click="setActiveHousehold(household.id)" />
        </li>
      </ul>
      <p v-else class="settings-help-text">
        Du bist in einem Haushalt. Weitere legst du hier an; gewechselt wird oben im Kopf.
      </p>
    </article>

    <article v-if="currentHousehold && canManageHousehold" class="settings-card settings-card--danger">
      <h3 class="settings-help-title">Haushalt löschen</h3>
      <p class="settings-help-text">
        Löscht „{{ currentHousehold.name }}“ mit allen Umschlägen, Buchungen, Konten und Plänen – für alle
        Mitglieder und endgültig.
      </p>
      <div>
        <Button label="Haushalt löschen" icon="pi pi-trash" severity="danger" outlined size="small" @click="openDeleteDialog" />
      </div>
    </article>

    <FormDialog
      v-model:visible="editDialogOpen"
      header="Haushalt umbenennen"
      submit-label="Speichern"
      :saving="saveHouseholdLoading"
      width="min(34rem, 94vw)"
      @save="handleSaveHousehold"
      @cancel="editDialogOpen = false"
    >
      <FormFieldRow label="Name" html-for="household-edit-name" wide>
        <InputText id="household-edit-name" v-model="editName" />
      </FormFieldRow>
    </FormDialog>

    <FormDialog
      v-model:visible="openingDialogOpen"
      header="Anfangsbestand ändern"
      submit-label="Speichern"
      :saving="saveOpeningLoading"
      width="min(34rem, 94vw)"
      @save="handleSaveOpening"
      @cancel="openingDialogOpen = false"
    >
      <FormFieldRow label="Anfangsbestand" html-for="household-opening-balance" wide>
        <MoneyInput id="household-opening-balance" v-model="openingForm" :currency="currentHousehold?.currency" />
      </FormFieldRow>
    </FormDialog>

    <FormDialog
      v-model:visible="createDialogOpen"
      header="Neuen Haushalt anlegen"
      submit-label="Anlegen"
      :saving="createLoading"
      width="min(34rem, 94vw)"
      @save="handleCreateHousehold"
      @cancel="createDialogOpen = false"
    >
      <FormFieldRow label="Name" html-for="household-create-name" wide>
        <InputText id="household-create-name" v-model="createName" placeholder="z. B. Gemeinsamer Haushalt" />
      </FormFieldRow>
      <FormFieldRow label="Währung" wide>
        <!-- Issue #81: Waehrung fest auf EUR, nicht editierbar. -->
        <Tag :value="`${FIXED_CURRENCY} (fest)`" severity="info" />
      </FormFieldRow>
    </FormDialog>

    <FormDialog
      v-model:visible="deleteDialogOpen"
      header="Haushalt endgültig löschen?"
      submit-label="Endgültig löschen"
      submit-severity="danger"
      :saving="deleteLoading"
      :submit-disabled="!deleteNameMatches"
      width="min(34rem, 94vw)"
      @save="handleDeleteHousehold"
      @cancel="deleteDialogOpen = false"
    >
      <p class="settings-help-text">
        Alle Umschläge, Buchungen, Konten und Pläne von „{{ currentHousehold?.name }}“ gehen verloren, auch für
        die anderen Mitglieder. Das lässt sich nicht rückgängig machen.
      </p>
      <FormFieldRow label="Zum Bestätigen den Namen eintippen" html-for="household-delete-name" wide>
        <InputText id="household-delete-name" v-model="deleteConfirmName" :placeholder="currentHousehold?.name" autocomplete="off" />
      </FormFieldRow>
    </FormDialog>
  </div>
</template>

<style scoped>
.settings-card__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.settings-card__head .settings-help-title {
  margin: 0;
}

.settings-card--danger {
  border-color: var(--color-accent-danger-soft, var(--color-border-subtle));
}

.household-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.household-list__role {
  margin-left: 0.4rem;
  font-size: 0.78rem;
  font-weight: 500;
  color: var(--color-text-muted);
}

.household-list__active {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--color-accent-success-text);
}
</style>
