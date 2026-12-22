import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { insightsApi, queryKeys } from '../../api/endpoints'
import type { DayInsight, Insights } from '../../api/types'
import { EmptyState, ErrorBanner, PageSpinner } from '../../components/ui'
import { addDays, startOfLocalDay } from '../../lib/dates'
import { messageOf } from '../../lib/errors'
import { useDocumentTitle } from '../../lib/useDocumentTitle'

const RANGES = [30, 60, 90]

// Categorical slots 1–3 of the validated chart palette; cancelled is grey context, not a series hue.
const SERIES = [
  { key: 'completed', label: 'Completed', color: '#257de0' },
  { key: 'noShow', label: 'No-show', color: '#f47230' },
  { key: 'upcoming', label: 'Not marked yet', color: '#00b894' },
  { key: 'cancelled', label: 'Cancelled', color: '#cbd5e1' },
] as const

// One-hue sequential ramp, light to dark, for the busiest-hours heatmap.
const RAMP = ['#cce3fd', '#84b9f3', '#338ced', '#1b64be', '#0e3d7e']
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0]
const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const shortDate = (key: string) => new Date(`${key}T00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' })
const hourLabel = (hour: number) => new Date(2000, 0, 1, hour).toLocaleTimeString([], { hour: 'numeric' })
const dayTotal = (d: DayInsight) => d.completed + d.noShow + d.upcoming + d.cancelled

export function InsightsPage() {
  useDocumentTitle('Insights')
  const [days, setDays] = useState(30)
  const insights = useQuery({
    queryKey: [...queryKeys.insights, days],
    queryFn: () => {
      const to = addDays(startOfLocalDay(new Date()), 1) // through the end of today
      return insightsApi.get(addDays(to, -days).toISOString(), to.toISOString())
    },
  })

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Your practice over the last {days} days</h2>
        <div
          className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-sm font-medium"
          role="group"
          aria-label="Period"
        >
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={days === r}
              onClick={() => setDays(r)}
              className={`rounded-md px-3 py-1 ${days === r ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
            >
              {r} days
            </button>
          ))}
        </div>
      </div>

      {insights.error && <ErrorBanner>{messageOf(insights.error)}</ErrorBanner>}
      {insights.isPending ? (
        <PageSpinner />
      ) : insights.data && insights.data.totals.booked + insights.data.totals.cancelled === 0 ? (
        <EmptyState title="No visits in this period yet">Once patients book you, trends show up here.</EmptyState>
      ) : (
        insights.data && <InsightsBody data={insights.data} />
      )}
    </div>
  )
}

