import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { InsightsQuery } from './dto/insights.query.js';

const DAY_MS = 86_400_000;
const DEFAULT_DAYS = 30;
const MAX_DAYS = 92;

export interface DayInsight {
  /** Local date in the requested time zone, YYYY-MM-DD. */
  date: string;
  completed: number;
  noShow: number;
  cancelled: number;
  /** Still confirmed: the visit hasn't been marked yet. */
  upcoming: number;
}

export interface HeatmapCell {
  /** 0 = Sunday ... 6 = Saturday, in the requested time zone. */
  weekday: number;
  hour: number;
  count: number;
}

export interface Insights {
  totals: {
    booked: number;
    completed: number;
    noShow: number;
    cancelled: number;
    /** No-shows among visits with an outcome; null when there are none. */
    noShowRate: number | null;
  };
  perDay: DayInsight[];
  heatmap: HeatmapCell[];
}

@Injectable()
export class InsightsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Visit trends for one doctor, grouped in SQL by local day and by local weekday and hour. */
  async forDoctor(doctorId: string, query: InsightsQuery): Promise<Insights> {
    const to = query.to ? new Date(query.to) : new Date();
    const from = query.from
      ? new Date(query.from)
      : new Date(to.getTime() - DEFAULT_DAYS * DAY_MS);
    const tz = query.tz ?? 'UTC';
    if (to <= from) throw new BadRequestException('to must be after from');
    if (to.getTime() - from.getTime() > MAX_DAYS * DAY_MS) {
      throw new BadRequestException(
        `The range can be at most ${MAX_DAYS} days`,
      );
    }

    // Every local day in the range, so empty days show as zeros.
    const perDay = await this.prisma.$queryRaw<DayInsight[]>`
      WITH days AS (
        SELECT generate_series(
          (${from}::timestamptz AT TIME ZONE ${tz})::date,
          ((${to}::timestamptz - interval '1 millisecond') AT TIME ZONE ${tz})::date,
          interval '1 day'
        )::date AS day
      ), visits AS (
        SELECT (s.starts_at AT TIME ZONE ${tz})::date AS day, a.status
        FROM appointments a
        JOIN slots s ON s.id = a.slot_id
        WHERE s.doctor_id = ${doctorId}::uuid
          AND s.starts_at >= ${from} AND s.starts_at < ${to}
      )
      SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
             count(*) FILTER (WHERE v.status = 'COMPLETED')::int AS completed,
             count(*) FILTER (WHERE v.status = 'NO_SHOW')::int AS "noShow",
             count(*) FILTER (WHERE v.status = 'CANCELLED')::int AS cancelled,
             count(*) FILTER (WHERE v.status = 'CONFIRMED')::int AS upcoming
      FROM days d
      LEFT JOIN visits v ON v.day = d.day
      GROUP BY d.day
      ORDER BY d.day`;

    const heatmap = await this.prisma.$queryRaw<HeatmapCell[]>`
      SELECT extract(dow FROM s.starts_at AT TIME ZONE ${tz})::int AS weekday,
             extract(hour FROM s.starts_at AT TIME ZONE ${tz})::int AS hour,
             count(*)::int AS count
      FROM appointments a
      JOIN slots s ON s.id = a.slot_id
      WHERE s.doctor_id = ${doctorId}::uuid
        AND s.starts_at >= ${from} AND s.starts_at < ${to}
        AND a.status <> 'CANCELLED'
      GROUP BY 1, 2
      ORDER BY 1, 2`;

    const sum = (key: keyof Omit<DayInsight, 'date'>) =>
      perDay.reduce((total, day) => total + day[key], 0);
    const completed = sum('completed');
    const noShow = sum('noShow');
    const withOutcome = completed + noShow;
    return {
      totals: {
        booked: withOutcome + sum('upcoming'),
        completed,
        noShow,
        cancelled: sum('cancelled'),
        noShowRate: withOutcome === 0 ? null : noShow / withOutcome,
      },
      perDay,
      heatmap,
    };
  }
}
