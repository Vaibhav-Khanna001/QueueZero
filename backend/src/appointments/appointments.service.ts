import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppointmentStatus, Prisma, Role, SlotStatus } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AppointmentRangeQuery } from './dto/appointment-range.query.js';
import { CreateAppointmentDto } from './dto/create-appointment.dto.js';
import type { VisitOutcome } from './dto/set-outcome.dto.js';

const SLOT_TAKEN = 'Slot is no longer available';

/** The slot and its doctor, as embedded in every appointment response. */
export const slotWithDoctor = {
  slot: {
    select: {
      id: true,
      startsAt: true,
      endsAt: true,
      doctor: { select: { id: true, name: true, specialization: true } },
    },
  },
} as const satisfies Prisma.AppointmentInclude;

/** What a doctor sees: the appointment plus who booked it. */
export const slotWithDoctorAndPatient = {
  ...slotWithDoctor,
  patient: { select: { id: true, name: true } },
} as const satisfies Prisma.AppointmentInclude;

/** Patients never see the doctor's private notes. */
const patientOmit = { notes: true } as const satisfies Prisma.AppointmentOmit;

export type AppointmentView = Prisma.AppointmentGetPayload<{
  include: typeof slotWithDoctor;
  omit: typeof patientOmit;
}>;
export type DoctorAppointmentView = Prisma.AppointmentGetPayload<{
  include: typeof slotWithDoctorAndPatient;
}>;

