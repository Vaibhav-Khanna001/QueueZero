import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ApiError } from '../api/client'
import { appointmentsApi, queryKeys } from '../api/endpoints'
import type { Appointment } from '../api/types'
import { formatLongDate, formatTime } from '../lib/dates'
import { messageOf } from '../lib/errors'
import { Modal } from './Modal'
import { Button, ErrorBanner } from './ui'

interface Props {
  appointment: Appointment | null
  /** Who is cancelling, to phrase the dialog. */
  viewer: 'PATIENT' | 'DOCTOR'
  onClose: () => void
  onCancelled?: (appointment: Appointment) => void
}

export function CancelAppointmentDialog({ appointment, viewer, onClose, onCancelled }: Props) {
  const queryClient = useQueryClient()
  const cancel = useMutation({
    mutationFn: (id: string) => appointmentsApi.cancel(id),
    onSuccess: (cancelled) => {
      onCancelled?.(cancelled)
      onClose()
    },
    onError: (error) => {
      // Already cancelled elsewhere (409) or gone (404): the list is stale, so just refresh it.
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) onClose()
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.myAppointments }),
        // The freed slot is bookable again on the doctor's page.
        queryClient.invalidateQueries({ queryKey: queryKeys.doctors }),
      ]),
  })

  const close = () => {
    cancel.reset()
    onClose()
  }

  const other =
    viewer === 'PATIENT' ? appointment?.slot.doctor.name : (appointment?.patient?.name ?? 'the patient')

  return (
    <Modal open={appointment !== null} title="Cancel this appointment?" onClose={close}>
      {appointment && (
        <div className="space-y-4">
          <p className="text-slate-700">
            Your appointment with <span className="font-semibold">{other}</span> on{' '}
            <span className="font-semibold">{formatLongDate(appointment.slot.startsAt)}</span> at{' '}
            {formatTime(appointment.slot.startsAt)} will be cancelled and the slot freed for someone else.
          </p>
          {cancel.error && <ErrorBanner>{messageOf(cancel.error)}</ErrorBanner>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close} disabled={cancel.isPending}>
              Keep it
            </Button>
            <Button variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate(appointment.id)}>
              Cancel appointment
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}
