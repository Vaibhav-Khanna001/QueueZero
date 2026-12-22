import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState, type FormEvent } from 'react'
import { appointmentsApi, doctorsApi, queryKeys, slotsApi } from '../api/endpoints'
import type { Appointment } from '../api/types'
import { useAuth } from '../auth/auth-context'
import { CancelAppointmentDialog } from '../components/CancelAppointmentDialog'
import { Button, Card, EmptyState, ErrorBanner, Field, PageHeader, Spinner } from '../components/ui'
import { addDays, formatLongDate, formatTime, localToIso, toDateKey } from '../lib/dates'
import { messageOf } from '../lib/errors'
import { useDocumentTitle } from '../lib/useDocumentTitle'

const SLOT_LENGTHS = [15, 20, 30, 45, 60]

export function DashboardPage() {
  useDocumentTitle('Dashboard')
  const { user } = useAuth()
  const doctorId = user?.id ?? ''
  const [day, setDay] = useState(() => toDateKey(new Date()))

  return (
    <>
      <PageHeader title={`Welcome, ${user?.name ?? 'Doctor'}`} subtitle="Publish your hours and see who is coming in." />
      <div className="grid gap-8 lg:grid-cols-[22rem_1fr]">
        <PublishForm doctorId={doctorId} onPublished={setDay} />
        <Schedule doctorId={doctorId} day={day} onDayChange={setDay} />
      </div>
    </>
  )
}

function PublishForm({ doctorId, onPublished }: { doctorId: string; onPublished: (day: string) => void }) {
  const queryClient = useQueryClient()
  const [result, setResult] = useState<string | null>(null)
  const [today] = useState(() => new Date())
  const publish = useMutation({
    mutationFn: slotsApi.publish,
    onSuccess: ({ created }) => {
      setResult(`Created ${created} slot${created === 1 ? '' : 's'}.`)
      void queryClient.invalidateQueries({ queryKey: queryKeys.slots(doctorId) })
    },
  })

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const date = String(form.get('date'))
    setResult(null)
    publish.mutate(
      {
        startsAt: localToIso(date, String(form.get('start'))),
        endsAt: localToIso(date, String(form.get('end'))),
        slotMinutes: Number(form.get('slotMinutes')),
      },
      { onSuccess: () => onPublished(date) },
    )
  }

  return (
    <Card className="h-fit">
      <h2 className="text-lg font-semibold">Publish availability</h2>
      <p className="mt-1 text-sm text-slate-600">The window is split into slots patients can book.</p>
      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <Field
          label="Date"
          name="date"
          type="date"
          required
          min={toDateKey(today)}
          defaultValue={toDateKey(addDays(today, 1))}
        />
        <div className="grid grid-cols-2 gap-3">
          <Field label="From" name="start" type="time" required defaultValue="09:00" />
          <Field label="To" name="end" type="time" required defaultValue="13:00" />
        </div>
        <div>
          <label htmlFor="slotMinutes" className="block text-sm font-medium text-slate-700">
            Slot length
          </label>
          {/* appearance-none so the select takes the same padding, and so height, as the inputs above in every browser */}
          <div className="relative mt-1">
            <select
              id="slotMinutes"
              name="slotMinutes"
              defaultValue={30}
              className="block w-full appearance-none rounded-lg border border-slate-300 bg-white py-2 pr-10 pl-3 text-slate-900 shadow-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            >
              {SLOT_LENGTHS.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes} minutes
                </option>
              ))}
            </select>
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="currentColor"
              className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-slate-500"
            >
              <path
                fillRule="evenodd"
                d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.06l3.71-3.83a.75.75 0 1 1 1.08 1.04l-4.25 4.39a.75.75 0 0 1-1.08 0L5.21 8.27a.75.75 0 0 1 .02-1.06Z"
                clipRule="evenodd"
              />
            </svg>
          </div>
        </div>
        {publish.error && <ErrorBanner>{messageOf(publish.error)}</ErrorBanner>}
        {result && (
          <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            {result}
          </p>
        )}
        <Button type="submit" loading={publish.isPending} className="w-full">
          Publish slots
        </Button>
      </form>
    </Card>
  )
}

