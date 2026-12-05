import { Module } from "@nestjs/common";
import { IdentityModule } from "@indiebar/backend-identity";
import { OrganizationsModule } from "@indiebar/backend-organizations";
import { AnnouncementsModule } from "@indiebar/backend-announcements";
import { AnnouncementsController } from "./announcements.controller.js";

@Module({
  imports: [IdentityModule, OrganizationsModule, AnnouncementsModule],
  controllers: [AnnouncementsController],
})
export class AnnouncementsApiModule {}
