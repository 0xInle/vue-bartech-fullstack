import { Body, Controller, Get, Patch, Post, Req, Res, UseGuards } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { InternalAuthService } from "./internal-auth.service.js";
import {
  ChangeInternalCredentialsDto,
  InternalAcceptedResponseDto,
  InternalAuthenticatedResponseDto,
  InternalCredentialsResponseDto,
  InternalLoginDto,
  InternalSessionResponseDto,
} from "./internal-auth.dto.js";
import {
  CurrentInternalIdentity,
  INTERNAL_SESSION_COOKIE,
  InternalSessionGuard,
  internalSessionToken,
} from "./internal-session.guard.js";

@ApiTags("internal-auth")
@Controller("internal-auth")
export class InternalAuthController {
  constructor(
    private readonly authentication: InternalAuthService,
    private readonly config: ConfigService,
  ) {}

  @Post("login")
  @ApiOperation({ summary: "Войти во внутренний аккаунт по email и паролю" })
  @ApiCreatedResponse({ type: InternalAuthenticatedResponseDto })
  async login(
    @Body() body: InternalLoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authentication.login(
      body.email,
      body.password,
      request.ip ?? "unknown",
    );
    this.setSessionCookie(response, result.token, result.expiresAt);
    return { authenticated: true };
  }

  @Get("session")
  @UseGuards(InternalSessionGuard)
  @ApiOperation({ summary: "Получить текущую внутреннюю сессию" })
  @ApiOkResponse({ type: InternalSessionResponseDto })
  session(
    @CurrentInternalIdentity() identity: { expiresAt: Date },
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token = internalSessionToken(request, this.config.get("NODE_ENV") === "production");
    if (token) this.setSessionCookie(response, token, identity.expiresAt);
    return identity;
  }

  @Patch("credentials")
  @UseGuards(InternalSessionGuard)
  @ApiOperation({ summary: "Изменить email и/или пароль внутреннего аккаунта" })
  @ApiOkResponse({ type: InternalCredentialsResponseDto })
  async changeCredentials(
    @CurrentInternalIdentity()
    identity: { user: { id: string; sessionId: string }; expiresAt: Date },
    @Body() body: ChangeInternalCredentialsDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authentication.changeCredentials(
      identity.user.id,
      identity.user.sessionId,
      body,
      request.ip ?? "unknown",
    );
    const token = internalSessionToken(request, this.config.get("NODE_ENV") === "production");
    if (token) this.setSessionCookie(response, token, identity.expiresAt);
    return result;
  }

  @Post("logout")
  @UseGuards(InternalSessionGuard)
  @ApiOperation({ summary: "Завершить текущую внутреннюю сессию" })
  @ApiCreatedResponse({ type: InternalAcceptedResponseDto })
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const token = internalSessionToken(request, this.config.get("NODE_ENV") === "production");
    if (token) await this.authentication.logout(token);
    this.clearSessionCookie(response);
    return { accepted: true };
  }

  @Post("logout-all")
  @UseGuards(InternalSessionGuard)
  @ApiOperation({ summary: "Завершить все внутренние сессии" })
  @ApiCreatedResponse({ type: InternalAcceptedResponseDto })
  async logoutAll(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const token = internalSessionToken(request, this.config.get("NODE_ENV") === "production");
    if (token) await this.authentication.logout(token, true);
    this.clearSessionCookie(response);
    return { accepted: true };
  }

  private setSessionCookie(response: Response, token: string, expiresAt: Date) {
    const production = this.config.get("NODE_ENV") === "production";
    response.cookie(
      production ? `__Host-${INTERNAL_SESSION_COOKIE}` : INTERNAL_SESSION_COOKIE,
      token,
      {
        httpOnly: true,
        secure: production,
        sameSite: "lax",
        path: "/",
        expires: expiresAt,
      },
    );
  }

  private clearSessionCookie(response: Response) {
    const production = this.config.get("NODE_ENV") === "production";
    response.clearCookie(
      production ? `__Host-${INTERNAL_SESSION_COOKIE}` : INTERNAL_SESSION_COOKIE,
      {
        path: "/",
        sameSite: "lax",
        secure: production,
      },
    );
  }
}
