import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/**
 * App-wide HTTP configuration, shared by main.ts and the e2e tests so tests
 * exercise exactly what production runs.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService);

  app.setGlobalPrefix('api');

  // Render's load balancer is the one proxy in front: req.ip is the address it appends to
  // X-Forwarded-For, so a client can't choose its own IP for the login rate limit.
  // Without a proxy (local development) a forged header would be believed; harmless there.
  (app as NestExpressApplication).set('trust proxy', 1);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // strip properties without validation decorators
      forbidNonWhitelisted: true, // ...and reject the request if any were sent
      transform: true, // turn payloads into DTO class instances
    }),
  );

  const origins = config
    .get<string>('CORS_ORIGIN', 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim());
  app.enableCors({ origin: origins });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('QueueZero API')
    .setDescription(
      'Clinic appointment booking. Doctors publish availability as slots; patients book them. ' +
        'Booking is race-safe: of many concurrent requests for one slot, exactly one gets 201 and the rest 409. ' +
        'Sign in with POST /auth/login, then click Authorize and paste the accessToken.',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup(
    'api/docs',
    app,
    () => SwaggerModule.createDocument(app, swaggerConfig),
    { jsonDocumentUrl: 'api/docs-json' },
  );

  app.enableShutdownHooks();
}
