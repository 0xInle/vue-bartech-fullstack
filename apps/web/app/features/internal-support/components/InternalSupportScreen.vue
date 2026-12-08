<template>
  <div v-if="loadingSession" class="mx-auto max-w-5xl pt-8">
    <LoadingIndicator screen />
  </div>
  <main v-else class="mx-auto max-w-6xl px-4 py-8 sm:px-6">
    <header class="mb-6 flex items-start justify-between gap-3">
      <div class="min-w-0">
        <span
          class="text-sm font-bold uppercase tracking-[0.2em]"
          style="color: var(--p-button-text-primary-color)"
          >IndieBar</span
        >
      </div>
      <InternalAccountMenu :auth="auth" />
    </header>

    <Message v-if="!canAccess" severity="error" :closable="false">
      {{
        auth.state.user ? "У вас нет доступа к очереди поддержки." : "Внутренняя сессия недоступна."
      }}
    </Message>
    <section
      v-else
      class="grid h-[calc(100dvh-7.5rem)] min-h-0 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]"
    >
      <section v-if="!isNarrowViewport || !showDetailsMobile" class="flex min-h-0 flex-col">
        <div class="mb-4 space-y-3">
          <header class="flex flex-wrap items-center justify-between gap-3">
            <h1 class="text-xl font-semibold tracking-tight">Обращения</h1>
            <SelectButton
              v-model="unreadOnly"
              :options="unreadOptions"
              option-label="label"
              option-value="value"
              size="small"
              aria-label="Фильтр по непрочитанным обращениям"
            />
          </header>

          <div class="space-y-3">
            <div class="pt-2">
              <FloatLabel variant="on" class="w-full min-w-0">
                <IconField>
                  <InputIcon class="pi pi-search" />
                  <InputText
                    id="support-search"
                    v-model="search"
                    size="small"
                    class="w-full"
                    aria-label="Поиск по номеру, имени или почте"
                  />
                </IconField>
                <label for="support-search" class="text-xs">Номер, имя или почта</label>
              </FloatLabel>
            </div>

            <div
              class="grid grid-cols-2 items-end gap-3 pt-2 sm:grid-cols-3 lg:grid-cols-[repeat(3,minmax(0,1fr))_auto]"
            >
              <FloatLabel variant="on" class="min-w-0">
                <Select
                  :model-value="status || null"
                  input-id="support-status-filter"
                  :options="statusOptions"
                  option-label="label"
                  option-value="value"
                  size="small"
                  class="w-full"
                  show-clear
                  aria-label="Фильтр по статусу"
                  fluid
                  @update:model-value="status = $event ?? ''"
                />
                <label for="support-status-filter" class="text-xs">Статус</label>
              </FloatLabel>
              <FloatLabel variant="on" class="min-w-0">
                <Select
                  :model-value="reasonFilter || null"
                  input-id="support-reason-filter"
                  :options="reasonOptions"
                  option-label="label"
                  option-value="value"
                  size="small"
                  class="w-full"
                  show-clear
                  aria-label="Фильтр по причине"
                  fluid
                  @update:model-value="reasonFilter = $event ?? ''"
                />
                <label for="support-reason-filter" class="text-xs">Причина</label>
              </FloatLabel>
              <FloatLabel variant="on" class="min-w-0">
                <Select
                  :model-value="sourceFilter || null"
                  input-id="support-source-filter"
                  :options="sourceOptions"
                  option-label="label"
                  option-value="value"
                  size="small"
                  class="w-full"
                  show-clear
                  aria-label="Фильтр по источнику"
                  fluid
                  @update:model-value="sourceFilter = $event ?? ''"
                />
                <label for="support-source-filter" class="text-xs">Источник</label>
              </FloatLabel>
            </div>
          </div>
        </div>

        <LoadingIndicator v-if="queue.queueQuery.isLoading.value" screen />
        <Message v-else-if="queue.queueQuery.isError.value" severity="error" :closable="false">
          {{ queueLoadErrorMessage }}
        </Message>
        <div
          v-else-if="!items.length"
          class="rounded-lg border border-dashed border-surface p-6 text-center"
          style="border-color: var(--p-content-border-color)"
        >
          <p class="text-xs text-color-secondary">Обращений пока нет.</p>
        </div>
        <div
          v-else
          class="relative min-h-0 flex-1"
          :aria-busy="queue.queueQuery.isPlaceholderData.value"
        >
          <DataTable
            :value="items"
            data-key="id"
            size="small"
            scrollable
            scroll-height="flex"
            row-hover
            class="internal-support-queue-table h-full min-h-0 text-sm"
            :pt="supportQueueTablePt"
            @row-click="selectRequest($event.data.id)"
            @row-keydown="onQueueRowKeydown"
          >
            <Column
              field="publicNumber"
              header="Номер обращения"
              :style="{ width: '1%', whiteSpace: 'nowrap' }"
              body-class="whitespace-nowrap"
            >
              <template #body="{ data }">
                <span class="grid grid-cols-[max-content_1.5rem] items-center gap-1">
                  <span class="whitespace-nowrap text-sm font-medium">{{ data.publicNumber }}</span>
                  <span class="flex w-6 justify-center">
                    <Badge
                      v-if="unreadCount(data.id)"
                      :value="unreadCount(data.id)"
                      :aria-label="`Непрочитанных сообщений: ${unreadCount(data.id)}`"
                      severity="success"
                      size="small"
                    />
                  </span>
                </span>
              </template>
            </Column>
            <Column
              header=""
              style="width: 30px; min-width: 30px; max-width: 30px"
              header-class="!p-0 internal-support-spacer-column"
              body-class="!p-0 internal-support-spacer-column"
            />
            <Column field="reason" header="Причина">
              <template #body="{ data }">
                <span class="line-clamp-2">{{ reasonLabel(data.reason) }}</span>
              </template>
            </Column>
            <Column
              header=""
              style="width: 30px; min-width: 30px; max-width: 30px"
              header-class="!p-0 internal-support-spacer-column"
              body-class="!p-0 internal-support-spacer-column"
            />
            <Column
              field="status"
              header="Статус"
              :style="{ width: '1%', whiteSpace: 'nowrap' }"
              body-class="whitespace-nowrap"
            >
              <template #body="{ data }">
                <Tag
                  :value="statusLabel(data.status)"
                  :severity="statusSeverity(data.status)"
                  :pt="compactTagPt"
                />
              </template>
            </Column>
          </DataTable>
          <div
            v-if="queue.queueQuery.isFetching.value && queue.queueQuery.isPlaceholderData.value"
            class="absolute inset-0 z-50 flex items-center justify-center bg-surface-0/60"
          >
            <LoadingIndicator class="w-auto" />
          </div>
        </div>
        <Paginator
          v-if="total > pageSize"
          :template="supportPaginatorTemplate"
          :current-page-report-template="paginatorCurrentPageReportTemplate"
          :first="(page - 1) * pageSize"
          :rows="pageSize"
          :total-records="total"
          :pt="paginatorPt"
          class="mt-3"
          @page="handlePageChange"
        />
      </section>

      <Card
        v-if="selected && (!isNarrowViewport || showDetailsMobile)"
        class="flex h-full min-h-0 flex-col border border-[var(--p-content-border-color)] shadow-none"
        style="border-color: var(--p-content-border-color)"
        :pt="{
          root: { style: { boxShadow: 'none' } },
          body: { class: 'flex min-h-0 flex-1 flex-col' },
          content: { class: 'flex min-h-0 flex-1 flex-col' },
        }"
      >
        <template #title>
          <div class="space-y-2">
            <Button
              v-if="isNarrowViewport"
              label="К обращениям"
              icon="pi pi-arrow-left"
              severity="secondary"
              variant="outlined"
              size="small"
              class="lg:hidden"
              @click="showDetailsMobile = false"
            />
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex min-w-0 flex-wrap items-center gap-2 pt-2">
                <Tag :value="selected.publicNumber" severity="secondary" :pt="detailTagPt" />
                <Tag :value="reasonLabel(selected.reason)" severity="secondary" :pt="detailTagPt" />
              </div>
              <div class="flex items-center gap-2 pt-2">
                <FloatLabel variant="on">
                  <Select
                    id="support-status"
                    :model-value="selectedStatus"
                    :options="editableStatusOptions"
                    option-label="label"
                    option-value="value"
                    size="small"
                    class="w-48"
                    @update:model-value="changeStatus"
                  />
                  <label for="support-status" class="text-xs">Статус</label>
                </FloatLabel>
              </div>
            </div>
          </div>
        </template>
        <template #content>
          <Message
            v-if="actionError"
            severity="error"
            size="small"
            :closable="false"
            :pt="compactMessagePt"
            class="mb-3 shrink-0"
          >
            {{ actionError }}
          </Message>
          <div
            ref="detailsContent"
            class="relative flex min-h-0 flex-1 flex-col"
            :class="chatOverlay ? 'overflow-hidden' : 'overflow-y-auto'"
          >
            <dl class="grid shrink-0 gap-4 text-sm sm:grid-cols-2">
              <div class="space-y-2">
                <h2 class="text-sm font-semibold">Сведения о клиенте</h2>
                <div class="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3 gap-y-2">
                  <dt class="text-color-secondary">Автор:</dt>
                  <dd class="break-words">
                    {{
                      selected.publicContact?.email ||
                      selected.author?.fullName ||
                      selected.author?.email ||
                      "Аккаунт обезличен"
                    }}
                  </dd>
                  <dt class="text-color-secondary">Должность:</dt>
                  <dd>{{ roleLabel(selected.author?.role) }}</dd>
                  <dt class="text-color-secondary">Создано:</dt>
                  <dd>{{ formatDate(selected.createdAt) }}</dd>
                  <dt class="text-color-secondary">Компания:</dt>
                  <dd class="flex min-w-0 items-center gap-1">
                    <span
                      v-if="selected.companyId"
                      role="button"
                      tabindex="0"
                      class="relative inline-block min-w-0 max-w-full cursor-pointer overflow-visible text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      :aria-label="`Скопировать ID компании${selected.companyName ? ` «${selected.companyName}»` : ''}`"
                      @mouseenter="clearCopiedTooltip"
                      @mouseleave="clearCopiedTooltip"
                      @blur="clearCopiedTooltip"
                      @click="copyId(selected.companyId, 'company')"
                      @keydown.enter.prevent="copyId(selected.companyId, 'company')"
                      @keydown.space.prevent="copyId(selected.companyId, 'company')"
                    >
                      <span
                        v-if="copiedTooltipTarget !== 'company'"
                        v-tooltip.top="{
                          value: selected.companyId,
                          class: 'app-tooltip internal-support-id-tooltip',
                        }"
                        class="block min-w-0 max-w-full truncate"
                      >
                        {{ selected.companyName ?? "Не указана" }}
                      </span>
                      <span v-else class="block min-w-0 max-w-full truncate">{{
                        selected.companyName ?? "Не указана"
                      }}</span>
                      <span
                        v-if="copiedTooltipTarget === 'company'"
                        class="internal-support-copy-tooltip-success absolute bottom-full left-1/2 z-50 mb-1 -translate-x-1/2 whitespace-nowrap rounded px-2 py-1 text-xs leading-4"
                        aria-hidden="true"
                      >
                        Скопировано
                      </span>
                    </span>
                    <span v-else>{{ selected.companyName ?? "Не указана" }}</span>
                  </dd>
                  <dt class="text-color-secondary">Заведение:</dt>
                  <dd class="flex min-w-0 items-center gap-1">
                    <span
                      v-if="selected.venueId"
                      role="button"
                      tabindex="0"
                      class="relative inline-block min-w-0 max-w-full cursor-pointer overflow-visible text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      :aria-label="`Скопировать ID заведения${selected.venueName ? ` «${selected.venueName}»` : ''}`"
                      @mouseenter="clearCopiedTooltip"
                      @mouseleave="clearCopiedTooltip"
                      @blur="clearCopiedTooltip"
                      @click="copyId(selected.venueId, 'venue')"
                      @keydown.enter.prevent="copyId(selected.venueId, 'venue')"
                      @keydown.space.prevent="copyId(selected.venueId, 'venue')"
                    >
                      <span
                        v-if="copiedTooltipTarget !== 'venue'"
                        v-tooltip.top="{
                          value: selected.venueId,
                          class: 'app-tooltip internal-support-id-tooltip',
                        }"
                        class="block min-w-0 max-w-full truncate"
                      >
                        {{ selected.venueName ?? "Не указано" }}
                      </span>
                      <span v-else class="block min-w-0 max-w-full truncate">{{
                        selected.venueName ?? "Не указано"
                      }}</span>
                      <span
                        v-if="copiedTooltipTarget === 'venue'"
                        class="internal-support-copy-tooltip-success absolute bottom-full left-1/2 z-50 mb-1 -translate-x-1/2 whitespace-nowrap rounded px-2 py-1 text-xs leading-4"
                        aria-hidden="true"
                      >
                        Скопировано
                      </span>
                    </span>
                    <span v-else>{{ selected.venueName ?? "Не указано" }}</span>
                  </dd>
                </div>
              </div>
              <div class="space-y-2 break-words">
                <h2 class="text-sm font-semibold">Сведения о браузере</h2>
                <dl v-if="Object.keys(selected.technicalContext ?? {}).length" class="space-y-2">
                  <div v-for="(value, key) in selected.technicalContext ?? {}" :key="key">
                    <dt class="text-color-secondary">{{ contextLabel(String(key)) }}:</dt>
                    <dd>{{ value }}</dd>
                  </div>
                </dl>
                <p v-else class="text-color-secondary">Нет данных браузера.</p>
              </div>
            </dl>

            <Message v-if="hasActiveGrant" severity="warn" :closable="false" class="mt-3">
              Сначала отзовите временный доступ, чтобы закрыть обращение.
            </Message>
            <Divider class="!my-5 shrink-0" />
            <section
              ref="chatPanel"
              aria-label="Чат с пользователем"
              class="flex min-h-0 flex-1 flex-col gap-3"
              :class="
                chatOverlay
                  ? 'internal-support-chat-overlay absolute inset-x-0 bottom-0 z-10 bg-[var(--p-content-background)]'
                  : 'relative'
              "
              :style="chatOverlay ? { top: `${chatExpanded ? 0 : chatOriginY}px` } : undefined"
              @transitionend.self="finishChatTransition"
            >
              <div class="flex shrink-0 items-center justify-between gap-2">
                <h2 class="text-base font-semibold">Чат с пользователем</h2>
                <Button
                  v-tooltip.top="{
                    value: chatExpanded ? 'Свернуть чат' : 'Развернуть чат',
                    class: 'app-tooltip',
                  }"
                  type="button"
                  :icon="chatExpanded ? 'pi pi-compress' : 'pi pi-expand'"
                  severity="secondary"
                  variant="text"
                  size="small"
                  :aria-label="chatExpanded ? 'Свернуть чат' : 'Развернуть чат'"
                  :aria-expanded="chatExpanded"
                  :disabled="chatTransitioning"
                  @click="toggleChatExpanded"
                />
              </div>
              <LoadingIndicator v-if="queue.messagesQuery.isLoading.value" />
              <div class="min-h-0 flex-1 space-y-2 overflow-y-auto" aria-live="polite">
                <div
                  v-for="item in queue.messagesQuery.data.value ?? []"
                  :key="item.id"
                  class="flex"
                  :class="item.authorType === 'customer' ? 'justify-end' : 'justify-start'"
                >
                  <article
                    class="max-w-[85%] rounded-lg px-3 py-2 text-sm leading-5"
                    :class="
                      item.authorType === 'customer'
                        ? 'internal-support-message-customer'
                        : 'internal-support-message-support'
                    "
                  >
                    <p class="text-xs font-semibold">
                      {{ item.authorName }}
                      <span class="font-normal text-color-secondary">
                        · {{ formatDate(item.createdAt) }}
                      </span>
                    </p>
                    <p class="mt-1 whitespace-pre-wrap text-sm">{{ item.body }}</p>
                    <ul v-if="item.attachments.length" class="mt-2 space-y-1">
                      <li
                        v-for="attachment in item.attachments"
                        :key="attachment.id"
                        class="flex items-center gap-2 text-xs text-color-secondary"
                      >
                        <span class="min-w-0 flex-1 truncate">
                          {{ attachment.originalName }} · {{ formatBytes(attachment.sizeBytes) }}
                        </span>
                        <Button
                          v-if="attachment.status === 'clean'"
                          label="Скачать"
                          severity="secondary"
                          size="small"
                          @click="queue.download(selected.id, attachment.id)"
                        />
                        <span v-else>
                          {{ attachment.status === "pending_scan" ? "Проверяется" : "Недоступен" }}
                        </span>
                      </li>
                    </ul>
                    <p
                      v-if="item.kind === 'access_request' && !item.accessGrant"
                      class="mt-2 text-xs text-color-secondary"
                    >
                      Запрос временного доступа к продукции (до 7 дней).
                    </p>
                    <div
                      v-if="item.accessGrant"
                      class="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-color-secondary"
                    >
                      <span v-if="item.accessGrant.active">
                        Доступ активен до {{ formatDate(item.accessGrant.expiresAt) }}.
                      </span>
                      <span v-else-if="item.accessGrant.revokedAt">
                        Доступ отозван {{ formatDate(item.accessGrant.revokedAt) }}.
                      </span>
                      <span v-else>
                        Срок доступа истёк {{ formatDate(item.accessGrant.expiresAt) }}.
                      </span>
                      <Button
                        v-if="item.accessGrant.active"
                        label="Отозвать доступ"
                        severity="danger"
                        size="small"
                        :loading="revokingGrantId === item.accessGrant.id"
                        :disabled="Boolean(revokingGrantId)"
                        @click="revokeAccess(selected.id, item.accessGrant.id)"
                      />
                    </div>
                  </article>
                </div>
              </div>
              <div v-if="selected.status !== 'closed'" class="shrink-0 space-y-3">
                <Textarea
                  v-model="replyText"
                  rows="3"
                  class="block w-full resize-none overflow-y-auto"
                  placeholder="Напишите сообщение"
                  :disabled="replySending"
                />
                <input
                  ref="replyFileInput"
                  type="file"
                  multiple
                  accept=".xlsx,.xls,.pdf,.doc,.docx,.png,.jpg,.jpeg"
                  class="sr-only"
                  tabindex="-1"
                  aria-hidden="true"
                  :disabled="replySending"
                  @change="selectReplyFiles"
                />
                <ul v-if="replyFiles.length" class="space-y-1">
                  <li
                    v-for="(file, index) in replyFiles"
                    :key="`${file.name}-${file.size}-${file.lastModified}`"
                    class="flex items-center gap-2 text-xs text-color-secondary"
                  >
                    <span class="min-w-0 flex-1 truncate"
                      >{{ file.name }} · {{ formatBytes(file.size) }}</span
                    >
                    <Button
                      label="Удалить"
                      severity="secondary"
                      variant="text"
                      size="small"
                      :disabled="replySending"
                      @click="replyFiles.splice(index, 1)"
                    />
                  </li>
                </ul>
                <Message
                  v-if="replyStorageUnavailable"
                  severity="error"
                  size="small"
                  :closable="false"
                  :pt="compactMessagePt"
                >
                  Не удалось загрузить вложения. Ответ не отправлен.
                </Message>
                <div class="flex flex-wrap justify-end gap-2">
                  <Button
                    label="Прикрепить файл"
                    severity="secondary"
                    variant="outlined"
                    size="small"
                    :disabled="
                      replySending ||
                      (selected.attachments?.length ?? 0) + replyFiles.length >= supportFileMaxCount
                    "
                    @click="replyFileInput?.click()"
                  />
                  <Button
                    v-if="accessStateLoaded && !hasActiveGrant"
                    label="Запросить временный доступ"
                    severity="secondary"
                    size="small"
                    :disabled="
                      selected.reason !== 'data_migration' ||
                      !replyText.trim() ||
                      replyFiles.length > 0
                    "
                    :loading="replySending"
                    @click="sendInternalReply(true)"
                  />
                  <Button
                    label="Отправить"
                    size="small"
                    :disabled="!replyText.trim()"
                    :loading="replySending"
                    @click="sendInternalReply(false)"
                  />
                  <Button
                    v-if="replyStorageUnavailable && replyFiles.length"
                    label="Отправить без файлов"
                    severity="secondary"
                    size="small"
                    :loading="replySending"
                    @click="sendInternalReply(false, true)"
                  />
                </div>
              </div>
            </section>
          </div>
        </template>
      </Card>
      <p
        v-else-if="!selected"
        class="h-full rounded-lg border border-[var(--p-content-border-color)] p-5 text-sm text-color-secondary"
        style="border-color: var(--p-content-border-color)"
      >
        Выберите обращение.
      </p>
    </section>
    <Dialog
      v-model:visible="closeConfirmationVisible"
      modal
      header="Закрыть обращение?"
      class="dialog-size-md"
      :draggable="false"
      :pt="{ pcCloseButton: { root: { class: '!rounded-md' } } }"
    >
      <div class="space-y-4 pt-2">
        <p class="text-sm text-color-secondary">
          Обращение станет доступно только для чтения. Продолжить?
        </p>
        <div class="flex justify-end gap-2">
          <Button
            type="button"
            label="Отмена"
            severity="secondary"
            variant="outlined"
            size="small"
            :disabled="saving"
            @click="closeConfirmationVisible = false"
          />
          <Button
            type="button"
            label="Закрыть обращение"
            severity="danger"
            size="small"
            :loading="saving"
            :disabled="saving"
            @click="confirmCloseRequest"
          />
        </div>
      </div>
    </Dialog>
  </main>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { DataTablePassThroughMethodOptions } from "primevue/datatable";
