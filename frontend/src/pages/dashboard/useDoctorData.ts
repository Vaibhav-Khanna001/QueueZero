import { useQuery, useQueryClient } from '@tanstack/react-query'
import { appointmentsApi, doctorsApi, insightsApi, queryKeys } from '../../api/endpoints'

const DAY_MS = 24 * 60 * 60 * 1000

/** A doctor's slots and appointments in [from, to), fetched together so a booked slot always has its patient. */
export function useSchedule(doctorId: string, from: Date, to: Date) {
  const range = { from: from.toISOString(), to: to.toISOString() }
  return useQuery({
    queryKey: [...queryKeys.slots(doctorId), 'schedule', range.from, range.to],
    queryFn: async () => {
      const [slots, appointments] = await Promise.all([
        doctorsApi.slots(doctorId, range.from, range.to),
        appointmentsApi.mine(range),
      ])
      return { slots, appointments }
    },
    enabled: doctorId !== '',
    refetchInterval: 30_000,
  })
}

/** Insights for the last 30 days, up to now. */
export function useRecentInsights() {
  return useQuery({
    queryKey: [...queryKeys.insights, 'last-30-days'],
    queryFn: () => {
      const to = new Date()
      return insightsApi.get(new Date(to.getTime() - 30 * DAY_MS).toISOString(), to.toISOString())
    },
  })
}

/** After any change to slots or visits: refetch schedules, appointment lists and insights. */
export function useRefreshDoctorData() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.doctors }),
      queryClient.invalidateQueries({ queryKey: ['appointments'] }),
      queryClient.invalidateQueries({ queryKey: queryKeys.insights }),
    ])
}
