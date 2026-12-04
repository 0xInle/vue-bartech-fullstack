import type { VenueRole } from "../composables/useVenueTeam";

const venueRoleOrder: Record<VenueRole, number> = {
  BAR_MANAGER: 0,
  SENIOR_BARTENDER: 1,
  BARTENDER: 2,
  BARBACK: 3,
  TRAINEE: 4,
};

export function sortByVenueRole<T extends { role: string }>(rows: readonly T[]): T[] {
  return [...rows].sort(
    (left, right) =>
      (venueRoleOrder[left.role as VenueRole] ?? Number.MAX_SAFE_INTEGER) -
      (venueRoleOrder[right.role as VenueRole] ?? Number.MAX_SAFE_INTEGER),
  );
}
