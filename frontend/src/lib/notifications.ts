import { useQuery } from '@tanstack/react-query'
import { notificationsApi, queryKeys } from '../api/endpoints'
import type { Notification } from '../api/types'

/** The signed-in user's notifications, refreshed every 30 seconds. */
export function useNotifications() {
  return useQuery({ queryKey: queryKeys.notifications, queryFn: notificationsApi.feed, refetchInterval: 30_000 })
}

const when = (iso: string) =>
  new Date(iso).toLocaleString([], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

/** One sentence per notification, with times in the reader's own time zone. */
export function notificationText(n: Notification): string {
  switch (n.type) {
    case 'BOOKED':
      return `${n.actorName} booked ${when(n.startsAt)}`
    case 'CANCELLED':
      return `${n.actorName} cancelled the visit on ${when(n.startsAt)}`
    case 'RESCHEDULED':
      return n.previousStartsAt
        ? `${n.actorName} moved their visit from ${when(n.previousStartsAt)} to ${when(n.startsAt)}`
        : `${n.actorName} moved their visit to ${when(n.startsAt)}`
    case 'VISIT_COMPLETED':
      return `${n.actorName} marked your visit on ${when(n.startsAt)} as completed. You can rate it now.`
    case 'VISIT_NO_SHOW':
      return `${n.actorName} marked you as a no-show for ${when(n.startsAt)}`
    case 'REVIEWED':
      return `${n.actorName} rated their visit on ${when(n.startsAt)} ${n.rating ?? '?'} out of 5`
  }
}

/** "just now", "5 min ago", "3 h ago", "2 d ago". */
export function timeAgo(iso: string, now: number): string {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return `${Math.floor(hours / 24)} d ago`
}
