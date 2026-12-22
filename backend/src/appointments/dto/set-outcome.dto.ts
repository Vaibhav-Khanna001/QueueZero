import { AppointmentStatus } from '@prisma/client';
import { IsIn } from 'class-validator';

export const VISIT_OUTCOMES = [
  AppointmentStatus.COMPLETED,
  AppointmentStatus.NO_SHOW,
] as const;
export type VisitOutcome = (typeof VISIT_OUTCOMES)[number];

export class SetOutcomeDto {
  /** How the visit went. Can be changed later to correct a mistake. */
  @IsIn(VISIT_OUTCOMES)
  status: VisitOutcome;
}
