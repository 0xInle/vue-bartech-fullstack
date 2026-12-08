import {
  identityControllerCsrf,
  internalAuthControllerLogin,
  internalAuthControllerLogout,
  internalAuthControllerLogoutAll,
  internalAuthControllerSession,
} from "@indiebar/api-client";
import { requestApi } from "~/utils/api-response";

export type InternalSessionUser = { id: string; email: string; permissions: string[] };

function unwrap<T>(response: { status: number; data: T }): T {
  if (response.status < 200 || response.status >= 300) {
    const data = response.data as { detail?: string; message?: string } | undefined;
    throw new Error(data?.detail ?? data?.message ?? "Не удалось выполнить запрос");
  }
  return response.data;
}

export function useInternalAuth() {
  const apiFetch = useApiFetch();
  const csrfToken = ref("");
  const state = reactive({
    email: "",
    password: "",
    currentPassword: "",
    newEmail: "",
    newPassword: "",
    confirmPassword: "",
    user: null as InternalSessionUser | null,
    busy: false,
    error: "",
  });

  function mutationOptions(): RequestInit {
    return { credentials: "include", headers: { "x-csrf-token": csrfToken.value } };
  }

  async function refreshCsrf(): Promise<void> {
    const result = unwrap(await identityControllerCsrf({ credentials: "include" }, apiFetch));
    csrfToken.value = result.token;
  }

  async function perform(operation: () => Promise<void>): Promise<void> {
    state.busy = true;
    state.error = "";
    try {
      if (!csrfToken.value) await refreshCsrf();
      await operation();
    } catch (error) {
      state.error = error instanceof Error ? error.message : "Не удалось выполнить запрос";
    } finally {
      state.busy = false;
    }
  }

  async function login(): Promise<void> {
    await perform(async () => {
      unwrap(
        await internalAuthControllerLogin(
          { email: state.email, password: state.password },
          mutationOptions(),
          apiFetch,
        ),
      );
      state.password = "";
      await loadSession();
      if (!state.user) throw new Error("Не удалось получить внутреннюю сессию");
    });
  }

  async function loadSession(): Promise<void> {
    try {
      const result = unwrap(
        await internalAuthControllerSession({ credentials: "include" }, apiFetch),
      );
      state.user = result.user;
    } catch {
      state.user = null;
    }
  }

  async function changeCredentials(): Promise<void> {
    await perform(async () => {
      const response = await apiFetch("/api/v1/internal-auth/credentials", {
        method: "PATCH",
        ...mutationOptions(),
        headers: {
          ...mutationOptions().headers,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          currentPassword: state.currentPassword,
          ...(state.newEmail.trim() ? { newEmail: state.newEmail.trim() } : {}),
          ...(state.newPassword
            ? { newPassword: state.newPassword, confirmPassword: state.confirmPassword }
            : {}),
        }),
      });
      const result = await requestApi<{ accepted: true; email: string }>(
        Promise.resolve({ status: response.status, data: await response.json() }),
      );
      if (state.user) state.user.email = result.email;
      state.currentPassword = "";
      state.newEmail = "";
      state.newPassword = "";
      state.confirmPassword = "";
    });
  }

  async function logout(all = false): Promise<void> {
    await perform(async () => {
      const options = mutationOptions();
      if (all) unwrap(await internalAuthControllerLogoutAll(options, apiFetch));
      else unwrap(await internalAuthControllerLogout(options, apiFetch));
      state.user = null;
      state.password = "";
    });
  }

  return { state, login, changeCredentials, loadSession, logout };
}
