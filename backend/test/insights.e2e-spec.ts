import { AppointmentStatus, SlotStatus } from '@prisma/client';
import { bearer, startApp, type Session, type TestContext } from './helpers.js';

interface Insights {
  totals: {
    booked: number;
    completed: number;
    noShow: number;
    cancelled: number;
    noShowRate: number | null;
  };
  perDay: {
    date: string;
    completed: number;
    noShow: number;
    cancelled: number;
    upcoming: number;
  }[];
  heatmap: { weekday: number; hour: number; count: number }[];
}

const TZ = 'Asia/Kolkata'; // UTC+05:30, no daylight saving
const DAY_MS = 86_400_000;

/** Midnight UTC `days` from today, plus `hours`. */
const utc = (days: number, hours: number) => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return new Date(d.getTime() + days * DAY_MS + hours * 3_600_000);
};
const localDate = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); // YYYY-MM-DD

describe('GET /insights (e2e)', () => {
  let t: TestContext;
  let doctor: Session;
  let patient: Session;

  const visit = async (startsAt: Date, status: AppointmentStatus) => {
    const slot = await t.prisma.slot.create({
      data: {
        doctorId: doctor.userId,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 30 * 60_000),
        status:
          status === AppointmentStatus.CANCELLED
            ? SlotStatus.AVAILABLE
            : SlotStatus.BOOKED,
      },
    });
    await t.prisma.appointment.create({
      data: { slotId: slot.id, patientId: patient.userId, status },
    });
  };

  const insights = (session: Session, query: Record<string, string>) =>
    t.http().get('/api/insights').set(bearer(session)).query(query);

  // 09:30, 10:30 and 11:30 in Kolkata five days ago; 01:30 Kolkata time on the day after "3 days ago" (UTC).
  const completed1 = utc(-5, 4);
  const noShow = utc(-5, 5);
  const cancelled = utc(-5, 6);
  const lateNight = utc(-3, 20);
  const from = utc(-7, 0);

  beforeAll(async () => {
    t = await startApp('insights');
    doctor = await t.register('DOCTOR', 'Dr. Insight');
    patient = await t.register('PATIENT', 'Pat Insight');
    await visit(completed1, AppointmentStatus.COMPLETED);
    await visit(noShow, AppointmentStatus.NO_SHOW);
    await visit(cancelled, AppointmentStatus.CANCELLED);
    await visit(lateNight, AppointmentStatus.COMPLETED);
    await visit(utc(2, 4), AppointmentStatus.CONFIRMED); // after `to`: not counted
  });

  afterAll(() => t?.close());

  it('totals the visits in the range', async () => {
    const res = await insights(doctor, {
      from: from.toISOString(),
      to: new Date().toISOString(),
      tz: TZ,
    }).expect(200);
    expect((res.body as Insights).totals).toEqual({
      booked: 3,
      completed: 2,
      noShow: 1,
      cancelled: 1,
      noShowRate: 1 / 3,
    });
  });

  it("buckets days in the doctor's time zone and includes empty days", async () => {
    const res = await insights(doctor, {
      from: from.toISOString(),
      to: new Date().toISOString(),
      tz: TZ,
    }).expect(200);
    const { perDay } = res.body as Insights;

    expect(perDay[0].date).toBe(localDate(from));
    expect(perDay[perDay.length - 1].date).toBe(localDate(new Date()));
    const dates = perDay.map((d) => d.date);
    expect(new Set(dates).size).toBe(dates.length);

    expect(perDay.find((d) => d.date === localDate(completed1))).toEqual({
      date: localDate(completed1),
      completed: 1,
      noShow: 1,
      cancelled: 1,
      upcoming: 0,
    });
    // 20:00 UTC is 01:30 the next day in Kolkata.
    const nextDay = localDate(lateNight);
    expect(nextDay).not.toBe(
      new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC' }).format(lateNight),
    );
    expect(perDay.find((d) => d.date === nextDay)?.completed).toBe(1);
  });

  it('counts live visits by local weekday and hour', async () => {
    const res = await insights(doctor, {
      from: from.toISOString(),
      to: new Date().toISOString(),
      tz: TZ,
    }).expect(200);
    const cell = (d: Date) => {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: TZ,
        weekday: 'short',
        hour: 'numeric',
        hourCycle: 'h23',
      }).formatToParts(d);
      const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(
        parts.find((p) => p.type === 'weekday')?.value ?? '',
      );
      const hour = Number(parts.find((p) => p.type === 'hour')?.value);
      return { weekday, hour, count: 1 };
    };
    const { heatmap } = res.body as Insights;
    expect(heatmap).toHaveLength(3);
    expect(heatmap).toEqual(
      expect.arrayContaining([cell(completed1), cell(noShow), cell(lateNight)]),
    );
  });

  it('defaults to the last 30 days in UTC', async () => {
    const res = await insights(doctor, {}).expect(200);
    const body = res.body as Insights;
    expect(body.perDay.length).toBeGreaterThanOrEqual(30);
    expect(body.perDay.length).toBeLessThanOrEqual(31);
    expect(body.totals.booked).toBe(3);
  });

  it('reports no rate when no visit has an outcome yet', async () => {
    const res = await insights(doctor, {
      from: utc(1, 0).toISOString(),
      to: utc(5, 0).toISOString(),
    }).expect(200);
    expect((res.body as Insights).totals).toMatchObject({
      booked: 1,
      noShowRate: null,
    });
  });

  it('validates the time zone and range', async () => {
    await insights(doctor, { tz: 'Mars/Olympus_Mons' }).expect(400);
    await insights(doctor, {
      from: utc(-100, 0).toISOString(),
      to: utc(0, 0).toISOString(),
    }).expect(400);
    await insights(doctor, {
      from: utc(0, 0).toISOString(),
      to: utc(-1, 0).toISOString(),
    }).expect(400);
  });

  it('is for doctors only', async () => {
    await insights(patient, {}).expect(403);
    await t.http().get('/api/insights').expect(401);
  });
});
