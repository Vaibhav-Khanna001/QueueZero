import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role, Slot } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { SlotRangeQuery } from './dto/slot-range.query.js';

const DEFAULT_RANGE_MS = 7 * 24 * 60 * 60 * 1000;

export type DoctorSummary = {
  id: string;
  name: string;
  specialization: string | null;
};
export type SlotView = Pick<Slot, 'id' | 'startsAt' | 'endsAt' | 'status'>;

@Injectable()
export class DoctorsService {
  constructor(private readonly prisma: PrismaService) {}

  list(): Promise<DoctorSummary[]> {
    return this.prisma.user.findMany({
      where: { role: Role.DOCTOR },
      select: { id: true, name: true, specialization: true },
      orderBy: { name: 'asc' },
    });
  }

  /** Slots with `from <= startsAt < to`, earliest first. */
  async slots(doctorId: string, query: SlotRangeQuery): Promise<SlotView[]> {
    const doctor = await this.prisma.user.findFirst({
      where: { id: doctorId, role: Role.DOCTOR },
      select: { id: true },
    });
    if (!doctor) throw new NotFoundException('Doctor not found');

    const from = query.from ? new Date(query.from) : new Date();
    const to = query.to
      ? new Date(query.to)
      : new Date(from.getTime() + DEFAULT_RANGE_MS);
    if (to <= from) throw new BadRequestException('to must be after from');

    return this.prisma.slot.findMany({
      where: { doctorId, startsAt: { gte: from, lt: to } },
      select: { id: true, startsAt: true, endsAt: true, status: true },
      orderBy: { startsAt: 'asc' },
    });
  }
}
