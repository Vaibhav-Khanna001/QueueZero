import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateSlotsDto } from './dto/create-slots.dto.js';

const MINUTE_MS = 60_000;
const MAX_WINDOW_MS = 12 * 60 * MINUTE_MS;
const OVERLAP_MESSAGE = 'This window overlaps slots you have already published';

@Injectable()
export class SlotsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Splits an availability window into whole slots and stores them. */
  async publish(
    doctorId: string,
    dto: CreateSlotsDto,
  ): Promise<{ created: number }> {
    const start = new Date(dto.startsAt).getTime();
    const end = new Date(dto.endsAt).getTime();

    if (end <= start) {
      throw new BadRequestException('endsAt must be after startsAt');
    }
    if (start <= Date.now()) {
      throw new BadRequestException('startsAt must be in the future');
    }
    if (end - start > MAX_WINDOW_MS) {
      throw new BadRequestException('A window can be at most 12 hours long');
    }

    const step = dto.slotMinutes * MINUTE_MS;
    const slots: Prisma.SlotCreateManyInput[] = [];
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
    const firstStart = slots[0].startsAt;
    const lastEnd = slots[slots.length - 1].endsAt;

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Serialize publishes per doctor so two concurrent requests can't both pass the overlap check.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${doctorId}))`;

        const overlapping = await tx.slot.count({
          where: {
            doctorId,
            startsAt: { lt: lastEnd },
            endsAt: { gt: firstStart },
          },
        });
        if (overlapping > 0) throw new ConflictException(OVERLAP_MESSAGE);

        const { count } = await tx.slot.createMany({ data: slots });
        return { created: count };
      });
    } catch (e) {
      // Safety net: the (doctor_id, starts_at) unique index rejected a duplicate.
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException(OVERLAP_MESSAGE);
      }
      throw e;
    }
  }
}