function InsightsBody({ data }: { data: Insights }) {
  const { totals } = data
  const percent = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`)
  const tiles = [
    { label: 'Visits booked', value: totals.booked, detail: `${totals.completed + totals.noShow} already happened` },
    { label: 'Completed', value: totals.completed, detail: 'marked as seen' },
    { label: 'No-show rate', value: percent(totals.noShowRate), detail: `${totals.noShow} missed` },
    { label: 'Cancellations', value: totals.cancelled, detail: 'slots freed again' },
  ]
  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">{t.label}</p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{t.value}</p>
            <p className="mt-1 text-sm text-slate-500">{t.detail}</p>
          </div>
        ))}
      </div>
      <VisitsChart days={data.perDay} />
      <Heatmap cells={data.heatmap} />
      <details className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <summary className="cursor-pointer text-sm font-medium text-slate-700">View the numbers as a table</summary>
        <table className="mt-4 w-full text-left text-sm tabular-nums">
          <thead className="text-slate-500">
            <tr>
              <th className="py-1 font-medium">Date</th>
              {SERIES.map((s) => (
                <th key={s.key} className="py-1 text-right font-medium">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.perDay
              .filter((d) => dayTotal(d) > 0)
              .map((d) => (
                <tr key={d.date}>
                  <td className="py-1">{shortDate(d.date)}</td>
                  {SERIES.map((s) => (
                    <td key={s.key} className="py-1 text-right">
                      {d[s.key]}
                    </td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </>
  )
}

/** A rounded-up axis maximum: 1, 2 or 5 times a power of ten, at least 4. */
function niceMax(value: number): number {
  const target = Math.max(value, 4)
  const power = 10 ** Math.floor(Math.log10(target))
  return [1, 2, 5, 10].map((m) => m * power).find((v) => v >= target) ?? target
}

function VisitsChart({ days }: { days: DayInsight[] }) {
  const [hovered, setHovered] = useState<number | null>(null)
  const max = niceMax(Math.max(...days.map(dayTotal)))
  const labelEvery = Math.ceil(days.length / 6)
  const hoveredDay = hovered === null ? null : days[hovered]

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="visits-chart">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 id="visits-chart" className="font-semibold">
          Visits per day
        </h3>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600" aria-label="Legend">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-sm" style={{ background: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-6 flex gap-2">
        <div
          className="flex h-48 flex-col justify-between text-right text-xs text-slate-400 tabular-nums"
          aria-hidden="true"
        >
          <span>{max}</span>
          <span>{max / 2}</span>
          <span>0</span>
        </div>
        <div className="relative h-48 flex-1">
          {[0, 50, 100].map((top) => (
            <div key={top} className="absolute inset-x-0 border-t border-slate-100" style={{ top: `${top}%` }} />
          ))}
          <div className="absolute inset-0 flex items-end gap-[2px]" onMouseLeave={() => setHovered(null)}>
            {days.map((d, i) => (
              <div
                key={d.date}
                tabIndex={0}
                aria-label={`${shortDate(d.date)}: ${SERIES.map((s) => `${d[s.key]} ${s.label.toLowerCase()}`).join(', ')}`}
                onMouseEnter={() => setHovered(i)}
                onFocus={() => setHovered(i)}
                onBlur={() => setHovered(null)}
                className={`flex h-full min-w-0 flex-1 flex-col-reverse gap-[2px] rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                  hovered === i ? 'bg-slate-50' : ''
                }`}
              >
                {SERIES.map((s) =>
                  d[s.key] > 0 ? (
                    <div
                      key={s.key}
                      className="w-full first:rounded-b-[2px] last:rounded-t-[4px]"
                      style={{ height: `${(d[s.key] / max) * 100}%`, background: s.color }}
                    />
                  ) : null,
                )}
              </div>
            ))}
          </div>
          {hoveredDay && hovered !== null && (
            <div
              role="tooltip"
              className="pointer-events-none absolute top-0 z-10 w-40 -translate-x-1/2 rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg"
              style={{ left: `${Math.min(Math.max(((hovered + 0.5) / days.length) * 100, 12), 88)}%` }}
            >
              <p className="font-semibold text-slate-900">{shortDate(hoveredDay.date)}</p>
              {SERIES.map((s) => (
                <p key={s.key} className="mt-1 flex items-center justify-between text-slate-600">
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block size-2 rounded-sm" style={{ background: s.color }} />
                    {s.label}
                  </span>
                  <span className="font-medium text-slate-900 tabular-nums">{hoveredDay[s.key]}</span>
                </p>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="mt-2 ml-8 flex gap-[2px] text-xs text-slate-400" aria-hidden="true">
        {days.map((d, i) => (
          <span key={d.date} className="min-w-0 flex-1 overflow-visible whitespace-nowrap">
            {i % labelEvery === 0 ? shortDate(d.date) : ''}
          </span>
        ))}
      </div>
    </section>
  )
}

function Heatmap({ cells }: { cells: Insights['heatmap'] }) {
  const [hovered, setHovered] = useState<string | null>(null)
  const count = new Map(cells.map((c) => [`${c.weekday}-${c.hour}`, c.count]))
  const hours = cells.map((c) => c.hour)
  const first = Math.min(9, ...hours)
  const last = Math.max(17, ...hours)
  const columns = Array.from({ length: last - first + 1 }, (_, i) => first + i)
  const max = Math.max(1, ...cells.map((c) => c.count))
  const shade = (n: number) =>
    n === 0 ? '#f1f5f9' : RAMP[Math.min(RAMP.length - 1, Math.floor((n / max) * RAMP.length))]
  const describe = (weekday: number, hour: number) => {
    const n = count.get(`${weekday}-${hour}`) ?? 0
    return `${WEEKDAY_NAMES[weekday]} ${hourLabel(hour)}: ${n} visit${n === 1 ? '' : 's'}`
  }
  const [hw, hh] = hovered?.split('-').map(Number) ?? []

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="heatmap-title">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 id="heatmap-title" className="font-semibold">
          Busiest hours
        </h3>
        <p className="text-xs text-slate-600" aria-live="polite">
          {hovered ? describe(hw, hh) : 'Booked visits by weekday and start hour'}
        </p>
      </div>
      <div className="mt-4 overflow-x-auto">
        <div
          className="grid min-w-[36rem] gap-[2px] text-xs text-slate-500"
          style={{ gridTemplateColumns: `3rem repeat(${columns.length}, minmax(0, 1fr))` }}
          onMouseLeave={() => setHovered(null)}
        >
          <span />
          {columns.map((h) => (
            <span key={h} className="pb-1 text-center">
              {hourLabel(h)}
            </span>
          ))}
          {WEEKDAYS.map((w) => (
            <div key={w} className="contents">
              <span className="self-center">{WEEKDAY_NAMES[w]}</span>
              {columns.map((h) => (
                <div
                  key={h}
                  tabIndex={0}
                  aria-label={describe(w, h)}
                  onMouseEnter={() => setHovered(`${w}-${h}`)}
                  onFocus={() => setHovered(`${w}-${h}`)}
                  className="h-8 rounded-[3px] outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                  style={{ background: shade(count.get(`${w}-${h}`) ?? 0) }}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-end gap-1 text-xs text-slate-500" aria-hidden="true">
        Fewer
        {['#f1f5f9', ...RAMP].map((c) => (
          <span key={c} className="inline-block size-3 rounded-sm" style={{ background: c }} />
        ))}
        More
      </div>
    </section>
  )
}
