import { describe, expect, it } from 'vitest'
import type { Appointment, AppointmentStatus, Slot } from '../api/types'
import { appointmentsBySlot, slotState, startOfWeek, templateWindows, untilLabel, weekStats } from './schedule'

const doctor = { id: 'd1', name: 'Dr. Test', specialization: null }

function slot(id: string, startsAt: Date, status: Slot['status'] = 'AVAILABLE'): Slot {
  return {
    id,
    startsAt: startsAt.toISOString(),
    endsAt: new Date(startsAt.getTime() + 1_800_000).toISOString(),
    status,
  }
}

function appt(id: string, s: Slot, status: AppointmentStatus): Appointment {
  return {
    id,
    status,
    slotId: s.id,
    reason: null,
    createdAt: s.startsAt,
    cancelledAt: null,
    outcomeAt: null,
    slot: { id: s.id, startsAt: s.startsAt, endsAt: s.endsAt, doctor },
  }
}

describe('startOfWeek', () => {
  it('returns Monday 00:00, also for a Sunday', () => {
    const monday = startOfWeek(new Date(2026, 11, 27, 18, 0)) // Sunday 27 Dec 2026
    expect([monday.getFullYear(), monday.getMonth(), monday.getDate(), monday.getHours()]).toEqual([2026, 11, 21, 0])
    expect(startOfWeek(new Date(2026, 11, 21, 0, 0)).getDate()).toBe(21)
  })
})

describe('appointmentsBySlot', () => {
  it('prefers the live appointment over a cancelled one, in any order', () => {
    const s = slot('s1', new Date(2027, 0, 5, 10))
    const cancelled = appt('a1', s, 'CANCELLED')
    const live = appt('a2', s, 'CONFIRMED')
    expect(appointmentsBySlot([cancelled, live]).get('s1')?.id).toBe('a2')
    expect(appointmentsBySlot([live, cancelled]).get('s1')?.id).toBe('a2')
    expect(appointmentsBySlot([cancelled]).get('s1')?.id).toBe('a1')
  })
})

describe('weekStats', () => {
  it("counts today's visits, the next patient and the week's fill rate", () => {
    const now = new Date(2027, 0, 5, 12, 0)
    const morning = slot('s1', new Date(2027, 0, 5, 9), 'BOOKED')
    const noon = slot('s2', new Date(2027, 0, 5, 11), 'BOOKED')
    const later = slot('s3', new Date(2027, 0, 5, 15), 'BOOKED')
    const tomorrow = slot('s4', new Date(2027, 0, 6, 9), 'BOOKED')
    const open = slot('s5', new Date(2027, 0, 6, 10))
    const freed = slot('s6', new Date(2027, 0, 5, 16))
    const stats = weekStats(
      [morning, noon, later, tomorrow, open, freed],
      [
        appt('a1', morning, 'COMPLETED'),
        appt('a2', noon, 'NO_SHOW'),
        appt('a3', tomorrow, 'CONFIRMED'),
        appt('a4', later, 'CONFIRMED'),
        appt('a5', freed, 'CANCELLED'),
      ],
      now,
    )
    expect(stats).toMatchObject({ todayTotal: 3, todayDone: 2, weekSlots: 6, weekBooked: 4 })
    expect(stats.next?.id).toBe('a4')
  })
})

describe('untilLabel', () => {
  const now = new Date(2027, 0, 5, 10, 0)
  it('counts minutes, then hours, then names the day', () => {
    expect(untilLabel(new Date(2027, 0, 5, 10, 0, 20).toISOString(), now)).toBe('in 1 min')
    expect(untilLabel(new Date(2027, 0, 5, 10, 25).toISOString(), now)).toBe('in 25 min')
    expect(untilLabel(new Date(2027, 0, 5, 13, 0).toISOString(), now)).toBe('in 3 h')
    expect(untilLabel(new Date(2027, 0, 6, 9, 0).toISOString(), now)).toBe('Tomorrow')
  })
})

describe('templateWindows', () => {
  it('starts tomorrow, keeps only the chosen weekdays and repeats for each week', () => {
    const now = new Date(2027, 0, 4, 15, 0) // Monday
    const windows = templateWindows({ weekdays: [1, 3], start: '09:00', end: '13:00', weeks: 2 }, now)
    // Mon 4 is today, so the 14 days run Tue 5 to Mon 18: Wed 6, Mon 11, Wed 13, Mon 18.
    expect(windows.map((w) => new Date(w.startsAt).getDate())).toEqual([6, 11, 13, 18])
    expect(windows[0]).toEqual({ startsAt: '2027-01-06T09:00:00.000Z', endsAt: '2027-01-06T13:00:00.000Z' })
  })

  it('keeps 09:00 local on both sides of a daylight-saving change', () => {
    const now = new Date(2027, 2, 25, 12, 0) // Thu 25 Mar 2027; clocks go forward on Sun 28 Mar
    const windows = templateWindows({ weekdays: [6, 1], start: '09:00', end: '12:00', weeks: 1 }, now)
    expect(windows.map((w) => w.startsAt)).toEqual([
      '2027-03-27T09:00:00.000Z', // Sat, GMT
      '2027-03-29T08:00:00.000Z', // Mon, BST
    ])
  })

  it('returns nothing when no weekday is picked', () => {
    expect(templateWindows({ weekdays: [], start: '09:00', end: '12:00', weeks: 4 }, new Date())).toEqual([])
  })
})

describe('slotState', () => {
  const now = new Date(2027, 0, 5, 12, 0)
  const past = slot('p', new Date(2027, 0, 5, 9), 'BOOKED')
  const future = slot('f', new Date(2027, 0, 5, 15), 'BOOKED')

  it.each([
    ['open', future, undefined],
    ['open-past', past, undefined],
    ['open', future, 'CANCELLED'],
    ['upcoming', future, 'CONFIRMED'],
    ['needs-outcome', past, 'CONFIRMED'],
    ['completed', past, 'COMPLETED'],
    ['no-show', past, 'NO_SHOW'],
  ] as const)('%s', (expected, s, status) => {
    expect(slotState(s, status ? appt('a', s, status) : undefined, now)).toBe(expected)
  })
})
