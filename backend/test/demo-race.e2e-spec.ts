import { startApp, type TestContext } from './helpers.js';

interface RaceSetup {
  slotId: string;
  tokens: string[];
}

describe('Race demo (e2e)', () => {
  let t: TestContext;
  const startedAt = new Date();

  const race = () => t.http().post('/api/demo/race');

  beforeAll(async () => {
    t = await startApp('race');
  });

  afterAll(async () => {
    await t.prisma.user.deleteMany({
      where: { ephemeral: true, createdAt: { gte: startedAt } },
    });
    await t.close();
  });

  it('sets up one slot that exactly one of 25 concurrent bookings wins', async () => {
    const { slotId, tokens } = (await race().expect(201)).body as RaceSetup;
    expect(tokens).toHaveLength(25);

    const results = await Promise.all(
      tokens.map((token) =>
        t
          .http()
          .post('/api/appointments')
          .set('Authorization', `Bearer ${token}`)
          .send({ slotId }),
      ),
    );
    const codes = results.map((r) => r.status).sort((a, b) => a - b);
    expect(codes).toEqual([201, ...Array<number>(24).fill(409)]);
  });

  it('keeps race users out of the doctor directory', async () => {
    const res = await t.http().get('/api/doctors').expect(200);
    const names = (res.body as { name: string }[]).map((d) => d.name);
    expect(names).not.toContain('Dr. Race Demo');
  });

  it('deletes race users older than 10 minutes, with their slots', async () => {
    const old = await t.prisma.user.findFirstOrThrow({
      where: { ephemeral: true, createdAt: { gte: startedAt } },
    });
    await t.prisma.user.updateMany({
      where: { ephemeral: true, createdAt: { gte: startedAt } },
      data: { createdAt: new Date(Date.now() - 11 * 60_000) },
    });
    await race().expect(201);
    expect(await t.prisma.user.count({ where: { id: old.id } })).toBe(0);
    expect(
      await t.prisma.user.count({
        where: { ephemeral: true, createdAt: { gte: startedAt } },
      }),
    ).toBe(26);
  });

  it('allows 3 races a minute per IP', async () => {
    await race().expect(201);
    const res = await race().expect(429);
    expect((res.body as { message: string }).message).toBe(
      'Too many requests. Try again in a minute.',
    );
  });
});
