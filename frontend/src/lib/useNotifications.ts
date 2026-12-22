import { useQuery } from '@tanstack/react-query'
import { notificationsApi, queryKeys } from '../api/endpoints'

/** The signed-in user's notifications, refreshed every 30 seconds. */
export function useNotifications() {
  return useQuery({ queryKey: queryKeys.notifications, queryFn: notificationsApi.feed, refetchInterval: 30_000 })
}
