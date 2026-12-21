import { IsOptional } from 'class-validator';
import { IsIsoTimestamp } from '../../common/is-iso-timestamp.decorator.js';

export class SlotRangeQuery {
  /** Inclusive lower bound on slot start. Defaults to now. */
  @IsOptional()
  @IsIsoTimestamp()
  from?: string;

  /** Exclusive upper bound on slot start. Defaults to `from` + 7 days. */
  @IsOptional()
  @IsIsoTimestamp()
  to?: string;
}
