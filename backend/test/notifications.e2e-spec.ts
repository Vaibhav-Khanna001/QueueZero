import { AppointmentStatus, SlotStatus } from '@prisma/client';
import {
  bearer,
  hoursFromNow,
  startApp,
  type Session,
  type TestContext,
} from './helpers.js';

interface Item {
  id: string;
  type: string;
  actorName: string;
  startsAt: string;
  previousStartsAt: string | null;
  rating: number | null;
  readAt: string | null;
  userId?: string;
}
interface Feed {
  unread: number;
  items: Item[];
}

describe('Notifications (e2e)', () => {
  let t: TestContext;
  let doctor: Session;
  let patient: Session;
  let slots: string[];

  const feed = async (session: Session) =>
    (await t.http().get('/api/notifications').set(bearer(session)).expect(200))
      .body as Feed;

  const book = async (slotId: string) =>
    (
      await t
        .http()
        .post('/api/appointments')
        .set(bearer(patient))
        .send({ slotId })
        .expect(201)
    ).body as { id: string };

  beforeAll(async () => {
    t = await startApp('notifications');
    doctor = await t.register('DOCTOR', 'Dr. Notify');
    patient = await t.register('PATIENT', 'Meera Joshi');
    const start = hoursFromNow(24 * 9);
    await t
      .http()
      .post('/api/slots')
      .set(bearer(doctor))
      .send({
        startsAt: start.toISOString(),
        endsAt: new Date(start.getTime() + 3 * 3_600_000).toISOString(),
        slotMinutes: 30,
      })
      .expect(201);
    const res = await t
      .http()
      .get(`/api/doctors/${doctor.userId}/slots`)
      .query({ from: start.toISOString() })
      .expect(200);
    slots = (res.body as { id: string }[]).map((s) => s.id);
  });

  afterAll(() => t.close());

  it('requires a token', async () => {
    await t.http().get('/api/notifications').expect(401);
    await t.http().post('/api/notifications/read').expect(401);
  });

  it('tells the doctor about a booking, a reschedule and a cancellation', async () => {
    const booked = await book(slots[0]);
    let doc = await feed(doctor);
    expect(doc.unread).toBe(1);
    expect(doc.items[0]).toMatchObject({
      type: 'BOOKED',
      actorName: 'Meera Joshi',
      readAt: null,
    });
    expect(doc.items[0]).not.toHaveProperty('userId');

    const moved = (
      await t
        .http()
        .post(`/api/appointments/${booked.id}/reschedule`)
        .set(bearer(patient))
        .send({ slotId: slots[1] })
        .expect(201)
    ).body as { id: string; slot: { startsAt: string } };
    doc = await feed(doctor);
    expect(doc.unread).toBe(2);
    const [first] = doc.items;
    expect(first.type).toBe('RESCHEDULED');
    expect(first.startsAt).toBe(moved.slot.startsAt);
    expect(
      new Date(first.previousStartsAt ?? 0) < new Date(first.startsAt),
    ).toBe(true);

    await t
      .http()
      .patch(`/api/appointments/${moved.id}/cancel`)
      .set(bearer(patient))
      .expect(200);
    doc = await feed(doctor);
    expect(doc.items.map((i) => i.type)).toEqual([
      'CANCELLED',
      'RESCHEDULED',
      'BOOKED',
    ]);
    // The patient caused all three, so nothing lands in their own feed.
    expect((await feed(patient)).items).toHaveLength(0);
  });

  it('tells the patient when the doctor cancels', async () => {
    const { id } = await book(slots[2]);
    await t
      .http()
      .patch(`/api/appointments/${id}/cancel`)
      .set(bearer(doctor))
      .expect(200);
    const mine = await feed(patient);
    expect(mine.items[0]).toMatchObject({
      type: 'CANCELLED',
      actorName: 'Dr. Notify',
    });
  });

  it('writes nothing when the change is refused', async () => {
    const { id } = await book(slots[3]);
    const before = (await feed(doctor)).items.length;
    // A second booking of the same slot fails, and so does a duplicate cancel.
    await t
      .http()
      .post('/api/appointments')
      .set(bearer(patient))
      .send({ slotId: slots[3] })
      .expect(409);
    await t
      .http()
      .patch(`/api/appointments/${id}/cancel`)
      .set(bearer(patient))
      .expect(200);
    await t
      .http()
      .patch(`/api/appointments/${id}/cancel`)
      .set(bearer(patient))
      .expect(409);
    expect((await feed(doctor)).items.length).toBe(before + 1);
  });

  it('tells the patient about the outcome once and the doctor about the review', async () => {
    // A visit that already happened, created directly (the API refuses past slots).
    const start = hoursFromNow(-30);
    const slot = await t.prisma.slot.create({
      data: {
        doctorId: doctor.userId,
        startsAt: start,
        endsAt: new Date(start.getTime() + 1_800_000),
        status: SlotStatus.BOOKED,
      },
    });
    const visit = await t.prisma.appointment.create({
      data: {
        slotId: slot.id,
        patientId: patient.userId,
        status: AppointmentStatus.CONFIRMED,
      },
    });
    const outcome = (status: string) =>
      t
        .http()
        .patch(`/api/appointments/${visit.id}/outcome`)
        .set(bearer(doctor))
        .send({ status })
        .expect(200);

    const before = (await feed(patient)).items.length;
    await outcome('NO_SHOW');
    await outcome('NO_SHOW'); // same value again: no new notification
    await outcome('COMPLETED');
    const mine = await feed(patient);
    expect(mine.items.length).toBe(before + 2);
    expect(mine.items.slice(0, 2).map((i) => i.type)).toEqual([
      'VISIT_COMPLETED',
      'VISIT_NO_SHOW',
    ]);

    await t
      .http()
      .post(`/api/appointments/${visit.id}/review`)
      .set(bearer(patient))
      .send({ rating: 5 })
      .expect(201);
    expect((await feed(doctor)).items[0]).toMatchObject({
      type: 'REVIEWED',
      actorName: 'Meera Joshi',
      rating: 5,
    });
  });

  it('marks everything read for the caller only', async () => {
    expect((await feed(doctor)).unread).toBeGreaterThan(0);
    const patientUnread = (await feed(patient)).unread;
    await t
      .http()
      .post('/api/notifications/read')
      .set(bearer(doctor))
      .expect(204);
    const doc = await feed(doctor);
    expect(doc.unread).toBe(0);
    expect(doc.items.every((i) => i.readAt !== null)).toBe(true);
    expect((await feed(patient)).unread).toBe(patientUnread);
  });
});
