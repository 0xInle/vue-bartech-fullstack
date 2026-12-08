<template>
  <Button
    type="button"
    icon="pi pi-headphones"
    aria-label="Поддержка"
    class="app-icon-button"
    severity="secondary"
    variant="outlined"
    size="small"
    @click="open"
  />
  <Dialog
    v-model:visible="visible"
    modal
    header="Поддержка"
    class="dialog-size-md"
    :draggable="false"
    :close-button-props="{ disabled: sending, severity: 'secondary', text: true, rounded: true }"
    :pt="{ pcCloseButton: { root: { class: '!rounded-md' } } }"
  >
    <form class="space-y-4 pt-2" @submit.prevent="submit">
      <Message v-if="errorMessage" severity="error" :closable="false" :pt="compactMessagePt">
        {{ errorMessage }}
      </Message>
      <Button
        v-if="storageUnavailable && files.length"
        type="button"
        label="Отправить без файлов"
        severity="secondary"
        size="small"
        :loading="sending"
        @click="submit(true)"
      />
      <Message v-if="accepted" severity="success" :closable="false">
        Если обращение принято, мы отправили подтверждение на указанный адрес.
      </Message>
      <template v-else>
        <FloatLabel variant="on">
          <Select
            id="public-support-reason"
            v-model="reason"
            :options="reasons"
            option-label="label"
            option-value="value"
            size="small"
            required
            class="w-full"
          />
          <label for="public-support-reason" class="text-xs">Причина обращения</label>
        </FloatLabel>
        <FloatLabel variant="on">
          <InputText
            id="public-support-email"
            v-model="contactEmail"
            type="email"
            maxlength="254"
            required
            size="small"
            class="w-full"
          />
          <label for="public-support-email" class="text-xs">Адрес для ответа</label>
        </FloatLabel>
        <FloatLabel variant="on">
          <InputText
            id="public-support-account-email"
            v-model="claimedAccountEmail"
            type="email"
            maxlength="254"
            size="small"
            class="w-full"
          />
          <label for="public-support-account-email" class="text-xs"
            >Адрес аккаунта, если есть</label
          >
        </FloatLabel>
        <FloatLabel variant="on">
          <Textarea
            id="public-support-message"
            v-model="message"
            rows="5"
            maxlength="1000"
            required
            size="small"
            class="block w-full resize-none overflow-y-auto"
          />
          <label for="public-support-message" class="text-xs">Сообщение</label>
        </FloatLabel>
        <div>
          <input
            ref="fileInput"
            type="file"
            multiple
            accept=".xlsx,.xls,.pdf,.doc,.docx,.png,.jpg,.jpeg"
            class="sr-only"
            tabindex="-1"
            aria-hidden="true"
            @change="selectFiles"
          />
          <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Button
              type="button"
              label="Выбрать файлы"
              severity="secondary"
              variant="outlined"
              size="small"
              :disabled="sending || files.length >= maxFiles"
              @click="fileInput?.click()"
            />
            <p class="text-xs text-color-secondary">
              XLSX, XLS, PDF, DOC, DOCX, PNG и JPEG. До пяти файлов по 10 МиБ каждый, до 30 МиБ на
              обращение.
            </p>
          </div>
          <ul v-if="files.length" class="mt-2 space-y-1">
            <li
              v-for="(file, index) in files"
              :key="`${file.name}-${file.lastModified}`"
              class="flex items-center gap-2 text-xs"
            >
              <span class="min-w-0 flex-1 truncate"
                >{{ file.name }} · {{ formatBytes(file.size) }}</span
              >
              <Button
                type="button"
                label="Удалить"
                severity="secondary"
                variant="text"
                size="small"
                :disabled="sending"
                @click="removeFile(index)"
              />
            </li>
          </ul>
        </div>
        <Button type="submit" label="Отправить обращение" size="small" :loading="sending" />
      </template>
    </form>
  </Dialog>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { identityControllerCsrf } from "@indiebar/api-client";
import { requestApi } from "~/utils/api-response";
import { compactMessagePt } from "~/utils/primevue-message";

