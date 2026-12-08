<template>
  <LoadingIndicator v-if="sessionLoading || redirecting" screen />
  <main v-else class="mx-auto flex min-h-screen max-w-sm items-center px-4 py-8">
    <section class="w-full space-y-4">
      <h1 class="text-center text-lg font-semibold">Рабочее пространство IndieBar</h1>
      <Card
        class="w-full border border-[var(--p-content-border-color)] shadow-none"
        style="border-color: var(--p-content-border-color)"
      >
        <template #content>
          <Message v-if="state.error" severity="error" :closable="false" class="mb-4">
            {{ state.error }}
          </Message>

          <section v-if="state.user" class="space-y-4">
            <div class="flex justify-end">
              <InternalAccountMenu :auth="auth" />
            </div>
            <div class="flex flex-wrap gap-2">
              <Button
                v-if="state.user.permissions.includes('service_access')"
                label="Временный доступ к продукции"
                severity="secondary"
                size="small"
                @click="navigateTo('/internal/service-access')"
              />
              <Button
                v-if="state.user.permissions.includes('global_catalog')"
                label="Проверка каталога"
                icon="pi pi-database"
                severity="secondary"
                size="small"
                @click="navigateTo('/internal/catalog')"
              />
              <Button
                v-if="state.user.permissions.includes('global_catalog')"
                label="Управление каталогом"
                icon="pi pi-pencil"
                severity="secondary"
                size="small"
                @click="navigateTo('/internal/catalog/manage')"
              />
              <Button
                v-if="state.user.permissions.includes('internal_audit')"
                label="Журнал действий"
                icon="pi pi-list"
                severity="secondary"
                size="small"
                @click="navigateTo('/internal/audit')"
              />
              <Button
                v-if="state.user.permissions.includes('product_analytics')"
                label="Продуктовая аналитика"
                icon="pi pi-chart-bar"
                severity="secondary"
                size="small"
                @click="navigateTo('/internal/analytics')"
              />
            </div>
          </section>

          <form v-else class="space-y-3 pt-2" @submit.prevent="submitLogin">
            <FloatLabel variant="on">
              <InputText
                id="internal-email"
                v-model="state.email"
                required
                type="email"
                autocomplete="username"
                maxlength="254"
                size="small"
                class="w-full"
              />
              <label for="internal-email" class="text-xs">Электронная почта</label>
            </FloatLabel>
            <FloatLabel variant="on">
              <Password
                v-model="state.password"
                input-id="internal-password"
                required
                :feedback="false"
                autocomplete="current-password"
                :input-props="{ maxlength: 256 }"
                size="small"
                input-class="w-full"
                class="w-full"
              />
              <label for="internal-password" class="text-xs">Пароль</label>
            </FloatLabel>
            <Button type="submit" label="Войти" :loading="state.busy" size="small" class="w-full" />
          </form>
        </template>
      </Card>
    </section>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import InternalAccountMenu from "./InternalAccountMenu.vue";
import { useInternalAuth } from "../composables/useInternalAuth";

const auth = useInternalAuth();
const { state } = auth;
const sessionLoading = ref(true);
const redirecting = ref(false);

onMounted(async () => {
  try {
    await auth.loadSession();
    await redirectSupportUser();
  } finally {
    sessionLoading.value = false;
  }
});

async function submitLogin(): Promise<void> {
  await auth.login();
  if (state.error) return;
  await redirectSupportUser();
}

async function redirectSupportUser(): Promise<void> {
  if (!state.user?.permissions.includes("support_requests")) return;
  redirecting.value = true;
  await navigateTo("/internal/support");
  redirecting.value = false;
}
</script>
