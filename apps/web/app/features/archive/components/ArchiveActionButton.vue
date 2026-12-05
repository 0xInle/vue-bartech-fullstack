<template>
  <Button
    v-if="canManage"
    v-tooltip.top="iconOnly ? { value: 'Архивировать', class: 'app-tooltip' } : undefined"
    :label="iconOnly ? undefined : 'В архив'"
    :icon="iconOnly || showIcon !== false ? 'pi pi-inbox' : undefined"
    size="small"
    severity="secondary"
    :variant="buttonVariant ?? 'text'"
    :class="buttonClass"
    :aria-label="iconOnly ? 'Архивировать продукт' : undefined"
    :loading="loadingPlan"
    :disabled="loadingPlan || busy"
    @click.stop="handleTrigger"
  />
  <Dialog
    v-model:visible="visible"
    modal
    :dismissable-mask="!busy && !productDrawerOpen"
    :draggable="false"
    header="Архивировать продукт"
    :class="dialogClass"
    closable
    :close-on-escape="!busy && !productDrawerOpen"
    :close-button-props="{ disabled: busy, severity: 'secondary', text: true, rounded: true }"
    :pt="{ pcCloseButton: { root: { class: '!rounded-md' } } }"
  >
    <div v-if="planChanged" class="pt-1">
      <Message severity="warn" size="small" :closable="false" :pt="compactMessagePt" class="mb-4">
        Связи продукта были изменены. Архивация не выполнена. План обновлён. Проверьте актуальный
        список и подтвердите действие ещё раз.
      </Message>
    </div>
    <Message v-if="errorMessage" severity="error" :closable="false" class="mb-4">
      {{ errorMessage }}
      <p v-if="!plan" class="mt-1">
        План архивации не загружен, действие не выполнено. Закройте окно и откройте проверку снова.
      </p>
    </Message>
    <template v-if="plan">
      <template v-if="!hasActiveUsages">
        <p class="text-sm">
          Переместить в архив {{ archiveProductType }} <strong>{{ plan.root.name }}</strong
          >? Продукт исчезнет из активного списка, но его состав сохранится. Восстановить продукт
          можно будет в любой момент.
        </p>
      </template>
      <template v-else>
        <p class="text-sm">
          <strong>{{ plan.root.name }}</strong>
          {{
            mode === "ARCHIVE_CHAIN"
              ? "и активные продукты из зависимой цепочки будут архивированы:"
              : `используется в следующих ${usageTypeSummary}:`
          }}
        </p>
        <div class="mt-3 max-h-72 overflow-auto">
          <DataTable
            :value="displayedRows"
            data-key="id"
            size="small"
            class="product-list-table w-full text-sm"
            :pt="dependencyTablePt"
          >
            <Column field="parentName" header="Название">
              <template #body="{ data }">
                <a
                  v-if="usagePath(data.parentId, data.parentType, data.parentStatus)"
                  :href="usagePath(data.parentId, data.parentType, data.parentStatus) ?? undefined"
                  class="cursor-pointer break-words text-sm font-medium hover:text-primary hover:underline"
                  @click="handleUsageLinkClick($event, data)"
                >
                  {{ data.parentName }}
                </a>
                <span v-else class="break-words text-sm font-medium">{{ data.parentName }}</span>
              </template>
            </Column>
            <Column
              header="Продукт"
              style="width: 1%; white-space: nowrap"
              header-class="px-2"
              body-class="px-2"
            >
              <template #body="{ data }">
                <div class="flex items-center gap-1">
                  <Tag
                    :value="productTypeLabels[data.parentType as keyof typeof productTypeLabels]"
                    severity="secondary"
                    :pt="compactTagPt"
                  />
                  <Tag
                    v-if="data.parentStatus === 'ARCHIVED'"
                    value="В архиве"
                    severity="secondary"
                    :pt="compactTagPt"
                  />
                </div>
              </template>
            </Column>
          </DataTable>
        </div>
        <Message v-if="!plan.canReplace" severity="warn" :closable="false" class="mt-3">
          Для всех активных связей нет общей допустимой замены. Доступна архивация связанных
          продуктов.
        </Message>
        <div v-if="mode === 'REPLACE'">
          <div
            class="grid grid-cols-1 items-center gap-2 pt-2 sm:grid-cols-[minmax(12rem,1fr)_auto_minmax(12rem,1fr)]"
          >
            <div class="min-w-0 pt-2">
              <FloatLabel variant="on">
                <InputText
                  :model-value="plan.root.name"
                  input-id="archive-source-product"
                  size="small"
                  class="w-full min-w-0 truncate"
                  disabled
                />
                <label for="archive-source-product" class="text-xs">Текущий продукт</label>
              </FloatLabel>
            </div>
            <span
              aria-hidden="true"
              class="rotate-90 text-center text-color-secondary sm:translate-y-1 sm:rotate-0"
              >→</span
            >
            <div class="min-w-0 sm:pt-2">
              <FloatLabel variant="on">
                <IconField class="w-full">
                  <InputIcon class="pi pi-search" />
                  <AutoComplete
                    ref="replacementSearch"
                    :model-value="replacementSearchValue"
                    input-id="archive-replacement-product"
                    :suggestions="replacementSuggestions"
                    option-label="name"
                    size="small"
                    class="w-full"
                    :overlay-style="replacementOverlayStyle"
                    fluid
                    show-clear
                    force-selection
                    :min-length="2"
                    :disabled="busy || !commonReplacementOptions.length"
                    :placeholder="commonReplacementOptions.length ? undefined : 'Нет общей замены'"
                    :pt="{ pcInputText: { root: { maxlength: 160 } } }"
                    @complete="replacementQuery = $event.query"
                    @update:model-value="updateReplacementSearchValue"
                    @item-select="selectReplacementProduct"
                    @clear="clearReplacementProduct"
                    @before-show="prepareReplacementOverlay"
                  >
                    <template #option="{ option }">
                      <span class="block min-w-0 truncate">{{ option.name }}</span>
                    </template>
                    <template #empty>
                      <span class="text-sm">Ничего не найдено</span>
                    </template>
                  </AutoComplete>
                </IconField>
                <label for="archive-replacement-product" class="text-xs">Найти замену</label>
              </FloatLabel>
            </div>
          </div>
        </div>
        <div v-if="mode === 'ARCHIVE_CHAIN'" class="mt-1 w-full pt-2">
          <FloatLabel variant="on" class="w-full">
            <InputText
              id="archive-chain-confirmation"
              v-model="confirmationName"
              size="small"
              class="w-full"
              :disabled="busy"
              autocomplete="off"
            />
            <label for="archive-chain-confirmation" class="text-xs">
              {{ confirmationPlaceholder(plan.root.type) }}
            </label>
          </FloatLabel>
        </div>
        <Message v-if="plan.archivedUsages.length" severity="info" :closable="false" class="mt-3">
          Связи с уже архивными продуктами сохранятся без изменений.
        </Message>
        <div class="mt-4 flex flex-wrap justify-end gap-2">
          <Button
            label="Отмена"
            size="small"
            severity="secondary"
            variant="text"
            :disabled="busy"
            @click="visible = false"
          />
          <Button
            size="small"
            severity="success"
            :outlined="mode !== 'REPLACE'"
            :loading="busy && mode === 'REPLACE'"
            :disabled="busy || !plan.canReplace || (mode === 'REPLACE' && !replacementProductId)"
            @click="selectMode('REPLACE')"
          >
            <template #default>
              <span class="sm:hidden">{{ mode === "REPLACE" ? "Подтвердить" : "Заменить" }}</span>
              <span class="hidden sm:inline">{{
                mode === "REPLACE" ? "Подтвердить замену" : "Заменить в активных"
              }}</span>
            </template>
          </Button>
          <Button
            size="small"
            severity="danger"
            :outlined="mode !== 'ARCHIVE_CHAIN'"
            :loading="busy && mode === 'ARCHIVE_CHAIN'"
            :disabled="busy || (mode === 'ARCHIVE_CHAIN' && confirmationName !== plan.root.name)"
            @click="selectMode('ARCHIVE_CHAIN')"
          >
            <template #default>
              <span class="sm:hidden">{{
                mode === "ARCHIVE_CHAIN" ? "Подтвердить" : "Архивировать"
              }}</span>
              <span class="hidden sm:inline">{{
                mode === "ARCHIVE_CHAIN" ? "Подтвердить архивацию" : "Архивировать связанные"
              }}</span>
            </template>
          </Button>
        </div>
      </template>
    </template>
    <template v-if="!hasActiveUsages || (errorMessage && !plan)" #footer>
      <Button
        label="Отмена"
        size="small"
        severity="secondary"
        variant="text"
        :disabled="busy"
        @click="visible = false"
      />
      <Button
        v-if="plan && !hasActiveUsages"
        label="Архивировать"
        size="small"
        :loading="busy"
        :disabled="busy"
        @click="submit('ARCHIVE')"
      />
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import IconField from "primevue/iconfield";
import InputIcon from "primevue/inputicon";
import { ArchiveRequestError, useProductArchive } from "../composables/useProductArchive";
import type { ProductArchivePlan } from "../composables/useProductArchive";
import { activeProductPath, productTypeLabels } from "../product-links";
import { compactMessagePt } from "~/utils/primevue-message";
import { useWorkspaceProductDrawer } from "~/composables/useWorkspaceProductDrawer";
import { venueRouteFromParams } from "~/utils/workspace-route";