import type { SupportRequestQueueItemDto } from "@indiebar/api-client";
import InternalAccountMenu from "~/features/internal-auth/components/InternalAccountMenu.vue";
import { useInternalAuth } from "~/features/internal-auth/composables/useInternalAuth";
import { useInternalSupportQueue } from "../composables/useInternalSupportQueue";
import { ApiRequestError } from "~/utils/api-response";
import { compactMessagePt } from "~/utils/primevue-message";
import { paginatorCurrentPageReportTemplate } from "~/utils/paginator";

defineOptions({ name: "InternalSupportScreen" });

const auth = useInternalAuth();
const route = useRoute();
const router = useRouter();
const status = ref(queryValue(route.query.status));
const allStatuses = ref(queryValue(route.query.allStatuses) === "true");
const page = ref(Math.max(1, Number(queryValue(route.query.page)) || 1));
const search = ref(queryValue(route.query.search));
const sourceFilter = ref(queryValue(route.query.source));
const reasonFilter = ref(queryValue(route.query.reason));
const unreadOnly = ref(queryValue(route.query.unread) === "true");
const enabled = ref(false);
const loadingSession = ref(true);
const chatExpanded = ref(false);
const chatOverlay = ref(false);
const chatTransitioning = ref(false);
const chatOriginY = ref(0);
const detailsContent = ref<HTMLElement | null>(null);
const chatPanel = ref<HTMLElement | null>(null);
const copiedTooltipTarget = ref<"company" | "venue" | null>(null);
const selectedId = ref(queryValue(route.query.request));
const saving = ref(false);
const actionError = ref("");
const replyFiles = ref<File[]>([]);
const replyFileInput = ref<HTMLInputElement | null>(null);
const replyStorageUnavailable = ref(false);
const supportFileMaxCount = 5;
const supportFileMaxBytes = 10 * 1024 * 1024;
const supportRequestMaxBytes = 30 * 1024 * 1024;
const closeConfirmationVisible = ref(false);
const replyDrafts = ref<Record<string, string>>({});
const replyText = computed({
  get: () => replyDrafts.value[selectedId.value] ?? "",
  set: (value: string) => {
    if (selectedId.value) replyDrafts.value[selectedId.value] = value;
  },
});
const replySending = ref(false);
const revokingGrantId = ref("");
const isNarrowViewport = ref(false);
const showDetailsMobile = ref(false);
let viewportQuery: MediaQueryList | undefined;
const statusOptions = [
  { label: "Новое", value: "new" },
  { label: "В работе", value: "in_progress" },
  { label: "Ждём ответа пользователя", value: "waiting_on_customer" },
  { label: "Закрыто", value: "closed" },
];
const editableStatusOptions = [
  { label: "Новое", value: "new" },
  { label: "В работе", value: "in_progress" },
  { label: "Закрыто", value: "closed" },
];
const reasonOptions = [
  { label: "Не могу войти", value: "login" },
  { label: "Проблема с приглашением", value: "invitation" },
  { label: "Ошибка", value: "error" },
  { label: "Другой вопрос", value: "other" },
  { label: "Перенос данных", value: "data_migration" },
];
const sourceOptions = [
  { label: "Приложение", value: "app" },
  { label: "Лендинг", value: "public" },
];
const unreadOptions = [
  { label: "Все", value: false },
  { label: "Непрочитанные", value: true },
];
const queue = useInternalSupportQueue(
  enabled,
  status,
  allStatuses,
  page,
  search,
  sourceFilter,
  reasonFilter,
  unreadOnly,
);
const supportQueueTablePt = {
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
  bodyRow: ({ context, props }: DataTablePassThroughMethodOptions) => {
    const request = props.value?.[context.index] as SupportRequestQueueItemDto | undefined;
    return {
      class:
        request?.id === selectedId.value
          ? "cursor-pointer support-queue-row-selected"
          : "cursor-pointer",
      tabindex: 0,
      "aria-selected": request?.id === selectedId.value,
    };
  },
};
const compactTagPt = {
  root: { style: { fontSize: "0.75rem", padding: "0.125rem 0.375rem" } },
  label: { style: { fontWeight: "400" } },
};
const detailTagPt = {
  root: { style: { fontSize: "0.75rem", padding: "0.125rem 0.375rem" } },
  label: { style: { fontWeight: "600" } },
};
const canAccess = computed(() =>
  Boolean(auth.state.user?.permissions.includes("support_requests")),
);
const items = computed(() => queue.queueQuery.data.value?.items ?? []);
const total = computed(() => queue.queueQuery.data.value?.total ?? 0);
const pageSize = computed(() => queue.queueQuery.data.value?.pageSize ?? 10);
const supportPaginatorTemplate =
  "FirstPageLink PrevPageLink PageLinks CurrentPageReport NextPageLink LastPageLink";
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
const queueLoadErrorMessage = computed(() => {
  const error = queue.queueQuery.error.value;
  if (!(error instanceof ApiRequestError)) {
    return "Не удалось загрузить обращения. Проверьте соединение и внутреннюю сессию.";
  }
  if (error.status >= 500) {
    return error.requestId
      ? `Внутренняя ошибка сервера (HTTP ${error.status}). Код запроса: ${error.requestId}.`
      : `Внутренняя ошибка сервера (HTTP ${error.status}).`;
  }
  return `${error.message} (HTTP ${error.status}).`;
});
const selected = computed(
  () =>
    queue.selectedRequestQuery.data.value ??
    items.value.find((request) => request.id === selectedId.value),
);
const selectedStatus = computed(() => {
  const value = selected.value?.status;
  return value === "closed" ? "closed" : value === "new" ? "new" : "in_progress";
});
const hasActiveGrant = computed(
  () => queue.messagesQuery.data.value?.some((message) => message.accessGrant?.active) ?? false,
);
const accessStateLoaded = computed(
  () => !queue.messagesQuery.isLoading.value && Array.isArray(queue.messagesQuery.data.value),
);
function handlePageChange(event: { page: number }): void {
  page.value = event.page + 1;
}
onMounted(async () => {
  viewportQuery = window.matchMedia("(max-width: 63.999rem)");
  isNarrowViewport.value = viewportQuery.matches;
  viewportQuery.addEventListener("change", handleViewportChange);
  await auth.loadSession();
  loadingSession.value = false;
  if (!auth.state.user) {
    await navigateTo("/internal");
    return;
  }
  enabled.value = canAccess.value;
  queue.selectedRequestId.value = selectedId.value;
  if (selectedId.value && isNarrowViewport.value) showDetailsMobile.value = true;
});

