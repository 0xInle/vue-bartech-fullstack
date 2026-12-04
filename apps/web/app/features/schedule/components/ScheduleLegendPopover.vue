<template>
  <div>
    <Button
      v-tooltip.top="{ value: 'Обозначения графика', class: 'app-tooltip' }"
      icon="pi pi-info-circle"
      severity="secondary"
      variant="outlined"
      size="small"
      aria-haspopup="dialog"
      aria-label="Обозначения графика"
      :aria-expanded="popoverVisible"
      @click="togglePopover"
    />
    <Popover
      ref="popover"
      :pt="{ content: { class: 'p-3' } }"
      @show="popoverVisible = true"
      @hide="popoverVisible = false"
    >
      <ul class="space-y-2 text-xs" aria-label="Обозначения графика">
        <li v-for="item in legendItems" :key="item.label" class="flex items-center gap-2">
          <i
            class="inline-block h-4 w-4 shrink-0 rounded border"
            :style="{ backgroundColor: item.color, borderColor: 'var(--p-content-border-color)' }"
          />
          <span class="whitespace-nowrap">{{ item.label }}</span>
        </li>
      </ul>
      <p
        v-if="props.showDesktopHint"
        class="mt-2 hidden border-t border-surface pt-2 text-color-secondary lg:block"
      >
        Ctrl + клик — выбрать ячейки для массового редактирования
      </p>
    </Popover>
  </div>
</template>

<script setup lang="ts">
import Popover from "primevue/popover";

const props = withDefaults(defineProps<{ showDesktopHint?: boolean }>(), { showDesktopHint: true });

const legendItems = [
  {
    label: "У | Утро",
    color:
      "color-mix(in srgb, var(--schedule-palette-yellow-300) 70%, var(--p-content-background))",
  },
  {
    label: "Д | День",
    color: "color-mix(in srgb, var(--schedule-palette-green-300) 70%, var(--p-content-background))",
  },
  {
    label: "В | Вечер",
    color:
      "color-mix(in srgb, var(--schedule-palette-orange-300) 70%, var(--p-content-background))",
  },
  {
    label: "Н | Ночь",
    color: "color-mix(in srgb, var(--schedule-palette-blue-300) 70%, var(--p-content-background))",
  },
  {
    label: "О | Отпуск",
    color: "color-mix(in srgb, var(--schedule-palette-red-300) 70%, var(--p-content-background))",
  },
  {
    label: "Б | Больничный",
    color: "color-mix(in srgb, var(--schedule-palette-red-300) 70%, var(--p-content-background))",
  },
  {
    label: "Н | Неявка",
    color: "color-mix(in srgb, var(--schedule-palette-red-300) 70%, var(--p-content-background))",
  },
];
const popover = ref<InstanceType<typeof Popover> | null>(null);
const popoverVisible = ref(false);

function togglePopover(event: MouseEvent): void {
  popover.value?.toggle(event);
}
</script>
