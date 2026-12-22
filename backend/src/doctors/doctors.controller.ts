import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  DoctorsService,
  type DoctorListing,
  type ReviewView,
  type SlotView,
} from './doctors.service.js';
import { SlotRangeQuery } from './dto/slot-range.query.js';

@ApiTags('doctors')
@Controller('doctors')
export class DoctorsController {
  constructor(private readonly doctors: DoctorsService) {}

  /** All doctors, sorted by name, with rating and next open slot. Public; never exposes email. */
  @Get()
  list(): Promise<DoctorListing[]> {
    return this.doctors.list();
  }

  /** A doctor's 10 latest reviews. Patients are named by first name only. */
  @Get(':id/reviews')
  reviews(@Param('id', ParseUUIDPipe) id: string): Promise<ReviewView[]> {
    return this.doctors.reviews(id);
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
