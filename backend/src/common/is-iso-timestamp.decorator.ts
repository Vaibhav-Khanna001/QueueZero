import { applyDecorators } from '@nestjs/common';
import { IsISO8601, Matches } from 'class-validator';

/**
 * An ISO 8601 date-time with an explicit offset ("Z" or "+05:30"). Timestamps without one
 * would be read in the server's local zone, so they are rejected.
 */
export const IsIsoTimestamp = () =>
  applyDecorators(
    IsISO8601({ strict: true }),
    Matches(/T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/, {
      message: '$property must be an ISO 8601 date-time with a time zone',
    }),
  );
