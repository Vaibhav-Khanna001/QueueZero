import { AppointmentStatus, SlotStatus } from '@prisma/client';
import {
  hoursFromNow,
  startApp,
  type Session,
  type TestContext,
} from './helpers.js';

interface DoctorBody {
  id: string;
  name: string;
  rating: { average: number | null; count: number };
  nextAvailableAt: string | null;
}

interface ReviewBody {
  rating: number;
  comment: string | null;
  reviewedAt: string;
  patientName: string;
}

describe('Doctor directory with ratings and reviews (e2e)', () => {
  let t: TestContext;
  let rated: Session;
  let fresh: Session;
  let patient: Session;
  const nextOpen = hoursFromNow(30);

  const slot = (doctorId: string, startsAt: Date, status: SlotStatus) =>
    t.prisma.slot.create({
      data: {
        doctorId,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 30 * 60_000),
        status,
      },
    });

  const reviewedVisit = async (
    hoursAgo: number,
    rating: number,
    review: string | null,
  ) => {
    const s = await slot(
      rated.userId,
      hoursFromNow(-hoursAgo),
      SlotStatus.BOOKED,
    );
    await t.prisma.appointment.create({
      data: {
        slotId: s.id,
        patientId: patient.userId,
        status: AppointmentStatus.COMPLETED,
        rating,
        review,
        reviewedAt: hoursFromNow(-hoursAgo + 1),
      },
    });
  };

  beforeAll(async () => {
    t = await startApp('directory');
    rated = await t.register('DOCTOR', 'Dr. Rated');
    fresh = await t.register('DOCTOR', 'Dr. Fresh');
    patient = await t.register('PATIENT', 'Priya Kapoor');
    await reviewedVisit(72, 4, 'Good');
    await reviewedVisit(24, 5, 'Explained everything clearly');
    await slot(rated.userId, hoursFromNow(-2), SlotStatus.AVAILABLE); // past: not "next"
    await slot(rated.userId, hoursFromNow(60), SlotStatus.AVAILABLE);
    await slot(rated.userId, nextOpen, SlotStatus.AVAILABLE);
    await slot(rated.userId, hoursFromNow(10), SlotStatus.BOOKED); // booked: not "next"
  });

  afterAll(() => t?.close());

  const directory = async () => {
    const res = await t.http().get('/api/doctors').expect(200);
    return res.body as DoctorBody[];
  };

  it('adds the average rating and the next open slot to each doctor', async () => {
    const list = await directory();
    expect(list.find((d) => d.id === rated.userId)).toEqual({
      id: rated.userId,
      name: 'Dr. Rated',
      specialization: 'General Physician',
      rating: { average: 4.5, count: 2 },
      nextAvailableAt: nextOpen.toISOString(),
    });
    expect(list.find((d) => d.id === fresh.userId)).toMatchObject({
      rating: { average: null, count: 0 },
      nextAvailableAt: null,
    });
  });

  it('lists the latest reviews with the patient first name only', async () => {
    const res = await t
      .http()
      .get(`/api/doctors/${rated.userId}/reviews`)
      .expect(200);
    const reviews = res.body as ReviewBody[];
    expect(reviews.map((r) => [r.rating, r.comment, r.patientName])).toEqual([
      [5, 'Explained everything clearly', 'Priya'],
      [4, 'Good', 'Priya'],
    ]);
    expect(JSON.stringify(reviews)).not.toContain('Kapoor');
  });

  it('is 404 for an id that is not a doctor, and 400 for a bad id', async () => {
    await t.http().get(`/api/doctors/${patient.userId}/reviews`).expect(404);
    await t.http().get('/api/doctors/nope/reviews').expect(400);
  });
});
