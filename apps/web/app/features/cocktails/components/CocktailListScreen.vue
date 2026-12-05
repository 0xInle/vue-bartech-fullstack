<template>
  <div v-if="loading" class="w-full pt-8">
    <LoadingIndicator screen />
  </div>
  <div v-else-if="errorMessage" class="w-full pt-8">
    <Message severity="error" :closable="false" :pt="compactMessagePt">
      {{ errorMessage }}
    </Message>
  </div>
  <WorkspaceShell
    v-else-if="workspace && currentUser"
    :workspace="workspace"
    :workplaces="workplaces"
    :full-name="currentUser.fullName"
    @switch="switchWorkspace"
  >
    <template #page-title>
      <div class="flex w-full min-w-0 items-center justify-between gap-2">
        <h1 class="text-xl font-semibold tracking-tight">Коктейли</h1>
        <div v-if="canManage" class="lg:hidden">
          <Button
            label="Создать коктейль"
            size="small"
            class="shrink-0 whitespace-nowrap"
            @click="drawerVisible = true"
          />
        </div>
      </div>
    </template>
    <section class="w-full">
      <div
        class="mt-5 grid grid-cols-2 items-center gap-3 pt-2 lg:grid-cols-[minmax(0,1fr)_12rem_10rem_auto] xl:grid-cols-[minmax(0,1fr)_14rem_12rem_auto]"
      >
        <FloatLabel variant="on" class="col-span-2 min-w-0 lg:col-span-1">
          <IconField>
            <InputIcon class="pi pi-search" />
            <InputText
              id="cocktail-search"
              v-model="searchText"
              size="small"
              class="w-full"
              aria-label="Поиск коктейлей по названию"
            />
          </IconField>
          <label for="cocktail-search" class="text-xs">Поиск по названию</label>
        </FloatLabel>
        <FloatLabel variant="on" class="min-w-0">
          <Select
            v-model="categoryId"
            input-id="cocktail-category-filter"
            :options="cocktailCategoryOptions"
            option-label="label"
            option-value="id"
            size="small"
            class="w-full"
            show-clear
            aria-label="Фильтр по категориям коктейлей"
            fluid
          />
          <label for="cocktail-category-filter" class="text-xs">Категория</label>
        </FloatLabel>
        <FloatLabel variant="on" class="min-w-0">
          <Select
            :model-value="workflowStatus === 'ALL' ? null : workflowStatus"
            input-id="cocktail-workflow-status-filter"
            :options="workflowStatusOptions"
            option-label="label"
            option-value="value"
            size="small"
            class="w-full"
            show-clear
            aria-label="Фильтр по статусу коктейлей"
            fluid
            @update:model-value="setWorkflowStatus"
          />
          <label for="cocktail-workflow-status-filter" class="text-xs">Статус</label>
        </FloatLabel>
        <div v-if="canManage" class="hidden lg:block">
          <Button
            label="Создать коктейль"
            size="small"
            class="whitespace-nowrap"
            @click="drawerVisible = true"
          />
        </div>
      </div>

      <Message
        v-if="listQuery.isError.value"
        severity="error"
        :closable="false"
        :pt="compactMessagePt"
        class="mt-5"
      >
        Не удалось загрузить коктейли. Попробуйте обновить страницу.
      </Message>
      <div v-else-if="listQuery.isLoading.value" class="mt-5">
        <LoadingIndicator screen />
      </div>
      <div v-else-if="cocktails.length" class="mt-5 min-w-0">
        <div class="min-w-0 overflow-x-auto">
          <DataTable
            :value="cocktails"
            data-key="id"
            size="small"
            scrollable
            row-hover
            class="catalog-list-table cocktail-list-table w-full text-sm"
            :class="{ 'catalog-list-table--has-actions': hasActions }"
            :pt="cocktailTablePt"
            @row-click="openCocktail"
          >
            <Column field="name" header="Название" :pt="cocktailColumnPt">
              <template #body="{ data }">
                <span class="font-medium">{{ data.name }}</span>
              </template>
            </Column>
            <Column
              header="Категория"
              style="width: 1%; white-space: nowrap"
              header-class="px-2"
              body-class="px-2"
              :pt="cocktailColumnPt"
            >
              <template #body="{ data }">{{ data.categories.join(", ") || "—" }}</template>
            </Column>
            <Column
              header=""
              header-class="catalog-list-spacer-column !p-0"
              body-class="catalog-list-spacer-column !p-0"
            />
            <Column
              header="Статус"
              style="width: 1%; white-space: nowrap"
              header-class="px-2"
              body-class="px-2"
              :pt="cocktailColumnPt"
            >
              <template #body="{ data }">
                <Tag
                  :value="data.workflowStatus === 'IN_DEVELOPMENT' ? 'Проработка' : 'Активен'"
                  :severity="data.workflowStatus === 'IN_DEVELOPMENT' ? 'warn' : 'success'"
                  :pt="compactTagPt"
                />
              </template>
            </Column>
            <Column
              v-if="hasActions"
              header=""
              header-class="catalog-list-spacer-column hidden !p-0 md:table-cell"
              body-class="catalog-list-spacer-column hidden !p-0 md:table-cell"
            />
            <Column
              v-if="hasActions"
              header="Действия"
              style="width: 1%; white-space: nowrap"
              header-class="hidden whitespace-nowrap px-2 md:table-cell"
              body-class="hidden px-2 md:table-cell"
              :pt="cocktailColumnPt"
            >
              <template #body="{ data }">
                <div class="flex items-center gap-1" @click.stop>
                  <Button
                    v-if="canManage"
                    v-tooltip.top="{ value: 'Редактировать', class: 'app-tooltip' }"
                    icon="pi pi-pencil"
                    size="small"
                    severity="secondary"
                    variant="text"
                    aria-label="Редактировать коктейль"
                    @click.stop="openCocktailForEdit(data.id)"
                  />
                  <ArchiveActionButton
                    :company-id="companyId"
                    :venue-id="venueId"
                    :product-id="data.id"
                    product-type="COCKTAIL"
                    :product-name="data.name"
                    :can-manage="canArchive"
                    icon-only
                    stay-on-page
                    @archived="listQuery.refetch()"
                  />
                  <PermanentDeleteActionButton
                    :company-id="companyId"
                    :venue-id="venueId"
                    :product-id="data.id"
                    :product-name="data.name"
                    product-type="COCKTAIL"
                    :can-manage="canDeletePermanently"
                    @deleted="handlePermanentDelete"
                  />
                </div>
              </template>
            </Column>
          </DataTable>
        </div>
        <Paginator
          v-if="totalRecords > pageSize"
          :template="responsivePaginatorTemplate"
          :current-page-report-template="paginatorCurrentPageReportTemplate"
          :first="first"
          :rows="pageSize"
          :total-records="totalRecords"
          :rows-per-page-options="pageSizeOptions"
          :pt="paginatorPt"
          class="mt-3"
          @page="handlePageChange"
        />
      </div>
      <div
        v-else
        class="mt-5 rounded-lg border border-dashed border-surface p-6 text-center"
        style="border-color: var(--p-content-border-color)"
      >
        <p class="text-xs text-color-secondary">
          {{
            searchText.trim() || categoryId || workflowStatus !== "ALL"
              ? "По этому названию коктейли не найдены."
              : "Список коктейлей пуст. Вы можете их создать."
          }}
        </p>
      </div>
    </section>

    <CocktailCardDrawer
      v-if="selectedCocktailId"
      :visible="Boolean(selectedCocktailId)"
      :cocktail-id="selectedCocktailId"
      :workspace="workspace"
      @update:visible="handleCardVisibilityChange"
      @edit="openCocktailForEdit"
      @archived="handleCocktailArchived"
      @deleted="handlePermanentDelete"
    />

    <CocktailFormDrawer
      v-model:visible="drawerVisible"
      :company-id="workspace.company.id"
      :venue-id="workspace.venue.id"
      :can-manage="canManage"
      mode="create"
      @created="handleCocktailCreated"
    />

    <CocktailFormDrawer
      v-if="editCocktail"
      v-model:visible="editDrawerVisible"
      :company-id="workspace.company.id"
      :venue-id="workspace.venue.id"
      :can-manage="canManage"
      mode="edit"
      :cocktail="editCocktail"
      @updated="handleCocktailUpdated"
    />
  </WorkspaceShell>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import WorkspaceShell from "~/features/workspace/components/WorkspaceShell.vue";
