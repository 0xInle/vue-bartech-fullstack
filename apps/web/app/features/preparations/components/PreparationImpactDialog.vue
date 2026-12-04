<template>
  <Dialog
    :visible="visible"
    modal
    :closable="!saving"
    :close-on-escape="!saving"
    :dismissable-mask="!saving"
    header="Изменение затронет другие карточки"
    class="dialog-size-md"
    :pt="{ pcCloseButton: { root: { class: '!rounded-md' } } }"
    :draggable="false"
    @update:visible="emit('cancel')"
  >
    <p class="text-sm text-color-secondary">
      Сохранение изменит заготовку, которая используется в других активных продуктах:
    </p>
    <ul class="mt-4 max-h-72 list-disc space-y-2 overflow-y-auto pl-5 text-sm">
      <li v-for="product in products" :key="product.id" class="pl-1">
        <span class="text-color-secondary">{{ typeLabel(product.type) }} · </span>
        <span class="font-medium">{{ product.name }}</span>
      </li>
    </ul>
    <template #footer>
      <Button
        label="Отмена"
        severity="secondary"
        variant="text"
        size="small"
        @click="emit('cancel')"
      />
      <Button label="Сохранить изменения" size="small" :loading="saving" @click="emit('confirm')" />
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import type { PreparationImpact } from "../composables/usePreparations";

defineProps<{
  visible: boolean;
  products: PreparationImpact["affectedProducts"];
  saving: boolean;
}>();
const emit = defineEmits<{ cancel: []; confirm: [] }>();

function typeLabel(type: string): string {
  switch (type) {
    case "PREPARATION":
      return "Заготовка";
    case "GARNISH":
      return "Гарнир";
    default:
      return "Коктейль";
  }
}
</script>
