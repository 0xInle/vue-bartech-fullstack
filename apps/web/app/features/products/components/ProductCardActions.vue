<template>
  <div
    v-if="hasActions"
    class="mt-auto hidden w-full shrink-0 flex-nowrap gap-2 bg-surface-0 py-2 sm:flex"
  >
    <Button
      v-if="canManage"
      class="min-w-0 flex-1 whitespace-nowrap !px-1"
      label="Редактировать"
      size="small"
      severity="secondary"
      variant="outlined"
      @click="handleEdit"
    />
    <ExportActionButton
      class="min-w-0 flex-1"
      :company-id="companyId"
      :venue-id="venueId"
      :product-id="productId"
      :can-export="canExport"
      label="Скачать"
      full-width
    />
    <Button
      v-if="canViewHistory"
      class="min-w-0 flex-1 whitespace-nowrap !px-1"
      :to="historyLocation"
      as="router-link"
      label="История изменений"
      size="small"
      severity="secondary"
      variant="outlined"
    />
  </div>
  <div
    v-if="hasActions"
    class="mt-auto flex w-full shrink-0 justify-end bg-surface-0 py-2 sm:hidden"
  >
    <Button
      :icon="popoverVisible ? 'pi pi-chevron-up' : 'pi pi-chevron-down'"
      icon-pos="right"
      label="Действия"
      size="small"
      severity="secondary"
      variant="outlined"
      aria-haspopup="dialog"
      :aria-expanded="popoverVisible"
      @click="togglePopover"
    />
    <Popover
      ref="actionsPopover"
      :dismissable="!archiveDialogActive"
      :close-on-escape="!archiveDialogActive"
      :pt="{ content: { class: 'p-2' } }"
      @show="popoverVisible = true"
      @hide="popoverVisible = false"
    >
      <div class="flex w-max flex-col gap-1" role="group" aria-label="Действия с продуктом">
        <div v-if="hasPrimaryActions" class="flex w-full flex-col gap-1">
          <Button
            v-if="canManage"
            class="w-full justify-start"
            label="Редактировать"
            size="small"
            severity="secondary"
            variant="outlined"
            @click="handleEdit"
          />
          <ArchiveActionButton
            :company-id="companyId"
            :venue-id="venueId"
            :product-id="productId"
            :product-type="productType"
            :product-name="productName"
            :can-manage="canArchive"
            :show-icon="false"
            button-variant="outlined"
            button-class="w-full justify-start"
            stay-on-page
            @trigger="archiveDialogActive = true"
            @dismiss="dismissArchiveDialog"
            @archived="emit('archived')"
          />
          <PermanentDeleteActionButton
            :company-id="companyId"
            :venue-id="venueId"
            :product-id="productId"
            :product-name="productName"
            :product-type="productType"
            :can-manage="canDeletePermanently"
            :icon-only="false"
            button-variant="outlined"
            button-class="w-full justify-start"
            @trigger="hidePopover"
            @deleted="emit('deleted', $event)"
          />
        </div>
        <Divider v-if="hasPrimaryActions && hasSecondaryActions" class="!my-1" />
        <div v-if="hasSecondaryActions" class="flex w-full flex-col gap-1">
          <ExportActionButton
            v-if="canExport"
            class="w-full"
            :company-id="companyId"
            :venue-id="venueId"
            :product-id="productId"
            :can-export="canExport"
            label="Скачать"
            full-width
            @start="hidePopover"
          />
          <Button
            v-if="canViewHistory"
            class="w-full justify-start"
            :to="historyLocation"
            as="router-link"
            label="История изменений"
            size="small"
            severity="secondary"
            variant="outlined"
            @click="hidePopover"
          />
        </div>
      </div>
    </Popover>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import Popover from "primevue/popover";
import ArchiveActionButton from "~/features/archive/components/ArchiveActionButton.vue";
import PermanentDeleteActionButton from "~/features/archive/components/PermanentDeleteActionButton.vue";
import ExportActionButton from "~/features/exports/components/ExportActionButton.vue";
import { venueRouteFromParams } from "~/utils/workspace-route";

const props = defineProps<{
  companyId: string;
  venueId: string;
  productId: string;
  productName: string;
  productType: "COCKTAIL" | "PREPARATION" | "GARNISH";
  canManage: boolean;
  canArchive: boolean;
  canDeletePermanently: boolean;
  canExport: boolean;
  canViewHistory: boolean;
}>();
const emit = defineEmits<{
  edit: [];
  archived: [];
  deleted: [productId: string];
}>();
const actionsPopover = ref<InstanceType<typeof Popover> | null>(null);
const route = useRoute();
const popoverVisible = ref(false);
const archiveDialogActive = ref(false);
const hasPrimaryActions = computed(
  () => props.canManage || props.canArchive || props.canDeletePermanently,
);
const hasSecondaryActions = computed(() => props.canExport || props.canViewHistory);
const hasActions = computed(() => hasPrimaryActions.value || hasSecondaryActions.value);
const historyLocation = computed(() => ({
  path: venueRouteFromParams(
    String(route.params.companyId ?? ""),
    String(route.params.venueId ?? ""),
    "history",
  ),
  query: { entityType: "PRODUCT", entityId: props.productId },
}));

function togglePopover(event: MouseEvent): void {
  actionsPopover.value?.toggle(event);
}

function hidePopover(): void {
  actionsPopover.value?.hide();
}

function dismissArchiveDialog(): void {
  archiveDialogActive.value = false;
  hidePopover();
}

function handleEdit(): void {
  hidePopover();
  emit("edit");
}
</script>
