import { Module } from "@nestjs/common";
import { OutboxModule } from "@indiebar/backend-identity";
import { ProductExportsModule } from "@indiebar/backend-exports";
import { OrganizationsModule } from "@indiebar/backend-organizations";
import { SupportAccessModule } from "@indiebar/backend-support";
import { OrganizationLifecycleService } from "./organization-lifecycle.service.js";

@Module({
  imports: [OutboxModule, ProductExportsModule, OrganizationsModule, SupportAccessModule],
  providers: [OrganizationLifecycleService],
  exports: [OrganizationLifecycleService],
})
export class OrganizationLifecycleModule {}
