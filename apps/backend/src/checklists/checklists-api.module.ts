import { Module } from "@nestjs/common";
import { IdentityModule } from "@indiebar/backend-identity";
import { OrganizationsModule } from "@indiebar/backend-organizations";
import { ChecklistsModule } from "@indiebar/backend-checklists";
import { ChecklistsController } from "./checklists.controller.js";

@Module({
  imports: [IdentityModule, OrganizationsModule, ChecklistsModule],
  controllers: [ChecklistsController],
})
export class ChecklistsApiModule {}
