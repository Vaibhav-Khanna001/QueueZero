import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CreateSlotsBatchDto } from './dto/create-slots-batch.dto.js';
import { CreateSlotsDto } from './dto/create-slots.dto.js';
import { SlotsService } from './slots.service.js';

@ApiTags('slots')
@ApiBearerAuth()
@Controller('slots')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SlotsController {
  constructor(private readonly slots: SlotsService) {}

  /** Publish an availability window, split into fixed-length slots. */
  @Post()
  @Roles(Role.DOCTOR)
  publish(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateSlotsDto,
  ): Promise<{ created: number }> {
    return this.slots.publish(user.id, dto);
  }

  /** Publish many windows at once (e.g. a weekly template). Overlapping windows are skipped. */
  @Post('batch')
  @Roles(Role.DOCTOR)
  publishMany(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateSlotsBatchDto,
  ): Promise<{ created: number; skipped: number }> {
    return this.slots.publishMany(user.id, dto);
  }

  /** Remove an open slot. 409 if it is booked. */
  @Delete(':id')
  @HttpCode(204)
  @Roles(Role.DOCTOR)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    return this.slots.remove(user.id, id);
  }
}
