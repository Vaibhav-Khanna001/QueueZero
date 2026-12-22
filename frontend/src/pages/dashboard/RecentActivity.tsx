import { useState } from 'react'
import { NotificationList } from '../../components/NotificationBell'
import { useNotifications } from '../../lib/useNotifications'
import { Card } from '../../components/ui'

const SHOWN = 6

/** The latest changes to this doctor's bookings, from the notification feed. */
export function RecentActivity() {
  const { data, dataUpdatedAt } = useNotifications()
  const [now] = useState(() => Date.now())
  const items = data?.items.slice(0, SHOWN) ?? []
  return (
    <Card className="mt-6 p-0!">
      <h2 className="border-b border-slate-100 px-6 py-4 font-semibold text-slate-900">Recent activity</h2>
      {items.length ? (
        <div className="px-2 pb-2">
          <NotificationList items={items} now={Math.max(now, dataUpdatedAt)} />
        </div>
      ) : (
        <p className="px-6 py-6 text-sm text-slate-500">
          Bookings, cancellations, reschedules and reviews from your patients will show up here.
        </p>
      )}
    </Card>
  )
}
