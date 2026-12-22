import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { appointmentsApi } from '../../api/endpoints'
import type { Appointment, VisitOutcome } from '../../api/types'
import { Modal } from '../../components/Modal'
import { Button, ErrorBanner, StatusBadge } from '../../components/ui'
import { formatLongDate, formatTime } from '../../lib/dates'
import { messageOf } from '../../lib/errors'
import { useRefreshDoctorData } from './useDoctorData'

interface Props {
  appointment: Appointment | null
  now: Date
  onClose: () => void
  onCancel: (appointment: Appointment) => void
}

const OUTCOMES: { value: VisitOutcome; label: string; active: string }[] = [
  { value: 'COMPLETED', label: 'Completed', active: 'border-emerald-600 bg-emerald-50 text-emerald-900' },
  { value: 'NO_SHOW', label: 'No-show', active: 'border-amber-500 bg-amber-50 text-amber-900' },
]

/** One visit, for its doctor: details, outcome, private notes, cancel. */
export function AppointmentDialog({ appointment: a, now, onClose, onCancel }: Props) {
  const refresh = useRefreshDoctorData()
  const outcome = useMutation({
    mutationFn: ({ id, status }: { id: string; status: VisitOutcome }) => appointmentsApi.setOutcome(id, status),
    onSettled: refresh,
  })

  const close = () => {
    outcome.reset()
    onClose()
  }

  const started = a ? new Date(a.slot.startsAt).getTime() <= now.getTime() : false
  const cancelled = a?.status === 'CANCELLED'

  return (
    <Modal open={a !== null} title="Visit details" onClose={close}>
      {a && (
        <div className="space-y-6">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-lg font-semibold text-slate-900">{a.patient?.name ?? 'Patient'}</p>
              <StatusBadge status={a.status} />
            </div>
            <p className="mt-1 text-sm text-slate-600">
              {formatLongDate(a.slot.startsAt)}, {formatTime(a.slot.startsAt)}–{formatTime(a.slot.endsAt)}
            </p>
            <p className="mt-3 text-sm text-slate-700">
              <span className="font-medium">Reason:</span> {a.reason ?? 'No reason given'}
            </p>
            {a.patient && (
              <Link
                to={`/dashboard/patients/${a.patient.id}`}
                className="mt-3 inline-block text-sm font-medium text-teal-700 underline underline-offset-4"
              >
                View visit history
              </Link>
            )}
          </div>

          {started && !cancelled && (
            <fieldset>
              <legend className="text-sm font-medium text-slate-700">How did the visit go?</legend>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {OUTCOMES.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={a.status === o.value}
                    disabled={outcome.isPending}
                    onClick={() => outcome.mutate({ id: a.id, status: o.value })}
                    className={`rounded-lg border px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-60 ${
                      a.status === o.value ? o.active : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              {outcome.error && (
                <div className="mt-2">
                  <ErrorBanner>{messageOf(outcome.error)}</ErrorBanner>
                </div>
              )}
            </fieldset>
          )}

          {!cancelled && <NotesForm key={a.id} appointment={a} />}

          <div className="flex justify-end gap-2">
            {a.status === 'CONFIRMED' && !started && (
              <Button
                variant="secondary"
                className="mr-auto text-rose-700"
                onClick={() => {
                  close()
                  onCancel(a)
                }}
              >
                Cancel appointment
              </Button>
            )}
            <Button variant="secondary" onClick={close}>
              Close
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}

function NotesForm({ appointment }: { appointment: Appointment }) {
  const refresh = useRefreshDoctorData()
  const [saved, setSaved] = useState(false)
  const save = useMutation({
    mutationFn: (notes: string) => appointmentsApi.setNotes(appointment.id, notes),
    onSuccess: () => setSaved(true),
    onSettled: refresh,
  })

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaved(false)
    save.mutate(String(new FormData(event.currentTarget).get('notes')))
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="visit-notes" className="block text-sm font-medium text-slate-700">
        Private notes
      </label>
      <textarea
        id="visit-notes"
        name="notes"
        rows={3}
        maxLength={2000}
        defaultValue={appointment.notes ?? ''}
        onChange={() => setSaved(false)}
        placeholder="Only you can see these"
        className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
      />
      <div className="mt-2 flex items-center justify-end gap-3">
        {saved && (
          <span role="status" className="text-sm text-emerald-700">
            Saved
          </span>
        )}
        {save.error && <span className="text-sm text-rose-700">{messageOf(save.error)}</span>}
        <Button type="submit" variant="secondary" loading={save.isPending}>
          Save notes
        </Button>
      </div>
    </form>
  )
}
