import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { PageHeader } from '../../components/ui'

const tabClass = (isActive: boolean) =>
  `-mb-px border-b-2 px-1 pb-3 text-sm font-medium transition-colors ${
    isActive ? 'border-teal-700 text-teal-800' : 'border-transparent text-slate-500 hover:text-slate-800'
  }`

/** The doctor's area: a header with tabs, and the selected tab below. */
export function DashboardLayout() {
  const { user } = useAuth()
  // A patient's history belongs to the schedule tab.
  const onPatientPage = useLocation().pathname.startsWith('/dashboard/patients/')
  return (
    <>
      <PageHeader title={`Welcome, ${user?.name ?? 'Doctor'}`} subtitle="Your clinic at a glance." />
      <nav aria-label="Dashboard" className="mb-8 flex gap-6 border-b border-slate-200">
        <NavLink to="/dashboard" end className={({ isActive }) => tabClass(isActive || onPatientPage)}>
          Schedule
        </NavLink>
        <NavLink to="/dashboard/insights" className={({ isActive }) => tabClass(isActive)}>
          Insights
        </NavLink>
      </nav>
      <Outlet />
    </>
  )
}
