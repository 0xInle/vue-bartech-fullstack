import { organizationsControllerCreateVenue } from "@indiebar/api-client";
import { useIdentityFlow } from "~/features/identity/composables/useIdentityFlow";
import type { Workspace } from "~/types/user-workspaces";
import { requestApi } from "~/utils/api-response";

export function useVenueManagement(companyId: string) {
  const identity = useIdentityFlow();
  const managedWorkspaces = computed(() =>
    (identity.currentUser.value?.workplaces ?? []).filter(
      (workspace: Workspace) =>
        workspace.company.id === companyId &&
        ["manage_venue", "manage_venues"].some((permission) =>
          workspace.permissions.includes(permission),
        ),
    ),
  );
  const canCreateVenue = computed(
    () =>
      (identity.currentUser.value?.workplaces ?? []).some(
        (workspace: Workspace) =>
          workspace.company.id === companyId && workspace.permissions.includes("create_venues"),
      ) ||
      (identity.currentUser.value?.companies ?? []).some((company) => company.id === companyId),
  );
  const isChefBartender = computed(
    () =>
      (identity.currentUser.value?.workplaces ?? []).some(
        (workspace: Workspace) =>
          workspace.company.id === companyId &&
          workspace.permissions.includes("create_venues") &&
          workspace.role === "chef_bartender",
      ) ||
      (identity.currentUser.value?.companies ?? []).some((company) => company.id === companyId),
  );
  const canInviteManager = computed(() =>
    (identity.currentUser.value?.workplaces ?? []).some(
      (workspace: Workspace) =>
        workspace.company.id === companyId && workspace.permissions.includes("invite_bar_manager"),
    ),
  );

  async function createVenue(
    venueName: string,
    initialRole?: "BAR_MANAGER" | "SENIOR_BARTENDER" | "BARTENDER",
  ) {
    if (!identity.csrfToken.value) await identity.refreshCsrf();
    return requestApi(
      organizationsControllerCreateVenue(
        companyId,
        { venueName, ...(initialRole ? { initialRole } : {}) },
        identity.mutationOptions(),
        identity.apiFetch,
      ),
    );
  }

  return { canCreateVenue, canInviteManager, createVenue, isChefBartender, managedWorkspaces };
}
