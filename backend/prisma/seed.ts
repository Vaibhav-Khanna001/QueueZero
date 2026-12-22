/**
 * Demo data: fifteen doctors, one patient, five days of open slots and one booking.
 * Idempotent: safe to run again at any time (users are upserted by email,
 * duplicate slots are skipped, and the demo booking is only made once).
 *
 *   npm run seed
 */
import {
  AppointmentStatus,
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
  },  {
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
  },  {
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

// 10:00–13:00 local time in 30-minute slots, for each of the next 5 days.
const DAYS = 5;
const FIRST_HOUR = 10;
const LAST_HOUR = 13;
const SLOT_MINUTES = 30;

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

function demoSlots(doctorId: string) {
  const slots: { doctorId: string; startsAt: Date; endsAt: Date }[] = [];
  for (let day = 1; day <= DAYS; day++) {
    const start = new Date();
    start.setDate(start.getDate() + day);
    start.setHours(FIRST_HOUR, 0, 0, 0);
    const end = new Date(start);
    end.setHours(LAST_HOUR);
    for (
      let t = start.getTime();
      t + SLOT_MINUTES * 60_000 <= end.getTime();
      t += SLOT_MINUTES * 60_000
    ) {
      slots.push({
        doctorId,
        startsAt: new Date(t),
        endsAt: new Date(t + SLOT_MINUTES * 60_000),
      });
    }
  }
  return slots;
}

async function main() {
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

  let created = 0;
  for (const doctor of seededDoctors) {
    // skipDuplicates relies on the (doctor_id, starts_at) unique index.
    const result = await prisma.slot.createMany({
      data: demoSlots(doctor.id),
      skipDuplicates: true,
    });
    created += result.count;
  }

  // One upcoming booking for the demo patient, unless they already have one.
  const existing = await prisma.appointment.count({
    where: {
      patientId: demoPatient.id,
      status: AppointmentStatus.CONFIRMED,
      slot: { startsAt: { gt: new Date() } },
    },
  });
  let booked = false;
  if (existing === 0) {
    const slot = await prisma.slot.findFirst({
      where: {
        doctorId: seededDoctors[0].id,
        status: SlotStatus.AVAILABLE,
        startsAt: { gt: new Date() },
      },
      orderBy: { startsAt: 'asc' },
      skip: 1, // 10:30 rather than the first slot of the day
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
    `Seeded ${seededDoctors.length} doctors and 1 patient (password ${PASSWORD}), ` +
      `${created} new slots, ${booked ? '1 new booking' : 'booking already present'}.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
