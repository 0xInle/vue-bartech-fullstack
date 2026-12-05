import type { CompanySummary, Workspace } from "~/types/user-workspaces";

export function companyRoute(company: CompanySummary): string {
  return `/app/companies/${encodeURIComponent(company.slug)}`;
}

export function venueRoute(workspace: Workspace, suffix = ""): string {
  const path = `${companyRoute(workspace.company)}/venues/${encodeURIComponent(workspace.venue.slug)}`;
  return suffix ? `${path}/${suffix.replace(/^\/+|\/+$/gu, "")}` : path;
}

export function venueRouteFromParams(
  companyParam: string,
  venueParam: string,
  suffix = "",
): string {
  const path = `/app/companies/${encodeURIComponent(companyParam)}/venues/${encodeURIComponent(venueParam)}`;
  return suffix ? `${path}/${suffix.replace(/^\/+|\/+$/gu, "")}` : path;
}

export function findWorkspaceByRoute(
  companyParam: string,
  venueParam: string,
  workplaces: Workspace[],
): Workspace | null {
  return (
    workplaces.find(
      ({ company, venue }) =>
        [company.id, company.slug, ...company.slugAliases].includes(companyParam) &&
        [venue.id, venue.slug, ...venue.slugAliases].includes(venueParam),
    ) ?? null
  );
}

export function findCompanyByRoute(
  companyParam: string,
  companies: CompanySummary[],
  workplaces: Workspace[],
): CompanySummary | null {
  return (
    companies.find(({ id, slug, slugAliases }) =>
      [id, slug, ...slugAliases].includes(companyParam),
    ) ??
    workplaces.find(({ company }) =>
      [company.id, company.slug, ...company.slugAliases].includes(companyParam),
    )?.company ??
    null
  );
}