const props = defineProps<{
  companyId: string;
  venueId: string;
  productId: string;
  productType: import("../composables/useProductArchive").ProductAnalyticsType;
  productName: string;
  canManage: boolean;
  iconOnly?: boolean;
  showIcon?: boolean;
  buttonVariant?: "outlined" | "text";
  buttonClass?: string;
  stayOnPage?: boolean;
}>();
const route = useRoute();
const emit = defineEmits<{ trigger: []; dismiss: []; archived: [] }>();
type ArchiveReplacementOption = ProductArchivePlan["activeUsages"][number]["replacements"][number];
const { archive, archivePlan } = useProductArchive(
  () => props.companyId,
  () => props.venueId,
);
const { open: openProductDrawer, target: productDrawerTarget } = useWorkspaceProductDrawer();
const visible = ref(false);
watch(visible, (isVisible, wasVisible) => {
  if (wasVisible && !isVisible) emit("dismiss");
});
const busy = ref(false);
const loadingPlan = ref(false);
const errorMessage = ref("");
const planChanged = ref(false);
const plan = ref<ProductArchivePlan | null>(null);
const mode = ref<"REPLACE" | "ARCHIVE_CHAIN" | null>(null);
const replacementProductId = ref<string | null>(null);
const replacementSearchValue = ref<string | ArchiveReplacementOption | null>(null);
const replacementQuery = ref("");
const replacementSearch = ref<{ $el: HTMLElement } | null>(null);
const replacementOverlayStyle = ref<Record<string, string>>({});
const confirmationName = ref("");
const basePath = computed(() =>
  venueRouteFromParams(String(route.params.companyId ?? ""), String(route.params.venueId ?? "")),
);
const hasActiveUsages = computed(() =>
  Boolean(plan.value?.archiveChain.some((item) => item.id !== plan.value?.root.id)),
);
const productDrawerOpen = computed(() => Boolean(productDrawerTarget.value));
const archiveProductType = computed(
  () =>
    ({
      INGREDIENT: "ингредиент",
      COCKTAIL: "коктейль",
      PREPARATION: "заготовку",
      GARNISH: "гарнир",
    })[plan.value?.root.type ?? "GARNISH"],
);
const dialogClass = computed(() => {
  const longestName = Math.max(
    plan.value?.root.name.length ?? props.productName.length,
    ...allUsages.value.map(({ parentName }) => parentName.length),
    ...(plan.value?.archiveChain.map(({ name }) => name.length) ?? []),
  );
  return `dialog-size-${longestName > 38 ? "lg" : "md"}`;
});
const allUsages = computed(() => [
  ...(plan.value?.activeUsages ?? []),
  ...(plan.value?.archivedUsages ?? []),
]);
const displayedRows = computed(() =>
  mode.value === "ARCHIVE_CHAIN"
    ? (plan.value?.archiveChain ?? [])
        .filter(({ id }) => id !== plan.value?.root.id)
        .map((product) => ({
          id: product.id,
          parentId: product.id,
          parentType: product.type,
          parentName: product.name,
          parentStatus: product.status,
        }))
    : allUsages.value,
);
const commonReplacementOptions = computed(() => {
  const usages = plan.value?.activeUsages ?? [];
  if (!usages.length) return [];
  const allowed = new Set(usages[0]!.replacements.map(({ id }) => id));
  for (const usage of usages.slice(1)) {
    const usageIds = new Set(usage.replacements.map(({ id }) => id));
    for (const id of allowed) if (!usageIds.has(id)) allowed.delete(id);
  }
  return usages[0]!.replacements.filter(({ id }) => allowed.has(id));
});
const replacementSuggestions = computed(() => {
  const query = replacementQuery.value.trim().toLocaleLowerCase();
  if (query.length < 2) return [];
  return commonReplacementOptions.value
    .filter(({ name }) => name.toLocaleLowerCase().includes(query))
    .slice(0, 20);
});
const usageTypePrepositions = {
  INGREDIENT: "ингредиентах",
  PREPARATION: "заготовках",
  GARNISH: "гарнирах",
  COCKTAIL: "коктейлях",
};
const usageTypeSummary = computed(() => {
  const types = [...new Set(allUsages.value.map(({ parentType }) => parentType))].map(
    (type) => usageTypePrepositions[type],
  );
  if (types.length < 2) return types[0] ?? "продуктах";
  return `${types.slice(0, -1).join(", ")} и ${types.at(-1)}`;
});
const compactTagPt = {
  root: { style: { fontSize: "0.75rem", padding: "0.125rem 0.375rem" } },
  label: { style: { fontWeight: "400" } },
};
const dependencyTablePt = {
  root: {
    style: {
      "--p-datatable-border-color": "var(--p-content-border-color)",
      "--p-datatable-header-cell-background": "transparent",
      "--p-datatable-row-background": "transparent",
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
};

async function loadPlan(): Promise<boolean> {
  loadingPlan.value = true;
  errorMessage.value = "";
  plan.value = null;
  mode.value = null;
  replacementProductId.value = null;
  replacementSearchValue.value = null;
  replacementQuery.value = "";
  confirmationName.value = "";
  try {
    plan.value = await archivePlan(props.productId);
    planChanged.value = false;
    return true;
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : "Не удалось проверить связи продукта";
    return false;
  } finally {
    loadingPlan.value = false;
  }
}

async function open(): Promise<void> {
  if (!(await loadPlan())) visible.value = true;
  else visible.value = true;
}

function handleTrigger(): void {
  emit("trigger");
  void open();
}

function prepareReplacementOverlay(): void {
  const input = replacementSearch.value?.$el.querySelector("input");
  if (!input) return;

  const width = `${input.getBoundingClientRect().width}px`;
  replacementOverlayStyle.value = { width, minWidth: width, maxWidth: width };
}

function updateReplacementSearchValue(value: unknown): void {
  if (typeof value === "string") {
    replacementSearchValue.value = value;
    // PrimeVue opens the overlay when suggestions change after its complete event.
    if (value.trim().length < 2) replacementQuery.value = "";
    replacementProductId.value = null;
    return;
  }

  if (value && typeof value === "object" && "id" in value && "name" in value) {
    replacementSearchValue.value = value as ArchiveReplacementOption;
    replacementProductId.value = (value as ArchiveReplacementOption).id;
    replacementQuery.value = "";
    return;
  }

  clearReplacementProduct();
}

function selectReplacementProduct(event: { value: ArchiveReplacementOption }): void {
  replacementSearchValue.value = event.value;
  replacementProductId.value = event.value.id;
  replacementQuery.value = "";
}

function clearReplacementProduct(): void {
  replacementSearchValue.value = null;
  replacementProductId.value = null;
  replacementQuery.value = "";
}

function usagePath(id: string, type: string, status: string) {
  if (type === "INGREDIENT") return null;
  return status === "ARCHIVED"
    ? `${basePath.value}/archive/${id}`
    : activeProductPath(basePath.value, { id, type });
}

function handleUsageLinkClick(
  event: MouseEvent,
  usage: ProductArchivePlan["activeUsages"][number],
): void {
  const plainLeftClick =
    event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
  if (!plainLeftClick) return;
  event.preventDefault();
  if (usage.parentType === "INGREDIENT") return;
  openProductDrawer({ id: usage.parentId, type: usage.parentType, status: usage.parentStatus });
}

function selectMode(nextMode: "REPLACE" | "ARCHIVE_CHAIN"): void {
  if (busy.value) return;
  if (mode.value === nextMode) {
    void submit(nextMode);
    return;
  }
  mode.value = nextMode;
  replacementProductId.value = null;
  replacementSearchValue.value = null;
  replacementQuery.value = "";
  confirmationName.value = "";
}

function confirmationPlaceholder(type: ProductArchivePlan["root"]["type"]): string {
  const names = {
    INGREDIENT: "ингредиента",
    PREPARATION: "заготовки",
    GARNISH: "гарнира",
    COCKTAIL: "коктейля",
  };
  return `Введите точное название ${names[type]}`;
}

async function submit(action: "ARCHIVE" | "REPLACE" | "ARCHIVE_CHAIN"): Promise<void> {
  if (busy.value || !plan.value) return;
  if (action === "REPLACE" && !replacementProductId.value) return;
  if (action === "ARCHIVE_CHAIN" && confirmationName.value !== plan.value.root.name) return;
  busy.value = true;
  errorMessage.value = "";
  try {
    await archive(props.productId, props.productType, {
      action,
      confirmationFingerprint: plan.value.confirmationFingerprint,
      ...(action === "ARCHIVE_CHAIN" ? { confirmationName: confirmationName.value } : {}),
      ...(action === "REPLACE" ? { replacementProductId: replacementProductId.value! } : {}),
    });
    visible.value = false;
    emit("archived");
    if (!props.stayOnPage) await navigateTo(`${basePath.value}/archive/${props.productId}`);
  } catch (error) {
    const planChangedError =
      error instanceof ArchiveRequestError && error.problem.code === "PRODUCT_ARCHIVE_PLAN_CHANGED";
    const hasChangedPlan = planChangedError && Boolean(error.problem.plan);
    errorMessage.value = hasChangedPlan
      ? ""
      : error instanceof Error
        ? error.message
        : "Не удалось архивировать продукт. Попробуйте ещё раз.";
    planChanged.value = hasChangedPlan;
    if (planChangedError) {
      plan.value = error.problem.plan ?? null;
      mode.value = null;
      replacementProductId.value = null;
      confirmationName.value = "";
      if (!plan.value)
        errorMessage.value =
          "Не удалось обновить актуальный план. Закройте окно и откройте проверку снова.";
    }
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
:deep(.product-list-table .p-datatable-tbody > tr:last-child > td) {
  border-block-end-width: 0;
}
</style>
