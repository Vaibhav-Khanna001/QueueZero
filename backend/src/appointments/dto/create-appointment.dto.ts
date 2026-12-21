import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { trim } from '../../common/transforms.js';

export class CreateAppointmentDto {
  @IsUUID()
  slotId: string;

  /** Optional reason for the visit, shown to the doctor. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string;
}
