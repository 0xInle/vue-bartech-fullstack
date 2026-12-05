import { Module } from "@nestjs/common";
import { IdentityModule } from "@indiebar/backend-identity";
import { ProductExportsModule } from "@indiebar/backend-exports";
import { OrganizationsModule } from "@indiebar/backend-organizations";
import { ExportsController } from "./exports.controller.js";
import { WorkspacePermissionGuard } from "../organizations/workspace-permission.guard.js";

@Module({
  imports: [IdentityModule, OrganizationsModule, ProductExportsModule],
  controllers: [ExportsController],
  providers: [WorkspacePermissionGuard],
})
export class ExportsApiModule {}
