import { Role } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';
import { normalizeEmail, trim } from '../../common/transforms.js';

export class RegisterDto {
  @Transform(trim)
  @IsString()
  @Length(2, 80)
  name: string;

  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72) // bcrypt ignores bytes past 72
  password: string;

  @IsEnum(Role)
  role: Role;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 80)
  specialization?: string;
}