@Injectable()
export class AppointmentsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Books a slot. Safe under concurrency: the conditional update lets exactly one caller
   * flip the slot from AVAILABLE to BOOKED, and the partial unique index on
   * appointments(slot_id) WHERE status <> 'CANCELLED' backs that up in the database.
   */
  async book(
    patientId: string,
    { slotId, reason }: CreateAppointmentDto,
  ): Promise<AppointmentView> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // Compare-and-set: only one concurrent caller can flip AVAILABLE -> BOOKED.
        const { count } = await tx.slot.updateMany({
          where: {
            id: slotId,
            status: SlotStatus.AVAILABLE,
            startsAt: { gt: new Date() },
          },
          data: { status: SlotStatus.BOOKED },
        });
        if (count === 0) {
          const exists = await tx.slot.count({ where: { id: slotId } });
          if (!exists) throw new NotFoundException('Slot not found');
          throw new ConflictException(SLOT_TAKEN);
        }
        return tx.appointment.create({
          data: { slotId, patientId, reason: reason || null },
          include: slotWithDoctor,
          omit: patientOmit,
        });
      });
    } catch (e) {
      // Safety net: the partial unique index rejected a second live appointment.
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException(SLOT_TAKEN);
      }
      throw e;
    }
  }

  /** Patients get their bookings; doctors get bookings on their slots. Earliest slot first. */
  listMine(
    user: AuthUser,
    { from, to }: AppointmentRangeQuery = {},
  ): Promise<AppointmentView[] | DoctorAppointmentView[]> {
    if (from && to && new Date(to) <= new Date(from)) {
      throw new BadRequestException('to must be after from');
    }
    // Prisma ignores undefined bounds, so a missing from/to means "no limit".
    const startsAt = {
      gte: from ? new Date(from) : undefined,
      lt: to ? new Date(to) : undefined,
    };
    const orderBy = { slot: { startsAt: 'asc' } } as const;
    if (user.role === Role.DOCTOR) {
      return this.prisma.appointment.findMany({
        where: { slot: { doctorId: user.id, startsAt } },
        include: slotWithDoctorAndPatient,
        orderBy,
      });
    }
    return this.prisma.appointment.findMany({
      where: { patientId: user.id, slot: { startsAt } },
      include: slotWithDoctor,
      omit: patientOmit,
      orderBy,
    });
  }

  /**
   * Cancels a confirmed appointment and frees its slot, in one transaction.
   * Only the booking patient or the slot's doctor may cancel; anyone else gets 404.
   */
  cancel(id: string, user: AuthUser): Promise<AppointmentView> {
    return this.prisma.$transaction(async (tx) => {
      const appointment = await tx.appointment.findFirst({
        where: {
          id,
          OR: [{ patientId: user.id }, { slot: { doctorId: user.id } }],
        },
        select: { slotId: true, status: true },
      });
      if (!appointment) throw new NotFoundException('Appointment not found');

      // Conditional update: of two concurrent cancels, only one sees CONFIRMED.
      const { count } = await tx.appointment.updateMany({
        where: { id, status: AppointmentStatus.CONFIRMED },
        data: { status: AppointmentStatus.CANCELLED, cancelledAt: new Date() },
      });
      if (count === 0) {
        throw new ConflictException(
          appointment.status === AppointmentStatus.CANCELLED ||
            appointment.status === AppointmentStatus.CONFIRMED // lost a race to a concurrent cancel
            ? 'Appointment is already cancelled'
            : 'This visit is already over',
        );
      }

      await tx.slot.update({
        where: { id: appointment.slotId },
        data: { status: SlotStatus.AVAILABLE },
      });
      return tx.appointment.findUniqueOrThrow({
        where: { id },
        include: slotWithDoctor,
        omit: patientOmit,
      });
    });
  }

  /**
   * Records how a visit went. Only the slot's doctor, only once the visit has started,
   * never for a cancelled appointment; COMPLETED and NO_SHOW may be swapped to fix a mistake.
   */
  setOutcome(
    id: string,
    doctorId: string,
    status: VisitOutcome,
  ): Promise<DoctorAppointmentView> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      // One conditional update, so a concurrent cancel can't slip in between check and write.
      const { count } = await tx.appointment.updateMany({
        where: {
          id,
          status: { not: AppointmentStatus.CANCELLED },
          slot: { doctorId, startsAt: { lte: now } },
        },
        data: { status, outcomeAt: now },
      });
      if (count === 0) await this.refuseDoctorChange(tx, id, doctorId);
      return tx.appointment.findUniqueOrThrow({
        where: { id },
        include: slotWithDoctorAndPatient,
      });
    });
  }

  /** Sets the doctor's private notes on a visit that isn't cancelled. */
  setNotes(
    id: string,
    doctorId: string,
    notes: string,
  ): Promise<DoctorAppointmentView> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.appointment.updateMany({
        where: {
          id,
          status: { not: AppointmentStatus.CANCELLED },
          slot: { doctorId },
        },
        data: { notes: notes || null },
      });
      if (count === 0) await this.refuseDoctorChange(tx, id, doctorId);
      return tx.appointment.findUniqueOrThrow({
        where: { id },
        include: slotWithDoctorAndPatient,
      });
    });
  }

  /** A patient's visits with this doctor, newest first. 404 if there are none, so doctors can't probe. */
  async patientHistory(
    patientId: string,
    doctorId: string,
  ): Promise<DoctorAppointmentView[]> {
    const history = await this.prisma.appointment.findMany({
      where: { patientId, slot: { doctorId } },
      include: slotWithDoctorAndPatient,
      orderBy: { slot: { startsAt: 'desc' } },
    });
    if (history.length === 0) throw new NotFoundException('Patient not found');
    return history;
  }

  /** Explains why a doctor's conditional update matched nothing. */
  private async refuseDoctorChange(
    tx: Prisma.TransactionClient,
    id: string,
    doctorId: string,
  ): Promise<never> {
    const appointment = await tx.appointment.findFirst({
      where: { id, slot: { doctorId } },
      select: { status: true },
    });
    if (!appointment) throw new NotFoundException('Appointment not found');
    if (appointment.status === AppointmentStatus.CANCELLED) {
      throw new ConflictException('This appointment was cancelled');
    }
    throw new ConflictException('This visit has not started yet');
  }
}
