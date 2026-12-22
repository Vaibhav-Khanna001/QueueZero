import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, SlotStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  CreateSlotsBatchDto,
  SlotWindowDto,
} from './dto/create-slots-batch.dto.js';
import { CreateSlotsDto } from './dto/create-slots.dto.js';

const MINUTE_MS = 60_000;
const MAX_WINDOW_MS = 12 * 60 * MINUTE_MS;
const OVERLAP_MESSAGE = 'This window overlaps slots you have already published';

type SlotRow = Prisma.SlotCreateManyInput & { startsAt: Date; endsAt: Date };

@Injectable()
export class SlotsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Splits an availability window into whole slots and stores them. 409 if it overlaps. */
  async publish(
    doctorId: string,
    dto: CreateSlotsDto,
  ): Promise<{ created: number }> {
    const slots = this.buildSlots(doctorId, dto, dto.slotMinutes);
    return this.withOverlapSafety(async (tx) => {
      if (await this.overlapsStored(tx, doctorId, slots)) {
        throw new ConflictException(OVERLAP_MESSAGE);
      }
      const { count } = await tx.slot.createMany({ data: slots });
      return { created: count };
    });
  }

  /**
   * Publishes many windows at once, all or nothing on validation. Windows that overlap
   * stored slots, or an earlier window in the same request, are skipped and counted.
   */
  async publishMany(
    doctorId: string,
    dto: CreateSlotsBatchDto,
  ): Promise<{ created: number; skipped: number }> {
    const windows = dto.windows.map((w) =>
      this.buildSlots(doctorId, w, dto.slotMinutes),
    );
    return this.withOverlapSafety(async (tx) => {
      const accepted: SlotRow[][] = [];
      for (const slots of windows) {
        const clashesWithBatch = accepted.some((other) =>
          rangesOverlap(slots, other),
        );
        if (
          !clashesWithBatch &&
          !(await this.overlapsStored(tx, doctorId, slots))
        ) {
          accepted.push(slots);
        }
      }
      const { count } = await tx.slot.createMany({ data: accepted.flat() });
      return { created: count, skipped: windows.length - accepted.length };
    });
  }

  /** Deletes an open slot. Booked slots must be cancelled first. */
  async remove(doctorId: string, slotId: string): Promise<void> {
    // Conditional delete: a booking that lands first flips the slot to BOOKED and wins.
    const { count } = await this.prisma.slot.deleteMany({
      where: { id: slotId, doctorId, status: SlotStatus.AVAILABLE },
    });
    if (count > 0) return;
    const exists = await this.prisma.slot.count({
      where: { id: slotId, doctorId },
    });
    if (!exists) throw new NotFoundException('Slot not found');
    throw new ConflictException(
      'This slot is booked. Cancel the appointment first.',
    );
  }

  /** Validates one window and splits it into whole slots. */
  private buildSlots(
    doctorId: string,
    window: SlotWindowDto,
    slotMinutes: number,
  ): SlotRow[] {
    const start = new Date(window.startsAt).getTime();
    const end = new Date(window.endsAt).getTime();

    if (end <= start) {
      throw new BadRequestException('endsAt must be after startsAt');
    }
    if (start <= Date.now()) {
      throw new BadRequestException('startsAt must be in the future');
    }
    if (end - start > MAX_WINDOW_MS) {
      throw new BadRequestException('A window can be at most 12 hours long');
    }

    const step = slotMinutes * MINUTE_MS;
    const slots: SlotRow[] = [];
    for (let t = start; t + step <= end; t += step) {
      slots.push({
        doctorId,
        startsAt: new Date(t),
        endsAt: new Date(t + step),
      });
    }
    if (slots.length === 0) {
      throw new BadRequestException('Window is shorter than one slot');
    }
    return slots;
  }

  private async overlapsStored(
    tx: Prisma.TransactionClient,
    doctorId: string,
    slots: SlotRow[],
  ): Promise<boolean> {
    const overlapping = await tx.slot.count({
      where: {
        doctorId,
        startsAt: { lt: slots[slots.length - 1].endsAt },
        endsAt: { gt: slots[0].startsAt },
      },
    });
    return overlapping > 0;
  }

  /**
   * Runs a publish in one transaction. The overlap pre-check gives a friendly 409; if a
   * concurrent publish slips past it, the database's constraints reject the insert and
   * that becomes the same 409.
   */
  private async withOverlapSafety<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(work);
    } catch (e) {
      if (isOverlapViolation(e)) throw new ConflictException(OVERLAP_MESSAGE);
      throw e;
    }
  }
}

/**
 * The exclusion constraint slots_no_overlap (SQLSTATE 23P01), which Prisma doesn't model and
 * reports only as an unknown error, or the UNIQUE (doctor_id, starts_at) index (P2002).
 */
function isOverlapViolation(e: unknown): boolean {
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    return e.code === 'P2002';
  }
  return (
    e instanceof Prisma.PrismaClientUnknownRequestError &&
    e.message.includes('23P01') &&
    e.message.includes('slots_no_overlap')
  );
}

const rangesOverlap = (a: SlotRow[], b: SlotRow[]): boolean =>
  a[0].startsAt < b[b.length - 1].endsAt &&
  b[0].startsAt < a[a.length - 1].endsAt;
