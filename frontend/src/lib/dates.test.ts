import { describe, expect, it } from 'vitest'
import { addDays, localToIso, nextDays, relativeDayLabel, toDateKey } from './dates'

describe('dates', () => {
  it('runs in the test time zone', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Europe/London')
  })

  it('formats local date keys like <input type="date">', () => {
    expect(toDateKey(new Date(2027, 0, 5, 23, 30))).toBe('2027-01-05')
  })

  it('converts a local date and time to UTC, across daylight saving', () => {
    expect(localToIso('2027-01-15', '09:00')).toBe('2027-01-15T09:00:00.000Z') // GMT
    expect(localToIso('2027-07-15', '09:00')).toBe('2027-07-15T08:00:00.000Z') // BST
  })

  it('adds calendar days, keeping the wall-clock time over a DST change', () => {
    const before = new Date(2027, 2, 27, 9, 0) // Sat, the day before clocks go forward
    const after = addDays(before, 1)
    expect(after.getHours()).toBe(9)
    expect(after.getTime() - before.getTime()).toBe(23 * 3_600_000)
  })

  it('lists the next days from local midnight', () => {
    const days = nextDays(3, new Date(2027, 0, 5, 15, 0))
    expect(days.map(toDateKey)).toEqual(['2027-01-05', '2027-01-06', '2027-01-07'])
    expect(days[0].getHours()).toBe(0)
  })

  it('labels today and tomorrow, then the weekday', () => {
    const today = new Date(2027, 0, 5, 22, 0)
    expect(relativeDayLabel(new Date(2027, 0, 5, 8, 0), today)).toBe('Today')
    expect(relativeDayLabel(new Date(2027, 0, 6, 1, 0), today)).toBe('Tomorrow')
    expect(relativeDayLabel(new Date(2027, 0, 8, 1, 0), today)).toMatch(/Fri/)
  })
})
