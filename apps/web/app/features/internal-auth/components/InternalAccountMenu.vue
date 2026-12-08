<template>
  <div v-if="auth.state.user" class="min-w-0">
    <Button
      type="button"
      :label="auth.state.user.email"
      :icon="menuOpen ? 'pi pi-chevron-up' : 'pi pi-chevron-down'"
      icon-pos="right"
      class="max-w-[min(16rem,55vw)] min-w-0"
      severity="primary"
      :pt="{ label: { class: 'truncate whitespace-nowrap' } }"
      size="small"
      aria-label="Открыть меню учётной записи"
      aria-haspopup="true"
      :aria-expanded="menuOpen"
      @click="toggleMenu"
    />
    <Menu
      ref="menu"
      :model="menuItems"
      popup
      aria-label="Действия с учётной записью"
      class="min-w-52"
      :pt="{ itemContent: { class: 'text-xs' }, itemLabel: { class: 'text-xs' } }"
      @show="menuOpen = true"
      @hide="menuOpen = false"
    />

    <Dialog
      v-model:visible="accountDialog"
      modal
      header="Учётная запись"
      class="dialog-size-sm"
      :draggable="false"
      :close-button-props="{
        disabled: auth.state.busy,
        severity: 'secondary',
        text: true,
        rounded: true,
      }"
      :pt="{
        pcCloseButton: { root: { class: '!rounded-md' } },
        title: { class: 'text-base font-semibold' },
      }"
      @hide="clearAccountForm"
    >
      <form class="space-y-3 pt-2" @submit.prevent="saveCredentials">
        <Message v-if="auth.state.error" severity="error" :closable="false">
          {{ auth.state.error }}
        </Message>
        <FloatLabel variant="on">
          <Password
            v-model="auth.state.currentPassword"
            input-id="internal-current-password"
            required
            :feedback="false"
            autocomplete="current-password"
            :input-props="{ maxlength: 256 }"
            size="small"
            input-class="w-full"
            class="w-full"
          />
          <label for="internal-current-password" class="text-xs">Текущий пароль</label>
        </FloatLabel>
        <FloatLabel variant="on">
          <InputText
            id="internal-new-email"
            v-model="auth.state.newEmail"
            type="email"
            autocomplete="email"
            maxlength="254"
            size="small"
            class="w-full"
          />
          <label for="internal-new-email" class="text-xs">Новый email</label>
        </FloatLabel>
        <FloatLabel variant="on">
          <Password
            v-model="auth.state.newPassword"
            input-id="internal-new-password"
            :feedback="false"
            autocomplete="new-password"
            :input-props="{ minlength: 8, maxlength: 256 }"
            size="small"
            input-class="w-full"
            class="w-full"
          />
          <label for="internal-new-password" class="text-xs">Новый пароль</label>
        </FloatLabel>
        <FloatLabel variant="on">
          <Password
            v-model="auth.state.confirmPassword"
            input-id="internal-confirm-password"
            :feedback="false"
            autocomplete="new-password"
            :input-props="{ minlength: 8, maxlength: 256 }"
            size="small"
            input-class="w-full"
            class="w-full"
          />
          <label for="internal-confirm-password" class="text-xs">Повторите новый пароль</label>
        </FloatLabel>
        <div class="flex justify-end gap-2">
          <Button
            type="button"
            label="Отмена"
            severity="secondary"
            variant="outlined"
            size="small"
            :disabled="auth.state.busy"
            @click="accountDialog = false"
          />
          <Button
            type="submit"
            label="Сохранить"
            size="small"
            :loading="auth.state.busy"
            :disabled="!hasChanges || !auth.state.currentPassword || !passwordsMatch"
          />
        </div>
      </form>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useToast } from "primevue/usetoast";
import Menu from "primevue/menu";
import type { MenuItem } from "primevue/menuitem";
import { useInternalAuth } from "../composables/useInternalAuth";

const props = defineProps<{ auth: ReturnType<typeof useInternalAuth> }>();
const auth = props.auth;
const toast = useToast();
const route = useRoute();
const menu = ref<InstanceType<typeof Menu> | null>(null);
const accountDialog = ref(false);
const menuOpen = ref(false);
const hasChanges = computed(() => {
  const emailChanged = Boolean(
    auth.state.newEmail.trim() &&
    auth.state.newEmail.trim().toLowerCase() !== auth.state.user?.email.toLowerCase(),
  );
  return emailChanged || Boolean(auth.state.newPassword);
});
const passwordsMatch = computed(
  () => !auth.state.newPassword || auth.state.newPassword === auth.state.confirmPassword,
);
const menuItems: MenuItem[] = [
  { label: "Учётная запись", icon: "pi pi-user-edit", command: openAccountDialog },
  { separator: true },
  { label: "Завершить все сессии", icon: "pi pi-sign-out", command: () => logout(true) },
  { label: "Выйти", icon: "pi pi-sign-out", command: () => logout() },
];

function toggleMenu(event: MouseEvent): void {
  menu.value?.toggle(event);
}

function openAccountDialog(): void {
  auth.state.error = "";
  accountDialog.value = true;
}

async function saveCredentials(): Promise<void> {
  await auth.changeCredentials();
  if (auth.state.error) return;
  accountDialog.value = false;
  toast.add({ severity: "success", summary: "Учётная запись обновлена", life: 3000 });
}

function clearAccountForm(): void {
  auth.state.error = "";
  auth.state.currentPassword = "";
  auth.state.newEmail = "";
  auth.state.newPassword = "";
  auth.state.confirmPassword = "";
}

async function logout(all = false): Promise<void> {
  await auth.logout(all);
  if (auth.state.error) {
    toast.add({
      severity: "error",
      summary: "Не удалось завершить сеанс",
      detail: auth.state.error,
      life: 5000,
    });
    return;
  }
  if (route.path !== "/internal") await navigateTo("/internal");
}
</script>
