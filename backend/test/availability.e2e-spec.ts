import { SlotStatus } from '@prisma/client';
import {
  bearer,
  hoursFromNow,
  startApp,
  type Session,
  type TestContext,
} from './helpers.js';

interface SlotBody {
  id: string;
  startsAt: string;
  status: string;
}

const DAY_H = 24;

/** A one-hour window starting `days` days from now at the same whole hour. */
const window = (days: number, hours = 1) => {
  const start = hoursFromNow(days * DAY_H);
  return {
    startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + hours * 3_600_000).toISOString(),
  };
};

describe('Managing availability (e2e)', () => {
  let t: TestContext;
  let doctor: Session;
  let otherDoctor: Session;
  let patient: Session;

  const batch = (session: Session, body: object) =>
    t.http().post('/api/slots/batch').set(bearer(session)).send(body);

  const slotsOn = async (days: number): Promise<SlotBody[]> => {
    const w = window(days);
    const res = await t
      .http()
      .get(`/api/doctors/${doctor.userId}/slots`)
      .query({ from: w.startsAt, to: w.endsAt })
      .expect(200);
    return res.body as SlotBody[];
  };

  beforeAll(async () => {
    t = await startApp('availability');
    doctor = await t.register('DOCTOR', 'Dr. Avail');
    otherDoctor = await t.register('DOCTOR', 'Dr. Else');
    patient = await t.register('PATIENT', 'Pat Avail');
  });

  afterAll(() => t?.close());

  describe('POST /slots/batch', () => {
    it('publishes every window and reports how many slots it created', () =>
      batch(doctor, {
        windows: [window(10), window(11), window(12)],
        slotMinutes: 30,
      }).expect(201, { created: 6, skipped: 0 }));

    it('skips windows that overlap existing slots or each other, and creates the rest', () =>
      batch(doctor, {
        windows: [window(10), window(13), window(13), window(14)],
        slotMinutes: 30,
      }).expect(201, { created: 4, skipped: 2 }));

    it('applies the single-window rules to every window', async () => {
      const valid = window(20);
      await batch(doctor, {
        windows: [valid, { startsAt: valid.endsAt, endsAt: valid.startsAt }],
        slotMinutes: 30,
      }).expect(400);
      await batch(doctor, {
        windows: [window(-1)],
        slotMinutes: 30,
      }).expect(400);
      await batch(doctor, {
        windows: [window(21, 13)],
        slotMinutes: 30,
      }).expect(400);
      // Nothing from a rejected request was saved.
      expect(await slotsOn(20)).toHaveLength(0);
    });

    it('validates the body', async () => {
      await batch(doctor, { windows: [], slotMinutes: 30 }).expect(400);
      await batch(doctor, {
        windows: Array.from({ length: 32 }, (_, i) => window(30 + i)),
        slotMinutes: 30,
      }).expect(400);
      await batch(doctor, {
        windows: [{ startsAt: 'tomorrow', endsAt: 'later' }],
        slotMinutes: 30,
      }).expect(400);
      await batch(doctor, { windows: [window(25)], slotMinutes: 5 }).expect(
        400,
      );
    });

    it('is for doctors only', () =>
      batch(patient, { windows: [window(26)], slotMinutes: 30 }).expect(403));
  });

  describe('DELETE /slots/:id', () => {
    it('removes an open slot', async () => {
      const [first] = await slotsOn(10);
      await t
        .http()
        .delete(`/api/slots/${first.id}`)
        .set(bearer(doctor))
        .expect(204);
      expect((await slotsOn(10)).map((s) => s.id)).not.toContain(first.id);
    });

    it('refuses a booked slot', async () => {
      const [slot] = await slotsOn(11);
      await t
        .http()
        .post('/api/appointments')
        .set(bearer(patient))
        .send({ slotId: slot.id })
        .expect(201);
      const res = await t
        .http()
        .delete(`/api/slots/${slot.id}`)
        .set(bearer(doctor))
        .expect(409);
      expect((res.body as { message: string }).message).toBe(
        'This slot is booked. Cancel the appointment first.',
      );
      const stored = await t.prisma.slot.findUnique({ where: { id: slot.id } });
      expect(stored?.status).toBe(SlotStatus.BOOKED);
    });

    it("hides another doctor's slot (404), refuses patients (403) and bad ids (400)", async () => {
      const [, second] = await slotsOn(12);
      await t
        .http()
        .delete(`/api/slots/${second.id}`)
        .set(bearer(otherDoctor))
        .expect(404);
      await t
        .http()
        .delete(`/api/slots/${second.id}`)
        .set(bearer(patient))
        .expect(403);
      await t
        .http()
        .delete('/api/slots/not-a-uuid')
        .set(bearer(doctor))
        .expect(400);
    });
  });

  describe('overlap guarantee', () => {
    it('lets exactly one of many concurrent overlapping publishes through', async () => {
      // Ten windows that all overlap but start 5 minutes apart, so the unique start-time
      // index can't catch them: only the exclusion constraint can.
      const base = hoursFromNow(20 * DAY_H);
      const results = await Promise.all(
        Array.from({ length: 10 }, (_, i) => {
          const start = new Date(base.getTime() + i * 5 * 60_000);
          return t
            .http()
            .post('/api/slots')
            .set(bearer(doctor))
            .send({
              startsAt: start.toISOString(),
              endsAt: new Date(start.getTime() + 3_600_000).toISOString(),
              slotMinutes: 30,
            });
        }),
      );
      const codes = results.map((r) => r.status).sort((a, b) => a - b);
      expect(codes).toEqual([201, ...Array<number>(9).fill(409)]);

      const overlapping = await t.prisma.$queryRaw<{ n: bigint }[]>`
        SELECT count(*) AS n FROM slots a JOIN slots b
          ON a.doctor_id = b.doctor_id AND a.id < b.id
         AND tstzrange(a.starts_at, a.ends_at) && tstzrange(b.starts_at, b.ends_at)
        WHERE a.doctor_id = ${doctor.userId}::uuid`;
      expect(Number(overlapping[0].n)).toBe(0);
    });

    it('rejects an overlapping row even when written around the API', async () => {
      const start = hoursFromNow(21 * DAY_H);
      await t.prisma.slot.create({
        data: {
          doctorId: doctor.userId,
          startsAt: start,
          endsAt: new Date(start.getTime() + 1_800_000),
        },
      });
      await expect(
        t.prisma.slot.create({
          data: {
            doctorId: doctor.userId,
            startsAt: new Date(start.getTime() + 600_000),
            endsAt: new Date(start.getTime() + 2_400_000),
          },
        }),
      ).rejects.toThrow(/slots_no_overlap/);
      // Back-to-back slots touch but don't overlap, so they are allowed.
      await t.prisma.slot.create({
        data: {
          doctorId: doctor.userId,
          startsAt: new Date(start.getTime() + 1_800_000),
          endsAt: new Date(start.getTime() + 3_600_000),
        },
      });
    });
  });
});
