import { useMutation } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { slotsApi } from '../../api/endpoints'
import type { Appointment, Slot } from '../../api/types'
import { CancelAppointmentDialog } from '../../components/CancelAppointmentDialog'
import { Button, EmptyState, ErrorBanner, Spinner } from '../../components/ui'
import { addDays, formatDate, formatLongDate, formatTime, toDateKey } from '../../lib/dates'
import { messageOf } from '../../lib/errors'
import { appointmentsBySlot, slotState, startOfWeek, type SlotState } from '../../lib/schedule'
import { AppointmentDialog } from './AppointmentDialog'
import { useRefreshDoctorData, useSchedule } from './useDoctorData'

export type ScheduleView = 'day' | 'week'

interface Props {
  doctorId: string
  view: ScheduleView
  day: string
  onViewChange: (view: ScheduleView) => void
  onDayChange: (day: string) => void
  onAddAvailability: () => void
}

const stateStyles: Record<SlotState, string> = {
  open: 'border-dashed border-slate-300 bg-white text-slate-500',
  'open-past': 'border-slate-200 bg-slate-50 text-slate-400',
  upcoming: 'border-teal-200 bg-teal-50 text-teal-900',
  'needs-outcome': 'border-amber-300 bg-amber-50 text-amber-900',
  completed: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  'no-show': 'border-rose-200 bg-rose-50 text-rose-900',
}

const stateLabels: Record<SlotState, string> = {
  open: 'Open',
  'open-past': 'Not booked',
  upcoming: 'Upcoming',
  'needs-outcome': 'Mark outcome',
  completed: 'Completed',
  'no-show': 'No-show',
}

