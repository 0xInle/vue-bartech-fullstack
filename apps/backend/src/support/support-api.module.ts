import { Module } from "@nestjs/common";
import { IdentityModule } from "@indiebar/backend-identity";
import { SupportModule } from "@indiebar/backend-support";
import { InternalSupportPermissionGuard } from "./internal-support-permission.guard.js";
import { PublicSupportRateLimitGuard } from "./public-support-rate-limit.guard.js";
import { SupportUploadTempCleanup } from "./support-upload-files.js";
import {
  InternalSupportController,
  PublicSupportController,
  SupportController,
  VenueAccessRecoveryController,
} from "./support.controller.js";
import {
  InternalServiceAccessController,
  ServiceAccessPermissionGuard,
  SupportAccessGrantController,
} from "./service-access.controller.js";

@Module({
  imports: [IdentityModule, SupportModule],
  controllers: [
    SupportController,
    VenueAccessRecoveryController,
    PublicSupportController,
    InternalSupportController,
    SupportAccessGrantController,
    InternalServiceAccessController,
  ],
  providers: [
    InternalSupportPermissionGuard,
    ServiceAccessPermissionGuard,
    PublicSupportRateLimitGuard,
    SupportUploadTempCleanup,
  ],
})
export class SupportApiModule {}
