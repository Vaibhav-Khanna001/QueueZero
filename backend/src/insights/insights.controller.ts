import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { InsightsQuery } from './dto/insights.query.js';
import { InsightsService, type Insights } from './insights.service.js';

@ApiTags('insights')
@ApiBearerAuth()
@Controller('insights')
@UseGuards(JwtAuthGuard, RolesGuard)
export class InsightsController {
  constructor(private readonly insights: InsightsService) {}

  /** Your visit totals, per-day trend and busiest weekday/hour cells (default: last 30 days). */
  @Get()
  @Roles(Role.DOCTOR)
  get(
    @CurrentUser() user: AuthUser,
    @Query() query: InsightsQuery,
  ): Promise<Insights> {
    return this.insights.forDoctor(user.id, query);
  }
}
