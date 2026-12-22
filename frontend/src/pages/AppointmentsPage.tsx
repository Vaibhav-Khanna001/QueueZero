import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { appointmentsApi, queryKeys } from '../api/endpoints'
import type { Appointment } from '../api/types'
import { CancelAppointmentDialog } from '../components/CancelAppointmentDialog'
import { DoctorAvatar } from '../components/DoctorAvatar'
import { Button, EmptyState, ErrorBanner, PageHeader, PageSpinner, StatusBadge } from '../components/ui'
import { formatLongDate, formatTime } from '../lib/dates'
import { messageOf } from '../lib/errors'
import { useDocumentTitle } from '../lib/useDocumentTitle'

export function AppointmentsPage() {
  useDocumentTitle('My appointments')
  const [cancelling, setCancelling] = useState<Appointment | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const { data, isPending, error, dataUpdatedAt } = useQuery({
    queryKey: queryKeys.myAppointments,
    queryFn: () => appointmentsApi.mine(),
  })

  const { upcoming, past } = useMemo(() => {
    const isUpcoming = (a: Appointment) =>
      a.status === 'CONFIRMED' && new Date(a.slot.startsAt).getTime() > dataUpdatedAt
    const all = data ?? []
    return {
      upcoming: all.filter(isUpcoming),
      // Most recent first.
      past: all.filter((a) => !isUpcoming(a)).reverse(),
    }
  }, [data, dataUpdatedAt])

  if (isPending) return <PageSpinner />

  return (
    <>
      <PageHeader title="My appointments" />
      {error && <ErrorBanner>{messageOf(error)}</ErrorBanner>}
      {notice && (
        <p
          role="status"
          className="mb-6 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {notice}
        </p>
      )}

      <section aria-labelledby="upcoming-heading">
        <h2 id="upcoming-heading" className="mb-3 text-lg font-semibold">
          Upcoming
        </h2>
        {upcoming.length === 0 ? (
          <EmptyState title="No upcoming appointments">
            <Link to="/doctors" className="font-medium text-teal-700 underline underline-offset-4">
              Find a doctor and book a slot
            </Link>
          </EmptyState>
        ) : (
          <ul className="space-y-3">
            {upcoming.map((a) => (
              <AppointmentRow key={a.id} appointment={a} onCancel={() => setCancelling(a)} />
            ))}
          </ul>
        )}
      </section>

      {past.length > 0 && (
        <section aria-labelledby="past-heading" className="mt-10">
          <h2 id="past-heading" className="mb-3 text-lg font-semibold">
            Past and cancelled
          </h2>
          <ul className="space-y-3">
            {past.map((a) => (
              <AppointmentRow key={a.id} appointment={a} />
            ))}
          </ul>
        </section>
      )}

      <CancelAppointmentDialog
        appointment={cancelling}
        viewer="PATIENT"
        onClose={() => setCancelling(null)}
        onCancelled={(a) =>
          setNotice(`Cancelled your ${formatTime(a.slot.startsAt)} appointment with ${a.slot.doctor.name}.`)
        }
      />
    </>
  )
}

function AppointmentRow({ appointment: a, onCancel }: { appointment: Appointment; onCancel?: () => void }) {
  const status = a.status !== 'CONFIRMED' ? a.status : onCancel ? 'CONFIRMED' : 'PAST'
  return (
    <li
      className={`flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 ${status === 'CONFIRMED' ? '' : 'opacity-75'}`}
    >
      <DoctorAvatar name={a.slot.doctor.name} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold text-slate-900">{a.slot.doctor.name}</p>
          <StatusBadge status={status} />
        </div>
        <p className="text-sm text-slate-600">
          {a.slot.doctor.specialization ?? 'General practice'} · {formatLongDate(a.slot.startsAt)},{' '}
          {formatTime(a.slot.startsAt)}–{formatTime(a.slot.endsAt)}
        </p>
        {a.reason && <p className="mt-1 truncate text-sm text-slate-500">“{a.reason}”</p>}
      </div>
      {onCancel && (
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      )}
    </li>
  )
}
