import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
  type DoctorAppointmentView,
} from './appointments.service.js';

@ApiTags('patients')
@ApiBearerAuth()
@Controller('patients')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PatientsController {
  constructor(private readonly appointments: AppointmentsService) {}

  /** A patient's visits with you, newest first, with your notes. 404 if they never booked you. */
  @Get(':id/appointments')
  @Roles(Role.DOCTOR)
  history(
    @Param('id', ParseUUIDPipe) patientId: string,
    @CurrentUser() user: AuthUser,
  ): Promise<DoctorAppointmentView[]> {
    return this.appointments.patientHistory(patientId, user.id);
  }
}
