/**
 * Demo data: fifteen doctors and eight patients, with 60 days of visit history
 * (completed, no-show and cancelled visits, doctor notes, reviews) and 14 days of
 * slots ahead, about half of them booked.
 *
 * Idempotent: users are upserted by email, and only slots that don't exist yet are
 * created and filled. Every choice comes from a hash of the doctor and slot time, so
 * running it twice on the same day adds nothing; a day later it adds the new day ahead.
 *
 *   npm run seed
 */
import { randomUUID } from 'node:crypto';
import {
  AppointmentStatus,
  NotificationType,
  Prisma,
  PrismaClient,
  Role,
  SlotStatus,
} from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

const PASSWORD = 'Demo@1234';
const DOMAIN = 'queuezero.dev';

const doctors = [
  {
    name: 'Dr. Asha Rao',
    email: `doctor@${DOMAIN}`,
    specialization: 'General Physician',
  },
  {
    name: 'Dr. Kabir Mehta',
    email: `kabir@${DOMAIN}`,
    specialization: 'Dermatologist',
  },
  {
    name: 'Dr. Neha Iyer',
    email: `neha@${DOMAIN}`,
    specialization: 'Pediatrician',
  },
  {
    name: 'Dr. Rohan Kapoor',
    email: `rohan@${DOMAIN}`,
    specialization: 'Cardiologist',
  },
  {
    name: 'Dr. Priya Menon',
    email: `priya@${DOMAIN}`,
    specialization: 'Gynecologist',
  },
  {
    name: 'Dr. Vikram Singh',
    email: `vikram@${DOMAIN}`,
    specialization: 'Orthopedic Surgeon',
  },
  {
    name: 'Dr. Ananya Das',
    email: `ananya@${DOMAIN}`,
    specialization: 'Psychiatrist',
  },
  {
    name: 'Dr. Sameer Khan',
    email: `sameer@${DOMAIN}`,
    specialization: 'ENT Specialist',
  },
  {
    name: 'Dr. Farah Ali',
    email: `farah@${DOMAIN}`,
    specialization: 'Ophthalmologist',
  },
  {
    name: 'Dr. Aditya Joshi',
    email: `aditya@${DOMAIN}`,
    specialization: 'Neurologist',
  },
  {
    name: 'Dr. Ishita Banerjee',
    email: `ishita@${DOMAIN}`,
    specialization: 'Endocrinologist',
  },
  {
    name: 'Dr. Rahul Verma',
    email: `rahul@${DOMAIN}`,
    specialization: 'Gastroenterologist',
  },
  {
    name: 'Dr. Sneha Kulkarni',
    email: `sneha@${DOMAIN}`,
    specialization: 'Dentist',
  },
  {
    name: 'Dr. Imran Qureshi',
    email: `imran@${DOMAIN}`,
    specialization: 'Pulmonologist',
  },
  {
    name: 'Dr. Tara Fernandes',
    email: `tara@${DOMAIN}`,
    specialization: 'Nephrologist',
  },
];
const patient = { name: 'Riya Sharma', email: `patient@${DOMAIN}` };
const otherPatients = [
  { name: 'Aarav Patel', email: `aarav@${DOMAIN}` },
  { name: 'Ishita Verma', email: `ishita@${DOMAIN}` },
  { name: 'Rohit Nair', email: `rohit@${DOMAIN}` },
  { name: 'Sneha Kulkarni', email: `sneha@${DOMAIN}` },
  { name: 'Arjun Reddy', email: `arjun@${DOMAIN}` },
  { name: 'Pooja Desai', email: `pooja@${DOMAIN}` },
  { name: 'Karan Malhotra', email: `karan@${DOMAIN}` },
];

// 10:00–13:00 local time in 30-minute slots, Monday to Saturday.
const HISTORY_DAYS = 60;
const AHEAD_DAYS = 14;
const FIRST_HOUR = 10;
const LAST_HOUR = 13;
const SLOT_MINUTES = 30;
const SLOT_MS = SLOT_MINUTES * 60_000;
const HOUR_MS = 3_600_000;