onBeforeUnmount(() => viewportQuery?.removeEventListener("change", handleViewportChange));

async function changeStatus(nextStatus: "new" | "in_progress" | "closed") {
  const request = selected.value;
  if (!request || request.status === nextStatus || saving.value) {
    return;
  }
  if (nextStatus === "closed" && (!accessStateLoaded.value || hasActiveGrant.value)) {
    actionError.value = hasActiveGrant.value
      ? "Сначала отзовите временный доступ или дождитесь его истечения."
      : "Дождитесь проверки временного доступа и попробуйте снова.";
    return;
  }
  if (nextStatus === "closed") {
    closeConfirmationVisible.value = true;
    return;
  }
  await saveStatus(request.id, nextStatus);
}

async function confirmCloseRequest() {
  const request = selected.value;
  if (!request || request.status === "closed" || saving.value) return;
  closeConfirmationVisible.value = false;
  await saveStatus(request.id, "closed");
}

async function saveStatus(requestId: string, nextStatus: "new" | "in_progress" | "closed") {
  saving.value = true;
  actionError.value = "";
  try {
    await queue.update(requestId, { status: nextStatus });
    await queue.selectedRequestQuery.refetch();
  } catch (error) {
    actionError.value = error instanceof Error ? error.message : "Не удалось сохранить статус";
    await queue.selectedRequestQuery.refetch();
    await queue.queueQuery.refetch();
  } finally {
    saving.value = false;
  }
}

