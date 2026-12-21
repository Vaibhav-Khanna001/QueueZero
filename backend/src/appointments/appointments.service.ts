import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, SlotStatus } from '@prisma/client';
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

export type AppointmentView = Prisma.AppointmentGetPayload<{
  include: typeof slotWithDoctor;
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
}
