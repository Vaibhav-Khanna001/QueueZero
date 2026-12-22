import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { trim } from '../../common/transforms.js';

export class ReviewDto {
  /** 1 to 5 stars. */
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  /** Optional comment, shown publicly with your first name. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  comment?: string;
}
