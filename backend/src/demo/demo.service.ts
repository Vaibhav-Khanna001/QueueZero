import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import type { JwtPayload } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';

const RACERS = 25;
const LIFETIME_MS = 10 * 60_000;
const SLOT_MS = 30 * 60_000;

export interface RaceSetup {
  slotId: string;
  /** One signed-in patient per entry, all after the same slot. */
  tokens: string[];
}

@Injectable()
export class DemoService {
  /** One hash for every throwaway user: nobody can log in as them, and no per-user bcrypt cost. */
  private unusableHash?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  /**
   * Creates a throwaway doctor with one open slot and 25 throwaway patients, and returns a
   * token for each patient so the browser can send 25 real booking requests at once.
   * Throwaway users older than 10 minutes are deleted first (cascading to their data).
   */
  async startRace(): Promise<RaceSetup> {
    await this.prisma.user.deleteMany({
      where: {
        ephemeral: true,
        createdAt: { lt: new Date(Date.now() - LIFETIME_MS) },
      },
    });

    const tag = randomUUID().slice(0, 8);
    const passwordHash = await (this.unusableHash ??= bcrypt.hash(
      randomUUID(),
      10,
    ));
    // An hour from now, on a whole 5 minutes, so the slot is bookable.
    const startsAt = new Date(
      Math.ceil((Date.now() + 3_600_000) / 300_000) * 300_000,
    );

    const { slotId, patients } = await this.prisma.$transaction(async (tx) => {
      const doctor = await tx.user.create({
        data: {
          name: 'Dr. Race Demo',
          email: `race-${tag}-doctor@demo.invalid`,
          passwordHash,
          role: Role.DOCTOR,
          specialization: 'Race demo',
          ephemeral: true,
        },
        select: { id: true },
      });
      const slot = await tx.slot.create({
        data: {
          doctorId: doctor.id,
          startsAt,
          endsAt: new Date(startsAt.getTime() + SLOT_MS),
        },
        select: { id: true },
      });
      const patients = await tx.user.createManyAndReturn({
        data: Array.from({ length: RACERS }, (_, i) => ({
          name: `Racer ${i + 1}`,
          email: `race-${tag}-${i + 1}@demo.invalid`,
          passwordHash,
          role: Role.PATIENT,
          ephemeral: true,
        })),
        select: { id: true, name: true, role: true },
      });
      return { slotId: slot.id, patients };
    });

    const tokens = await Promise.all(
      patients.map((p) =>
        this.jwt.signAsync(
          { sub: p.id, role: p.role, name: p.name } satisfies JwtPayload,
          { expiresIn: '10m' },
        ),
      ),
    );
    return { slotId, tokens };
  }
}
