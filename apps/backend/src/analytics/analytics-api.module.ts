import { Module } from "@nestjs/common";
import { IdentityModule } from "@indiebar/backend-identity";
import { ProductAnalyticsModule } from "@indiebar/backend-analytics";
import { AnalyticsController } from "./analytics.controller.js";
import { InternalAnalyticsController } from "./internal-analytics.controller.js";
import { InternalAnalyticsPermissionGuard } from "./internal-analytics-permission.guard.js";

@Module({
  imports: [IdentityModule, ProductAnalyticsModule],
  controllers: [AnalyticsController, InternalAnalyticsController],
  providers: [InternalAnalyticsPermissionGuard],
})
export class AnalyticsApiModule {}
