import { IsUUID } from 'class-validator';

export class RescheduleDto {
  /** The new slot, with the same doctor. */
  @IsUUID()
  slotId: string;
}
