import { useEffect, useState } from 'react'

type ApiStatus = 'checking' | 'up' | 'down'

const API_URL = import.meta.env.VITE_API_URL

function useApiStatus(): ApiStatus {
  const [status, setStatus] = useState<ApiStatus>('checking')

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${API_URL}/health`, { signal: controller.signal })
      .then((res) => setStatus(res.ok ? 'up' : 'down'))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setStatus('down')
        if (!(error instanceof DOMException)) console.error(error)
      })
    return () => controller.abort()
  }, [])

  return status
}

const statusStyles: Record<ApiStatus, { dot: string; label: string }> = {
  checking: { dot: 'bg-amber-400', label: 'Checking API…' },
  up: { dot: 'bg-emerald-500', label: 'API and database online' },
  down: { dot: 'bg-rose-500', label: 'API unreachable' },
}

export default function App() {
  const status = useApiStatus()
  const { dot, label } = statusStyles[status]

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-24">
        <p className="text-sm font-semibold uppercase tracking-widest text-teal-700">
          QueueZero
        </p>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          Clinic appointments without the waiting room.
        </h1>
        <p className="max-w-xl text-lg text-slate-600">
          Doctors publish their hours, patients book a slot in two clicks, and
          the same slot can never be given to two people.
        </p>
        <div
          className="inline-flex w-fit items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm shadow-sm"
          role="status"
        >
          <span className={`size-2.5 rounded-full ${dot}`} aria-hidden="true" />
          {label}
        </div>
      </div>
    </main>
  )
}
