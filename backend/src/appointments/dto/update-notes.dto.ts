import { Transform } from 'class-transformer';
import { IsString, MaxLength } from 'class-validator';
import { trim } from '../../common/transforms.js';

export class UpdateNotesDto {
  /** Private to the doctor; never shown to the patient. An empty string clears them. */
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  notes: string;
}
