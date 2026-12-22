import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppointmentsModule } from './appointments/appointments.module.js';
import { AuthModule } from './auth/auth.module.js';
import { DemoModule } from './demo/demo.module.js';
import { DoctorsModule } from './doctors/doctors.module.js';
import { HealthModule } from './health/health.module.js';
import { InsightsModule } from './insights/insights.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { SlotsModule } from './slots/slots.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Applied only where a route opts in with a throttler guard (login, the race demo).
    // In-memory counters: fine for one instance; several instances need a shared store.
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 10 }],
      errorMessage: 'Too many requests. Try again in a minute.',
    }),
    PrismaModule,
    HealthModule,
    AuthModule,
    SlotsModule,
    DoctorsModule,
    AppointmentsModule,
    InsightsModule,
    NotificationsModule,
    DemoModule,
  ],
})
export class AppModule {}
