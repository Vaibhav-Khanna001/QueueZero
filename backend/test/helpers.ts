import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

export interface Session {
  token: string;
  userId: string;
}

export interface TestContext {
  app: INestApplication<App>;
  prisma: PrismaService;
  http: () => ReturnType<typeof request>;
  /** Registers a user on this run's own email domain. */
  register: (role: 'DOCTOR' | 'PATIENT', name: string) => Promise<Session>;
  /** Deletes every user this run created (cascading to their data) and closes the app. */
  close: () => Promise<void>;
}

/** Boots the real app with the production configuration on a random port. */
export async function startApp(prefix: string): Promise<TestContext> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.listen(0);
  const prisma = app.get(PrismaService);
  const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const domain = `${prefix}-${runId}.example.com`;
  const http = () => request(app.getHttpServer());
  let n = 0;

  return {
    app,
    prisma,
    http,
    register: async (role, name) => {
      const res = await http()
        .post('/api/auth/register')
        .send({
          name,
          email: `user${++n}@${domain}`,
          password: 'Passw0rd!123',
          role,
          ...(role === 'DOCTOR' && { specialization: 'General Physician' }),
        })
        .expect(201);
      const body = res.body as { accessToken: string; user: { id: string } };
      return { token: body.accessToken, userId: body.user.id };
    },
    close: async () => {
      await prisma.user.deleteMany({
        where: { email: { endsWith: `@${domain}` } },
      });
      await app.close();
    },
  };
}

export const bearer = (session: Session) => ({
  Authorization: `Bearer ${session.token}`,
});

/** A whole hour `days` from now (negative for the past), in UTC. */
export function hoursFromNow(hours: number): Date {
  const d = new Date(Date.now() + hours * 3_600_000);
  d.setUTCMinutes(0, 0, 0);
  return d;
}
