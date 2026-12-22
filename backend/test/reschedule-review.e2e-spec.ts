import { AppointmentStatus, SlotStatus } from '@prisma/client';
import {
  bearer,
  hoursFromNow,
  startApp,
  type Session,
  type TestContext,
} from './helpers.js';

interface AppointmentBody {
  id: string;
  status: string;
  slotId: string;
  reason: string | null;
  rating?: number | null;
  review?: string | null;
  reviewedAt?: string | null;
}

describe('Rescheduling and reviews (e2e)', () => {
  let t: TestContext;
  let doctor: Session;
  let otherDoctor: Session;
  let patient: Session;
  let rival: Session;
  let slots: string[]; // six 30-minute slots of `doctor`, 10 days ahead
  let otherSlot: string;

  const publish = async (session: Session, days: number, hours: number) => {
    const start = hoursFromNow(days * 24);
    await t
      .http()
      .post('/api/slots')
      .set(bearer(session))
      .send({
        startsAt: start.toISOString(),
        endsAt: new Date(start.getTime() + hours * 3_600_000).toISOString(),
        slotMinutes: 30,
      })
      .expect(201);
    const res = await t
      .http()
      .get(`/api/doctors/${session.userId}/slots`)
      .query({
        from: start.toISOString(),
        to: new Date(start.getTime() + hours * 3_600_000).toISOString(),
      })
      .expect(200);
    return (res.body as { id: string }[]).map((s) => s.id);
  };

  const book = async (session: Session, slotId: string) => {
    const res = await t
      .http()
      .post('/api/appointments')
      .set(bearer(session))
      .send({ slotId, reason: 'Knee pain' })
      .expect(201);
    return (res.body as AppointmentBody).id;
  };

  const reschedule = (session: Session, id: string, slotId: string) =>
    t
      .http()
      .post(`/api/appointments/${id}/reschedule`)
      .set(bearer(session))
      .send({ slotId });

  const review = (session: Session, id: string, body: object) =>
    t
      .http()
      .post(`/api/appointments/${id}/review`)
      .set(bearer(session))
      .send(body);

  const statusOf = async (id: string) =>
    (await t.prisma.appointment.findUniqueOrThrow({ where: { id } })).status;
  const slotStatus = async (id: string) =>
    (await t.prisma.slot.findUniqueOrThrow({ where: { id } })).status;

  /** A visit in the past, written straight to the database. */
  const pastVisit = async (status: AppointmentStatus, hoursAgo: number) => {
    const startsAt = hoursFromNow(-hoursAgo);
    const slot = await t.prisma.slot.create({
      data: {
        doctorId: doctor.userId,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 30 * 60_000),
        status: SlotStatus.BOOKED,
      },
    });
    const a = await t.prisma.appointment.create({
      data: { slotId: slot.id, patientId: patient.userId, status },
    });
    return a.id;
  };

  beforeAll(async () => {
    t = await startApp('reschedule');
    doctor = await t.register('DOCTOR', 'Dr. Move');
    otherDoctor = await t.register('DOCTOR', 'Dr. Elsewhere');
    patient = await t.register('PATIENT', 'Pat Move');
    rival = await t.register('PATIENT', 'Rita Rival');
    slots = await publish(doctor, 10, 3);
    [otherSlot] = await publish(otherDoctor, 10, 1);
  });

  afterAll(() => t?.close());

  describe('POST /appointments/:id/reschedule', () => {
    let original: string;
    let moved: string;

    it('moves the booking to another slot of the same doctor in one step', async () => {
      original = await book(patient, slots[0]);
      const res = await reschedule(patient, original, slots[1]).expect(201);
      const body = res.body as AppointmentBody;
      expect(body).toMatchObject({
        status: 'CONFIRMED',
        slotId: slots[1],
        reason: 'Knee pain',
      });
      expect(body).not.toHaveProperty('notes');
      moved = body.id;

      expect(await statusOf(original)).toBe(AppointmentStatus.CANCELLED);
      expect(await slotStatus(slots[0])).toBe(SlotStatus.AVAILABLE);
      expect(await slotStatus(slots[1])).toBe(SlotStatus.BOOKED);
    });

    it('refuses an appointment that is no longer confirmed', () =>
      reschedule(patient, original, slots[2]).expect(409));

    it('changes nothing when the new slot is taken', async () => {
      await book(rival, slots[2]);
      const res = await reschedule(patient, moved, slots[2]).expect(409);
      expect((res.body as { message: string }).message).toBe(
        'Slot is no longer available',
      );
      expect(await statusOf(moved)).toBe(AppointmentStatus.CONFIRMED);
      expect(await slotStatus(slots[1])).toBe(SlotStatus.BOOKED);
    });

    it("refuses another doctor's slot and the same slot", async () => {
      await reschedule(patient, moved, otherSlot).expect(400);
      await reschedule(patient, moved, slots[1]).expect(400);
    });

    it('hides other patients\u2019 appointments and checks the input', async () => {
      await reschedule(rival, moved, slots[3]).expect(404);
      await reschedule(doctor, moved, slots[3]).expect(403);
      await reschedule(
        patient,
        moved,
        '00000000-0000-4000-8000-000000000000',
      ).expect(404);
      await reschedule(patient, moved, 'not-a-uuid').expect(400);
    });

    it('lets exactly one of two patients move onto the same free slot at once', async () => {
      const rivalBooking = await book(rival, slots[4]);
      const results = await Promise.all([
        reschedule(patient, moved, slots[5]),
        reschedule(rival, rivalBooking, slots[5]),
      ]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 409,
      ]);

      const loser = results[0].status === 409 ? moved : rivalBooking;
      expect(await statusOf(loser)).toBe(AppointmentStatus.CONFIRMED);
      expect(
        await t.prisma.appointment.count({
          where: { slotId: slots[5], status: AppointmentStatus.CONFIRMED },
        }),
      ).toBe(1);
    });
  });

  describe('POST /appointments/:id/review', () => {
    let completed: string;
    let notMarked: string;

    beforeAll(async () => {
      completed = await pastVisit(AppointmentStatus.COMPLETED, 48);
      notMarked = await pastVisit(AppointmentStatus.CONFIRMED, 24);
    });

    it('validates the rating and comment', async () => {
      for (const rating of [0, 6, 4.5, '5']) {
        await review(patient, completed, { rating }).expect(400);
      }
      await review(patient, completed, {
        rating: 4,
        comment: 'x'.repeat(501),
      }).expect(400);
    });

    it('saves one review of a completed visit', async () => {
      const res = await review(patient, completed, {
        rating: 5,
        comment: '  Very thorough.  ',
      }).expect(201);
      const body = res.body as AppointmentBody;
      expect(body).toMatchObject({
        id: completed,
        rating: 5,
        review: 'Very thorough.',
      });
      expect(body.reviewedAt).toEqual(expect.any(String));
      await review(patient, completed, { rating: 1 }).expect(409);
    });

    it('refuses visits that are not completed, other patients and doctors', async () => {
      await review(patient, notMarked, { rating: 4 }).expect(409);
      await review(rival, completed, { rating: 4 }).expect(404);
      await review(doctor, completed, { rating: 4 }).expect(403);
    });
  });
});
