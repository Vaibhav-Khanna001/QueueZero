import { startApp, type TestContext } from './helpers.js';

describe('Login rate limit (e2e)', () => {
  let t: TestContext;
  let email: string;

  const login = (address: string, password: string) =>
    t.http().post('/api/auth/login').send({ email: address, password });

  beforeAll(async () => {
    t = await startApp('throttle');
    await t.register('PATIENT', 'Rate Limited');
    const user = await t.prisma.user.findFirstOrThrow({
      where: { name: 'Rate Limited', email: { contains: 'throttle-' } },
      orderBy: { createdAt: 'desc' },
    });
    email = user.email;
  });

  afterAll(() => t.close());

  it('allows 10 attempts a minute per IP and email, then answers 429', async () => {
    for (let i = 0; i < 10; i++) {
      await login(email, 'wrong-password').expect(401);
    }
    const res = await login(email, 'wrong-password').expect(429);
    expect((res.body as { message: string }).message).toBe(
      'Too many login attempts. Try again in a minute.',
    );
    // The right password is refused too while the limit lasts.
    await login(email, 'Passw0rd!123').expect(429);
    // Different case and spaces count as the same account.
    await login(`  ${email.toUpperCase()} `, 'Passw0rd!123').expect(429);
  });

  it('counts each email separately', async () => {
    await login('someone-else@example.com', 'wrong-password').expect(401);
  });

  it('leaves registration alone', async () => {
    await t.register('PATIENT', 'Another One');
  });
});
