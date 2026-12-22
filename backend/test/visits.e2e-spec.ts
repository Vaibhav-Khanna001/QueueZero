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
  notes?: string | null;
  outcomeAt?: string | null;
  patient?: { id: string; name: string };
  slot: { startsAt: string };
}

describe('Visit outcomes, notes and patient history (e2e)', () => {
  let t: TestContext;
  let doctor: Session;
  let otherDoctor: Session;
  let patient: Session;
  let pastId: string; // a confirmed visit that started 2 hours ago
  let cancelledId: string; // a cancelled visit from yesterday
  let futureId: string; // a confirmed visit 3 days ahead

  /** A slot for `doctor` with an appointment by `patient`, written straight to the database. */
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
    const appointment = await t.prisma.appointment.create({
      data: {
        slotId: slot.id,
        patientId: patient.userId,
        status,
        reason: 'Check-up',
      },
    });
    return appointment.id;
  };

  const outcome = (session: Session, id: string, status: string) =>
    t
      .http()
      .patch(`/api/appointments/${id}/outcome`)
      .set(bearer(session))
      .send({ status });

  const notes = (session: Session, id: string, value: unknown) =>
    t
      .http()
      .patch(`/api/appointments/${id}/notes`)
      .set(bearer(session))
      .send({ notes: value });

  beforeAll(async () => {
    t = await startApp('visits');
    doctor = await t.register('DOCTOR', 'Dr. Visit');
    otherDoctor = await t.register('DOCTOR', 'Dr. Other');
    patient = await t.register('PATIENT', 'Pat Visit');
    pastId = await visit(hoursFromNow(-2), AppointmentStatus.CONFIRMED);
    cancelledId = await visit(hoursFromNow(-24), AppointmentStatus.CANCELLED);
    futureId = await visit(hoursFromNow(72), AppointmentStatus.CONFIRMED);
  });

  afterAll(() => t?.close());

  describe('PATCH /appointments/:id/outcome', () => {
    it('lets the doctor mark a visit that has started as completed, then correct it to no-show', async () => {
      const done = await outcome(doctor, pastId, 'COMPLETED').expect(200);
      const body = done.body as AppointmentBody;
      expect(body).toMatchObject({
        id: pastId,
        status: 'COMPLETED',
        patient: { id: patient.userId, name: 'Pat Visit' },
      });
      expect(body.outcomeAt).toEqual(expect.any(String));

      await outcome(doctor, pastId, 'NO_SHOW')
        .expect(200)
        .expect((res) =>
          expect((res.body as AppointmentBody).status).toBe('NO_SHOW'),
        );
      await outcome(doctor, pastId, 'COMPLETED').expect(200);
    });

    it('refuses a visit that has not started yet', async () => {
      const res = await outcome(doctor, futureId, 'COMPLETED').expect(409);
      expect((res.body as { message: string }).message).toBe(
        'This visit has not started yet',
      );
    });

    it('refuses a cancelled visit', () =>
      outcome(doctor, cancelledId, 'NO_SHOW').expect(409));

    it('accepts only COMPLETED or NO_SHOW', () =>
      outcome(doctor, pastId, 'CANCELLED').expect(400));

    it("hides another doctor's appointment (404) and refuses patients (403)", async () => {
      await outcome(otherDoctor, pastId, 'COMPLETED').expect(404);
      await outcome(patient, pastId, 'COMPLETED').expect(403);
    });
  });

  describe('PATCH /appointments/:id/notes', () => {
    it('saves trimmed notes and clears them with an empty string', async () => {
      await notes(doctor, pastId, '  Prescribed rest.  ')
        .expect(200)
        .expect((res) =>
          expect((res.body as AppointmentBody).notes).toBe('Prescribed rest.'),
        );
      await notes(doctor, futureId, 'Bring old reports')
        .expect(200)
        .expect((res) =>
          expect((res.body as AppointmentBody).notes).toBe('Bring old reports'),
        );
      await notes(doctor, futureId, '')
        .expect(200)
        .expect((res) =>
          expect((res.body as AppointmentBody).notes).toBeNull(),
        );
    });

    it('validates the notes', async () => {
      await notes(doctor, pastId, 'x'.repeat(2001)).expect(400);
      await notes(doctor, pastId, null).expect(400);
    });

    it('refuses cancelled visits, other doctors and patients', async () => {
      await notes(doctor, cancelledId, 'Too late').expect(409);
      await notes(otherDoctor, pastId, 'Not mine').expect(404);
      await notes(patient, pastId, 'Mine?').expect(403);
    });
  });

  describe('GET /appointments/me', () => {
    it('never shows the doctor notes to the patient', async () => {
      const res = await t
        .http()
        .get('/api/appointments/me')
        .set(bearer(patient))
        .expect(200);
      const list = res.body as AppointmentBody[];
      expect(list).toHaveLength(3);
      for (const a of list) expect(a).not.toHaveProperty('notes');
    });

    it('shows the notes to the doctor', async () => {
      const res = await t
        .http()
        .get('/api/appointments/me')
        .set(bearer(doctor))
        .expect(200);
      const past = (res.body as AppointmentBody[]).find((a) => a.id === pastId);
      expect(past?.notes).toBe('Prescribed rest.');
    });

    it('filters by slot start with from and to', async () => {
      const res = await t
        .http()
        .get('/api/appointments/me')
        .set(bearer(doctor))
        .query({
          from: hoursFromNow(48).toISOString(),
          to: hoursFromNow(96).toISOString(),
        })
        .expect(200);
      expect((res.body as AppointmentBody[]).map((a) => a.id)).toEqual([
        futureId,
      ]);
    });

    it('rejects a range that ends before it starts', () =>
      t
        .http()
        .get('/api/appointments/me')
        .set(bearer(doctor))
        .query({
          from: hoursFromNow(2).toISOString(),
          to: hoursFromNow(1).toISOString(),
        })
        .expect(400));
  });

  describe('PATCH /appointments/:id/cancel', () => {
    it('refuses to cancel a visit that already has an outcome', () =>
      t
        .http()
        .patch(`/api/appointments/${pastId}/cancel`)
        .set(bearer(patient))
        .expect(409));
  });

  describe('GET /patients/:id/appointments', () => {
    it("gives the doctor the patient's visits with them, newest first, with notes", async () => {
      const res = await t
        .http()
        .get(`/api/patients/${patient.userId}/appointments`)
        .set(bearer(doctor))
        .expect(200);
      const list = res.body as AppointmentBody[];
      expect(list.map((a) => a.id)).toEqual([futureId, pastId, cancelledId]);
      expect(list[1]).toMatchObject({
        status: 'COMPLETED',
        notes: 'Prescribed rest.',
      });
    });

    it('is 404 for a doctor the patient never booked, and 403 for patients', async () => {
      await t
        .http()
        .get(`/api/patients/${patient.userId}/appointments`)
        .set(bearer(otherDoctor))
        .expect(404);
      await t
        .http()
        .get(`/api/patients/${patient.userId}/appointments`)
        .set(bearer(patient))
        .expect(403);
    });
  });
});
