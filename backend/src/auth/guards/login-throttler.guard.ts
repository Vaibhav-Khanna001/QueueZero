import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

interface LoginRequest {
  ip?: string;
  body?: { email?: unknown };
}

/**
 * Limits login attempts per client IP and email together, so guessing one account's
 * password is slowed down without locking out everyone behind the same IP.
 */
@Injectable()
export class LoginThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(req: LoginRequest): Promise<string> {
    // Guards run before validation, so the body may hold anything.
    const email =
      typeof req.body?.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : '';
    return Promise.resolve(`${req.ip ?? 'unknown'}|${email}`);
  }

  protected override getErrorMessage(): Promise<string> {
    return Promise.resolve('Too many login attempts. Try again in a minute.');
  }
}
