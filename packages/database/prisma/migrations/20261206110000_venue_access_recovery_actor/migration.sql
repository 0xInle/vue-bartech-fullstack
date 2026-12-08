ALTER TABLE "venue_memberships"
  ADD COLUMN "fullManagementChangedByInternalUserId" UUID;

ALTER TABLE "venue_role_periods"
  ADD COLUMN "changedByInternalUserId" UUID;

ALTER TABLE "venue_memberships"
  ADD CONSTRAINT "venue_memberships_management_package_changed_by_internal_fkey"
  FOREIGN KEY ("fullManagementChangedByInternalUserId") REFERENCES "internal_users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "venue_role_periods"
  ADD CONSTRAINT "venue_role_periods_changed_by_internal_fkey"
  FOREIGN KEY ("changedByInternalUserId") REFERENCES "internal_users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "venue_memberships_management_package_changed_by_internal_idx"
  ON "venue_memberships"("fullManagementChangedByInternalUserId");
CREATE INDEX "venue_role_periods_changed_by_internal_idx"
  ON "venue_role_periods"("changedByInternalUserId");
