import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { slotsApi } from '../../api/endpoints'
import { Modal } from '../../components/Modal'
import { Button, ErrorBanner, Field } from '../../components/ui'
import { addDays, localToIso, toDateKey } from '../../lib/dates'
import { messageOf } from '../../lib/errors'
import { useRefreshDoctorData } from './useDoctorData'

const SLOT_LENGTHS = [15, 20, 30, 45, 60]

/** A select styled like Field: appearance-none so it takes the same padding, and height, in every browser. */
export function SlotLengthSelect({ id = 'slotMinutes' }: { id?: string }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        Slot length
      </label>
      <div className="relative mt-1">
        <select
          id={id}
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
  )
}

export function Success({ children }: { children: string }) {
  return (
    <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
      {children}
    </p>
  )
}

/** Publish one window of availability on one day. */
function OneDayForm({ onPublished }: { onPublished: (day: string) => void }) {
  const refresh = useRefreshDoctorData()
  const [result, setResult] = useState<string | null>(null)
  const [today] = useState(() => new Date())
  const publish = useMutation({
    mutationFn: slotsApi.publish,
    onSuccess: ({ created }) => {
      setResult(`Created ${created} slot${created === 1 ? '' : 's'}.`)
      void refresh()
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
    <form onSubmit={handleSubmit} className="space-y-4">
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
      <SlotLengthSelect />
      {publish.error && <ErrorBanner>{messageOf(publish.error)}</ErrorBanner>}
      {result && <Success>{result}</Success>}
      <Button type="submit" loading={publish.isPending} className="w-full">
        Publish slots
      </Button>
    </form>
  )
}

interface DialogProps {
  open: boolean
  onClose: () => void
  onPublished: (day: string) => void
}

/** Publishing availability, in a dialog opened from the schedule. */
export function AvailabilityDialog({ open, onClose, onPublished }: DialogProps) {
  return (
    <Modal open={open} title="Publish availability" onClose={onClose}>
      <p className="-mt-2 mb-5 text-sm text-slate-600">The window is split into slots patients can book.</p>
      <OneDayForm onPublished={onPublished} />
    </Modal>
  )
}
