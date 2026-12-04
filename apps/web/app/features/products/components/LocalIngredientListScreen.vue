<template>
  <div v-if="loading" class="w-full pt-8"><LoadingIndicator screen /></div>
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
      <div class="flex w-full min-w-0 items-center justify-between gap-2">
        <h1 class="text-xl font-semibold tracking-tight">Ингредиенты</h1>
        <div v-if="canManage" class="lg:hidden">
          <Button
            label="Создать ингредиент"
            size="small"
            class="shrink-0 whitespace-nowrap"
            @click="openCreateDialog"
          />
        </div>
      </div>
    </template>
    <section class="w-full">
      <div
        class="mt-5 grid gap-3 pt-2 lg:grid-cols-[minmax(0,1fr)_12rem_auto] xl:grid-cols-[minmax(0,1fr)_14rem_auto]"
      >
        <FloatLabel variant="on" class="min-w-0">
          <IconField>
            <InputIcon class="pi pi-search" />
            <InputText
              id="local-ingredient-search"
              v-model="query"
              size="small"
              class="w-full"
              aria-label="Поиск ингредиентов по названию"
            />
          </IconField>
          <label for="local-ingredient-search" class="text-xs">Поиск по названию</label>
        </FloatLabel>
        <FloatLabel variant="on" class="min-w-0">
          <Select
            v-model="categoryFilter"
            input-id="local-ingredient-category-filter"
            :options="categoryOptions"
            option-label="name"
            option-value="name"
            size="small"
            class="w-full"
            show-clear
            fluid
            aria-label="Фильтр ингредиентов по категории"
          />
          <label for="local-ingredient-category-filter" class="text-xs">Категория</label>
        </FloatLabel>
        <div v-if="canManage" class="hidden lg:block">
          <Button
            label="Создать ингредиент"
            size="small"
            class="whitespace-nowrap"
            @click="openCreateDialog"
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
        Не удалось загрузить ингредиенты. Попробуйте обновить страницу.
      </Message>
      <div v-else-if="listQuery.isLoading.value" class="mt-5"><LoadingIndicator screen /></div>
      <div v-else-if="ingredients.length" class="mt-5 min-w-0">
        <div class="min-w-0 overflow-x-auto">
          <DataTable
            :value="ingredients"
            data-key="id"
            size="small"
            scrollable
            row-hover
            class="catalog-list-table product-list-table w-full text-sm"
            :pt="tablePt"
            @row-click="handleIngredientRowClick"
          >
            <Column field="name" header="Название" :pt="columnPt">
              <template #body="{ data }"
                ><span class="font-medium">{{ data.name }}</span></template
              >
            </Column>
            <Column
              header="Категория"
              style="width: 1%; white-space: nowrap"
              header-class="px-2"
              body-class="px-2"
              :pt="columnPt"
            >
              <template #body="{ data }">{{ data.category || "—" }}</template>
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
            hasFilters
              ? "По заданным условиям ингредиенты не найдены."
              : "Список ингредиентов пуст. Вы можете их создать, если не нашли в общей базе."
          }}
        </p>
      </div>
    </section>
    <Dialog
      v-model:visible="createDialogVisible"
      modal
      :closable="!createSaving"
      :close-on-escape="!createSaving"
      :dismissable-mask="!createSaving"
      :draggable="false"
      header="Создать ингредиент"
      class="dialog-size-sm"
      :pt="{ pcCloseButton: { root: { class: '!rounded-md' } } }"
    >
      <LocalIngredientCreateForm
        :key="createDialogKey"
        compact
        dialog-layout
        submit-label="Создать"
        category-select-append-to="body"
        :categories="ingredientCategories"
        :create="createLocalIngredient"
        @cancel="createDialogVisible = false"
        @created="handleIngredientCreated"
      />
      <Message v-if="referencesQuery.isError.value" severity="error" :closable="false" class="mt-3">
        Не удалось загрузить категории ингредиентов.
      </Message>
      <span v-if="referencesQuery.isLoading.value" class="mt-3 block text-xs text-color-secondary"
        >Загружаем категории ингредиентов…</span
      >
    </Dialog>
    <Dialog
      v-model:visible="renameDialogVisible"
      modal
      :closable="!renameSaving"
      :close-on-escape="!renameSaving"
      :dismissable-mask="!renameSaving"
      :draggable="false"
      header="Редактировать ингредиент"
      class="dialog-size-sm"
      :pt="{ pcCloseButton: { root: { class: '!rounded-md' } } }"
    >
      <Message v-if="renameError" severity="error" :closable="false" class="mb-4">
        {{ renameError }}
      </Message>
      <div class="flex flex-col gap-2">
        <div class="pt-2">
          <FloatLabel variant="on" class="w-full">
            <InputText
              id="local-ingredient-rename"
              v-model="renameValue"
              size="small"
              fluid
              :invalid="renameAttempted && !renameValue.trim()"
              :disabled="!canManage || renameSaving"
              maxlength="160"
              @keydown.enter.prevent="saveRename"
            />
            <label for="local-ingredient-rename" class="text-xs">Название</label>
          </FloatLabel>
        </div>
        <div class="pt-2">
          <FloatLabel variant="on" class="w-full min-w-0">
            <Select
              v-model="editCategoryCode"
              input-id="local-ingredient-edit-category"
              :options="editCategoryOptions"
              option-label="name"
              option-value="code"
              size="small"
              fluid
              :disabled="!canManage || renameSaving"
              :invalid="renameAttempted && !editCategoryCode"
            />
            <label for="local-ingredient-edit-category" class="text-xs">Категория</label>
          </FloatLabel>
        </div>
      </div>
      <template #footer>
        <Button
          label="Отмена"
          severity="secondary"
          variant="text"
          size="small"
          :disabled="renameSaving"
          @click="renameDialogVisible = false"
        />
        <PermanentDeleteActionButton
          v-if="canDeletePermanently && editingIngredient"
          :company-id="companyId"
          :venue-id="venueId"
          :product-id="editingIngredient.id"
          :product-name="editingIngredient.name"
          product-type="INGREDIENT"
          :can-manage="canDeletePermanently"
          :icon-only="false"
          @deleted="handleIngredientDeleted"
        />
        <Button
          v-if="canManage"
          label="Сохранить"
          size="small"
          :loading="renameSaving"
          @click="saveRename"
        />
      </template>
    </Dialog>
  </WorkspaceShell>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useQuery, useQueryClient } from "@tanstack/vue-query";
