<template>
  <section class="flex min-h-0 min-w-0 flex-1 flex-col">
    <ScheduleScreen
      v-model:fullscreen="isScheduleFullscreen"
      class="min-h-0 flex-1"
      :workspace="workspace"
    />
  </section>
</template>

<script setup lang="ts">
import type { Workspace } from "~/types/user-workspaces";
import ScheduleScreen from "~/features/schedule/components/ScheduleScreen.vue";

defineProps<{ workspace: Workspace }>();
const isScheduleFullscreen = defineModel<boolean>("fullscreen", { default: false });
</script>
