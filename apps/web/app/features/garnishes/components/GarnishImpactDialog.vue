<template>
  <Dialog
    :visible="visible"
    modal
    :closable="!saving"
    :dismissable-mask="!saving"
    header="Подтвердите изменение гарнира"
    class="dialog-size-md"
    :pt="{ pcCloseButton: { root: { class: '!rounded-md' } } }"
    :draggable="false"
    @update:visible="(next) => !next && emit('cancel')"
  >
    <p class="text-sm text-color-secondary">
      Гарнир используется в следующих активных коктейлях. Подтвердите изменение техкарты.
    </p>
    <ul class="mt-4 max-h-64 list-disc space-y-2 overflow-y-auto pl-5 text-sm">
      <li v-for="product in products" :key="product.id" class="pl-1">
        <span class="text-color-secondary">Коктейль · </span>
        <span class="font-medium">{{ product.name }}</span>
      </li>
    </ul>
    <template #footer>
      <Button
        label="Отмена"
        severity="secondary"
        variant="text"
        size="small"
        :disabled="saving"
        @click="emit('cancel')"
      />
      <Button label="Подтвердить" size="small" :loading="saving" @click="emit('confirm')" />
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import type { GarnishImpact } from "../composables/useGarnishes";

defineProps<{ visible: boolean; products: GarnishImpact["affectedProducts"]; saving: boolean }>();
const emit = defineEmits<{ cancel: []; confirm: [] }>();
</script>