const maxFiles = 5;
const maxFileBytes = 10 * 1024 * 1024;
const maxRequestBytes = 30 * 1024 * 1024;
const allowedExtensions = new Set(["xlsx", "xls", "pdf", "doc", "docx", "png", "jpg", "jpeg"]);
const reasons = [
  { label: "Не могу войти", value: "login" },
  { label: "Проблема с приглашением", value: "invitation" },
  { label: "Ошибка в приложении", value: "error" },
  { label: "Другой вопрос", value: "other" },
];
const apiFetch = useApiFetch();
const visible = ref(false);
const reason = ref<string | null>(null);
const contactEmail = ref("");
const claimedAccountEmail = ref("");
const message = ref("");
const files = ref<File[]>([]);
const fileInput = ref<HTMLInputElement | null>(null);
const sending = ref(false);
const accepted = ref(false);
const errorMessage = ref("");
const storageUnavailable = ref(false);

function open(): void {
  accepted.value = false;
  errorMessage.value = "";
  visible.value = true;
}

function selectFiles(event: Event): void {
  const input = event.target as HTMLInputElement;
  const incoming = Array.from(input.files ?? []);
  input.value = "";
  if (files.value.length + incoming.length > maxFiles) {
    errorMessage.value = "К обращению можно приложить не более пяти файлов.";
    return;
  }
  for (const file of incoming) {
    const extension = file.name.split(".").at(-1)?.toLowerCase() ?? "";
    if (!allowedExtensions.has(extension) || file.size > maxFileBytes) {
      errorMessage.value = "Проверьте формат и размер файлов: не более 10 МиБ каждый.";
      return;
    }
  }
  if (
    files.value.reduce((sum, file) => sum + file.size, 0) +
      incoming.reduce((sum, file) => sum + file.size, 0) >
    maxRequestBytes
  ) {
    errorMessage.value = "Суммарный размер вложений не должен превышать 30 МиБ.";
    return;
  }
  errorMessage.value = "";
  storageUnavailable.value = false;
  files.value = [...files.value, ...incoming];
}

function removeFile(index: number): void {
  files.value = files.value.filter((_, fileIndex) => fileIndex !== index);
}

async function submit(withoutFiles = false): Promise<void> {
  if (!reason.value || !message.value.trim() || sending.value) return;
  sending.value = true;
  errorMessage.value = "";
  try {
    const body = new FormData();
    body.set("reason", reason.value);
    body.set("contactEmail", contactEmail.value.trim());
    if (claimedAccountEmail.value.trim())
      body.set("claimedAccountEmail", claimedAccountEmail.value.trim());
    body.set("message", message.value.trim());
    if (!withoutFiles) files.value.forEach((file) => body.append("files", file));
    const csrf = await requestApi<{ token: string }>(
      identityControllerCsrf({ credentials: "include" }, apiFetch),
    );
    const response = await apiFetch("/api/v1/support/public-requests", {
      method: "POST",
      credentials: "include",
      headers: { "x-csrf-token": csrf.token },
      body,
    });
    if (response.status === 429) {
      throw new Error("Слишком много попыток отправки. Попробуйте позже.");
    }
    if (!response.ok) {
      const problem = (await response.json().catch(() => ({}))) as { code?: string };
      if (problem.code === "SUPPORT_ATTACHMENT_STORAGE_UNAVAILABLE") {
        storageUnavailable.value = true;
        errorMessage.value =
          "Не удалось загрузить вложения. Сообщение не отправлено. Повторите отправку без файлов.";
        return;
      }
      throw new Error("Не удалось отправить обращение. Проверьте данные и попробуйте ещё раз.");
    }
    accepted.value = true;
    storageUnavailable.value = false;
    reason.value = null;
    contactEmail.value = "";
    claimedAccountEmail.value = "";
    message.value = "";
    files.value = [];
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : "Не удалось отправить обращение.";
  } finally {
    sending.value = false;
  }
}

function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} МБ`
    : `${Math.max(1, Math.round(bytes / 1024))} КБ`;
}
</script>
