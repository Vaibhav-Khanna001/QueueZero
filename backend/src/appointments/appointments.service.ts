import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppointmentStatus, Prisma, Role, SlotStatus } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateAppointmentDto } from './dto/create-appointment.dto.js';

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

export type AppointmentView = Prisma.AppointmentGetPayload<{
  include: typeof slotWithDoctor;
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
   * appointments(slot_id) WHERE status = 'CONFIRMED' backs that up in the database.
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
        });
      });
    } catch (e) {
      // Safety net: the partial unique index rejected a second CONFIRMED appointment.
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
  ): Promise<AppointmentView[] | DoctorAppointmentView[]> {
    const orderBy = { slot: { startsAt: 'asc' } } as const;
    if (user.role === Role.DOCTOR) {
      return this.prisma.appointment.findMany({
        where: { slot: { doctorId: user.id } },
        include: slotWithDoctorAndPatient,
        orderBy,
      });
    }
    return this.prisma.appointment.findMany({
      where: { patientId: user.id },
      include: slotWithDoctor,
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
        select: { slotId: true },
      });
      if (!appointment) throw new NotFoundException('Appointment not found');

      // Conditional update: of two concurrent cancels, only one sees CONFIRMED.
      const { count } = await tx.appointment.updateMany({
        where: { id, status: AppointmentStatus.CONFIRMED },
        data: { status: AppointmentStatus.CANCELLED, cancelledAt: new Date() },
      });
      if (count === 0) {
        throw new ConflictException('Appointment is already cancelled');
      }

      await tx.slot.update({
        where: { id: appointment.slotId },
        data: { status: SlotStatus.AVAILABLE },
      });
      return tx.appointment.findUniqueOrThrow({
        where: { id },
        include: slotWithDoctor,
      });
    });
  }
}