function selectRequest(id: string) {
  if (replySending.value || revokingGrantId.value || saving.value) return;
  selectedId.value = id;
  queue.selectedRequestId.value = id;
  showDetailsMobile.value = true;
  actionError.value = "";
  updateUrl();
}

function onQueueRowKeydown(event: {
  originalEvent: KeyboardEvent;
  data: SupportRequestQueueItemDto;
}): void {
  if (event.originalEvent.code !== "Enter" && event.originalEvent.code !== "Space") return;
  event.originalEvent.preventDefault();
  selectRequest(event.data.id);
}

function handleViewportChange(event: MediaQueryListEvent): void {
  isNarrowViewport.value = event.matches;
  if (!event.matches) showDetailsMobile.value = false;
}

async function toggleChatExpanded(): Promise<void> {
  if (chatTransitioning.value) return;
  if (chatExpanded.value) {
    if (chatOriginY.value === 0) {
      chatExpanded.value = false;
      chatOverlay.value = false;
      return;
    }
    chatTransitioning.value = true;
    chatExpanded.value = false;
    return;
  }

  const contentRect = detailsContent.value?.getBoundingClientRect();
  const chatRect = chatPanel.value?.getBoundingClientRect();
  if (!contentRect || !chatRect) return;

  chatOriginY.value = Math.max(
    0,
    chatRect.top - contentRect.top + (detailsContent.value?.scrollTop ?? 0),
  );
  chatOverlay.value = true;
  chatTransitioning.value = true;
  await nextTick();
  void chatPanel.value?.offsetHeight;
  requestAnimationFrame(() => {
    chatExpanded.value = true;
    if (chatOriginY.value === 0) chatTransitioning.value = false;
  });
}

