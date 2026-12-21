import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  DoctorsService,
  type DoctorSummary,
  type SlotView,
} from './doctors.service.js';
import { SlotRangeQuery } from './dto/slot-range.query.js';

@ApiTags('doctors')
@Controller('doctors')
export class DoctorsController {
  constructor(private readonly doctors: DoctorsService) {}

  /** All doctors, sorted by name. Public; never exposes email. */
  @Get()
  list(): Promise<DoctorSummary[]> {
    return this.doctors.list();
  }

  /** A doctor's slots in a time range (default: the next 7 days). */
  @Get(':id/slots')
  slots(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: SlotRangeQuery,
  ): Promise<SlotView[]> {
    return this.doctors.slots(id, query);
  }
}
