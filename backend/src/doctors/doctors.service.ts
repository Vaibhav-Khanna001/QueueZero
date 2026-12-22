import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role, Slot, SlotStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { SlotRangeQuery } from './dto/slot-range.query.js';

const DEFAULT_RANGE_MS = 7 * 24 * 60 * 60 * 1000;

export type DoctorSummary = {
  id: string;
  name: string;
  specialization: string | null;
};
export type DoctorListing = DoctorSummary & {
  /** Average stars (one decimal) over `count` reviews; null when there are none. */
  rating: { average: number | null; count: number };
  /** Start of the earliest open slot in the future, if any. */
  nextAvailableAt: Date | null;
};
export type SlotView = Pick<Slot, 'id' | 'startsAt' | 'endsAt' | 'status'>;
export type ReviewView = {
  rating: number;
  comment: string | null;
  reviewedAt: Date | null;
  /** First name only. */
  patientName: string;
};

@Injectable()
export class DoctorsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Every doctor, sorted by name, with their rating and next open slot (three queries, not one per doctor). */
  async list(): Promise<DoctorListing[]> {
    const [doctors, ratings, next] = await Promise.all([
      this.prisma.user.findMany({
        where: { role: Role.DOCTOR, ephemeral: false },
        select: { id: true, name: true, specialization: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.$queryRaw<
        { doctorId: string; average: number; count: number }[]
      >`
        SELECT s.doctor_id AS "doctorId", avg(a.rating)::float AS average, count(a.rating)::int AS count
        FROM appointments a
        JOIN slots s ON s.id = a.slot_id
        WHERE a.rating IS NOT NULL
        GROUP BY s.doctor_id`,
      this.prisma.slot.groupBy({
        by: ['doctorId'],
        where: { status: SlotStatus.AVAILABLE, startsAt: { gt: new Date() } },
        _min: { startsAt: true },
      }),
    ]);
    const ratingOf = new Map(ratings.map((r) => [r.doctorId, r]));
    const nextOf = new Map(next.map((n) => [n.doctorId, n._min.startsAt]));
    return doctors.map((d) => {
      const r = ratingOf.get(d.id);
      return {
        ...d,
        rating: {
          average: r ? Math.round(r.average * 10) / 10 : null,
          count: r?.count ?? 0,
        },
        nextAvailableAt: nextOf.get(d.id) ?? null,
      };
    });
  }

  /** The 10 latest reviews of a doctor, newest first, naming patients by first name only. */
  async reviews(doctorId: string): Promise<ReviewView[]> {
    await this.assertDoctor(doctorId);
    const rows = await this.prisma.appointment.findMany({
      where: { rating: { not: null }, slot: { doctorId } },
      select: {
        rating: true,
        review: true,
        reviewedAt: true,
        patient: { select: { name: true } },
      },
      orderBy: { reviewedAt: 'desc' },
      take: 10,
    });
    return rows.map((r) => ({
      rating: r.rating ?? 0,
      comment: r.review,
      reviewedAt: r.reviewedAt,
      patientName: r.patient.name.trim().split(/\s+/)[0],
    }));
  }

  /** Slots with `from <= startsAt < to`, earliest first. */
  async slots(doctorId: string, query: SlotRangeQuery): Promise<SlotView[]> {
    await this.assertDoctor(doctorId);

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

  private async assertDoctor(id: string): Promise<void> {
    const doctor = await this.prisma.user.findFirst({
      where: { id, role: Role.DOCTOR },
      select: { id: true },
    });
    if (!doctor) throw new NotFoundException('Doctor not found');
  }
}
