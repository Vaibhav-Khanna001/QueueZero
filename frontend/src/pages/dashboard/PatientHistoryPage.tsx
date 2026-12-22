import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiError } from '../../api/client'
import { patientsApi, queryKeys } from '../../api/endpoints'
import type { Appointment } from '../../api/types'
import { CancelAppointmentDialog } from '../../components/CancelAppointmentDialog'
import { DoctorAvatar } from '../../components/DoctorAvatar'
import { Button, EmptyState, ErrorBanner, PageSpinner, StatusBadge } from '../../components/ui'
import { formatLongDate, formatTime } from '../../lib/dates'
import { messageOf } from '../../lib/errors'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { AppointmentDialog } from './AppointmentDialog'

/** Every visit a patient has had with you, newest first, with your notes. */
export function PatientHistoryPage() {
  const { id = '' } = useParams()
  const [openId, setOpenId] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState<Appointment | null>(null)
  const history = useQuery({ queryKey: queryKeys.patientHistory(id), queryFn: () => patientsApi.history(id) })
  const visits = history.data ?? []
  const patient = visits[0]?.patient
  useDocumentTitle(patient ? `${patient.name} · History` : 'Patient history')

  const back = (
    <Link to="/dashboard" className="text-sm font-medium text-teal-700 underline underline-offset-4">
      ← Back to schedule
    </Link>
  )
  if (history.isPending) return <PageSpinner />
  if (history.error instanceof ApiError && history.error.status === 404) {
    return (
      <div className="space-y-4">
        {back}
        <EmptyState title="Patient not found">This patient has no visits with you.</EmptyState>
      </div>
    )
  }

  const now = new Date(history.dataUpdatedAt)
  const count = (status: Appointment['status']) => visits.filter((v) => v.status === status).length
  const opened = visits.find((v) => v.id === openId) ?? null

  return (
    <div className="space-y-6">
      {back}
      {history.error && <ErrorBanner>{messageOf(history.error)}</ErrorBanner>}
      {patient && (
        <div className="flex flex-wrap items-center gap-4">
          <DoctorAvatar name={patient.name} />
          <div className="mr-auto">
            <h2 className="text-xl font-semibold">{patient.name}</h2>
            <p className="text-sm text-slate-600">
              {visits.length} visit{visits.length === 1 ? '' : 's'} with you since{' '}
              {formatLongDate(visits[visits.length - 1].slot.startsAt)}
            </p>
          </div>
          <dl className="flex gap-6 text-sm">
            {(
              [
                ['Completed', count('COMPLETED')],
                ['No-shows', count('NO_SHOW')],
                ['Cancelled', count('CANCELLED')],
              ] as const
            ).map(([label, n]) => (
              <div key={label}>
                <dt className="text-slate-500">{label}</dt>
                <dd className="text-lg font-semibold tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <ol className="space-y-3">
        {visits.map((v) => {
          const upcoming = v.status === 'CONFIRMED' && new Date(v.slot.startsAt) > now
          return (
            <li key={v.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="flex flex-wrap items-center gap-3">
                <p className="font-medium text-slate-900">
                  {formatLongDate(v.slot.startsAt)}, {formatTime(v.slot.startsAt)}
                </p>
                <StatusBadge status={v.status === 'CONFIRMED' && !upcoming ? 'PAST' : v.status} />
                {v.status !== 'CANCELLED' && (
                  <Button variant="secondary" className="ml-auto" onClick={() => setOpenId(v.id)}>
                    {v.notes ? 'Edit' : 'Add notes'}
                  </Button>
                )}
              </div>
              <p className="mt-2 text-sm text-slate-600">
                <span className="font-medium text-slate-700">Reason:</span> {v.reason ?? 'No reason given'}
              </p>
              {v.notes && (
                <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm whitespace-pre-line text-amber-950">
                  {v.notes}
                </p>
              )}
            </li>
          )
        })}
      </ol>
      <AppointmentDialog appointment={opened} now={now} onClose={() => setOpenId(null)} onCancel={setCancelling} />
      <CancelAppointmentDialog appointment={cancelling} viewer="DOCTOR" onClose={() => setCancelling(null)} />
    </div>
  )
}
