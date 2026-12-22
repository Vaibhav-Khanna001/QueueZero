/** Pure scheduling helpers for the doctor dashboard (no React, so they are easy to test). */
import type { Appointment, Slot, SlotWindow } from '../api/types'
import { addDays, relativeDayLabel, startOfLocalDay } from './dates'

/** Monday 00:00 local time of the week containing `date`. */
export function startOfWeek(date: Date): Date {
  const day = startOfLocalDay(date)
  const sinceMonday = (day.getDay() + 6) % 7
  return addDays(day, -sinceMonday)
}

/** The appointment holding each slot: the live one if any, else the latest cancelled one. */
export function appointmentsBySlot(appointments: Appointment[]): Map<string, Appointment> {
  const map = new Map<string, Appointment>()
  for (const a of appointments) {
    const current = map.get(a.slotId)
    if (!current || current.status === 'CANCELLED') map.set(a.slotId, a)
  }
  return map
}

export interface WeekStats {
  /** Live (not cancelled) visits today. */
  todayTotal: number
  /** Of those, visits already marked completed or no-show. */
  todayDone: number
  /** The next confirmed visit from now, today or later this week. */
  next: Appointment | null
  weekSlots: number
  weekBooked: number
}

/** Stats for the dashboard cards, from one week of slots and appointments. */
export function weekStats(slots: Slot[], appointments: Appointment[], now: Date): WeekStats {
  const todayStart = startOfLocalDay(now).getTime()
  const todayEnd = addDays(startOfLocalDay(now), 1).getTime()
  const live = appointments.filter((a) => a.status !== 'CANCELLED')
  const today = live.filter((a) => {
    const t = new Date(a.slot.startsAt).getTime()
    return t >= todayStart && t < todayEnd
  })
  const next =
    live
      .filter((a) => a.status === 'CONFIRMED' && new Date(a.slot.startsAt).getTime() > now.getTime())
      .sort((a, b) => a.slot.startsAt.localeCompare(b.slot.startsAt))[0] ?? null
  return {
    todayTotal: today.length,
    todayDone: today.filter((a) => a.status === 'COMPLETED' || a.status === 'NO_SHOW').length,
    next,
    weekSlots: slots.length,
    weekBooked: slots.filter((s) => s.status === 'BOOKED').length,
  }
}

/** "in 25 min", "in 3 h", then "Tomorrow" or the weekday. */
export function untilLabel(iso: string, now: Date): string {
  const minutes = Math.round((new Date(iso).getTime() - now.getTime()) / 60_000)
  if (minutes < 60) return `in ${Math.max(minutes, 1)} min`
  if (minutes < 12 * 60) return `in ${Math.round(minutes / 60)} h`
  return relativeDayLabel(new Date(iso), now)
}

export interface WeeklyTemplate {
  /** 0 = Sunday ... 6 = Saturday. */
  weekdays: number[]
  /** HH:mm, local time. */
  start: string
  end: string
  weeks: number
}

/**
 * Turns a weekly template into concrete windows in local time, starting tomorrow.
 * Built from local dates, so a daylight-saving change keeps 09:00 at 09:00.
 */
export function templateWindows(template: WeeklyTemplate, now: Date): SlotWindow[] {
  const first = addDays(startOfLocalDay(now), 1)
  const windows: SlotWindow[] = []
  for (let i = 0; i < template.weeks * 7; i++) {
    const day = addDays(first, i)
    if (!template.weekdays.includes(day.getDay())) continue
    const [sh, sm] = template.start.split(':').map(Number)
    const [eh, em] = template.end.split(':').map(Number)
    const startsAt = new Date(day.getFullYear(), day.getMonth(), day.getDate(), sh, sm)
    const endsAt = new Date(day.getFullYear(), day.getMonth(), day.getDate(), eh, em)
    windows.push({ startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() })
  }
  return windows
}

export type SlotState = 'open' | 'open-past' | 'upcoming' | 'needs-outcome' | 'completed' | 'no-show'

/** How a slot should look on the doctor's schedule. */
export function slotState(slot: Slot, appointment: Appointment | undefined, now: Date): SlotState {
  const started = new Date(slot.startsAt).getTime() <= now.getTime()
  const live = appointment && appointment.status !== 'CANCELLED' ? appointment : undefined
  if (!live) return started ? 'open-past' : 'open'
  if (live.status === 'COMPLETED') return 'completed'
  if (live.status === 'NO_SHOW') return 'no-show'
  return started ? 'needs-outcome' : 'upcoming'
}