function finishChatTransition(event: TransitionEvent): void {
  if (event.propertyName !== "top" || !chatTransitioning.value) return;
  if (!chatExpanded.value) chatOverlay.value = false;
  chatTransitioning.value = false;
}

watch([status, allStatuses, page, search, sourceFilter, reasonFilter, unreadOnly], updateUrl);

function updateUrl(): void {
  void router.replace({
    query: {
      ...route.query,
      status: status.value || undefined,
      allStatuses: allStatuses.value ? "true" : undefined,
      page: page.value > 1 ? String(page.value) : undefined,
      search: search.value.trim() || undefined,
      source: sourceFilter.value || undefined,
      reason: reasonFilter.value || undefined,
      unread: unreadOnly.value ? "true" : undefined,
      request: selectedId.value || undefined,
    },
  });
}

watch(
  () => queue.messagesQuery.data.value,
  (messages) => {
    if (messages?.length && selectedId.value) void queue.markRead(selectedId.value);
  },
);

function unreadCount(requestId: string) {
  return (
    queue.unreadQuery.data.value?.requests.find((item) => item.requestId === requestId)
      ?.unreadCount ?? 0
  );
}

async function sendInternalReply(requestAccess: boolean, withoutFiles = false) {
  if (!selected.value) return;
  replySending.value = true;
  actionError.value = "";
  replyStorageUnavailable.value = false;
  try {
    await queue.sendMessage(
      selected.value.id,
      replyText.value,
      requestAccess,
      withoutFiles ? [] : replyFiles.value,
    );
    replyText.value = "";
    replyFiles.value = [];
  } catch (error) {
    replyStorageUnavailable.value = isAttachmentStorageUnavailable(error);
    actionError.value = error instanceof Error ? error.message : "Не удалось отправить ответ";
  } finally {
    replySending.value = false;
  }
}

