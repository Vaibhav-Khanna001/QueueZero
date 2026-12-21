/** Date helpers. The API speaks UTC ISO strings; the UI shows the browser's local time. */

const DAY_MS = 24 * 60 * 60 * 1000

export function startOfLocalDay(date: Date): Date {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
}

/** `YYYY-MM-DD` in local time, as used by <input type="date">. */
export function toDateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Local date + `HH:mm` → UTC ISO string for the API. */
export function localToIso(dateKey: string, time: string): string {
  return new Date(`${dateKey}T${time}`).toISOString()
}

export function nextDays(count: number, from = new Date()): Date[] {
  const start = startOfLocalDay(from)
  return Array.from({ length: count }, (_, i) => addDays(start, i))
}

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

export const formatDate = (iso: string | Date) =>
  new Date(iso).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })

export const formatLongDate = (iso: string | Date) =>
  new Date(iso).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })

export function relativeDayLabel(date: Date, today = new Date()): string {
  const diff = Math.round((startOfLocalDay(date).getTime() - startOfLocalDay(today).getTime()) / DAY_MS)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  return date.toLocaleDateString([], { weekday: 'short' })
}
