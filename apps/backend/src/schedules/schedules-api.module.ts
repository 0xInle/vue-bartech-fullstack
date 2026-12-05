import { Module } from "@nestjs/common";
import { IdentityModule } from "@indiebar/backend-identity";
import { OrganizationsModule } from "@indiebar/backend-organizations";
import { SchedulesModule } from "@indiebar/backend-schedules";
import { WorkspacePermissionGuard } from "../organizations/workspace-permission.guard.js";
import { SchedulesController } from "./schedules.controller.js";

@Module({
  imports: [IdentityModule, OrganizationsModule, SchedulesModule],
  controllers: [SchedulesController],
  providers: [WorkspacePermissionGuard],
})
export class SchedulesApiModule {}
