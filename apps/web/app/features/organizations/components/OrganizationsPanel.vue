<template>
  <section>
    <ul v-if="groups.length" class="space-y-4">
      <li v-for="group in groups" :key="group.company.id">
        <OrganizationCompanyGroup
          :ref="(instance) => setGroupRef(group.company.id, instance)"
          :company="group.company"
          :workplaces="group.workplaces"
          :show-create-button="!createActionInFooter"
        />
      </li>
    </ul>
    <p v-else class="brand-description mt-4 text-sm">
      В аккаунте пока нет доступных заведений или компаний.
    </p>
  </section>
</template>

<script setup lang="ts">
import type { CompanySummary, Workspace } from "~/types/user-workspaces";
import OrganizationCompanyGroup from "./OrganizationCompanyGroup.vue";

const props = defineProps<{
  workplaces: Workspace[];
  companies: CompanySummary[];
  createActionInFooter?: boolean;
}>();

const createActionInFooter = computed(() => props.createActionInFooter ?? false);

const groups = computed(() => {
  const grouped = new Map<string, { company: CompanySummary; workplaces: Workspace[] }>();
  for (const workplace of props.workplaces) {
    const group = grouped.get(workplace.company.id) ?? {
      company: workplace.company,
      workplaces: [],
    };
    group.workplaces.push(workplace);
    grouped.set(workplace.company.id, group);
  }
  for (const company of props.companies) {
    if (!grouped.has(company.id)) grouped.set(company.id, { company, workplaces: [] });
  }
  return [...grouped.values()];
});
const createTargets = computed(() =>
  groups.value.filter(
    ({ workplaces }) =>
      workplaces.length === 0 ||
      workplaces.some((workplace) => workplace.permissions.includes("create_venues")),
  ),
);
const groupRefs = new Map<string, InstanceType<typeof OrganizationCompanyGroup>>();

function setGroupRef(companyId: string, instance: unknown) {
  if (instance) groupRefs.set(companyId, instance as InstanceType<typeof OrganizationCompanyGroup>);
  else groupRefs.delete(companyId);
}

function openCreateWorkspace(companyId: string) {
  groupRefs.get(companyId)?.openCreateWorkspace();
}

defineExpose({ createTargets, openCreateWorkspace });
</script>
