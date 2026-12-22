import { Controller, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { DemoService, type RaceSetup } from './demo.service.js';

@ApiTags('demo')
@Controller('demo')
export class DemoController {
  constructor(private readonly demo: DemoService) {}

  /**
   * Sets up a live race: one open slot and 25 patient tokens. The caller sends 25
   * bookings for the slot at once; exactly one gets 201 and the rest 409.
   */
  @Post('race')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  startRace(): Promise<RaceSetup> {
    return this.demo.startRace();
  }
}
