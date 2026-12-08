import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import type { Request } from "express";
import { SupportService } from "@indiebar/backend-support";

@Injectable()
export class PublicSupportRateLimitGuard implements CanActivate {
  constructor(private readonly support: SupportService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    await this.support.checkPublicRequestIpRateLimit(request.ip ?? "unknown");
    return true;
  }
}
