import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AppointmentStatus,
  NotificationType,
  Prisma,
  Role,
  SlotStatus,
} from '@prisma/client';
import type { AuthUser } from '../auth/auth.types.js';
import { notify } from '../notifications/notify.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AppointmentRangeQuery } from './dto/appointment-range.query.js';
import { CreateAppointmentDto } from './dto/create-appointment.dto.js';
import type { ReviewDto } from './dto/review.dto.js';
import type { VisitOutcome } from './dto/set-outcome.dto.js';

const SLOT_TAKEN = 'Slot is no longer available';
const NOT_UPCOMING = 'Only upcoming appointments can be rescheduled';

/** A unique-index violation (P2002) or a deadlock/write conflict (P2034) between racing transactions. */
const isRaceLoss = (e: unknown): boolean =>
  e instanceof Prisma.PrismaClientKnownRequestError &&
  (e.code === 'P2002' || e.code === 'P2034');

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
    patient: AuthUser,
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
        const appointment = await tx.appointment.create({
          data: { slotId, patientId: patient.id, reason: reason || null },
          include: slotWithDoctor,
          omit: patientOmit,
        });
        await notify(tx, {
          userId: appointment.slot.doctor.id,
          type: NotificationType.BOOKED,
          actorName: patient.name,
          startsAt: appointment.slot.startsAt,
        });
        return appointment;
      });
    } catch (e) {
      // Safety net: the partial unique index rejected a second live appointment.
      if (isRaceLoss(e)) throw new ConflictException(SLOT_TAKEN);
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
        select: {
          slotId: true,
          status: true,
          patientId: true,
          slot: { select: { doctorId: true, startsAt: true } },
        },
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
      // Tell the other side: the doctor when the patient cancels, and the other way round.
      await notify(tx, {
        userId:
          user.id === appointment.patientId
            ? appointment.slot.doctorId
            : appointment.patientId,
        type: NotificationType.CANCELLED,
        actorName: user.name,
        startsAt: appointment.slot.startsAt,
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
    doctor: AuthUser,
    status: VisitOutcome,
  ): Promise<DoctorAppointmentView> {
    const now = new Date();
    const doctorId = doctor.id;
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.appointment.findFirst({
        where: { id, slot: { doctorId } },
        select: { status: true },
      });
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
      const updated = await tx.appointment.findUniqueOrThrow({
        where: { id },
        include: slotWithDoctorAndPatient,
      });
      // Only a real change is news; saving the same outcome twice stays quiet.
      if (before?.status !== status) {
        await notify(tx, {
          userId: updated.patient.id,
          type:
            status === AppointmentStatus.COMPLETED
              ? NotificationType.VISIT_COMPLETED
              : NotificationType.VISIT_NO_SHOW,
          actorName: doctor.name,
          startsAt: updated.slot.startsAt,
        });
      }
      return updated;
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

  /**
   * Moves an upcoming appointment to another slot of the same doctor, in one transaction:
   * the old booking is cancelled and its slot freed only if the new slot can be claimed.
   */
  async reschedule(
    id: string,
    patient: AuthUser,
    slotId: string,
  ): Promise<AppointmentView> {
    const now = new Date();
    const patientId = patient.id;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await tx.appointment.findFirst({
          where: { id, patientId },
          select: {
            slotId: true,
            reason: true,
            slot: { select: { doctorId: true, startsAt: true } },
          },
        });
        if (!current) throw new NotFoundException('Appointment not found');
        if (current.slotId === slotId) {
          throw new BadRequestException('Pick a different slot');
        }
        const target = await tx.slot.findUnique({
          where: { id: slotId },
          select: { doctorId: true },
        });
        if (!target) throw new NotFoundException('Slot not found');
        if (target.doctorId !== current.slot.doctorId) {
          throw new BadRequestException('Pick a slot with the same doctor');
        }

        // Release the old booking (conditional, like cancel)...
        const { count: released } = await tx.appointment.updateMany({
          where: {
            id,
            status: AppointmentStatus.CONFIRMED,
            slot: { startsAt: { gt: now } },
          },
          data: { status: AppointmentStatus.CANCELLED, cancelledAt: now },
        });
        if (released === 0) throw new ConflictException(NOT_UPCOMING);
        await tx.slot.update({
          where: { id: current.slotId },
          data: { status: SlotStatus.AVAILABLE },
        });

        // ...then claim the new slot with the same compare-and-set as booking. If it fails,
        // the exception rolls the whole transaction back and the old booking stands.
        const { count } = await tx.slot.updateMany({
          where: {
            id: slotId,
            status: SlotStatus.AVAILABLE,
            startsAt: { gt: now },
          },
          data: { status: SlotStatus.BOOKED },
        });
        if (count === 0) throw new ConflictException(SLOT_TAKEN);
        const moved = await tx.appointment.create({
          data: { slotId, patientId, reason: current.reason },
          include: slotWithDoctor,
          omit: patientOmit,
        });
        await notify(tx, {
          userId: current.slot.doctorId,
          type: NotificationType.RESCHEDULED,
          actorName: patient.name,
          startsAt: moved.slot.startsAt,
          previousStartsAt: current.slot.startsAt,
        });
        return moved;
      });
    } catch (e) {
      if (isRaceLoss(e)) throw new ConflictException(SLOT_TAKEN);
      throw e;
    }
  }

  /** One review per completed visit, by the patient who had it. */
  review(
    id: string,
    patient: AuthUser,
    { rating, comment }: ReviewDto,
  ): Promise<AppointmentView> {
    const patientId = patient.id;
    return this.prisma.$transaction(async (tx) => {
      // Conditional update: two concurrent reviews can't both see rating = null.
      const { count } = await tx.appointment.updateMany({
        where: {
          id,
          patientId,
          status: AppointmentStatus.COMPLETED,
          rating: null,
        },
        data: { rating, review: comment || null, reviewedAt: new Date() },
      });
      if (count === 0) {
        const appointment = await tx.appointment.findFirst({
          where: { id, patientId },
          select: { status: true },
        });
        if (!appointment) throw new NotFoundException('Appointment not found');
        throw new ConflictException(
          appointment.status === AppointmentStatus.COMPLETED
            ? 'You have already reviewed this visit'
            : 'Only completed visits can be reviewed',
        );
      }
      const reviewed = await tx.appointment.findUniqueOrThrow({
        where: { id },
        include: slotWithDoctor,
        omit: patientOmit,
      });
      await notify(tx, {
        userId: reviewed.slot.doctor.id,
        type: NotificationType.REVIEWED,
        actorName: patient.name,
        startsAt: reviewed.slot.startsAt,
        rating,
      });
      return reviewed;
    });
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
