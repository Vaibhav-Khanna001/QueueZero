import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { slotsApi } from '../../api/endpoints'
import { Modal } from '../../components/Modal'
import { Button, ErrorBanner, Field, SelectField } from '../../components/ui'
import { addDays, localToIso, toDateKey } from '../../lib/dates'
import { messageOf } from '../../lib/errors'
import { templateWindows } from '../../lib/schedule'
import { useRefreshDoctorData } from './useDoctorData'

const SLOT_LENGTHS = [15, 20, 30, 45, 60]

const slotLengthOptions = SLOT_LENGTHS.map((m) => ({ value: m, label: `${m} minutes` }))

function SlotLengthSelect({ id = 'slotMinutes' }: { id?: string }) {
  return <SelectField label="Slot length" id={id} name="slotMinutes" defaultValue={30} options={slotLengthOptions} />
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

const WEEKDAYS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' },
]

/** Publish the same hours on chosen weekdays for the next few weeks, in one request. */
function WeeklyForm({ onPublished }: { onPublished: (day: string) => void }) {
  const refresh = useRefreshDoctorData()
  const [result, setResult] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const publish = useMutation({
    mutationFn: slotsApi.publishMany,
    onSuccess: ({ created, skipped }) => {
      const skippedText = skipped ? ` Skipped ${skipped} day${skipped === 1 ? '' : 's'} that already had slots.` : ''
      setResult(`Created ${created} slot${created === 1 ? '' : 's'}.${skippedText}`)
      void refresh()
    },
  })

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const weekdays = form.getAll('weekday').map(Number)
    const start = String(form.get('start'))
    const end = String(form.get('end'))
    setResult(null)
    setFormError(null)
    if (weekdays.length === 0) return setFormError('Pick at least one weekday.')
    if (end <= start) return setFormError('The end time must be after the start time.')
    const windows = templateWindows({ weekdays, start, end, weeks: Number(form.get('weeks')) }, new Date())
    publish.mutate(
      { windows, slotMinutes: Number(form.get('slotMinutes')) },
      { onSuccess: () => onPublished(toDateKey(new Date(windows[0].startsAt))) },
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <fieldset>
        <legend className="text-sm font-medium text-slate-700">Days</legend>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {WEEKDAYS.map(({ day, label }) => (
            <label key={day} className="cursor-pointer">
              <input
                type="checkbox"
                name="weekday"
                value={day}
                defaultChecked={day >= 1 && day <= 5}
                className="peer sr-only"
              />
              <span className="inline-block rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-medium text-slate-600 peer-checked:border-teal-700 peer-checked:bg-teal-700 peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-teal-700">
                {label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <Field label="From" name="start" id="weekly-start" type="time" required defaultValue="09:00" />
        <Field label="To" name="end" id="weekly-end" type="time" required defaultValue="13:00" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <SlotLengthSelect id="weekly-slotMinutes" />
        <SelectField
          label="For the next"
          name="weeks"
          id="weeks"
          defaultValue={2}
          options={[1, 2, 3, 4].map((n) => ({ value: n, label: `${n} week${n === 1 ? '' : 's'}` }))}
        />
      </div>
      <p className="text-xs text-slate-500">
        Starts tomorrow. Days that already have slots in this window are skipped.
      </p>
      {(formError || publish.error) && <ErrorBanner>{formError ?? messageOf(publish.error)}</ErrorBanner>}
      {result && <Success>{result}</Success>}
      <Button type="submit" loading={publish.isPending} className="w-full">
        Publish weekly hours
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
  const [mode, setMode] = useState<'day' | 'weekly'>('day')
  return (
    <Modal open={open} title="Publish availability" onClose={onClose}>
      <p className="-mt-2 mb-4 text-sm text-slate-600">The window is split into slots patients can book.</p>
      <div className="mb-5 grid grid-cols-2 rounded-lg border border-slate-300 p-0.5 text-sm font-medium" role="group">
        {(
          [
            ['day', 'One day'],
            ['weekly', 'Weekly hours'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
            className={`rounded-md px-3 py-1.5 ${mode === value ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === 'day' ? <OneDayForm onPublished={onPublished} /> : <WeeklyForm onPublished={onPublished} />}
    </Modal>
  )
}
