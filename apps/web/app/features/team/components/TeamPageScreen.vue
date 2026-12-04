<template>
  <div v-if="loading" class="mx-auto max-w-5xl pt-8">
    <LoadingIndicator screen />
  </div>
  <div v-else-if="errorMessage" class="mx-auto max-w-5xl pt-8">
    <Message severity="error" :closable="false" :pt="compactMessagePt">{{ errorMessage }}</Message>
  </div>
  <WorkspaceShell
    v-else-if="workspace && currentUser"
    :workspace="workspace"
    :workplaces="workplaces"
    :full-name="currentUser.fullName"
    @switch="switchWorkspace"
  >
    <template #page-title>
      <div class="flex w-full min-w-0 items-center gap-2">
        <h1 class="whitespace-nowrap text-xl font-semibold">График работы</h1>
        <div class="ml-auto flex shrink-0 items-center gap-1 xl:hidden">
          <ScheduleLegendPopover />
          <Button
            v-tooltip.top="{
              value: isScheduleFullscreen ? 'Свернуть график' : 'Развернуть график',
              class: 'app-tooltip',
            }"
            :icon="isScheduleFullscreen ? 'pi pi-compress' : 'pi pi-expand'"
            severity="secondary"
            variant="outlined"
            size="small"
            :aria-label="isScheduleFullscreen ? 'Свернуть график' : 'Развернуть график'"
            @click="isScheduleFullscreen = !isScheduleFullscreen"
          />
        </div>
      </div>
    </template>
    <TeamManagementScreen v-model:fullscreen="isScheduleFullscreen" :workspace="workspace" />
  </WorkspaceShell>
</template>

<script setup lang="ts">
import { compactMessagePt } from "~/utils/primevue-message";
import WorkspaceShell from "~/features/workspace/components/WorkspaceShell.vue";
import ScheduleLegendPopover from "~/features/schedule/components/ScheduleLegendPopover.vue";
import { useVenueWorkspace } from "~/features/workspace/composables/useVenueWorkspace";
import TeamManagementScreen from "./TeamManagementScreen.vue";

const { currentUser, errorMessage, loading, switchWorkspace, workspace, workplaces } =
  useVenueWorkspace();
const isScheduleFullscreen = ref(false);
</script>