export function Schedule({ doctorId, view, day, onViewChange, onDayChange, onAddAvailability }: Props) {
  const refresh = useRefreshDoctorData()
  const [openId, setOpenId] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState<Appointment | null>(null)

  const dayStart = useMemo(() => new Date(`${day}T00:00`), [day])
  const from = view === 'week' ? startOfWeek(dayStart) : dayStart
  const to = addDays(from, view === 'week' ? 7 : 1)
  const schedule = useSchedule(doctorId, from, to)

  const remove = useMutation({ mutationFn: slotsApi.remove, onSettled: refresh })

  const slots = schedule.data?.slots ?? []
  const bySlot = useMemo(() => appointmentsBySlot(schedule.data?.appointments ?? []), [schedule.data])
  const now = new Date(schedule.dataUpdatedAt || 0)
  const booked = slots.filter((s) => s.status === 'BOOKED').length
  // The dialog follows the latest data, so it updates after a change.
  const opened = schedule.data?.appointments.find((a) => a.id === openId) ?? null
  const shift = (days: number) => onDayChange(toDateKey(addDays(dayStart, days)))
  const step = view === 'week' ? 7 : 1

  const slotProps = (slot: Slot) => {
    const appointment = bySlot.get(slot.id)
    const state = slotState(slot, appointment, now)
    const live = appointment && appointment.status !== 'CANCELLED' ? appointment : undefined
    return {
      slot,
      state,
      appointment: live,
      onOpen: live ? () => setOpenId(live.id) : undefined,
      onRemove: state === 'open' ? () => remove.mutate(slot.id) : undefined,
      removing: remove.isPending && remove.variables === slot.id,
    }
  }

  return (
    <section aria-labelledby="schedule-heading">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 id="schedule-heading" className="mr-auto text-lg font-semibold">
          {view === 'week' ? `Week of ${formatDate(from)}` : `Schedule · ${formatLongDate(dayStart)}`}
        </h2>
        <Button onClick={onAddAvailability}>+ Add availability</Button>
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-sm font-medium"
          role="group"
          aria-label="View"
        >
          {(['day', 'week'] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => onViewChange(v)}
              className={`rounded-md px-3 py-1 capitalize ${view === v ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              {v}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <Button variant="secondary" onClick={() => shift(-step)} aria-label={`Previous ${view}`}>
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
          <Button variant="secondary" onClick={() => shift(step)} aria-label={`Next ${view}`}>
            →
          </Button>
          <Button variant="secondary" onClick={() => onDayChange(toDateKey(new Date()))}>
            Today
          </Button>
        </div>
      </div>

      {schedule.error && <ErrorBanner>{messageOf(schedule.error)}</ErrorBanner>}
      {remove.error && <ErrorBanner>{messageOf(remove.error)}</ErrorBanner>}

      {schedule.isPending ? (
        <div className="flex justify-center py-16 text-teal-700">
          <Spinner className="size-7" />
        </div>
      ) : slots.length === 0 ? (
        <EmptyState title={view === 'week' ? 'No slots this week' : 'No slots on this day'}>
          Use “Add availability” to publish your hours.
        </EmptyState>
      ) : (
        <>
          <p className="mb-3 text-sm text-slate-600">
            {slots.length} slots · <span className="font-medium text-teal-800">{booked} booked</span> ·{' '}
            {slots.length - booked} open
          </p>
          {view === 'week' ? (
            <WeekGrid from={from} now={now} slots={slots} slotProps={slotProps} />
          ) : (
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              {slots.map((slot) => (
                <DayRow key={slot.id} {...slotProps(slot)} />
              ))}
            </ul>
          )}
        </>
      )}

      <AppointmentDialog appointment={opened} now={now} onClose={() => setOpenId(null)} onCancel={setCancelling} />
      <CancelAppointmentDialog appointment={cancelling} viewer="DOCTOR" onClose={() => setCancelling(null)} />
    </section>
  )
}

interface SlotProps {
  slot: Slot
  state: SlotState
  appointment?: Appointment
  onOpen?: () => void
  onRemove?: () => void
  removing: boolean
}

function DayRow({ slot, state, appointment, onOpen, onRemove, removing }: SlotProps) {
  const faded = state === 'open-past'
  return (
    <li className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 ${faded ? 'opacity-60' : ''}`}>
      <span className="w-44 shrink-0 whitespace-nowrap text-sm font-medium tabular-nums text-slate-700">
        {formatTime(slot.startsAt)}–{formatTime(slot.endsAt)}
      </span>
      {appointment ? (
        <>
          <div className="min-w-0 flex-1">
            <p className="font-medium text-slate-900">{appointment.patient?.name ?? 'Booked'}</p>
            <p className="truncate text-sm text-slate-500">{appointment.reason ?? 'No reason given'}</p>
          </div>
          <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${stateStyles[state]}`}>
            {stateLabels[state]}
          </span>
          <Button variant="secondary" onClick={onOpen}>
            Details
          </Button>
        </>
      ) : (
        <>
          <span className="flex-1 text-sm text-slate-400">{stateLabels[state]}</span>
          {onRemove && (
            <Button variant="secondary" onClick={onRemove} loading={removing}>
              Remove
            </Button>
          )}
        </>
      )}
    </li>
  )
}

function WeekGrid({
  from,
  now,
  slots,
  slotProps,
}: {
  from: Date
  now: Date
  slots: Slot[]
  slotProps: (slot: Slot) => SlotProps
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i))
  const todayKey = toDateKey(now)
  return (
    <>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="grid min-w-[56rem] grid-cols-7 divide-x divide-slate-100">
          {days.map((d) => {
            const key = toDateKey(d)
            const daySlots = slots.filter((s) => toDateKey(new Date(s.startsAt)) === key)
            return (
              <div key={key} className="min-h-48">
                <div
                  className={`border-b border-slate-100 px-2 py-2 text-center text-xs font-semibold uppercase tracking-wide ${
                    key === todayKey ? 'bg-teal-50 text-teal-800' : 'text-slate-500'
                  }`}
                >
                  {formatDate(d)}
                </div>
                <ul className="space-y-1.5 p-2">
                  {daySlots.map((slot) => (
                    <WeekChip key={slot.id} {...slotProps(slot)} />
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500" aria-label="Legend">
        {(['upcoming', 'needs-outcome', 'completed', 'no-show', 'open'] as const).map((s) => (
          <li key={s} className="flex items-center gap-1.5">
            <span className={`inline-block size-3 rounded border ${stateStyles[s]}`} />
            {stateLabels[s]}
          </li>
        ))}
      </ul>
    </>
  )
}

function WeekChip({ slot, state, appointment, onOpen, onRemove, removing }: SlotProps) {
  const time = formatTime(slot.startsAt)
  const base = `w-full rounded-lg border px-2 py-1.5 text-left text-xs ${stateStyles[state]}`
  if (appointment) {
    return (
      <li>
        <button type="button" onClick={onOpen} className={`${base} hover:brightness-95`}>
          <span className="block font-semibold tabular-nums">{time}</span>
          <span className="block truncate">{appointment.patient?.name ?? 'Booked'}</span>
          {state !== 'upcoming' && <span className="block truncate opacity-80">{stateLabels[state]}</span>}
        </button>
      </li>
    )
  }
  return (
    <li className={`${base} flex items-center justify-between gap-1`}>
      <span>
        <span className="font-semibold tabular-nums">{time}</span> {stateLabels[state]}
      </span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          disabled={removing}
          aria-label={`Remove the ${time} slot`}
          className="rounded px-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
        >
          ×
        </button>
      )}
    </li>
  )
}
