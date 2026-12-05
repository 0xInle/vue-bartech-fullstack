import { Module } from "@nestjs/common";
import { OrganizationsModule } from "@indiebar/backend-organizations";
import { SupportAccessModule } from "@indiebar/backend-support";
import { ProductContextAccess } from "./product-context-access.js";

@Module({
  imports: [OrganizationsModule, SupportAccessModule],
  providers: [ProductContextAccess],
  exports: [ProductContextAccess],
})
export class ProductContextAccessModule {}
