import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from "class-validator";

export class InternalLoginDto {
  @ApiProperty({ maxLength: 254 })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ maxLength: 256 })
  @IsString()
  @MaxLength(256)
  password!: string;
}

export class ChangeInternalCredentialsDto {
  @ApiProperty({ maxLength: 256 })
  @IsString()
  @MaxLength(256)
  currentPassword!: string;

  @ApiPropertyOptional({ format: "email", maxLength: 254 })
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  newEmail?: string;

  @ApiPropertyOptional({ minLength: 8, maxLength: 256 })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(256)
  newPassword?: string;

  @ApiPropertyOptional({ minLength: 8, maxLength: 256 })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(256)
  confirmPassword?: string;
}

export class InternalSessionUserDto {
  @ApiProperty({ format: "uuid" })
  id!: string;

  @ApiProperty({ format: "email" })
  email!: string;

  @ApiProperty({ type: [String] })
  permissions!: string[];
}

export class InternalSessionResponseDto {
  @ApiProperty()
  user!: InternalSessionUserDto;

  @ApiProperty({ type: String, format: "date-time" })
  expiresAt!: Date;
}

export class InternalAcceptedResponseDto {
  @ApiProperty({ example: true })
  accepted!: true;
}

export class InternalAuthenticatedResponseDto {
  @ApiProperty({ example: true })
  authenticated!: true;
}

export class InternalCredentialsResponseDto {
  @ApiProperty({ example: true })
  accepted!: true;

  @ApiProperty({ format: "email" })
  email!: string;
}
