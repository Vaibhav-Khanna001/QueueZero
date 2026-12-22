import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../api/client'
import { demoApi } from '../api/endpoints'
import { Button, ErrorBanner } from '../components/ui'
import { messageOf } from '../lib/errors'
import { useDocumentTitle } from '../lib/useDocumentTitle'

const RACERS = 25

type Result = { status: number; ms: number } | null
type Phase = 'idle' | 'setting-up' | 'racing' | 'done'

const SQL = `UPDATE slots
SET    status = 'BOOKED'
WHERE  id = $1
  AND  status = 'AVAILABLE'
  AND  starts_at > now();`

export function RacePage() {
  useDocumentTitle('25 patients, 1 slot')
  const [phase, setPhase] = useState<Phase>('idle')
  const [results, setResults] = useState<Result[]>(Array(RACERS).fill(null))
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const start = async () => {
    setError(null)
    setResults(Array(RACERS).fill(null))
    setPhase('setting-up')
    let race: { slotId: string; tokens: string[] }
    try {
      race = await demoApi.startRace()
    } catch (err) {
      setError(messageOf(err))
      setPhase('idle')
      return
    }

    setPhase('racing')
    const t0 = performance.now()
    // All 25 requests leave the browser together; each tile fills in as its answer arrives.
    await Promise.all(
      race.tokens.map(async (token, i) => {
        let status: number
        try {
          await demoApi.bookAs(token, race.slotId)
          status = 201
        } catch (err) {
          status = err instanceof ApiError ? err.status : 0
        }
        const ms = Math.round(performance.now() - t0)
        setResults((prev) => prev.map((r, j) => (j === i ? { status, ms } : r)))
      }),
    )
    setElapsed(Math.round(performance.now() - t0))
    setPhase('done')
  }

  const won = results.filter((r) => r?.status === 201).length
  const refused = results.filter((r) => r?.status === 409).length
  const failed = results.filter((r) => r && r.status !== 201 && r.status !== 409).length
  const busy = phase === 'setting-up' || phase === 'racing'

  return (
    <div className="mx-auto max-w-3xl">
      <p className="text-sm font-semibold tracking-wide text-teal-700 uppercase">Live demo</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">25 patients, 1 slot</h1>
      <p className="mt-3 text-lg text-pretty text-slate-600">
        Press start and your browser sends 25 real booking requests for the same slot at the same moment, each from a
        different patient. The live API answers every one of them. Exactly one should get the slot.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button onClick={start} loading={busy}>
          {phase === 'done' ? 'Run it again' : 'Start the race'}
        </Button>
        <span role="status" className="text-sm text-slate-600">
          {phase === 'setting-up' && 'Creating a doctor, one open slot and 25 patients…'}
          {phase === 'racing' && 'Racing…'}
          {phase === 'done' &&
            `${won} booked · ${refused} refused with 409 Conflict${failed ? ` · ${failed} other errors` : ''} · all answered in ${elapsed} ms`}
        </span>
      </div>
      {error && (
        <div className="mt-4">
          <ErrorBanner>{error}</ErrorBanner>
        </div>
      )}

      <ol className="mt-6 grid grid-cols-5 gap-2" aria-label="Booking requests">
        {results.map((r, i) => (
          <li
            key={i}
            className={`rounded-xl border px-2 py-3 text-center transition-colors ${
              !r
                ? `border-slate-200 bg-white text-slate-400 ${phase === 'racing' ? 'animate-pulse' : ''}`
                : r.status === 201
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : r.status === 409
                    ? 'border-slate-200 bg-slate-100 text-slate-500'
                    : 'border-rose-300 bg-rose-50 text-rose-900'
            }`}
          >
            <span className="block text-xs font-medium">Patient {i + 1}</span>
            <span className="mt-1 block text-sm font-semibold">
              {!r ? '—' : r.status === 201 ? 'Booked' : r.status === 409 ? 'Taken' : `Error ${r.status || ''}`}
            </span>
            <span className="block text-xs tabular-nums">{r ? `${r.status || 'no answer'} · ${r.ms} ms` : ' '}</span>
          </li>
        ))}
      </ol>

      <section className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="font-semibold text-slate-900">Why only one wins</h2>
        <p className="mt-2 text-sm text-slate-600">
          Booking doesn't read the slot and then write it. It runs one conditional update, and PostgreSQL locks the row
          while it does. The first request flips the slot to booked; the other 24 wait for that lock, re-check the
          condition, find the slot already booked, update nothing, and get <code>409 Conflict</code>.
        </p>
        <pre className="mt-4 overflow-x-auto rounded-lg bg-slate-900 p-4 text-sm text-slate-100">
          <code>{SQL}</code>
        </pre>
        <p className="mt-4 text-sm text-slate-600">
          A partial unique index, one live appointment per slot, backs this up in the database. The race users you just
          created are deleted after 10 minutes.
        </p>
        <p className="mt-4 text-sm">
          <Link to="/" className="font-medium text-teal-700 underline underline-offset-4">
            Back to QueueZero
          </Link>
        </p>
      </section>
    </div>
  )
}
