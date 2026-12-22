import { IsOptional, IsTimeZone } from 'class-validator';
import { IsIsoTimestamp } from '../../common/is-iso-timestamp.decorator.js';

export class InsightsQuery {
  /** Start of the range (slot start). Defaults to 30 days before `to`. */
  @IsOptional()
  @IsIsoTimestamp()
  from?: string;

  /** End of the range, exclusive. Defaults to now. */
  @IsOptional()
  @IsIsoTimestamp()
  to?: string;

  /** IANA time zone used to group by day and hour, e.g. Asia/Kolkata. Defaults to UTC. */
  @IsOptional()
  @IsTimeZone()
  tz?: string;
}
