<template>
  <InternalAuthScreen />
</template>

<script setup lang="ts">
import InternalAuthScreen from "~/features/internal-auth/components/InternalAuthScreen.vue";

defineOptions({ name: "InternalAuthenticationPage" });
useSeoMeta({ title: "Рабочее пространство IndieBar", robots: "noindex, nofollow" });
</script>