function selectReplyFiles(event: Event) {
  const input = event.target as HTMLInputElement;
  const incoming = Array.from(input.files ?? []);
  input.value = "";
  replyStorageUnavailable.value = false;
  const existing = selected.value?.attachments ?? [];
  for (const file of incoming) {
    if (file.size > supportFileMaxBytes) {
      actionError.value = `Файл «${file.name}» превышает 10 МиБ.`;
      continue;
    }
    if (existing.length + replyFiles.value.length >= supportFileMaxCount) {
      actionError.value = "К обращению можно приложить не более пяти файлов.";
      break;
    }
    const totalBytes =
      existing.reduce((sum, item) => sum + Number(item.sizeBytes), 0) +
      replyFiles.value.reduce((sum, item) => sum + item.size, 0) +
      file.size;
    if (totalBytes > supportRequestMaxBytes) {
      actionError.value = "Суммарный размер вложений обращения не должен превышать 30 МиБ.";
      continue;
    }
    if (!replyFiles.value.some((item) => item.name === file.name && item.size === file.size)) {
      replyFiles.value.push(file);
    }
  }
}

function isAttachmentStorageUnavailable(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "SUPPORT_ATTACHMENT_STORAGE_UNAVAILABLE"
  );
}

async function revokeAccess(requestId: string, grantId: string) {
  if (!window.confirm("Отозвать доступ? Активная служебная сессия завершится.")) return;
  revokingGrantId.value = grantId;
  actionError.value = "";
  try {
    await queue.revokeAccess(requestId, grantId);
  } catch (error) {
    actionError.value = error instanceof Error ? error.message : "Не удалось отозвать доступ";
  } finally {
    revokingGrantId.value = "";
  }
}

