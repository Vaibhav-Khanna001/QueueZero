import { IsInt, Max, Min } from 'class-validator';
import { IsIsoTimestamp } from '../../common/is-iso-timestamp.decorator.js';

export class CreateSlotsDto {
  /** Start of the availability window. */
  @IsIsoTimestamp()
  startsAt: string;

  /** End of the availability window. */
  @IsIsoTimestamp()
  endsAt: string;

  /** Length of each slot in minutes. */
  @IsInt()
  @Min(10)
  @Max(120)
  slotMinutes: number;
}
