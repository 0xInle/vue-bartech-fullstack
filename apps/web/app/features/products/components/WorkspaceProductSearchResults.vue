<template>
  <div
    :class="[
      overlay
        ? 'absolute inset-x-0 top-full z-50 mt-2 max-h-[70vh] overflow-y-auto rounded-lg bg-[var(--p-content-background)] shadow-sm'
        : '',
      fillViewport ? 'flex min-h-0 flex-1 flex-col' : '',
    ]"
  >
    <div
      v-if="loading"
      :class="fillViewport ? 'flex min-h-0 flex-1 items-center justify-center' : 'py-8'"
    >
      <LoadingIndicator />
    </div>
    <Message v-else-if="active && error" severity="error" :closable="false" :pt="compactMessagePt">
      Не удалось выполнить поиск. Попробуйте ещё раз.
    </Message>
    <Message
      v-else-if="active && ready && items.length === 0"
      severity="secondary"
      :closable="false"
      :pt="compactMessagePt"
      class="mt-2"
    >
      По вашему запросу ничего не найдено
    </Message>
    <div
      v-else-if="active && ready && items.length > 0"
      class="relative min-h-0 flex-1 overflow-hidden"
    >
      <DataTable
        v-model:selection="selectedItem"
        :value="items"
        data-key="id"
        selection-mode="single"
        :meta-key-selection="false"
        size="small"
        :scrollable="fillViewport"
        :scroll-height="fillViewport ? 'flex' : undefined"
        row-hover
        class="product-search-results-table h-full text-sm"
        :pt="productSearchTablePt"
        @row-select="emit('select', $event.data)"
      >
        <Column field="name" header="Наименование">
          <template #body="{ data }">
            <div class="flex min-w-0 items-center gap-1">
              <span class="min-w-0 truncate font-medium">{{ data.name }}</span>
              <i
                v-if="isPreviewable(data)"
                class="pi pi-arrow-up-right shrink-0"
                style="color: var(--p-primary-color)"
                aria-hidden="true"
              />
            </div>
          </template>
        </Column>
        <Column
          field="workflowStatus"
          header="Статус"
          style="width: 1%; white-space: nowrap"
          header-class="px-2"
          body-class="px-2"
        >
          <template #body="{ data }">
            <Tag
              v-if="workflowStatusLabel(data.workflowStatus)"
              :value="workflowStatusLabel(data.workflowStatus)"
              :severity="workflowStatusSeverity(data.workflowStatus)"
              :pt="compactTagPt"
            />
          </template>
        </Column>
        <Column field="type" header="Категория" style="width: 1%; white-space: nowrap">
          <template #body="{ data }">{{ categoryLabel(data) }}</template>
        </Column>
      </DataTable>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";
import type { ProductSearchCategoryResponseDto } from "@indiebar/api-client";
import { compactMessagePt } from "~/utils/primevue-message";
import type { WorkspaceSearchItem } from "../composables/useWorkspaceProductSearch";

const props = withDefaults(
  defineProps<{
    items: WorkspaceSearchItem[];
    loading: boolean;
    active: boolean;
    error: boolean;
    ready: boolean;
    categories: ProductSearchCategoryResponseDto[];
    overlay?: boolean;
    fillViewport?: boolean;
    previewEnabled?: boolean;
  }>(),
  { overlay: false, fillViewport: false, previewEnabled: false },
);
const emit = defineEmits<{
  select: [item: WorkspaceSearchItem];
}>();
const selectedItem = ref<WorkspaceSearchItem | null>(null);
const productSearchTablePt = {
  root: {
    style: {
      "--p-datatable-border-color": "var(--p-content-border-color)",
      "--p-datatable-header-cell-background": "var(--p-content-background)",
      "--p-datatable-row-background": "transparent",
      "--p-datatable-row-hover-background":
        "color-mix(in srgb, var(--p-primary-100) 70%, var(--p-content-background))",
      border: "1px solid var(--p-datatable-border-color)",
      borderRadius: "var(--p-content-border-radius)",
    },
  },
  headerCell: {
    class: "whitespace-nowrap px-1 py-1 text-sm",
    style: {
      borderTop: "0",
      borderRight: "0",
      borderLeft: "0",
      borderBottom: "1px solid var(--p-content-border-color)",
      fontWeight: "400",
    },
  },
  bodyCell: {
    class: "px-1 py-1 text-sm",
    style: {
      borderTop: "0",
      borderRight: "0",
      borderLeft: "0",
      borderBottom: "1px solid var(--p-content-border-color)",
    },
  },
  bodyRow: { class: "cursor-pointer" },
};
const compactTagPt = {
  root: { style: { fontSize: "0.75rem", padding: "0.125rem 0.375rem" } },
  label: { style: { fontWeight: "400" } },
};
type WorkflowStatus = NonNullable<WorkspaceSearchItem["workflowStatus"]>;
const workflowStatusLabels: Record<WorkflowStatus, string> = {
  ACTIVE: "Активен",
  IN_DEVELOPMENT: "Проработка",
};
const workflowStatusSeverities: Record<WorkflowStatus, "success" | "warn"> = {
  ACTIVE: "success",
  IN_DEVELOPMENT: "warn",
};
function workflowStatusLabel(value: unknown): string | undefined {
  return value === "ACTIVE" || value === "IN_DEVELOPMENT" ? workflowStatusLabels[value] : undefined;
}
function workflowStatusSeverity(value: unknown): "success" | "warn" | undefined {
  return value === "ACTIVE" || value === "IN_DEVELOPMENT"
    ? workflowStatusSeverities[value]
    : undefined;
}

watch(
  () => props.items,
  () => (selectedItem.value = null),
);

function categoryLabel(item: WorkspaceSearchItem): string {
  if (item.type === "INGREDIENT") {
    return (
      props.categories.find(
        (category) => category.type === "INGREDIENT" && category.code === item.categoryCode,
      )?.name ?? "Без категории"
    );
  }

  const labels: Record<string, string> = {
    PREPARATION: "Заготовка",
    GARNISH: "Гарнир",
    COCKTAIL: "Коктейль",
  };
  return labels[item.type] ?? "Продукция";
}

function isPreviewable(item: WorkspaceSearchItem): boolean {
  return (
    props.previewEnabled &&
    item.scope === "VENUE" &&
    (item.type === "COCKTAIL" || item.type === "PREPARATION" || item.type === "GARNISH")
  );
}
</script>

<style scoped>
:deep(.product-search-results-table .p-datatable-thead > tr:first-child > th:first-child) {
  border-top-left-radius: var(--p-border-radius-md);
}

:deep(.product-search-results-table .p-datatable-thead > tr:first-child > th:last-child) {
  border-top-right-radius: var(--p-border-radius-md);
}

:deep(.product-search-results-table .p-datatable-tbody > tr:last-child > td) {
  border-block-end-width: 0;
}
</style>
