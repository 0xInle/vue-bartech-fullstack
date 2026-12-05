<template>
  <div v-if="loading" class="w-full pt-8">
    <LoadingIndicator screen />
  </div>
  <div v-else-if="errorMessage" class="w-full pt-8">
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
      <h1 class="text-xl font-semibold tracking-tight">Архив</h1>
    </template>
    <section class="w-full">
      <div class="mt-5 grid items-center gap-3 pt-2 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <FloatLabel variant="on" class="min-w-0">
          <IconField>
            <InputIcon class="pi pi-search" />
            <InputText
              id="archive-search"
              v-model="query"
              size="small"
              class="w-full"
              maxlength="160"
              aria-label="Поиск в архиве по названию"
            />
          </IconField>
          <label for="archive-search" class="text-xs">Поиск по названию</label>
        </FloatLabel>
        <FloatLabel variant="on" class="min-w-0">
          <Select
            v-model="type"
            input-id="archive-type-filter"
            :options="typeOptions"
            option-label="label"
            option-value="value"
            size="small"
            class="w-full"
            show-clear
            fluid
            aria-label="Фильтр по типу продукции"
          />
          <label for="archive-type-filter" class="text-xs">Тип продукции</label>
        </FloatLabel>
      </div>
      <Message
        v-if="listQuery.isError.value"
        severity="error"
        :closable="false"
        :pt="compactMessagePt"
        class="mt-5"
      >
        Не удалось загрузить архив. Попробуйте обновить страницу.
      </Message>
      <div v-else-if="listQuery.isLoading.value" class="mt-5">
        <LoadingIndicator screen />
      </div>
      <template v-else-if="archiveItems.length">
        <div class="mt-5 min-w-0 overflow-x-auto">
          <DataTable
            :value="pageItems"
            data-key="id"
            size="small"
            scrollable
            row-hover
            class="catalog-list-table product-list-table w-full text-sm"
            :pt="archiveTablePt"
            @row-click="openArchiveProduct"
          >
            <Column field="name" header="Название" :pt="archiveColumnPt">
              <template #body="{ data }">
                <span class="font-medium">{{ data.name }}</span>
              </template>
            </Column>
            <Column
              field="type"
              header="Тип продукции"
              style="width: 1%; white-space: nowrap"
              header-class="px-2"
              body-class="px-2"
              :pt="archiveColumnPt"
            >
              <template #body="{ data }">
                <Tag
                  :value="productTypeLabels[data.type as keyof typeof productTypeLabels]"
                  severity="secondary"
                  :pt="compactTagPt"
                />
              </template>
            </Column>
          </DataTable>
        </div>
        <Paginator
          v-if="archiveItems.length > pageSize"
          :template="responsivePaginatorTemplate"
          :current-page-report-template="paginatorCurrentPageReportTemplate"
          :first="first"
          :rows="pageSize"
          :total-records="archiveItems.length"
          :rows-per-page-options="pageSizeOptions"
          :pt="paginatorPt"
          class="mt-3"
          @page="handlePageChange"
        />
      </template>
      <p v-else class="mt-6 text-xs text-color-secondary">
        {{
          query || type
            ? "По выбранным условиям ничего не найдено."
            : "В архиве пока нет продукции."
        }}
      </p>
    </section>
    <ArchiveProductDrawer
      v-if="selectedProductId && workspace"
      :visible="true"
      :product-id="selectedProductId"
      :workspace="workspace"
      show-actions
      @update:visible="handleCardVisibilityChange"
      @restored="handleProductRestored"
      @deleted="handleProductDeleted"
    />
  </WorkspaceShell>
</template>

<script setup lang="ts">
import { computed, watch } from "vue";
import type { DataTableRowClickEvent } from "primevue/datatable";
import type { ProductsControllerListArchiveType } from "@indiebar/api-client";
import type { LocationQueryRaw } from "vue-router";
import WorkspaceShell from "~/features/workspace/components/WorkspaceShell.vue";
import { useVenueWorkspace } from "~/features/workspace/composables/useVenueWorkspace";
import { useProductArchive, type ArchiveItem } from "../composables/useProductArchive";
import ArchiveProductDrawer from "./ArchiveProductDrawer.vue";
import { productTypeLabels } from "../product-links";
import { compactMessagePt } from "~/utils/primevue-message";
import IconField from "primevue/iconfield";
import InputIcon from "primevue/inputicon";
import { paginatorCurrentPageReportTemplate, responsivePaginatorTemplate } from "~/utils/paginator";
import { venueRouteFromParams } from "~/utils/workspace-route";

const props = defineProps<{ selectedProductId?: string }>();
const { pageSize, pageSizeOptions, setPageSize } = usePageSizePreference();
const { currentUser, errorMessage, loading, switchWorkspace, workspace, workplaces } =
  useVenueWorkspace();
