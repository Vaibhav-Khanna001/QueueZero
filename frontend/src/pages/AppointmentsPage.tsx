import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { appointmentsApi, queryKeys } from '../api/endpoints'
import type { Appointment } from '../api/types'
import { CancelAppointmentDialog } from '../components/CancelAppointmentDialog'
import { DoctorAvatar } from '../components/DoctorAvatar'
import { RescheduleDialog } from '../components/RescheduleDialog'
import { ReviewDialog } from '../components/ReviewDialog'
import { Stars } from '../components/Stars'
import { Button, EmptyState, ErrorBanner, PageHeader, PageSpinner, StatusBadge } from '../components/ui'
import { formatLongDate, formatTime } from '../lib/dates'
import { messageOf } from '../lib/errors'
import { useDocumentTitle } from '../lib/useDocumentTitle'

export function AppointmentsPage() {
  useDocumentTitle('My appointments')
  const [cancelling, setCancelling] = useState<Appointment | null>(null)
  const [moving, setMoving] = useState<Appointment | null>(null)
  const [reviewing, setReviewing] = useState<Appointment | null>(null)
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
              <AppointmentRow
                key={a.id}
                appointment={a}
                onCancel={() => setCancelling(a)}
                onReschedule={() => setMoving(a)}
              />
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
              <AppointmentRow
                key={a.id}
                appointment={a}
                onReview={a.status === 'COMPLETED' && a.rating == null ? () => setReviewing(a) : undefined}
              />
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
      <RescheduleDialog
        appointment={moving}
        onClose={() => setMoving(null)}
        onRescheduled={(a) =>
          setNotice(`Moved to ${formatLongDate(a.slot.startsAt)} at ${formatTime(a.slot.startsAt)}.`)
        }
      />
      <ReviewDialog
        appointment={reviewing}
        onClose={() => setReviewing(null)}
        onReviewed={(a) => setNotice(`Thanks for rating your visit with ${a.slot.doctor.name}.`)}
      />
    </>
  )
}

interface RowProps {
  appointment: Appointment
  onCancel?: () => void
  onReschedule?: () => void
  onReview?: () => void
}

function AppointmentRow({ appointment: a, onCancel, onReschedule, onReview }: RowProps) {
  const status = a.status !== 'CONFIRMED' ? a.status : onCancel ? 'CONFIRMED' : 'PAST'
  return (
    <li
      className={`flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 ${status === 'CONFIRMED' || onReview ? '' : 'opacity-75'}`}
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
        {a.rating != null && (
          <p className="mt-1 flex items-center gap-2 text-sm text-slate-600">
            <Stars value={a.rating} />
            {a.review && <span className="truncate">“{a.review}”</span>}
          </p>
        )}
      </div>
      <div className="flex gap-2">
        {onReschedule && (
          <Button variant="secondary" onClick={onReschedule}>
            Reschedule
          </Button>
        )}
        {onCancel && (
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
        {onReview && <Button onClick={onReview}>Rate visit</Button>}
      </div>
    </li>
  )
}
