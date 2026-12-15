<!--
  Reiter "Mitglieder" der Haushalt-Seite (#206; vorher /households/members):
  Mitglieder, Rollen und offene Einladungen des aktiven Haushalts.
-->
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { isFirstRun } from '~/utils/household-age'

type HouseholdMember = {
  id: string
  role: 'OWNER' | 'MEMBER'
  createdAt: string
  user: { id: string; email: string; displayName: string | null; oidcSubject: string }
}

type HouseholdInvitation = {
  id: string
  email: string
  role: 'OWNER' | 'MEMBER'
  createdAt: string
  invitedBy: { id: string; email: string; displayName: string | null }
}

type HouseholdDetail = {
  id: string
  name: string
  currency: string
  members: HouseholdMember[]
  invitations: HouseholdInvitation[]
}

const { user } = useAppAuth()
const { activeHousehold, activeHouseholdId, canManageHousehold, fetchHouseholds } = useHousehold()

const currentHousehold = ref<HouseholdDetail | null>(null)
const currentLoading = ref(false)
const inviteLoading = ref(false)
const removeLoadingId = ref<string | null>(null)
const cancelInvitationLoadingId = ref<string | null>(null)
const inviteDialogOpen = ref(false)
const message = ref<{ severity: 'success' | 'warn' | 'error'; text: string } | null>(null)

const inviteForm = ref({ email: '', role: 'MEMBER' as 'OWNER' | 'MEMBER' })

// First-Time-Logik (issue #13): nur ein Mitglied = der User selbst = first-time.
const isFirstRunHousehold = computed(() => isFirstRun(activeHousehold.value))
const onlySelfMember = computed(() => {
  const members = currentHousehold.value?.members ?? []
  return members.length <= 1 && members.every((m) => m.user.id === user.value?.id)
})
const showFirstTimeEmpty = computed(
  () => onlySelfMember.value && isFirstRunHousehold.value,
)

const openInviteDialog = () => { inviteDialogOpen.value = true }
const closeInviteDialog = () => {
  inviteDialogOpen.value = false
  inviteForm.value = { email: '', role: 'MEMBER' }
}

// ConfirmSheet (issue #51): Promise-basierter Sheet-State via useAskConfirm.
// Globale <ConfirmSheetRoot />-Component in app/app.vue rendert den
// eigentlichen Sheet automatisch, sobald `confirm.ask(...)` aufgerufen
// wird. Wir halten hier KEINEN pendingConfirm-Ref mehr — useAskConfirm tut
// das zentral via useState('confirm:pending').
const confirm = useAskConfirm()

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

const handleInviteMember = async () => {
  if (!activeHouseholdId.value) return
  inviteLoading.value = true
  message.value = null
  try {
    await $fetch(`/api/households/${activeHouseholdId.value}/members`, {
      method: 'POST',
      body: inviteForm.value,
    })
    await loadCurrentHousehold()
    closeInviteDialog()
    message.value = { severity: 'success', text: 'Einladung oder Mitgliedschaft wurde angelegt.' }
  } catch (error: any) {
    message.value = { severity: 'error', text: 'Mitglied konnte nicht hinzugefügt werden: ' + (error.statusMessage || error.message) }
  } finally {
    inviteLoading.value = false
  }
}

const removeMember = async (membershipId: string) => {
  if (!activeHouseholdId.value) return
  const ok = await confirm.ask({
    title: 'Mitglied entfernen?',
    message: 'Diese Person verliert sofort den Zugriff auf den Haushalt.',
    tone: 'danger',
  })
  if (!ok) return
  removeLoadingId.value = membershipId
  message.value = null
  try {
    await $fetch(`/api/households/${activeHouseholdId.value}/members/${membershipId}`, { method: 'DELETE' })
    await loadCurrentHousehold()
    message.value = { severity: 'success', text: 'Mitglied wurde entfernt.' }
  } catch (error: any) {
    message.value = { severity: 'error', text: 'Mitglied konnte nicht entfernt werden: ' + (error.statusMessage || error.message) }
  } finally {
    removeLoadingId.value = null
  }
}

const cancelInvitation = async (invitationId: string) => {
  if (!activeHouseholdId.value) return
  const ok = await confirm.ask({
    title: 'Einladung löschen?',
    message: 'Die eingeladene Person kann diese Einladung danach nicht mehr annehmen.',
    tone: 'danger',
  })
  if (!ok) return
  cancelInvitationLoadingId.value = invitationId
  message.value = null
  try {
    await $fetch(`/api/households/${activeHouseholdId.value}/invitations/${invitationId}`, { method: 'DELETE' })
    await loadCurrentHousehold()
    message.value = { severity: 'success', text: 'Einladung wurde gelöscht.' }
  } catch (error: any) {
    message.value = { severity: 'error', text: 'Einladung konnte nicht gelöscht werden: ' + (error.statusMessage || error.message) }
  } finally {
    cancelInvitationLoadingId.value = null
  }
}

const formatMemberSince = (createdAt: string) =>
  new Intl.DateTimeFormat('de-DE', { month: 'short', year: 'numeric' }).format(new Date(createdAt))

const memberInitials = (member: HouseholdMember) => {
  const source = member.user.displayName || member.user.email
  return source.charAt(0).toUpperCase()
}

onMounted(async () => {
  await fetchHouseholds()
  await loadCurrentHousehold()
})
watch(activeHouseholdId, async () => { await loadCurrentHousehold() })
</script>

<template>
  <div class="household-tab">
    <div v-if="currentHousehold" class="household-tab__toolbar">
      <Button
        v-if="currentHousehold"
        label="Einladen"
        icon="pi pi-user-plus"
        severity="success"
        :disabled="!canManageHousehold"
        @click="openInviteDialog"
      />
    </div>

    <Message v-if="message" :severity="message.severity" variant="simple">{{ message.text }}</Message>

    <!-- OWNER-only Erklärung (issue #35): MEMBER sehen einen sichtbaren
         Hinweis, warum die Einladen-/Lösch-Aktionen disabled sind. Auf
         dem Reiter „Allgemein“ gibt es dieses Muster schon — wir ziehen es
         hier konsistent nach. OWNER sehen den Hinweis nicht, für sie
         sind alle Aktionen verfügbar. -->
    <Message
      v-if="currentHousehold && !canManageHousehold"
      severity="warn"
      variant="simple"
    >
      Nur Owner können einladen, Rollen ändern und Mitglieder entfernen. Bitte an einen Haushalts-Owner wenden, wenn etwas geändert werden soll.
    </Message>

    <EmptyState
      :loading="currentLoading"
      :no-household="!currentLoading && !currentHousehold"
      loading-title="Mitglieder werden geladen"
    />

    <!-- First-Time: User ist allein im neuen Haushalt. -->
    <EmptyState
      v-if="!currentLoading && currentHousehold && showFirstTimeEmpty"
      variant="first-time"
      icon="pi pi-user-plus"
      icon-tone="accent"
      headline="Du bist der einzige im Haushalt"
      description="Lade deine Partnerin, deinen Partner oder Mitbewohner per E-Mail ein, um Buchungen gemeinsam zu verwalten."
      :cta="canManageHousehold
        ? { label: 'Einladen', onClick: openInviteDialog, severity: 'primary' }
        : undefined"
    />
    <!-- No-Data: Haushalt ist etabliert, aber Mitglieder-Liste leer (sollte
         nicht passieren, ist aber ein defensiver Fallback). -->
    <EmptyState
      v-else-if="!currentLoading && currentHousehold && currentHousehold.members.length === 0"
      variant="no-data"
      icon="pi pi-users"
      icon-tone="muted"
      headline="Keine Mitglieder"
      description="Lade jemanden ein, um den Haushalt zu teilen."
    />

    <template v-if="!currentLoading && currentHousehold && currentHousehold.members.length > 0">
      <ListPanel title="Aktive Mitglieder" compact :badge="`${currentHousehold.members.length}`">
        <ListTable dense accent="primary">
          <template #head>
            <th>Name</th>
            <th class="muted">E-Mail</th>
            <th>Rolle</th>
            <th class="muted">Dabei seit</th>
            <th class="actions"></th>
          </template>

          <tr v-for="member in currentHousehold.members" :key="member.id">
            <td class="name">
              <span class="member-cell">
                <Avatar :label="memberInitials(member)" shape="circle" class="member-avatar" />
                <span>{{ member.user.displayName || member.user.email }}</span>
              </span>
            </td>
            <td class="muted">{{ member.user.email }}</td>
            <td>
              <RoleTag :role="member.role" />
            </td>
            <td class="muted">{{ formatMemberSince(member.createdAt) }}</td>
            <td class="actions">
              <Button
                v-if="member.user.id !== user?.id"
                icon="pi pi-trash"
                severity="danger"
                outlined
                size="small"
                text
                aria-label="Mitglied entfernen"
                :disabled="!canManageHousehold"
                :title="!canManageHousehold ? 'Nur Owner können Mitglieder entfernen' : undefined"
                :loading="removeLoadingId === member.id"
                @click="removeMember(member.id)"
              />
            </td>
          </tr>

          <tr v-if="currentHousehold.members.length === 0">
            <td colspan="5" class="data-table__empty">Noch keine Mitglieder vorhanden.</td>
          </tr>

          <!-- Mobile (< 768px): Cards statt Tabelle. Rolle-Tag voll sichtbar. -->
          <template #mobile>
            <div v-if="currentHousehold.members.length === 0" class="data-table__empty">
              Noch keine Mitglieder vorhanden.
            </div>
            <div
              v-for="member in currentHousehold.members"
              v-else
              :key="`m-${member.id}`"
              class="data-table__card"
            >
              <div class="data-table__card-line">
                <span class="data-table__card-name" style="display: inline-flex; align-items: center; gap: 10px;">
                  <Avatar :label="memberInitials(member)" shape="circle" class="member-avatar" />
                  {{ member.user.displayName || member.user.email }}
                </span>
                <RoleTag :role="member.role" />
              </div>
              <div class="data-table__card-meta">
                <span>{{ member.user.email }}</span>
                <span>·</span>
                <span>Dabei seit {{ formatMemberSince(member.createdAt) }}</span>
              </div>
              <div v-if="member.user.id !== user?.id" class="data-table__card-actions">
                <Button
                  icon="pi pi-trash"
                  severity="danger"
                  outlined
                  size="small"
                  text
                  aria-label="Mitglied entfernen"
                  :disabled="!canManageHousehold"
                  :title="!canManageHousehold ? 'Nur Owner können Mitglieder entfernen' : undefined"
                  :loading="removeLoadingId === member.id"
                  @click="removeMember(member.id)"
                />
              </div>
            </div>
          </template>
        </ListTable>
      </ListPanel>

      <ListPanel title="Offene Einladungen" compact :badge="`${currentHousehold.invitations.length}`">
        <ListTable dense>
          <template #head>
            <th>E-Mail</th>
            <th>Rolle</th>
            <th class="muted">Eingeladen von</th>
            <th class="actions"></th>
          </template>

          <tr v-for="invitation in currentHousehold.invitations" :key="invitation.id">
            <td class="name">{{ invitation.email }}</td>
            <td>
              <RoleTag :role="invitation.role" />
            </td>
            <td class="muted">{{ invitation.invitedBy.displayName || invitation.invitedBy.email }}</td>
            <td class="actions">
              <Button
                icon="pi pi-times"
                severity="secondary"
                outlined
                size="small"
                text
                aria-label="Einladung zurückziehen"
                :disabled="!canManageHousehold"
                :title="!canManageHousehold ? 'Nur Owner können Einladungen zurückziehen' : undefined"
                :loading="cancelInvitationLoadingId === invitation.id"
                @click="cancelInvitation(invitation.id)"
              />
            </td>
          </tr>

          <tr v-if="currentHousehold.invitations.length === 0">
            <td colspan="4" class="data-table__empty">Keine offenen Einladungen.</td>
          </tr>

          <!-- Mobile: Cards für offene Einladungen. -->
          <template #mobile>
            <div v-if="currentHousehold.invitations.length === 0" class="data-table__empty">
              Keine offenen Einladungen.
            </div>
            <div
              v-for="invitation in currentHousehold.invitations"
              v-else
              :key="`m-inv-${invitation.id}`"
              class="data-table__card"
            >
              <div class="data-table__card-line">
                <span class="data-table__card-name">{{ invitation.email }}</span>
                <RoleTag :role="invitation.role" />
              </div>
              <div class="data-table__card-meta">
                <span>Eingeladen von {{ invitation.invitedBy.displayName || invitation.invitedBy.email }}</span>
              </div>
              <div class="data-table__card-actions">
                <Button
                  icon="pi pi-times"
                  severity="secondary"
                  outlined
                  size="small"
                  text
                  aria-label="Einladung zurückziehen"
                  :disabled="!canManageHousehold"
                  :title="!canManageHousehold ? 'Nur Owner können Einladungen zurückziehen' : undefined"
                  :loading="cancelInvitationLoadingId === invitation.id"
                  @click="cancelInvitation(invitation.id)"
                />
              </div>
            </div>
          </template>
        </ListTable>
      </ListPanel>
    </template>

    <FormDialog
      v-model:visible="inviteDialogOpen"
      header="Mitglied einladen"
      submit-label="Einladung senden"
      :saving="inviteLoading"
      @save="handleInviteMember"
      @cancel="closeInviteDialog"
      width="min(34rem, 94vw)"
    >
      <FormFieldRow label="E-Mail" html-for="household-invite-email" wide>
        <InputText id="household-invite-email" v-model="inviteForm.email" type="email" placeholder="person@beispiel.de" />
      </FormFieldRow>
      <FormFieldRow label="Rolle" html-for="household-invite-role" wide>
        <Select
          id="household-invite-role"
          v-model="inviteForm.role"
          :options="[
            { label: 'Member', value: 'MEMBER' },
            { label: 'Owner', value: 'OWNER' },
          ]"
          optionLabel="label"
          optionValue="value"
        />
      </FormFieldRow>
    </FormDialog>
  </div>
</template>

<style scoped>
.household-tab__toolbar {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}

/* Mobile-Karten (ListTable-`#mobile`, nur < 768px sichtbar) — issue #132.
   Seit #130 sind die Karten flach/randlos; das Innenpadding kommt in der
   Ausgabenliste vom `.data-table__card-content`-Wrapper (tappbar, mit Menu).
   Mitglieder-/Einladungs-Karten haben keinen solchen Wrapper und sind bewusst
   nicht tappbar, sonst klebten Avatar, E-Mail und Rollen-Tag direkt am
   Bildschirmrand. Gleiches Padding/Gap wie dort (10px 14px / 6px). */
.data-table__card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 14px;
}

.data-table__card-actions {
  display: flex;
  justify-content: flex-end;
}

.member-cell {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.member-avatar {
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.28), rgba(16, 185, 129, 0.24));
  color: white;
  font-weight: 700;
  width: 28px;
  height: 28px;
  font-size: 0.78rem;
}
</style>