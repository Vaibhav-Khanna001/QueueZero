import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppointmentStatus } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const PATIENTS = 25;
const PASSWORD = 'Passw0rd!123';
const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const emailDomain = `race-${runId}.example.com`;

interface Session {
  token: string;
  userId: string;
}

interface SlotBody {
  id: string;
  status: 'AVAILABLE' | 'BOOKED';
}

describe('Booking under concurrency (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let doctor: Session;
  let patients: Session[];
  let slotId: string;

  const api = () => request(app.getHttpServer());

  const register = async (
    role: 'DOCTOR' | 'PATIENT',
    n: number,
  ): Promise<Session> => {
    const res = await api()
      .post('/api/auth/register')
      .send({
        name: `${role === 'DOCTOR' ? 'Dr. Race' : 'Race Patient'} ${n}`,
        email: `${role.toLowerCase()}${n}@${emailDomain}`,
        password: PASSWORD,
        role,
        ...(role === 'DOCTOR' && { specialization: 'General Physician' }),
      })
      .expect(201);
    const body = res.body as { accessToken: string; user: { id: string } };
    return { token: body.accessToken, userId: body.user.id };
  };

  const book = (patient: Session) =>
    api()
      .post('/api/appointments')
      .set('Authorization', `Bearer ${patient.token}`)
      .send({ slotId });

  const slotStatus = async (): Promise<SlotBody['status'] | undefined> => {
    const res = await api()
      .get(`/api/doctors/${doctor.userId}/slots`)
      .query({ from: window.startsAt, to: window.endsAt });
    return (res.body as SlotBody[]).find((s) => s.id === slotId)?.status;
  };

  // A one-hour window, 30 days ahead, so it never collides with "now".
  const start = new Date();
  start.setUTCDate(start.getUTCDate() + 30);
  start.setUTCHours(9, 0, 0, 0);
  const window = {
    startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + 60 * 60_000).toISOString(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    // Listen on a real port so concurrent requests share one server.
    await app.listen(0);
    prisma = app.get(PrismaService);

    doctor = await register('DOCTOR', 0);
    patients = await Promise.all(
      Array.from({ length: PATIENTS }, (_, i) => register('PATIENT', i + 1)),
    );

    await api()
      .post('/api/slots')
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({ ...window, slotMinutes: 30 })
      .expect(201, { created: 2 });

    const slots = await api()
      .get(`/api/doctors/${doctor.userId}/slots`)
      .query({ from: window.startsAt, to: window.endsAt })
      .expect(200);
    slotId = (slots.body as SlotBody[])[0].id;
  });

  afterAll(async () => {
    // Deleting the users cascades to their slots and appointments.
    await prisma?.user.deleteMany({
      where: { email: { endsWith: `@${emailDomain}` } },
    });
    await app?.close();
  });

  it(`lets exactly one of ${PATIENTS} simultaneous bookings for the same slot succeed`, async () => {
    const responses = await Promise.all(patients.map(book));
    const statuses = responses.map((r) => r.status);

    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(PATIENTS - 1);

    // The database agrees: one confirmed appointment, and the slot is booked.
    const confirmed = await prisma.appointment.count({
      where: { slotId, status: AppointmentStatus.CONFIRMED },
    });
    expect(confirmed).toBe(1);
    expect(await slotStatus()).toBe('BOOKED');
  });

  it('frees the slot on cancel so another patient can book it', async () => {
    const winner = await prisma.appointment.findFirstOrThrow({
      where: { slotId, status: AppointmentStatus.CONFIRMED },
    });
    const owner = patients.find((p) => p.userId === winner.patientId);
    const other = patients.find((p) => p.userId !== winner.patientId);
    if (!owner || !other) throw new Error('test setup: patients not found');

    const cancelled = await api()
      .patch(`/api/appointments/${winner.id}/cancel`)
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);
    expect(cancelled.body).toMatchObject({
      id: winner.id,
      status: 'CANCELLED',
    });
    expect(await slotStatus()).toBe('AVAILABLE');

    const rebooked = await book(other).expect(201);
    expect(rebooked.body).toMatchObject({ status: 'CONFIRMED', slotId });

    // Cancelled history is kept; still only one confirmed appointment.
    expect(await prisma.appointment.count({ where: { slotId } })).toBe(2);
    expect(
      await prisma.appointment.count({
        where: { slotId, status: AppointmentStatus.CONFIRMED },
      }),
    ).toBe(1);
  });
});
