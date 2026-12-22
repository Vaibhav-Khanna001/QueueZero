import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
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
import { AppointmentRangeQuery } from './dto/appointment-range.query.js';
import { CreateAppointmentDto } from './dto/create-appointment.dto.js';
import { RescheduleDto } from './dto/reschedule.dto.js';
import { ReviewDto } from './dto/review.dto.js';
import { SetOutcomeDto } from './dto/set-outcome.dto.js';
import { UpdateNotesDto } from './dto/update-notes.dto.js';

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
    @Query() query: AppointmentRangeQuery,
  ): Promise<AppointmentView[] | DoctorAppointmentView[]> {
    return this.appointments.listMine(user, query);
  }

  /** Cancel and free the slot. Allowed for the booking patient and the slot's doctor. */
  @Patch(':id/cancel')
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<AppointmentView> {
    return this.appointments.cancel(id, user);
  }

  /** Move an upcoming booking to another slot of the same doctor. All or nothing. */
  @Post(':id/reschedule')
  @Roles(Role.PATIENT)
  reschedule(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: RescheduleDto,
  ): Promise<AppointmentView> {
    return this.appointments.reschedule(id, user.id, dto.slotId);
  }

  /** Rate a completed visit, 1 to 5 stars, once. */
  @Post(':id/review')
  @Roles(Role.PATIENT)
  review(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ReviewDto,
  ): Promise<AppointmentView> {
    return this.appointments.review(id, user.id, dto);
  }

  /** Mark a visit that has started as completed or no-show. Slot's doctor only. */
  @Patch(':id/outcome')
  @Roles(Role.DOCTOR)
  setOutcome(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: SetOutcomeDto,
  ): Promise<DoctorAppointmentView> {
    return this.appointments.setOutcome(id, user.id, dto.status);
  }

  /** Set the doctor's private notes on a visit. An empty string clears them. */
  @Patch(':id/notes')
  @Roles(Role.DOCTOR)
  setNotes(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateNotesDto,
  ): Promise<DoctorAppointmentView> {
    return this.appointments.setNotes(id, user.id, dto.notes);
  }
}