import { useVenueWorkspace } from "~/features/workspace/composables/useVenueWorkspace";
import CocktailFormDrawer from "./CocktailFormDrawer.vue";
import CocktailCardDrawer from "./CocktailCardDrawer.vue";
import { useCocktails } from "../composables/useCocktails";
import { compactMessagePt } from "~/utils/primevue-message";
import { compareCategoryNames } from "~/utils/category-order";
import IconField from "primevue/iconfield";
import ArchiveActionButton from "~/features/archive/components/ArchiveActionButton.vue";
import PermanentDeleteActionButton from "~/features/archive/components/PermanentDeleteActionButton.vue";
import { paginatorCurrentPageReportTemplate, responsivePaginatorTemplate } from "~/utils/paginator";
import { venueRouteFromParams } from "~/utils/workspace-route";

const props = defineProps<{ cocktailId?: string }>();
const route = useRoute();
const { currentUser, errorMessage, loading, switchWorkspace, workspace, workplaces } =
  useVenueWorkspace();
const companyId = computed(() => workspace.value?.company.id ?? "");
const venueId = computed(() => workspace.value?.venue.id ?? "");
const {
  categoryId,
  cocktailQuery,
  first,
  handlePageChange,
  listQuery,
  pageSize,
  pageSizeOptions,
  referencesQuery,
  searchText,
  totalRecords,
  workflowStatus,
} = useCocktails(companyId, venueId, { categoryFilter: true });
const drawerVisible = ref(false);
const editCocktailId = ref("");
const editDrawerVisible = ref(false);
const editCocktailQuery = cocktailQuery(() => editCocktailId.value);
const editCocktail = computed(() => editCocktailQuery.data.value ?? null);
const cocktails = computed(() => listQuery.data.value?.items ?? []);
const canManage = computed(() => workspace.value?.permissions.includes("manage_products") ?? false);
const canArchive = computed(
  () => workspace.value?.permissions.includes("manage_product_archive") ?? false,
);
const canDeletePermanently = computed(
  () => workspace.value?.permissions.includes("delete_products_permanently") ?? false,
);
const hasActions = computed(
  () => canManage.value || canArchive.value || canDeletePermanently.value,
);
const selectedCocktailId = computed(() => {
  if (props.cocktailId) return props.cocktailId;
  return typeof route.query.cocktail === "string" ? route.query.cocktail : undefined;
});
const cocktailCategoryOptions = computed(() =>
  (referencesQuery.data.value?.referenceValues ?? [])
    .filter((item) => item.type === "COCKTAIL_CATEGORY")
    .sort((first, second) => compareCategoryNames(first.label, second.label)),
);
const workflowStatusOptions = [
  { label: "Активен", value: "ACTIVE" },
  { label: "Проработка", value: "IN_DEVELOPMENT" },
];
function setWorkflowStatus(value: unknown): void {
  workflowStatus.value = value === "ACTIVE" || value === "IN_DEVELOPMENT" ? value : "ALL";
}
const cocktailTablePt = {
  root: {
    style: {
      "--p-datatable-border-color": "var(--p-content-border-color)",
      "--p-datatable-header-cell-background": "transparent",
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
const cocktailColumnPt = computed(() => ({
  bodyCell: { style: { paddingBlock: "0.375rem" } },
}));
const compactTagPt = {
  root: { style: { fontSize: "0.75rem", padding: "0.125rem 0.375rem" } },
  label: { style: { fontWeight: "400" } },
};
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
};

function cocktailPath(cocktailId: string) {
  return {
    path: venueRouteFromParams(
      String(route.params.companyId ?? ""),
      String(route.params.venueId ?? ""),
      "cocktails",
    ),
    query: { ...route.query, cocktail: cocktailId },
  };
}

async function handleCardVisibilityChange(visible: boolean): Promise<void> {
  if (visible) return;
  const query = { ...route.query };
  delete query.cocktail;
  await navigateTo({
    path: venueRouteFromParams(
      String(route.params.companyId ?? ""),
      String(route.params.venueId ?? ""),
      "cocktails",
    ),
    query,
  });
}

function handleCocktailCreated(): void {
  void listQuery.refetch();
}

async function handleCocktailArchived(): Promise<void> {
  await handleCardVisibilityChange(false);
  await listQuery.refetch();
}

async function handlePermanentDelete(productId: string): Promise<void> {
  if (selectedCocktailId.value === productId) await handleCardVisibilityChange(false);
  await listQuery.refetch();
}

function openCocktail(value: string | { data: { id: string } }): void {
  const cocktailId = typeof value === "string" ? value : value.data.id;
  void navigateTo(cocktailPath(cocktailId));
}

async function openCocktailForEdit(cocktailId: string): Promise<void> {
  if (selectedCocktailId.value) await handleCardVisibilityChange(false);
  editCocktailId.value = cocktailId;
  editDrawerVisible.value = true;
}

function handleCocktailUpdated(): void {
  void listQuery.refetch();
  editCocktailId.value = "";
}

watch(editDrawerVisible, (visible) => {
  if (!visible) editCocktailId.value = "";
});

watch(editCocktail, (cocktail) => {
  if (cocktail && editCocktailId.value) editDrawerVisible.value = true;
});
</script>

<style scoped>
:deep(.cocktail-list-table .catalog-list-spacer-column) {
  width: 10px;
  min-width: 10px;
  max-width: 10px;
}

@media (min-width: 48rem) {
  :deep(.catalog-list-table--has-actions .p-datatable-tbody > tr > td) {
    padding-block: 0 !important;
  }

  :deep(.cocktail-list-table .catalog-list-spacer-column) {
    width: 30px;
    min-width: 30px;
    max-width: 30px;
  }
}

:deep(.cocktail-list-table .p-datatable-tbody > tr:last-child > td) {
  border-block-end-width: 0;
}
</style>
