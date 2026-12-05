import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { WorkspaceSummaryDto } from "@indiebar/backend-organizations";
import { IsEmail, IsIn, IsNotEmpty, IsString, Length, MaxLength, MinLength } from "class-validator";

export const INITIAL_REGISTRATION_ROLES = [
  "CHEF_BARTENDER",
  "BAR_MANAGER",
  "SENIOR_BARTENDER",
  "BARTENDER",
] as const;

export class RegistrationStartDto {
  @ApiProperty({ example: "bar.manager@example.ru" })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ minLength: 8, maxLength: 256 })
  @IsString()
  @MinLength(8)
  @MaxLength(256)
  password!: string;

  @ApiProperty({ example: "Иван Иванов", maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ example: "ООО Рога и Копыта", maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  companyName!: string;

  @ApiProperty({ example: "Гадкий Шпрот", maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  venueName!: string;

  @ApiProperty({ enum: INITIAL_REGISTRATION_ROLES })
  @IsIn(INITIAL_REGISTRATION_ROLES)
  initialRole!: (typeof INITIAL_REGISTRATION_ROLES)[number];
}

export class VerifyEmailDto {
  @ApiProperty({ example: "123456", minLength: 6, maxLength: 6 })
  @IsString()
  @Length(6, 6)
  code!: string;
}

export class LoginDto {
  @ApiProperty({ example: "bar.manager@example.ru" })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(256)
  password!: string;
}

export class PasswordRecoveryRequestDto {
  @ApiProperty({ example: "bar.manager@example.ru" })
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class PasswordRecoveryCompleteDto extends PasswordRecoveryRequestDto {
  @ApiProperty({ example: "123456", minLength: 6, maxLength: 6 })
  @IsString()
  @Length(6, 6)
  code!: string;

  @ApiProperty({ minLength: 8, maxLength: 256 })
  @IsString()
  @MinLength(8)
  @MaxLength(256)
  password!: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  currentPassword!: string;

  @ApiProperty({ minLength: 8, maxLength: 256 })
  @IsString()
  @MinLength(8)
  @MaxLength(256)
  newPassword!: string;
}

export class UpdateProfileNameDto {
  @ApiProperty({ example: "Иван Иванов", maxLength: 120 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName!: string;
}

export class StartEmailChangeDto {
  @ApiProperty({ example: "new.address@example.ru" })
  @IsEmail()
  @MaxLength(254)
  newEmail!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  currentPassword!: string;
}

export class VerifyEmailChangeDto {
  @ApiProperty({ example: "123456", minLength: 6, maxLength: 6 })
  @IsString()
  @Length(6, 6)
  code!: string;
}

export class AccountPasswordConfirmationDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  currentPassword!: string;
}

export class AcceptedDto {
  @ApiProperty({ example: true })
  accepted!: true;
}

export class AccountDeletionResponseDto {
  @ApiProperty({ type: String, format: "date-time" })
  deletionScheduledAt!: string;
}

export class CsrfTokenResponseDto {
  @ApiProperty()
  token!: string;
}

export class PublicUserDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  fullName!: string;

  @ApiPropertyOptional({ enum: ["ACTIVE", "PENDING_DELETION", "DELETED"] })
  accountStatus?: string;
}

export class CompanySummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;

  @ApiProperty({ type: [String] })
  slugAliases!: string[];
}

export class VenueSummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;

  @ApiProperty({ type: [String] })
  slugAliases!: string[];
}

export class RegistrationCompleteResponseDto {
  @ApiProperty({ type: PublicUserDto })
  user!: PublicUserDto;

  @ApiProperty({ type: CompanySummaryDto })
  company!: CompanySummaryDto;

  @ApiProperty({ type: VenueSummaryDto })
  venue!: VenueSummaryDto;

  @ApiProperty()
  redirectTo!: string;
}

export class LoginResponseDto {
  @ApiProperty({ type: PublicUserDto })
  user!: PublicUserDto;
}

export class CurrentIdentityResponseDto extends PublicUserDto {
  @ApiProperty({ type: [WorkspaceSummaryDto] })
  workplaces!: WorkspaceSummaryDto[];

  @ApiProperty({ type: [CompanySummaryDto] })
  companies!: CompanySummaryDto[];

  @ApiPropertyOptional({ type: String, format: "date-time" })
  deletionScheduledAt?: string | null;
}
