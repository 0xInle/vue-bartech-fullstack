import { Module } from "@nestjs/common";
import { IdentityModule } from "@indiebar/backend-identity";
import { AuditModule } from "@indiebar/backend-audit";
import { OrganizationsModule } from "@indiebar/backend-organizations";
import { AuditController } from "./audit.controller.js";
import { AuditWorkspaceGuard } from "./audit-workspace.guard.js";

@Module({
  imports: [IdentityModule, OrganizationsModule, AuditModule],
  controllers: [AuditController],
  providers: [AuditWorkspaceGuard],
})
export class AuditApiModule {}
