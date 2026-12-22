import { IsOptional } from 'class-validator';
import { IsIsoTimestamp } from '../../common/is-iso-timestamp.decorator.js';

export class AppointmentRangeQuery {
  /** Only appointments whose slot starts at or after this time. */
  @IsOptional()
  @IsIsoTimestamp()
  from?: string;

  /** Only appointments whose slot starts before this time. */
  @IsOptional()
  @IsIsoTimestamp()
  to?: string;
}
