import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from "@nestjs/swagger";
import { PrismaService } from "../database/prisma.service.js";
import { RedisService } from "../database/redis.service.js";

class HealthStatusDto {
  @ApiProperty({ example: "ok", enum: ["ok"] })
  status!: "ok";
}

@ApiTags("health")
@Controller("health")
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Get("live")
  @ApiOperation({ summary: "Проверить, что процесс HTTP API запущен" })
  @ApiOkResponse({ type: HealthStatusDto })
  live(): HealthStatusDto {
    return { status: "ok" };
  }

  @Get("ready")
  @ApiOperation({ summary: "Проверить готовность критичных зависимостей" })
  @ApiOkResponse({ type: HealthStatusDto })
  async ready(): Promise<HealthStatusDto> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException("PostgreSQL временно недоступен");
    }
    return { status: "ok" };
  }

  @Get("redis")
  @ApiOperation({ summary: "Проверить доступность Redis отдельно от готовности HTTP API" })
  @ApiOkResponse({ type: HealthStatusDto })
  async redisStatus(): Promise<HealthStatusDto> {
    try {
      await this.redis.ping();
    } catch {
      throw new ServiceUnavailableException("Redis временно недоступен");
    }
    return { status: "ok" };
  }
}
