import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { ApiError } from '../api/client'
import { appointmentsApi, doctorsApi, queryKeys } from '../api/endpoints'
import type { Appointment, Slot } from '../api/types'
import { addDays, formatLongDate, formatTime, nextDays, relativeDayLabel, toDateKey } from '../lib/dates'
import { messageOf } from '../lib/errors'
import { Modal } from './Modal'
import { Button, ErrorBanner, Spinner } from './ui'

const DAYS = 7

interface Props {
  appointment: Appointment | null
  onClose: () => void
  onRescheduled: (appointment: Appointment) => void
}

export function RescheduleDialog({ appointment, onClose, onRescheduled }: Props) {
  return (
    <Modal open={appointment !== null} title="Reschedule appointment" onClose={onClose}>
      {appointment && <RescheduleForm appointment={appointment} onClose={onClose} onRescheduled={onRescheduled} />}
    </Modal>
  )
}

function RescheduleForm({ appointment, onClose, onRescheduled }: Props & { appointment: Appointment }) {
  const queryClient = useQueryClient()
  const doctorId = appointment.slot.doctor.id
  const days = useMemo(() => nextDays(DAYS), [])
  const [picked, setPicked] = useState<Slot | null>(null)

  const slots = useQuery({
    queryKey: queryKeys.slots(doctorId),
    queryFn: () => doctorsApi.slots(doctorId, days[0].toISOString(), addDays(days[0], DAYS).toISOString()),
  })

  const open = useMemo(() => {
    const fetchedAt = slots.dataUpdatedAt
    return (slots.data ?? []).filter((s) => s.status === 'AVAILABLE' && new Date(s.startsAt).getTime() > fetchedAt)
  }, [slots.data, slots.dataUpdatedAt])
  const byDay = useMemo(() => {
    const groups = new Map<string, Slot[]>()
    for (const s of open) {
      const key = toDateKey(new Date(s.startsAt))
      groups.set(key, [...(groups.get(key) ?? []), s])
    }
    return groups
  }, [open])

  const move = useMutation({
    mutationFn: (slotId: string) => appointmentsApi.reschedule(appointment.id, slotId),
    onSuccess: (moved) => {
      onRescheduled(moved)
      onClose()
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) setPicked(null)
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.myAppointments }),
        queryClient.invalidateQueries({ queryKey: queryKeys.doctors }),
      ]),
  })

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        Currently <span className="font-semibold text-slate-800">{formatLongDate(appointment.slot.startsAt)}</span> at{' '}
        {formatTime(appointment.slot.startsAt)} with {appointment.slot.doctor.name}. Pick a new time; your current slot
        is only released once the new one is yours.
      </p>

      {slots.isPending ? (
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      ) : slots.error ? (
        <ErrorBanner>{messageOf(slots.error)}</ErrorBanner>
      ) : open.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
          No other open times in the next 7 days.
        </p>
      ) : (
        <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
          {days.map((day) => {
            const daySlots = byDay.get(toDateKey(day))
            if (!daySlots) return null
            return (
              <fieldset key={day.toISOString()}>
                <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {relativeDayLabel(day)} · {formatLongDate(day)}
                </legend>
                <div className="grid grid-cols-4 gap-2">
                  {daySlots.map((slot) => (
                    <button
                      key={slot.id}
                      type="button"
                      aria-pressed={picked?.id === slot.id}
                      onClick={() => setPicked(slot)}
                      className={`rounded-lg border px-2 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-teal-700 ${
                        picked?.id === slot.id
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-teal-200 bg-white text-teal-800 hover:border-teal-600 hover:bg-teal-50'
                      }`}
                    >
                      {formatTime(slot.startsAt)}
                    </button>
                  ))}
                </div>
              </fieldset>
            )
          })}
        </div>
      )}

      {move.error && (
        <ErrorBanner>
          {move.error instanceof ApiError && move.error.status === 409
            ? 'Someone just booked this slot, pick another time.'
            : messageOf(move.error)}
        </ErrorBanner>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={move.isPending}>
          Keep current time
        </Button>
        <Button disabled={!picked} loading={move.isPending} onClick={() => picked && move.mutate(picked.id)}>
          {picked ? `Move to ${formatTime(picked.startsAt)}` : 'Pick a time'}
        </Button>
      </div>
    </div>
  )
}
