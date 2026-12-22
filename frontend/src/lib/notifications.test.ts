import { describe, expect, it } from 'vitest'
import type { Notification, NotificationType } from '../api/types'
import { notificationText, timeAgo } from './notifications'

const base: Notification = {
  id: 'n1',
  type: 'BOOKED',
  actorName: 'Meera Joshi',
  startsAt: '2027-01-05T10:30:00.000Z',
  previousStartsAt: null,
  rating: null,
  readAt: null,
  createdAt: '2027-01-04T09:00:00.000Z',
}
const text = (type: NotificationType, extra: Partial<Notification> = {}) =>
  notificationText({ ...base, type, ...extra })

describe('notificationText', () => {
  it('writes one sentence per type, naming who did it', () => {
    expect(text('BOOKED')).toMatch(/^Meera Joshi booked .*10:30/)
    expect(text('CANCELLED')).toMatch(/^Meera Joshi cancelled the visit on /)
    expect(text('VISIT_COMPLETED')).toMatch(/as completed\. You can rate it now\.$/)
    expect(text('VISIT_NO_SHOW')).toMatch(/marked you as a no-show/)
    expect(text('REVIEWED', { rating: 4 })).toMatch(/4 out of 5$/)
  })

  it('shows both times for a reschedule, in local time', () => {
    const moved = text('RESCHEDULED', {
      previousStartsAt: '2027-07-05T08:00:00.000Z',
      startsAt: '2027-07-06T13:00:00.000Z',
    })
    // BST is UTC+1, so 08:00Z reads 09:00 and 13:00Z reads 1 or 2 pm, depending on the locale's clock.
    expect(moved).toMatch(/from .*09:00.* to .*(14:00|02:00\spm)/i)
  })
})

describe('timeAgo', () => {
  const now = new Date('2027-01-05T12:00:00Z').getTime()
  const ago = (ms: number) => timeAgo(new Date(now - ms).toISOString(), now)
  it('rounds down to the largest unit', () => {
    expect(ago(30_000)).toBe('just now')
    expect(ago(5 * 60_000)).toBe('5 min ago')
    expect(ago(3 * 3_600_000 + 59 * 60_000)).toBe('3 h ago')
    expect(ago(50 * 3_600_000)).toBe('2 d ago')
  })
})
