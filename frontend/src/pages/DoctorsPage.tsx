import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { doctorsApi, queryKeys } from '../api/endpoints'
import { DoctorAvatar } from '../components/DoctorAvatar'
import { ErrorBanner, PageHeader, PageSpinner } from '../components/ui'
import { messageOf } from '../lib/errors'

export function DoctorsPage() {
  const [search, setSearch] = useState('')
  const { data: doctors, isPending, error } = useQuery({
    queryKey: queryKeys.doctors,
    queryFn: doctorsApi.list,
  })

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term) return doctors ?? []
    return (doctors ?? []).filter(
      (d) => d.name.toLowerCase().includes(term) || d.specialization?.toLowerCase().includes(term),
    )
  }, [doctors, search])

  return (
    <>
      <PageHeader title="Find a doctor" subtitle="Pick a doctor to see their open slots for the next 7 days." />

      <div className="mb-6">
        <label htmlFor="doctor-search" className="sr-only">
          Search doctors
        </label>
        <input
          id="doctor-search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by name or specialization"
          className="block w-full max-w-md rounded-lg border border-slate-300 bg-white px-3 py-2 shadow-sm placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
        />
      </div>

      {isPending ? (
        <PageSpinner />
      ) : error ? (
        <ErrorBanner>{messageOf(error)}</ErrorBanner>
      ) : filtered.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center text-slate-600">
          {doctors?.length ? `No doctors match “${search.trim()}”.` : 'No doctors have registered yet.'}
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((doctor) => (
            <li key={doctor.id}>
              <Link
                to={`/doctors/${doctor.id}`}
                className="group flex h-full items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-teal-300 hover:shadow-md focus-visible:outline-2 focus-visible:outline-teal-700"
              >
                <DoctorAvatar name={doctor.name} />
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-slate-900">{doctor.name}</span>
                  <span className="block truncate text-sm text-slate-600">
                    {doctor.specialization ?? 'General practice'}
                  </span>
                  <span className="mt-1 block text-sm font-medium text-teal-700 group-hover:underline">
                    See availability →
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
