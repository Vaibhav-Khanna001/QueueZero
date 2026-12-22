import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { appointmentsApi, queryKeys } from '../api/endpoints'
import type { Appointment } from '../api/types'
import { formatLongDate } from '../lib/dates'
import { messageOf } from '../lib/errors'
import { Modal } from './Modal'
import { StarInput } from './Stars'
import { Button, ErrorBanner } from './ui'

interface Props {
  appointment: Appointment | null
  onClose: () => void
  onReviewed: (appointment: Appointment) => void
}

export function ReviewDialog({ appointment, onClose, onReviewed }: Props) {
  return (
    <Modal open={appointment !== null} title="Rate your visit" onClose={onClose}>
      {appointment && <ReviewForm appointment={appointment} onClose={onClose} onReviewed={onReviewed} />}
    </Modal>
  )
}

function ReviewForm({ appointment, onClose, onReviewed }: Props & { appointment: Appointment }) {
  const queryClient = useQueryClient()
  const [rating, setRating] = useState(0)
  const review = useMutation({
    mutationFn: ({ comment }: { comment?: string }) => appointmentsApi.review(appointment.id, rating, comment),
    onSuccess: (reviewed) => {
      onReviewed(reviewed)
      onClose()
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.myAppointments }),
        queryClient.invalidateQueries({ queryKey: queryKeys.doctors }),
      ]),
  })

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const comment = String(new FormData(event.currentTarget).get('comment') ?? '').trim()
    review.mutate({ comment: comment || undefined })
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-slate-600">
        Your visit with <span className="font-semibold text-slate-800">{appointment.slot.doctor.name}</span> on{' '}
        {formatLongDate(appointment.slot.startsAt)}. Other patients see your rating, comment and first name.
      </p>
      <StarInput value={rating} onChange={setRating} />
      <div>
        <label htmlFor="review-comment" className="block text-sm font-medium text-slate-700">
          Comment <span className="font-normal text-slate-500">(optional)</span>
        </label>
        <textarea
          id="review-comment"
          name="comment"
          rows={3}
          maxLength={500}
          placeholder="What went well? What could be better?"
          className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 shadow-sm placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
        />
      </div>
      {review.error && <ErrorBanner>{messageOf(review.error)}</ErrorBanner>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={review.isPending}>
          Not now
        </Button>
        <Button type="submit" disabled={rating === 0} loading={review.isPending}>
          Submit review
        </Button>
      </div>
    </form>
  )
}
