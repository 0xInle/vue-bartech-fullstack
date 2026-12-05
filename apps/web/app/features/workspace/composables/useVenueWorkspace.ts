import { useQuery } from "@tanstack/vue-query";
import {
  organizationsControllerGetWorkspace,
  organizationsControllerResolveWorkspace,
} from "@indiebar/api-client";
import { useIdentityFlow } from "~/features/identity/composables/useIdentityFlow";
import type { CurrentUser, Workspace } from "~/types/user-workspaces";
import { requestApi } from "~/utils/api-response";
import { findWorkspaceByRoute, venueRoute } from "~/utils/workspace-route";

export function useVenueWorkspace() {
  const route = useRoute();
  const identity = useIdentityFlow();
  const routeCompany = computed(() => String(route.params.companyId ?? ""));
  const routeVenue = computed(() => String(route.params.venueId ?? ""));
  const currentUser = computed(() => identity.currentUser.value as CurrentUser | null);
  const workplaces = computed(() => currentUser.value?.workplaces ?? []);
  const routeWorkspace = computed(() =>
    findWorkspaceByRoute(routeCompany.value, routeVenue.value, workplaces.value),
  );
  const companyId = computed(() => routeWorkspace.value?.company.id ?? "");
  const venueId = computed(() => routeWorkspace.value?.venue.id ?? "");
  const workspaceQuery = useQuery({
    queryKey: computed(() => ["workspace", companyId.value, venueId.value]),
    enabled: computed(
      () => identity.sessionState.value === "authenticated" && Boolean(routeWorkspace.value),
    ),
    retry: false,
    queryFn: async ({ signal }) => {
      const requestOptions = { credentials: "include" as const, signal };
      const response =
        routeCompany.value === routeWorkspace.value?.company.id &&
        routeVenue.value === routeWorkspace.value?.venue.id
          ? await organizationsControllerGetWorkspace(
              companyId.value,
              venueId.value,
              requestOptions,
              identity.apiFetch,
            )
          : await organizationsControllerResolveWorkspace(
              routeCompany.value,
              routeVenue.value,
              requestOptions,
              identity.apiFetch,
            );
      if (response.status === 404) {
        throw new Error("У вас нет доступа или рабочее пространство больше не существует.");
      }
      return requestApi<Workspace>(Promise.resolve(response));
    },
  });

  watch([routeWorkspace, workspaceQuery.data], async ([candidate, loaded]) => {
    if (
      !candidate ||
      !loaded ||
      candidate.company.id !== loaded.company.id ||
      candidate.venue.id !== loaded.venue.id
    ) {
      return;
    }
    const canonicalPath = venueRoute(candidate);
    const currentBase = `/app/companies/${routeCompany.value}/venues/${routeVenue.value}`;
    if (route.path !== currentBase && !route.path.startsWith(`${currentBase}/`)) return;
    const suffix = route.path.slice(currentBase.length).replace(/^\/+/, "");
    const target = suffix ? `${canonicalPath}/${suffix}` : canonicalPath;
    if (target !== route.path) {
      await navigateTo({ path: target, query: route.query, hash: route.hash }, { replace: true });
    }
  });

  onMounted(async () => {
    if (identity.sessionState.value === "authenticated") return;

    await Promise.allSettled([identity.refreshCsrf()]);
    await identity.loadSession();
    if (identity.sessionState.value === "unauthenticated") await navigateTo("/");
  });

  const workspace = computed(() => workspaceQuery.data.value ?? null);
  const errorMessage = computed(() => {
    if (identity.sessionState.value === "error") return identity.sessionErrorMessage.value;
    if (identity.sessionState.value === "authenticated" && !routeWorkspace.value) {
      return "У вас нет доступа или рабочее пространство больше не существует.";
    }
    return workspaceQuery.error.value instanceof Error ? workspaceQuery.error.value.message : "";
  });
  const loading = computed(
    () =>
      identity.sessionState.value === "idle" ||
      identity.sessionState.value === "loading" ||
      (identity.sessionState.value === "authenticated" &&
        Boolean(routeWorkspace.value) &&
        workspaceQuery.isLoading.value),
  );

  async function switchWorkspace(selected: Workspace): Promise<void> {
    await navigateTo(venueRoute(selected));
  }

  return {
    currentUser,
    errorMessage,
    identity,
    loading,
    switchWorkspace,
    workspace,
    workplaces,
  };
}
