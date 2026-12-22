import { Link } from 'react-router-dom'
import { useDemoLogin } from '../auth/useDemoLogin'
import { Button, ErrorBanner } from '../components/ui'
import { useDocumentTitle } from '../lib/useDocumentTitle'

const REPO_URL = 'https://github.com/Vaibhav-Khanna001/QueueZero'
const DOCS_URL = `${import.meta.env.VITE_API_URL.replace(/\/$/, '')}/docs`

const FEATURES = [
  {
    title: 'For doctors',
    points: [
      'A week calendar with every slot and visit',
      'Weekly hours published in one go',
      'Visit outcomes and private notes',
      'Insights: trends, no-show rate, busiest hours',
    ],
  },
  {
    title: 'For patients',
    points: [
      'Doctors by specialization, rating and next free time',
      'Book in two clicks',
      'Reschedule without losing your slot',
      'Rate completed visits',
    ],
  },
  {
    title: 'Built to be correct',
    points: [
      'No double-booking, enforced by PostgreSQL',
      'Overlapping slots rejected by an exclusion constraint',
      'Every change and its notification in one transaction',
      'End-to-end tests and CI on every push',
    ],
  },
]

const STACK = [
  'React',
  'TypeScript',
  'TanStack Query',
  'Tailwind CSS',
  'NestJS',
  'Prisma',
  'PostgreSQL',
  'GitHub Actions',
]

export function LandingPage() {
  useDocumentTitle('Clinic booking without double-bookings')
  const { loginAs, pending, error } = useDemoLogin()

  return (
    <div className="space-y-14">
      <section className="pt-6 text-center sm:pt-12">
        <p className="text-sm font-semibold tracking-wide text-teal-700 uppercase">Clinic appointment booking</p>
        <h1 className="mx-auto mt-3 max-w-3xl text-4xl font-bold tracking-tight text-balance text-slate-900 sm:text-5xl">
          No waiting-room queues. No double-bookings.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-pretty text-slate-600">
          Doctors publish their hours, patients book a slot in two clicks, and when two people click the same slot at
          the same moment, exactly one of them gets it.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button onClick={() => loginAs('DOCTOR')} loading={pending === 'DOCTOR'} disabled={pending !== null}>
            Try as a doctor
          </Button>
          <Button
            variant="secondary"
            onClick={() => loginAs('PATIENT')}
            loading={pending === 'PATIENT'}
            disabled={pending !== null}
          >
            Try as a patient
          </Button>
        </div>
        <p className="mt-3 text-sm text-slate-500">One click, no sign-up: you land in a demo account with real data.</p>
        <p className="mt-4">
          <Link to="/race" className="text-sm font-semibold text-teal-700 underline underline-offset-4">
            Watch 25 patients race for one slot →
          </Link>
        </p>
        {error && (
          <div className="mx-auto mt-4 max-w-md text-left">
            <ErrorBanner>{error}</ErrorBanner>
          </div>
        )}
      </section>

      <section aria-label="Features" className="grid gap-4 md:grid-cols-3">
        {FEATURES.map((f) => (
          <div key={f.title} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="font-semibold text-slate-900">{f.title}</h2>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              {f.points.map((p) => (
                <li key={p} className="flex gap-2">
                  <span aria-hidden="true" className="mt-0.5 text-teal-600">
                    ✓
                  </span>
                  {p}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
        <h2 className="font-semibold text-slate-900">Under the hood</h2>
        <ul className="mt-4 flex flex-wrap justify-center gap-2" aria-label="Tech stack">
          {STACK.map((s) => (
            <li key={s} className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">
              {s}
            </li>
          ))}
        </ul>
        <p className="mt-5 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm">
          <a href={REPO_URL} className="font-medium text-teal-700 underline underline-offset-4">
            Source on GitHub
          </a>
          <a href={DOCS_URL} className="font-medium text-teal-700 underline underline-offset-4">
            API docs (Swagger)
          </a>
          <Link to="/register" className="font-medium text-teal-700 underline underline-offset-4">
            Create your own account
          </Link>
        </p>
      </section>
    </div>
  )
}
