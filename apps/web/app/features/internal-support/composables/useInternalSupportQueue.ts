import { computed, ref, type Ref } from "vue";
import { useQuery, useQueryClient } from "@tanstack/vue-query";
import {
  identityControllerCsrf,
  internalSupportControllerDownload,
  internalSupportControllerList,
  internalSupportControllerUpdate,
} from "@indiebar/api-client";
import type {
  InternalSupportControllerListParams,
  SupportRequestQueueItemDto,
  SupportRequestQueuePageDto,
  UpdateSupportRequestDto,
} from "@indiebar/api-client";
import { requestApi } from "~/utils/api-response";
import {
  readResponse,
  type SupportConversationMessage,
} from "~/features/support/composables/useSupportConversation";

export function useInternalSupportQueue(
  enabled: Ref<boolean>,
  status: Ref<string>,
  allStatuses: Ref<boolean>,
  page: Ref<number>,
  search: Ref<string>,
  source: Ref<string>,
  reason: Ref<string>,
  unread: Ref<boolean>,
) {
  const apiFetch = useApiFetch();
  const queryClient = useQueryClient();
  const params = computed<InternalSupportControllerListParams>(() => ({
    status: status.value
      ? (status.value as InternalSupportControllerListParams["status"])
      : undefined,
    allStatuses: allStatuses.value ? "true" : undefined,
    page: page.value,
    search: search.value.trim() || undefined,
    source: source.value
      ? (source.value as InternalSupportControllerListParams["source"])
      : undefined,
    reason: reason.value
      ? (reason.value as InternalSupportControllerListParams["reason"])
      : undefined,
    unread: unread.value ? "true" : undefined,
  }));
  const queueQuery = useQuery<SupportRequestQueuePageDto>({
    queryKey: computed(() => ["internal-support", params.value]),
    enabled,
    retry: false,
    placeholderData: (previousPage) => previousPage,
    refetchInterval: (query) =>
      query.state.data?.items.some((request) =>
        request.attachments.some((attachment) => attachment.status === "pending_scan"),
      )
        ? 3_000
        : false,
    queryFn: async ({ signal }) =>
      requestApi(
        internalSupportControllerList(params.value, { credentials: "include", signal }, apiFetch),
      ),
  });
  const unreadQuery = useQuery<{
    totalCount: number;
    requests: Array<{ requestId: string; unreadCount: number }>;
  }>({
    queryKey: ["internal-support-unread-count"],
    enabled,
    retry: false,
    refetchInterval: 60_000,
    queryFn: async ({ signal }) =>
      readResponse(
        await apiFetch("/api/v1/internal/support/requests/unread-count", {
          credentials: "include",
          signal,
        }),
      ),
  });

  async function update(requestId: string, input: UpdateSupportRequestDto) {
    const csrf = await requestApi<{ token: string }>(
      identityControllerCsrf({ credentials: "include" }, apiFetch),
    );
    await requestApi(
      internalSupportControllerUpdate(
        requestId,
        input,
        { credentials: "include", headers: { "x-csrf-token": csrf.token } },
        apiFetch,
      ),
    );
    await queryClient.invalidateQueries({ queryKey: ["internal-support"] });
  }

  async function download(requestId: string, attachmentId: string) {
    const result = await requestApi<{ url: string }>(
      internalSupportControllerDownload(
        requestId,
        attachmentId,
        { credentials: "include" },
        apiFetch,
      ),
    );
    window.location.assign(result.url);
  }

  const selectedRequestId = ref("");
  const selectedRequestQuery = useQuery<SupportRequestQueueItemDto>({
    queryKey: computed(() => ["internal-support-request", selectedRequestId.value]),
    enabled: computed(() => enabled.value && Boolean(selectedRequestId.value)),
    retry: false,
    queryFn: async ({ signal }) =>
      readResponse<SupportRequestQueueItemDto>(
        await apiFetch(`/api/v1/internal/support/requests/${selectedRequestId.value}`, {
          credentials: "include",
          signal,
        }),
      ),
  });
  const messagesQuery = useQuery<SupportConversationMessage[]>({
    queryKey: computed(() => ["internal-support-messages", selectedRequestId.value]),
    enabled: computed(() => enabled.value && Boolean(selectedRequestId.value)),
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.some((message) => message.accessGrant?.active) ? 60_000 : false,
    queryFn: async ({ signal }) =>
      readResponse(
        await apiFetch(`/api/v1/internal/support/requests/${selectedRequestId.value}/messages`, {
          credentials: "include",
          signal,
        }),
      ),
  });

  async function csrfHeaders() {
    const csrf = await requestApi<{ token: string }>(
      identityControllerCsrf({ credentials: "include" }, apiFetch),
    );
    return { "content-type": "application/json", "x-csrf-token": csrf.token };
  }

  async function sendMessage(
    requestId: string,
    message: string,
    requestAccess = false,
    files: File[] = [],
  ) {
    const body = files.length ? new FormData() : JSON.stringify({ message, requestAccess });
    if (files.length && body instanceof FormData) {
      body.set("message", message);
      files.forEach((file) => body.append("files", file));
    }
    const response = await apiFetch(`/api/v1/internal/support/requests/${requestId}/messages`, {
      method: "POST",
      credentials: "include",
      headers: files.length
        ? { "x-csrf-token": (await csrfHeaders())["x-csrf-token"]! }
        : await csrfHeaders(),
      body,
    });
    await requestApi(Promise.resolve({ status: response.status, data: await response.json() }));
    await queryClient.invalidateQueries({ queryKey: ["internal-support-unread-count"] });
    await queryClient.invalidateQueries({ queryKey: ["internal-support-messages"] });
    await queryClient.invalidateQueries({ queryKey: ["internal-support"] });
  }

  async function revokeAccess(requestId: string, grantId: string) {
    const response = await apiFetch(
      `/api/v1/internal/support/requests/${requestId}/access-grants/${grantId}/revoke`,
      {
        method: "POST",
        credentials: "include",
        headers: await csrfHeaders(),
      },
    );
    await requestApi(Promise.resolve({ status: response.status, data: await response.json() }));
    await queryClient.invalidateQueries({ queryKey: ["internal-support-messages", requestId] });
  }

  async function markRead(requestId: string) {
    const last = messagesQuery.data.value?.at(-1);
    if (!last) return;
    const response = await apiFetch(
      `/api/v1/internal/support/requests/${requestId}/messages/read`,
      {
        method: "POST",
        credentials: "include",
        headers: await csrfHeaders(),
        body: JSON.stringify({ throughMessageId: last.id }),
      },
    );
    await requestApi(Promise.resolve({ status: response.status, data: await response.json() }));
    await queryClient.invalidateQueries({ queryKey: ["internal-support-unread-count"] });
  }

  return {
    queueQuery,
    unreadQuery,
    update,
    download,
    messagesQuery,
    selectedRequestQuery,
    sendMessage,
    revokeAccess,
    markRead,
    selectedRequestId,
  };
}
