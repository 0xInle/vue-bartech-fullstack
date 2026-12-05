import {
  identityControllerCompletePasswordRecovery,
  identityControllerCsrf,
  identityControllerCancelAccountDeletion,
  identityControllerChangePassword,
  identityControllerLogin,
  identityControllerLogout,
  identityControllerLogoutAll,
  identityControllerRequestAccountDeletion,
  identityControllerRecoverPassword,
  identityControllerSession,
  identityControllerStartEmailChange,
  identityControllerUpdateProfileName,
  identityControllerVerifyEmailChange,
} from "@indiebar/api-client";
import type { CurrentUser } from "~/types/user-workspaces";
import { requestApi } from "~/utils/api-response";

export function useIdentityFlow() {
  const apiFetch = useApiFetch();
  const csrfToken = useState("identity-csrf-token", () => "");
  const currentUser = useState<CurrentUser | null>("identity-current-user", () => null);
  const sessionState = useState<"idle" | "loading" | "authenticated" | "unauthenticated" | "error">(
    "identity-session-state",
    () => "idle",
  );
  const sessionErrorMessage = useState("identity-session-error", () => "");
  const credentials = reactive({
    email: "",
    password: "",
    recoveryCode: "",
    newPassword: "",
  });

  function mutationOptions(): RequestInit {
    return { credentials: "include", headers: { "x-csrf-token": csrfToken.value } };
  }

  async function refreshCsrf(): Promise<void> {
    const result = await requestApi<{ token: string }>(
      identityControllerCsrf({ credentials: "include" }, apiFetch),
    );
    csrfToken.value = result.token;
  }

  async function loadSession(): Promise<void> {
    sessionState.value = "loading";
    sessionErrorMessage.value = "";
    try {
      const response = (await identityControllerSession({ credentials: "include" }, apiFetch)) as {
        status: number;
        data: unknown;
      };
      if (response.status === 401) {
        currentUser.value = null;
        sessionState.value = "unauthenticated";
        return;
      }
      if (response.status < 200 || response.status >= 300) {
        throw new Error("Не удалось проверить сессию. Обновите страницу и попробуйте ещё раз.");
      }
      currentUser.value = response.data as CurrentUser;
      sessionState.value = "authenticated";
    } catch (error) {
      currentUser.value = null;
      sessionState.value = "error";
      sessionErrorMessage.value =
        error instanceof Error
          ? error.message
          : "Не удалось проверить сессию. Обновите страницу и попробуйте ещё раз.";
    }
  }

  async function login(): Promise<void> {
    await requestApi(
      identityControllerLogin(
        { email: credentials.email, password: credentials.password },
        mutationOptions(),
        apiFetch,
      ),
    );
    await loadSession();
  }

  async function requestRecovery(email: string): Promise<void> {
    await requestApi(identityControllerRecoverPassword({ email }, mutationOptions(), apiFetch));
  }

  async function completeRecovery(email: string): Promise<void> {
    await requestApi(
      identityControllerCompletePasswordRecovery(
        {
          email,
          code: credentials.recoveryCode,
          password: credentials.newPassword,
        },
        mutationOptions(),
        apiFetch,
      ),
    );
    credentials.password = "";
    credentials.recoveryCode = "";
    currentUser.value = null;
    await loadSession();
  }

  async function updateFullName(fullName: string): Promise<void> {
    await requestApi(
      identityControllerUpdateProfileName({ fullName }, mutationOptions(), apiFetch),
    );
    await loadSession();
  }

  async function startEmailChange(newEmail: string, currentPassword: string): Promise<void> {
    await requestApi(
      identityControllerStartEmailChange(
        { newEmail, currentPassword },
        mutationOptions(),
        apiFetch,
      ),
    );
  }

  async function verifyEmailChange(code: string): Promise<void> {
    await requestApi(identityControllerVerifyEmailChange({ code }, mutationOptions(), apiFetch));
    await loadSession();
  }

  async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await requestApi(
      identityControllerChangePassword(
        { currentPassword, newPassword },
        mutationOptions(),
        apiFetch,
      ),
    );
  }

  async function requestAccountDeletion(currentPassword: string): Promise<void> {
    await requestApi(
      identityControllerRequestAccountDeletion({ currentPassword }, mutationOptions(), apiFetch),
    );
    await loadSession();
  }

  async function cancelAccountDeletion(currentPassword: string): Promise<void> {
    await requestApi(
      identityControllerCancelAccountDeletion({ currentPassword }, mutationOptions(), apiFetch),
    );
    await loadSession();
  }

  async function logout(): Promise<void> {
    await requestApi(identityControllerLogout(mutationOptions(), apiFetch));
    currentUser.value = null;
    await loadSession();
  }

  async function logoutAll(): Promise<void> {
    await requestApi(identityControllerLogoutAll(mutationOptions(), apiFetch));
    currentUser.value = null;
    await loadSession();
  }

  return {
    apiFetch,
    credentials,
    csrfToken,
    currentUser,
    sessionState,
    sessionErrorMessage,
    loadSession,
    login,
    logout,
    logoutAll,
    mutationOptions,
    refreshCsrf,
    requestRecovery,
    completeRecovery,
    updateFullName,
    startEmailChange,
    verifyEmailChange,
    changePassword,
    requestAccountDeletion,
    cancelAccountDeletion,
  };
}
