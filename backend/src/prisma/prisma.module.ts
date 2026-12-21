import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

/** One PrismaClient (and connection pool) for the whole app, injectable anywhere. */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
