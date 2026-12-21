import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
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
import {
  AppointmentsService,
  type AppointmentView,
  type DoctorAppointmentView,
} from './appointments.service.js';
import { CreateAppointmentDto } from './dto/create-appointment.dto.js';

@ApiTags('appointments')
@ApiBearerAuth()
@Controller('appointments')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  /** Book a slot. 409 if someone else got it first. */
  @Post()
  @Roles(Role.PATIENT)
  book(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateAppointmentDto,
  ): Promise<AppointmentView> {
    return this.appointments.book(user.id, dto);
  }

  /** Patients: their bookings. Doctors: bookings on their slots, with the patient. */
  @Get('me')
  listMine(
    @CurrentUser() user: AuthUser,
  ): Promise<AppointmentView[] | DoctorAppointmentView[]> {
    return this.appointments.listMine(user);
  }

  /** Cancel and free the slot. Allowed for the booking patient and the slot's doctor. */
  @Patch(':id/cancel')
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<AppointmentView> {
    return this.appointments.cancel(id, user);
  }
}