async function copyId(id: string, subject: "company" | "venue"): Promise<void> {
  try {
    await navigator.clipboard.writeText(id);
    copiedTooltipTarget.value = subject as "company" | "venue";
  } catch {
    copiedTooltipTarget.value = null;
  }
}

function clearCopiedTooltip(): void {
  copiedTooltipTarget.value = null;
}

function reasonLabel(value: string) {
  return (
    {
      data_migration: "Перенос данных",
      login: "Не могу войти",
      invitation: "Проблема с приглашением",
      error: "Ошибка в приложении",
      other: "Другой вопрос",
    }[value] ?? value
  );
}

function queryValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function statusLabel(value: string) {
  return (
    {
      new: "Новое",
      in_progress: "В работе",
      waiting_on_customer: "Ждём ответа",
      closed: "Закрыто",
    }[value] ?? value
  );
}

function roleLabel(value?: string | null): string {
  return (
    {
      CHEF_BARTENDER: "Шеф-бармен",
      BARTENDER: "Бармен",
      SENIOR_BARTENDER: "Старший бармен",
      BARBACK: "Барбек",
      TRAINEE: "Стажёр",
      BAR_MANAGER: "Бар-менеджер",
    }[value ?? ""] ?? "Не указана"
  );
}

function statusSeverity(value: string) {
  return value === "closed" ? "secondary" : value === "in_progress" ? "info" : "warn";
}

