<script setup lang="ts">
defineOptions({ name: "CompanyChefsRedirectPage" });

const route = useRoute();
import { venueRouteFromParams } from "~/utils/workspace-route";
await navigateTo(
  venueRouteFromParams(String(route.params.companyId), String(route.params.venueId), "schedule"),
);
</script>
