<script setup lang="ts">
const route = useRoute();
import { venueRouteFromParams } from "~/utils/workspace-route";
await navigateTo(
  venueRouteFromParams(String(route.params.companyId), String(route.params.venueId), "schedule"),
  { redirectCode: 302 },
);

defineOptions({ name: "TeamScheduleRedirect" });
</script>