import {
  productsControllerCreateIngredient,
  productsControllerGetReferences,
  productsControllerUpdateLocalIngredientName,
} from "@bartech/api-client";
import type {
  ProductsControllerCreateIngredientMutationBody,
  productsControllerGetReferencesResponse200,
} from "@bartech/api-client";
import WorkspaceShell from "~/features/workspace/components/WorkspaceShell.vue";
import { useVenueWorkspace } from "~/features/workspace/composables/useVenueWorkspace";
import {
  useProductArchive,
  type LocalIngredient,
} from "~/features/archive/composables/useProductArchive";
import PermanentDeleteActionButton from "~/features/archive/components/PermanentDeleteActionButton.vue";
import LocalIngredientCreateForm from "./LocalIngredientCreateForm.vue";
import { useIdentityFlow } from "~/features/identity/composables/useIdentityFlow";
import { useProductAnalytics } from "~/features/analytics/composables/useProductAnalytics";
import { requestApi } from "~/utils/api-response";
import { compareCategoryNames } from "~/utils/category-order";
import { compactMessagePt } from "~/utils/primevue-message";
import { paginatorCurrentPageReportTemplate, responsivePaginatorTemplate } from "~/utils/paginator";
import IconField from "primevue/iconfield";
import InputIcon from "primevue/inputicon";

const { currentUser, errorMessage, loading, switchWorkspace, workspace, workplaces } =
  useVenueWorkspace();
