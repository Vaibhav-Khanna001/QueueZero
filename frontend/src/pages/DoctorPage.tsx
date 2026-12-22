import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { appointmentsApi, doctorsApi, queryKeys } from '../api/endpoints'
import type { Slot } from '../api/types'
import { DoctorAvatar } from '../components/DoctorAvatar'
import { Modal } from '../components/Modal'
import { Stars } from '../components/Stars'
import { Button, EmptyState, ErrorBanner, PageSpinner } from '../components/ui'
import { addDays, formatDate, formatLongDate, formatTime, nextDays, relativeDayLabel, toDateKey } from '../lib/dates'
import { messageOf } from '../lib/errors'
import { useDocumentTitle } from '../lib/useDocumentTitle'

const DAYS = 7
const SLOT_TAKEN = 'Someone just booked this slot, pick another time.'

type Notice = { kind: 'success' | 'error'; text: string } | null

export function DoctorPage() {
  const { id = '' } = useParams()
  const queryClient = useQueryClient()
  const days = useMemo(() => nextDays(DAYS), [])
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [pending, setPending] = useState<Slot | null>(null)
  const [notice, setNotice] = useState<Notice>(null)

  const doctors = useQuery({ queryKey: queryKeys.doctors, queryFn: doctorsApi.list })
  const doctor = doctors.data?.find((d) => d.id === id)
  useDocumentTitle(doctor?.name ?? 'Doctor')

  const slots = useQuery({
    queryKey: queryKeys.slots(id),
    queryFn: () => doctorsApi.slots(id, days[0].toISOString(), addDays(days[0], DAYS).toISOString()),
    refetchInterval: 30_000,
  })

  // Upcoming slots grouped by local day. Slots that had started by the last fetch are hidden.
  const fetchedAt = slots.dataUpdatedAt
  const byDay = useMemo(() => {
    const groups = new Map<string, Slot[]>()
    for (const slot of slots.data ?? []) {
      if (new Date(slot.startsAt).getTime() <= fetchedAt) continue
      const key = toDateKey(new Date(slot.startsAt))
      groups.set(key, [...(groups.get(key) ?? []), slot])
    }
    return groups
  }, [slots.data, fetchedAt])

  const availableOn = (key: string) => byDay.get(key)?.filter((s) => s.status === 'AVAILABLE').length ?? 0
  const firstOpenDay = days.map(toDateKey).find((key) => availableOn(key) > 0)
  const activeKey = selectedKey ?? firstOpenDay ?? toDateKey(days[0])
  const daySlots = byDay.get(activeKey) ?? []

  const book = useMutation({
    mutationFn: ({ slotId, reason }: { slotId: string; reason?: string }) => appointmentsApi.book(slotId, reason),
    onSuccess: (appointment) => {
      setPending(null)
      setNotice({
        kind: 'success',
        text: `Booked for ${formatLongDate(appointment.slot.startsAt)} at ${formatTime(appointment.slot.startsAt)}.`,
      })
      void queryClient.invalidateQueries({ queryKey: queryKeys.myAppointments })
    },
    onError: (error) => {
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
        setPending(null)
        setNotice({ kind: 'error', text: SLOT_TAKEN })
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.slots(id) }),
  })

  const openDialog = (slot: Slot) => {
    book.reset()
    setNotice(null)
    setPending(slot)
  }

  const handleConfirm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!pending) return
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim()
    book.mutate({ slotId: pending.id, reason: reason || undefined })
  }

  if (slots.isPending || doctors.isPending) return <PageSpinner />
  if (slots.error instanceof ApiError && slots.error.status === 404) {
    return (
      <div className="py-16 text-center">
        <h1 className="text-xl font-semibold">Doctor not found</h1>
        <Link to="/doctors" className="mt-4 inline-block text-teal-700 underline underline-offset-4">
          Back to all doctors
        </Link>
      </div>
    )
  }

  const dialogError =
    book.error && !(book.error instanceof ApiError && [404, 409].includes(book.error.status))
      ? messageOf(book.error)
      : null

  return (
    <>
      <Link to="/doctors" className="text-sm font-medium text-teal-700 hover:underline">
        ← All doctors
      </Link>

      <header className="mt-4 mb-8 flex items-center gap-4">
        <DoctorAvatar name={doctor?.name ?? '?'} size="lg" />
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{doctor?.name ?? 'Doctor'}</h1>
          <p className="text-slate-600">{doctor?.specialization ?? 'General practice'}</p>
          {doctor?.rating?.average != null && (
            <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
              <Stars value={doctor.rating.average} />
              <span className="font-medium text-slate-800">{doctor.rating.average.toFixed(1)}</span>
              <span>
                from {doctor.rating.count} review{doctor.rating.count === 1 ? '' : 's'}
              </span>
            </p>
          )}
        </div>
      </header>

      {notice && (
        <div
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`mb-6 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-3 text-sm ${
            notice.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <span>{notice.text}</span>
          {notice.kind === 'success' && (
            <Link to="/appointments" className="font-semibold underline underline-offset-4">
              View my appointments
            </Link>
          )}
        </div>
      )}

      {slots.error && <ErrorBanner>{messageOf(slots.error)}</ErrorBanner>}

      <section aria-label="Choose a day">
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
          {days.map((day) => {
            const key = toDateKey(day)
            const open = availableOn(key)
            const active = key === activeKey
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedKey(key)}
                aria-pressed={active}
                className={`min-w-20 shrink-0 rounded-xl border px-3 py-2 text-center transition-colors focus-visible:outline-2 focus-visible:outline-teal-700 ${
                  active
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300'
                }`}
              >
                <span className="block text-xs font-medium uppercase tracking-wide opacity-80">
                  {relativeDayLabel(day)}
                </span>
                <span className="block text-lg font-semibold">{day.getDate()}</span>
                <span
                  className={`block text-xs ${active ? 'text-teal-50' : open ? 'text-teal-700' : 'text-slate-400'}`}
                >
                  {open ? `${open} open` : 'None'}
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="mt-6" aria-labelledby="slots-heading">
        <h2 id="slots-heading" className="mb-3 font-semibold text-slate-800">
          {formatLongDate(new Date(`${activeKey}T00:00`))}
        </h2>
        {daySlots.length === 0 ? (
          <EmptyState title="No slots on this day">
            {firstOpenDay && firstOpenDay !== activeKey ? (
              <button
                type="button"
                onClick={() => setSelectedKey(firstOpenDay)}
                className="font-medium text-teal-700 underline underline-offset-4"
              >
                Jump to the next open day
              </button>
            ) : (
              !firstOpenDay && 'This doctor has no open slots in the next 7 days.'
            )}
          </EmptyState>
        ) : (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
            {daySlots.map((slot) => {
              const booked = slot.status === 'BOOKED'
              return (
                <li key={slot.id}>
                  <button
                    type="button"
                    disabled={booked}
                    onClick={() => openDialog(slot)}
                    title={booked ? 'Already booked' : `Book ${formatTime(slot.startsAt)}`}
                    className={`w-full rounded-lg border px-2 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-teal-700 ${
                      booked
                        ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through'
                        : 'border-teal-200 bg-white text-teal-800 hover:border-teal-600 hover:bg-teal-50'
                    }`}
                  >
                    {formatTime(slot.startsAt)}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <Reviews doctorId={id} />

      <Modal open={pending !== null} title="Confirm your appointment" onClose={() => setPending(null)}>
        {pending && (
          <form onSubmit={handleConfirm} className="space-y-4">
            <p className="text-slate-700">
              <span className="font-semibold">{doctor?.name}</span> on{' '}
              <span className="font-semibold">{formatLongDate(pending.startsAt)}</span>, {formatTime(pending.startsAt)}–
              {formatTime(pending.endsAt)}
            </p>
            <div>
              <label htmlFor="reason" className="block text-sm font-medium text-slate-700">
                Reason for visit <span className="font-normal text-slate-500">(optional)</span>
              </label>
              <textarea
                id="reason"
                name="reason"
                rows={3}
                maxLength={500}
                autoFocus
                placeholder="e.g. Fever and cough for 3 days"
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 shadow-sm placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
              />
            </div>
            {dialogError && <ErrorBanner>{dialogError}</ErrorBanner>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPending(null)} disabled={book.isPending}>
                Cancel
              </Button>
              <Button type="submit" loading={book.isPending}>
                Confirm booking
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  )
}

function Reviews({ doctorId }: { doctorId: string }) {
  const { data, error } = useQuery({
    queryKey: queryKeys.reviews(doctorId),
    queryFn: () => doctorsApi.reviews(doctorId),
  })
  if (error) return null
  if (!data?.length) return null
  return (
    <section className="mt-10" aria-labelledby="reviews-heading">
      <h2 id="reviews-heading" className="mb-3 font-semibold text-slate-800">
        What patients say
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {data.map((r, i) => (
          <li key={i} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <Stars value={r.rating} />
              {r.reviewedAt && <span className="text-xs text-slate-500">{formatDate(r.reviewedAt)}</span>}
            </div>
            {r.comment && <p className="mt-2 text-sm text-slate-700">“{r.comment}”</p>}
            <p className="mt-2 text-xs font-medium text-slate-500">{r.patientName}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