function formatBytes(value: number): string {
  const formatter = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });
  return value < 1024 * 1024
    ? `${Math.ceil(value / 1024)} КБ`
    : `${formatter.format(value / 1024 / 1024)} МБ`;
}

function contextLabel(value: string) {
  return { browser: "Браузер", errorId: "Идентификатор ошибки" }[value] ?? value;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(value),
  );
}

useSeoMeta({ title: "Техподдержка — IndieBar", robots: "noindex, nofollow" });
</script>

<style scoped>
.internal-support-chat-overlay {
  transition: top 200ms ease-in-out;
}

:global(.internal-support-id-tooltip .p-tooltip-text) {
  width: max-content;
  max-width: none !important;
  white-space: nowrap !important;
  overflow-wrap: normal;
  word-break: normal;
}

:deep(.internal-support-queue-table .internal-support-spacer-column) {
  width: 30px;
  min-width: 30px;
  max-width: 30px;
}

:deep(.internal-support-queue-table .p-datatable-table) {
  width: max-content;
  min-width: 100%;
}

.internal-support-copy-tooltip-success {
  background-color: var(--p-primary-color);
  color: var(--p-primary-contrast-color);
  border-radius: var(--p-content-border-radius);
  padding: 0.25rem 0.5rem;
  font-size: 0.75rem;
  line-height: 1rem;
}

.internal-support-message-customer {
  background-color: color-mix(in srgb, var(--p-primary-100) 70%, var(--p-content-background));
}

.internal-support-message-support {
  background-color: var(--p-content-border-color);
}

:deep(.internal-support-queue-table .support-queue-row-selected > td) {
  background-color: color-mix(in srgb, var(--p-primary-100) 70%, var(--p-content-background));
}

:deep(.internal-support-queue-table .p-datatable-tbody > tr:last-child > td) {
  border-bottom: 0;
}

:deep(.internal-support-queue-table .p-datatable-thead > tr:first-child > th:first-child) {
  border-top-left-radius: var(--p-border-radius-md);
}

:deep(.internal-support-queue-table .p-datatable-thead > tr:first-child > th:last-child) {
  border-top-right-radius: var(--p-border-radius-md);
}
</style>
