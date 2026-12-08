import { Module } from "@nestjs/common";
import { OutboxModule } from "@indiebar/backend-identity";
import { OrganizationsModule } from "@indiebar/backend-organizations";
import { SupportService } from "./support.service.js";
import { SupportAttachmentRepository } from "./support-attachment.repository.js";
import { SupportAccessModule } from "./access/support-access.module.js";

@Module({
  imports: [OrganizationsModule, SupportAccessModule, OutboxModule],
  providers: [SupportService, SupportAttachmentRepository],
  exports: [SupportService, SupportAttachmentRepository, SupportAccessModule],
})
export class SupportModule {}
