export type Workspace = {
  company: { id: string; name: string; slug: string; slugAliases: string[] };
  venue: { id: string; name: string; slug: string; slugAliases: string[] };
  role: "bartender" | "senior_bartender" | "bar_manager" | "chef_bartender";
  roleLabel: string;
  scope: "company" | "venue";
  permissions: string[];
};

export type CompanySummary = { id: string; name: string; slug: string; slugAliases: string[] };

export type CurrentUser = {
  id: string;
  email: string;
  fullName: string;
  accountStatus?: "ACTIVE" | "PENDING_DELETION" | "DELETED";
  deletionScheduledAt?: string | null;
  workplaces: Workspace[];
  companies: CompanySummary[];
};
