import { useState } from 'react'
import { useAuth } from '../../auth/auth-context'
import { toDateKey } from '../../lib/dates'
import { startOfWeek } from '../../lib/schedule'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { AvailabilityDialog } from './AvailabilityDialog'
import { RecentActivity } from './RecentActivity'
import { Schedule, type ScheduleView } from './Schedule'
import { StatCards } from './StatCards'

export function SchedulePage() {
  useDocumentTitle('Dashboard')
  const { user } = useAuth()
  const [day, setDay] = useState(() => toDateKey(new Date()))
  const [view, setView] = useState<ScheduleView>('week')
  const [thisWeek] = useState(() => startOfWeek(new Date()))
  const [adding, setAdding] = useState(false)

  return (
    <>
      <StatCards weekStart={thisWeek} />
      <Schedule
        doctorId={user?.id ?? ''}
        view={view}
        day={day}
        onViewChange={setView}
        onDayChange={setDay}
        onAddAvailability={() => setAdding(true)}
      />
      <RecentActivity />
      <AvailabilityDialog open={adding} onClose={() => setAdding(false)} onPublished={setDay} />
    </>
  )
}