const route = useRoute();
const companyId = computed(() => workspace.value?.company.id ?? "");
const venueId = computed(() => workspace.value?.venue.id ?? "");
const basePath = computed(() =>
  venueRouteFromParams(String(route.params.companyId ?? ""), String(route.params.venueId ?? "")),
);
const listPath = computed(() => `${basePath.value}/archive`);
const router = useRouter();
const typeOptions = Object.entries(productTypeLabels)
  .filter(([value]) => value !== "INGREDIENT")
  .map(([value, label]) => ({ value, label }));

function updateQuery(query: LocationQueryRaw): void {
  void router.replace({ query: { ...route.query, ...query } });
}

const query = computed({
  get: () => (typeof route.query.query === "string" ? route.query.query : ""),
  set: (value: string) => updateQuery({ query: value || undefined, page: undefined }),
});
const type = computed<ProductsControllerListArchiveType | undefined>({
  get: () =>
    typeOptions.some((item) => item.value === route.query.type)
      ? (route.query.type as ProductsControllerListArchiveType)
      : undefined,
  set: (value: ProductsControllerListArchiveType | null | undefined) =>
    updateQuery({ type: value || undefined, page: undefined }),
});
const { list } = useProductArchive(companyId, venueId);
const listQuery = list(query, type);
const archiveItems = computed(() => listQuery.data.value ?? []);
const totalPages = computed(() =>
  Math.max(1, Math.ceil(archiveItems.value.length / pageSize.value)),
);
const currentPage = computed(() => {
  const parsed = Number.parseInt(String(route.query.page ?? "1"), 10);
  return Math.min(Math.max(Number.isFinite(parsed) ? parsed : 1, 1), totalPages.value);
});
const first = computed(() => (currentPage.value - 1) * pageSize.value);
const pageItems = computed(() =>
  archiveItems.value.slice(first.value, first.value + pageSize.value),
);
const selectedProductId = computed(() => props.selectedProductId);
const compactTagPt = {
  root: { style: { fontSize: "0.75rem", padding: "0.125rem 0.375rem" } },
  label: { style: { fontWeight: "400" } },
};
const archiveTablePt = {
  root: {
    style: {
      "--p-datatable-border-color": "var(--p-content-border-color)",
      "--p-datatable-header-cell-background": "transparent",
      "--p-datatable-row-background": "transparent",
      "--p-datatable-row-hover-background":
        "color-mix(in srgb, var(--p-primary-100) 70%, var(--p-content-background))",
      border: "1px solid var(--p-content-border-color)",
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
const archiveColumnPt = { bodyCell: { style: { paddingBlock: "0.375rem" } } };
const paginatorPt = {
  root: {
    class: "mobile-single-row-paginator !flex-nowrap gap-1 border-0 bg-transparent p-0 text-sm",
  },
  content: { class: "!flex-nowrap" },
  first: { class: "!h-8 !min-w-8 text-xs" },
  prev: { class: "!h-8 !min-w-8 text-xs" },
  page: { class: "!h-8 !min-w-8 text-xs" },
  next: { class: "!h-8 !min-w-8 text-xs" },
  last: { class: "!h-8 !min-w-8 text-xs" },
  pcRowPerPageDropdown: {
    root: { class: "!h-8" },
    label: { class: "!text-xs" },
  },
};
watch(archiveItems, (items) => {
  if (items.length <= pageSize.value) {
    if (route.query.page) updateQuery({ page: undefined });
    return;
  }
  if (currentPage.value !== Number.parseInt(String(route.query.page ?? "1"), 10))
    updateQuery({ page: String(currentPage.value) });
});

function archiveLocation(productId: string) {
  return { path: `${listPath.value}/${productId}`, query: { ...route.query } };
}

function openArchiveProduct(event: DataTableRowClickEvent): void {
  const productId = (event.data as ArchiveItem).id;
  void navigateTo(archiveLocation(productId));
}

function handlePageChange(event: { page: number; rows: number }): void {
  setPageSize(event.rows);
  updateQuery({ page: String(event.page + 1) });
}

async function handleCardVisibilityChange(visible: boolean): Promise<void> {
  if (visible) return;
  await navigateTo({ path: listPath.value, query: { ...route.query } });
}

async function handleProductDeleted(): Promise<void> {
  await listQuery.refetch();
  await handleCardVisibilityChange(false);
}

async function handleProductRestored(): Promise<void> {
  await listQuery.refetch();
}
</script>

<style scoped>
:deep(.product-list-table .p-datatable-tbody > tr:last-child > td) {
  border-block-end-width: 0;
}
</style>
