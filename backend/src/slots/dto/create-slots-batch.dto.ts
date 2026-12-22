import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsIsoTimestamp } from '../../common/is-iso-timestamp.decorator.js';

export class SlotWindowDto {
  @IsIsoTimestamp()
  startsAt: string;

  @IsIsoTimestamp()
  endsAt: string;
}

export class CreateSlotsBatchDto {
  /** Availability windows, e.g. one per day from a weekly template. Overlapping ones are skipped. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(31)
  @ValidateNested({ each: true })
  @Type(() => SlotWindowDto)
  windows: SlotWindowDto[];

  /** Length of each slot in minutes. */
  @IsInt()
  @Min(10)
  @Max(120)
  slotMinutes: number;
}