const REASONS = [
  'Fever and sore throat for 3 days',
  'Follow-up on blood test results',
  'Persistent dry cough',
  'Routine check-up',
  'Headaches in the evenings',
  'Skin rash on both arms',
  'Lower back pain after travel',
  'Prescription renewal',
  'Trouble sleeping',
  null,
];
const NOTES = [
  'BP 120/80. Advised rest and fluids; review in a week if no better.',
  'Reports improved. Continue current medication for 2 more weeks.',
  'Ordered CBC and thyroid panel. Discuss results at next visit.',
  'Mild viral infection. Paracetamol as needed.',
  'Referred for physiotherapy, 6 sessions.',
  'Diet and exercise plan shared. Weight check in a month.',
  'No concerns found. Annual review recommended.',
  null,
];
const COMMENTS = [
  'Very thorough and explained everything clearly.',
  'On time and kind. Would book again.',
  'Listened patiently and the treatment worked.',
  'Quick and to the point.',
  'Waited a little, but the consultation was great.',
  'Helpful advice on follow-up care.',
  null,
  null,
];
const RATINGS = [5, 5, 5, 5, 4, 4, 4, 3, 5, 2];

/** A stable number in [0, 1) for a key (FNV-1a hash, then a mulberry32 step). */
function chance(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let t = (h + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = <T>(list: readonly T[], key: string): T =>
  list[Math.floor(chance(key) * list.length)];

async function upsertUser(
  data: { name: string; email: string; role: Role; specialization?: string },
  passwordHash: string,
) {
  const fields = {
    name: data.name,
    role: data.role,
    specialization: data.specialization ?? null,
    passwordHash,
  };
  return prisma.user.upsert({
    where: { email: data.email },
    update: fields,
    create: { email: data.email, ...fields },
  });
}

/** The grid of slots from `fromDay` to `toDay` days from today, local time, no Sundays. */
function gridSlots(doctorId: string, fromDay: number, toDay: number) {
  const slots: {
    id: string;
    doctorId: string;
    startsAt: Date;
    endsAt: Date;
  }[] = [];
  for (let day = fromDay; day <= toDay; day++) {
    const start = new Date();
    start.setDate(start.getDate() + day);
    if (start.getDay() === 0) continue;
    start.setHours(FIRST_HOUR, 0, 0, 0);
    const end = new Date(start);
    end.setHours(LAST_HOUR);
    for (let t = start.getTime(); t + SLOT_MS <= end.getTime(); t += SLOT_MS) {
      slots.push({
        id: randomUUID(),
        doctorId,
        startsAt: new Date(t),
        endsAt: new Date(t + SLOT_MS),
      });
    }
  }
  return slots;
}

type Patient = { id: string; name: string };

/**
 * Creates the doctor's missing grid slots and decides, per slot, whether it was booked,
 * by whom and how the visit went. Slots that already exist (or overlap one) are left alone.
 */
async function seedDoctor(
  doctor: { id: string; email: string },
  patients: Patient[],
  riya: Patient | null,
  now: Date,
) {
  const grid = gridSlots(doctor.id, -HISTORY_DAYS, AHEAD_DAYS);
  const existing = await prisma.slot.findMany({
    where: {
      doctorId: doctor.id,
      startsAt: { lt: grid[grid.length - 1].endsAt },
      endsAt: { gt: grid[0].startsAt },
    },
    select: { startsAt: true, endsAt: true },
  });
  const fresh = grid.filter(
    (g) =>
      !existing.some((e) => e.startsAt < g.endsAt && g.startsAt < e.endsAt),
  );

  const slots: Prisma.SlotCreateManyInput[] = [];
  const appointments: Prisma.AppointmentCreateManyInput[] = [];
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  for (const slot of fresh) {
    const key = `${doctor.email}|${slot.startsAt.toISOString()}`;
    const start = slot.startsAt.getTime();
    const past = start < now.getTime();
    const booked = chance(`${key}|booked`) < (past ? 0.75 : 0.45);
    if (!booked) {
      slots.push({ ...slot, status: SlotStatus.AVAILABLE });
      continue;
    }

    const who =
      riya && past && chance(`${key}|riya`) < 0.06
        ? riya
        : pick(patients, `${key}|patient`);
    let status: AppointmentStatus = AppointmentStatus.CONFIRMED;
    if (past && start < today.getTime()) {
      const roll = chance(`${key}|outcome`);
      status =
        roll < 0.8
          ? AppointmentStatus.COMPLETED
          : roll < 0.9
            ? AppointmentStatus.NO_SHOW
            : AppointmentStatus.CANCELLED;
    }
    // Earlier today stays CONFIRMED: the doctor still has to record the outcome.

    const createdAt = new Date(
      Math.min(
        now.getTime() - HOUR_MS,
        start - (1 + chance(`${key}|lead`) * 6) * 24 * HOUR_MS,
      ),
    );
    const reviewed =
      status === AppointmentStatus.COMPLETED && chance(`${key}|reviewed`) < 0.5;
    const rating = reviewed ? pick(RATINGS, `${key}|rating`) : null;

    slots.push({
      ...slot,
      status:
        status === AppointmentStatus.CANCELLED
          ? SlotStatus.AVAILABLE
          : SlotStatus.BOOKED,
    });
    appointments.push({
      slotId: slot.id,
      patientId: who.id,
      status,
      reason: pick(REASONS, `${key}|reason`),
      createdAt,
      cancelledAt:
        status === AppointmentStatus.CANCELLED
          ? new Date(start - 20 * HOUR_MS)
          : null,
      outcomeAt:
        status === AppointmentStatus.COMPLETED ||
        status === AppointmentStatus.NO_SHOW
          ? new Date(start + SLOT_MS)
          : null,
      notes:
        status === AppointmentStatus.COMPLETED
          ? pick(NOTES, `${key}|notes`)
          : null,
      rating,
      review: rating ? pick(COMMENTS, `${key}|comment`) : null,
      reviewedAt: rating ? new Date(start + 20 * HOUR_MS) : null,
    });
  }

  await prisma.$transaction([
    prisma.slot.createMany({ data: slots }),
    prisma.appointment.createMany({ data: appointments }),
  ]);
  return { slots: slots.length, appointments };
}

async function main() {
  const now = new Date();
  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  const seededDoctors = [];
  for (const doctor of doctors) {
    seededDoctors.push(
      await upsertUser({ ...doctor, role: Role.DOCTOR }, passwordHash),
    );
  }
  const demoPatient = await upsertUser(
    { ...patient, role: Role.PATIENT },
    passwordHash,
  );
  const others: Patient[] = [];
  for (const p of otherPatients) {
    others.push(await upsertUser({ ...p, role: Role.PATIENT }, passwordHash));
  }

  let slotCount = 0;
  let visitCount = 0;
  for (const [i, doctor] of seededDoctors.entries()) {
    // Riya, the demo patient, has a history with the demo doctor only, so her list stays short.
    const { slots, appointments } = await seedDoctor(
      doctor,
      others,
      i === 0 ? demoPatient : null,
      now,
    );
    slotCount += slots;
    visitCount += appointments.length;

    // A few recent events for the demo doctor's bell and activity feed.
    if (i === 0 && appointments.length > 0) {
      const names = new Map(
        [demoPatient, ...others].map((p) => [p.id, p.name]),
      );
      const slotStart = await prisma.slot.findMany({
        where: { id: { in: appointments.map((a) => a.slotId) } },
        select: { id: true, startsAt: true },
      });
      const startOf = new Map(slotStart.map((s) => [s.id, s.startsAt]));
      const recent = appointments
        .filter((a) => a.status === AppointmentStatus.CONFIRMED)
        .sort((a, b) => +new Date(b.createdAt!) - +new Date(a.createdAt!))
        .slice(0, 5);
      await prisma.notification.createMany({
        data: recent.map((a) => ({
          userId: doctor.id,
          type: NotificationType.BOOKED,
          actorName: names.get(a.patientId) ?? 'A patient',
          startsAt: startOf.get(a.slotId)!,
          createdAt: a.createdAt,
        })),
      });
    }
  }

  // One upcoming booking for the demo patient, unless they already have one.
  const existing = await prisma.appointment.count({
    where: {
      patientId: demoPatient.id,
      status: AppointmentStatus.CONFIRMED,
      slot: { startsAt: { gt: now } },
    },
  });
  let booked = false;
  if (existing === 0) {
    const slot = await prisma.slot.findFirst({
      where: {
        doctorId: seededDoctors[0].id,
        status: SlotStatus.AVAILABLE,
        startsAt: { gt: now },
      },
      orderBy: { startsAt: 'asc' },
    });
    if (slot) {
      await prisma.$transaction([
        prisma.slot.update({
          where: { id: slot.id },
          data: { status: SlotStatus.BOOKED },
        }),
        prisma.appointment.create({
          data: {
            slotId: slot.id,
            patientId: demoPatient.id,
            reason: 'Follow-up on blood test results',
          },
        }),
      ]);
      booked = true;
    }
  }

  console.log(
    `Seeded ${seededDoctors.length} doctors and ${others.length + 1} patients ` +
      `(password ${PASSWORD}): ${slotCount} new slots, ${visitCount} new visits` +
      `${booked ? ', 1 new booking for the demo patient' : ''}.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
