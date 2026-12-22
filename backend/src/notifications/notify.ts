import type { NotificationType, Prisma } from '@prisma/client';

export interface NotificationInput {
  userId: string;
  type: NotificationType;
  actorName: string;
  startsAt: Date;
  previousStartsAt?: Date;
  rating?: number;
}

/**
 * Records a notification inside the caller's transaction, so it exists exactly when
 * the change it describes was committed.
 */
export async function notify(
  tx: Prisma.TransactionClient,
  input: NotificationInput,
): Promise<void> {
  await tx.notification.create({ data: input });
}