const companyId = computed(() => workspace.value?.company.id ?? "");
const venueId = computed(() => workspace.value?.venue.id ?? "");
const query = ref("");
const categoryFilter = ref<string | null>(null);
const { pageSize, pageSizeOptions, setPageSize } = usePageSizePreference();
const currentPage = ref(0);
const first = computed(() => currentPage.value * pageSize.value);
const listFilters = computed(() => ({
  query: query.value.trim() || undefined,
  category: categoryFilter.value || undefined,
  offset: first.value,
  limit: pageSize.value,
}));
const createDialogVisible = ref(false);
const createDialogKey = ref(0);
const createSaving = ref(false);
const renameDialogVisible = ref(false);
const renameSaving = ref(false);
const renameAttempted = ref(false);
const renameError = ref("");
const renameValue = ref("");
const editCategoryCode = ref("");
const editingIngredient = ref<LocalIngredient | null>(null);
const identity = useIdentityFlow();
const analytics = useProductAnalytics();
const queryClient = useQueryClient();
const canManage = computed(() => workspace.value?.permissions.includes("manage_products") ?? false);
const canDeletePermanently = computed(
  () => workspace.value?.permissions.includes("delete_products_permanently") ?? false,
);
const hasActions = computed(() => canManage.value || canDeletePermanently.value);
const { localIngredients } = useProductArchive(companyId, venueId);
const listQuery = localIngredients(listFilters);
const ingredients = computed(() => listQuery.data.value?.items ?? []);
const totalRecords = computed(() => listQuery.data.value?.totalRecords ?? 0);
watch([query, categoryFilter], () => (currentPage.value = 0));
watch(
  () => listQuery.data.value,
  (page) => {
    if (page && currentPage.value * pageSize.value >= page.totalRecords && currentPage.value > 0) {
      currentPage.value = Math.max(Math.ceil(page.totalRecords / pageSize.value) - 1, 0);
    }
  },
);
function handlePageChange(event: { page: number; rows: number }): void {
  setPageSize(event.rows);
  currentPage.value = event.page;
}
const categoryOptions = computed(() => {
  const names = new Set(
    (referencesQuery.data.value?.ingredientCategories ?? []).map((item) => item.name),
  );
  return [...names].sort(compareCategoryNames).map((name) => ({ name }));
});
const editCategoryOptions = computed(() => {
  const options = (referencesQuery.data.value?.ingredientCategories ?? []).map(
    ({ code, name }) => ({
      code,
      name,
    }),
  );
  if (
    editingIngredient.value &&
    !options.some((category) => category.code === editCategoryCode.value)
  ) {
    options.push({
      code: editCategoryCode.value,
      name: editingIngredient.value.category,
    });
  }
  return options.sort((first, second) => compareCategoryNames(first.name, second.name));
});
const hasFilters = computed(() => Boolean(query.value.trim() || categoryFilter.value));
const referencesQuery = useQuery({
  queryKey: computed(() => ["product-references", companyId.value, venueId.value, "client"]),
  enabled: computed(() => Boolean(companyId.value && venueId.value)),
  retry: false,
  queryFn: async ({ signal }) =>
    requestApi<productsControllerGetReferencesResponse200["data"]>(
      await productsControllerGetReferences(
        companyId.value,
        venueId.value,
        { credentials: "include", signal },
        identity.apiFetch,
      ),
    ),
});
const ingredientCategories = computed(() => referencesQuery.data.value?.ingredientCategories ?? []);
function handleIngredientRowClick(value: string | { data: LocalIngredient }): void {
  const ingredient =
    typeof value === "string" ? ingredients.value.find((item) => item.id === value) : value.data;
  if (ingredient && (canManage.value || canDeletePermanently.value)) openRenameDialog(ingredient);
}

async function handleIngredientDeleted(): Promise<void> {
  renameDialogVisible.value = false;
  editingIngredient.value = null;
  await listQuery.refetch();
}

async function createLocalIngredient(input: ProductsControllerCreateIngredientMutationBody) {
  createSaving.value = true;
  try {
    await identity.refreshCsrf();
    const created = await requestApi(
      await productsControllerCreateIngredient(
        companyId.value,
        venueId.value,
        input,
        { credentials: "include", headers: { "x-csrf-token": identity.csrfToken.value } },
        identity.apiFetch,
      ),
    );
    void analytics.track({ eventType: "PRODUCT_CREATE_COMPLETED", productType: "INGREDIENT" });
    return created;
  } finally {
    createSaving.value = false;
  }
}

async function handleIngredientCreated(): Promise<void> {
  createDialogVisible.value = false;
  await listQuery.refetch();
}

function openCreateDialog(): void {
  createDialogKey.value += 1;
  createDialogVisible.value = true;
}

function openRenameDialog(item: LocalIngredient): void {
  const categories = referencesQuery.data.value?.ingredientCategories ?? [];
  const category =
    categories.find(({ code }) => code === item.categoryCode) ??
    categories.find(({ name }) => name === item.category);
  editingIngredient.value = item;
  renameValue.value = item.name;
  editCategoryCode.value = category?.code ?? item.categoryCode ?? "";
  renameAttempted.value = false;
  renameError.value = "";
  renameDialogVisible.value = true;
}

async function saveRename(): Promise<void> {
  renameAttempted.value = true;
  renameError.value = "";
  const name = renameValue.value.trim().replace(/\s+/gu, " ");
  if (!name || !editCategoryCode.value || !editingIngredient.value || renameSaving.value) return;
  renameSaving.value = true;
  try {
    await identity.refreshCsrf();
    await requestApi(
      await productsControllerUpdateLocalIngredientName(
        companyId.value,
        venueId.value,
        editingIngredient.value.id,
        { name, categoryCode: editCategoryCode.value },
        { credentials: "include", headers: { "x-csrf-token": identity.csrfToken.value } },
        identity.apiFetch,
      ),
    );
    renameDialogVisible.value = false;
    await queryClient.invalidateQueries({
      queryKey: ["local-ingredients", companyId.value, venueId.value],
    });
  } catch (error) {
    renameError.value =
      error instanceof Error ? error.message : "Не удалось сохранить изменения ингредиента.";
  } finally {
    renameSaving.value = false;
  }
}

const tablePt = computed(() => ({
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
  bodyRow: { class: hasActions.value ? "cursor-pointer" : undefined },
}));
const columnPt = computed(() => ({
  bodyCell: { style: { paddingBlock: "0.375rem" } },
}));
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
</script>

<style scoped>
:deep(.product-list-table .p-datatable-tbody > tr:last-child > td) {
  border-block-end-width: 0;
}
</style>