interface ScheduleProps {
  doctorId: string
  day: string
  onDayChange: (day: string) => void
}

function Schedule({ doctorId, day, onDayChange }: ScheduleProps) {
  const [cancelling, setCancelling] = useState<Appointment | null>(null)
  const dayStart = new Date(`${day}T00:00`)

  // Slots and appointments are fetched together so a booked slot always has its patient.
  const schedule = useQuery({
    queryKey: [...queryKeys.slots(doctorId), day],
    queryFn: async () => {
      const [slots, appointments] = await Promise.all([
        doctorsApi.slots(doctorId, dayStart.toISOString(), addDays(dayStart, 1).toISOString()),
        appointmentsApi.mine(),
      ])
      return { slots, appointments }
    },
    enabled: doctorId !== '',
    refetchInterval: 30_000,
  })

  // The confirmed appointment holding each booked slot.
  const bySlot = useMemo(() => {
    const map = new Map<string, Appointment>()
    for (const a of schedule.data?.appointments ?? []) if (a.status === 'CONFIRMED') map.set(a.slotId, a)
    return map
  }, [schedule.data])

  const list = schedule.data?.slots ?? []
  const booked = list.filter((s) => s.status === 'BOOKED').length
  const fetchedAt = schedule.dataUpdatedAt
  const shift = (days: number) => onDayChange(toDateKey(addDays(dayStart, days)))

  return (
    <section aria-labelledby="schedule-heading">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 id="schedule-heading" className="mr-auto text-lg font-semibold">
          Schedule · {formatLongDate(dayStart)}
        </h2>
        <div className="flex items-center gap-1">
          <Button variant="secondary" onClick={() => shift(-1)} aria-label="Previous day">
            ←
          </Button>
          <label htmlFor="schedule-day" className="sr-only">
            Day
          </label>
          <input
            id="schedule-day"
            type="date"
            value={day}
            onChange={(event) => event.target.value && onDayChange(event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm shadow-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
          />
          <Button variant="secondary" onClick={() => shift(1)} aria-label="Next day">
            →
          </Button>
          <Button variant="secondary" onClick={() => onDayChange(toDateKey(new Date()))}>
            Today
          </Button>
        </div>
      </div>

      {schedule.error && <ErrorBanner>{messageOf(schedule.error)}</ErrorBanner>}

      {schedule.isPending ? (
        <div className="flex justify-center py-16 text-teal-700">
          <Spinner className="size-7" />
        </div>
      ) : list.length === 0 ? (
        <EmptyState title="No slots on this day">Use the form to publish your hours.</EmptyState>
      ) : (
        <>
          <p className="mb-3 text-sm text-slate-600">
            {list.length} slots · <span className="font-medium text-teal-800">{booked} booked</span> ·{' '}
            {list.length - booked} open
          </p>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            {list.map((slot) => {
              const appointment = bySlot.get(slot.id)
              const past = new Date(slot.startsAt).getTime() <= fetchedAt
              return (
                <li key={slot.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 ${past ? 'opacity-60' : ''}`}>
                  <span className="w-44 shrink-0 whitespace-nowrap text-sm font-medium tabular-nums text-slate-700">
                    {formatTime(slot.startsAt)}–{formatTime(slot.endsAt)}
                  </span>
                  {appointment ? (
                    <>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-slate-900">{appointment.patient?.name ?? 'Booked'}</p>
                        <p className="truncate text-sm text-slate-500">{appointment.reason ?? 'No reason given'}</p>
                      </div>
                      {!past && (
                        <Button variant="secondary" onClick={() => setCancelling(appointment)}>
                          Cancel
                        </Button>
                      )}
                    </>
                  ) : (
                    <span className="flex-1 text-sm text-slate-400">{slot.status === 'BOOKED' ? 'Booked' : 'Open'}</span>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}

      <CancelAppointmentDialog appointment={cancelling} viewer="DOCTOR" onClose={() => setCancelling(null)} />
    </section>
  )
}
