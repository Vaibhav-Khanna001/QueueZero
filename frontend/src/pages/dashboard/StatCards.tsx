import type { ReactNode } from 'react'
import { useAuth } from '../../auth/auth-context'
import { addDays, formatTime } from '../../lib/dates'
import { untilLabel, weekStats } from '../../lib/schedule'
import { useRecentInsights, useSchedule } from './useDoctorData'

function StatCard({ label, value, detail }: { label: string; value: ReactNode; detail: ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-2 truncate text-2xl font-bold tracking-tight text-slate-900">{value}</p>
      <p className="mt-1 truncate text-sm text-slate-500">{detail}</p>
    </div>
  )
}

const percent = (value: number) => `${Math.round(value * 100)}%`

/** Today, the next patient, this week's fill rate and the 30-day no-show rate. */
export function StatCards({ weekStart }: { weekStart: Date }) {
  const { user } = useAuth()
  const week = useSchedule(user?.id ?? '', weekStart, addDays(weekStart, 7))
  const insights = useRecentInsights()
  const loading = '…'

  // `now` comes from the last fetch, which refreshes every 30 seconds.
  const now = new Date(week.dataUpdatedAt || 0)
  const stats = week.data ? weekStats(week.data.slots, week.data.appointments, now) : null
  const totals = insights.data?.totals

  return (
    <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
      <StatCard
        label="Today"
        value={stats ? `${stats.todayTotal} patient${stats.todayTotal === 1 ? '' : 's'}` : loading}
        detail={stats ? `${stats.todayDone} seen · ${stats.todayTotal - stats.todayDone} to go` : ' '}
      />
      <StatCard
        label="Next patient"
        value={stats ? (stats.next?.patient?.name ?? 'None this week') : loading}
        detail={
          stats?.next ? `${untilLabel(stats.next.slot.startsAt, now)} · ${formatTime(stats.next.slot.startsAt)}` : ' '
        }
      />
      <StatCard
        label="This week"
        value={
          stats ? (stats.weekSlots ? `${percent(stats.weekBooked / stats.weekSlots)} booked` : 'No slots') : loading
        }
        detail={stats ? `${stats.weekBooked} of ${stats.weekSlots} slots` : ' '}
      />
      <StatCard
        label="No-show rate · 30 days"
        value={totals ? (totals.noShowRate === null ? '—' : percent(totals.noShowRate)) : loading}
        detail={totals ? `${totals.noShow} of ${totals.completed + totals.noShow} visits` : ' '}
      />
    </div>
  )
}
