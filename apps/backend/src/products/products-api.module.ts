import { Module } from "@nestjs/common";
import { IdentityModule } from "@indiebar/backend-identity";
import { OrganizationsModule } from "@indiebar/backend-organizations";
import { ProductsModule } from "@indiebar/backend-products";
import { ProductsController } from "./products.controller.js";
import { InternalServiceProductsController } from "./internal-service-products.controller.js";
import { SupportAccessModule } from "@indiebar/backend-support";
import { ServiceAccessPermissionGuard } from "../support/service-access.controller.js";
import { WorkspacePermissionGuard } from "../organizations/workspace-permission.guard.js";
import { InternalCatalogController } from "./internal-catalog.controller.js";
import { InternalCatalogPermissionGuard } from "./internal-catalog-permission.guard.js";
import { CompanyProductsController } from "./company-products.controller.js";

@Module({
  imports: [IdentityModule, OrganizationsModule, ProductsModule, SupportAccessModule],
  controllers: [
    ProductsController,
    CompanyProductsController,
    InternalServiceProductsController,
    InternalCatalogController,
  ],
  providers: [
    WorkspacePermissionGuard,
    ServiceAccessPermissionGuard,
    InternalCatalogPermissionGuard,
  ],
})
export class ProductsApiModule {}
