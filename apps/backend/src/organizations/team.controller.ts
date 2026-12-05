import { Body, Controller, Param, Patch, Post, UseGuards } from "@nestjs/common";
import {
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger";
import { CurrentUser, SessionGuard, type AuthenticatedUser } from "@indiebar/backend-identity";
import { TeamService } from "@indiebar/backend-organizations";
import { RequirePermissions, WorkspacePermissionGuard } from "./workspace-permission.guard.js";
import {
  AddExistingTeamMemberDto,
  EndTeamMemberDto,
  TeamMemberUpdateResponseDto,
  UpdateTeamMemberDto,
} from "./team.dto.js";

@ApiTags("team")
@Controller()
@UseGuards(SessionGuard, WorkspacePermissionGuard)
export class TeamController {
  constructor(private readonly team: TeamService) {}

  @Post("organizations/companies/:companyId/venues/:venueId/team/add-existing")
  @RequirePermissions("manage_team")
  @ApiOperation({ summary: "Добавить существующего сотрудника компании в заведение" })
  @ApiParam({ name: "companyId", format: "uuid" })
  @ApiParam({ name: "venueId", format: "uuid" })
  @ApiOkResponse({ type: TeamMemberUpdateResponseDto })
  addExistingMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param("companyId") companyId: string,
    @Param("venueId") venueId: string,
    @Body() body: AddExistingTeamMemberDto,
  ): Promise<TeamMemberUpdateResponseDto> {
    return this.team.addExistingMember(user.id, companyId, venueId, body);
  }

  @Patch("organizations/companies/:companyId/venues/:venueId/team/:membershipId")
  @RequirePermissions("manage_team")
  @ApiOperation({ summary: "Изменить должность и разрешения сотрудника" })
  @ApiParam({ name: "companyId", format: "uuid" })
  @ApiParam({ name: "venueId", format: "uuid" })
  @ApiParam({ name: "membershipId", format: "uuid" })
  @ApiOkResponse({
    type: TeamMemberUpdateResponseDto,
    description: "Должность и разрешения сохранены",
  })
  @ApiForbiddenResponse({ description: "Нет полномочий для выбранного изменения" })
  @ApiNotFoundResponse({ description: "Сотрудник или заведение не найдены" })
  @ApiConflictResponse({ description: "Изменение нарушает правила команды или управления" })
  updateMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param("companyId") companyId: string,
    @Param("venueId") venueId: string,
    @Param("membershipId") membershipId: string,
    @Body() body: UpdateTeamMemberDto,
  ): Promise<TeamMemberUpdateResponseDto> {
    return this.team.updateMember(user.id, companyId, venueId, membershipId, {
      role: body.role,
      permissions: body.permissions,
      hasFullManagementPackage: body.hasFullManagementPackage,
    });
  }

  @Post("organizations/companies/:companyId/venues/:venueId/team/:membershipId/end")
  @RequirePermissions("manage_team")
  @ApiOperation({ summary: "Завершить период членства сотрудника" })
  @ApiParam({ name: "companyId", format: "uuid" })
  @ApiParam({ name: "venueId", format: "uuid" })
  @ApiParam({ name: "membershipId", format: "uuid" })
  @ApiOkResponse({ type: TeamMemberUpdateResponseDto })
  endMembership(
    @CurrentUser() user: AuthenticatedUser,
    @Param("companyId") companyId: string,
    @Param("venueId") venueId: string,
    @Param("membershipId") membershipId: string,
    @Body() body: EndTeamMemberDto,
  ): Promise<TeamMemberUpdateResponseDto> {
    return this.team.endMembership(user.id, companyId, venueId, membershipId, body.terminationDate);
  }
}
