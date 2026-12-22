import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../../auth/auth-context'
import { PageHeader } from '../../components/ui'

const tabClass = ({ isActive }: { isActive: boolean }) =>
  `-mb-px border-b-2 px-1 pb-3 text-sm font-medium transition-colors ${
    isActive ? 'border-teal-700 text-teal-800' : 'border-transparent text-slate-500 hover:text-slate-800'
  }`

/** The doctor's area: a header with tabs, and the selected tab below. */
export function DashboardLayout() {
  const { user } = useAuth()
  return (
    <>
      <PageHeader title={`Welcome, ${user?.name ?? 'Doctor'}`} subtitle="Your clinic at a glance." />
      <nav aria-label="Dashboard" className="mb-8 flex gap-6 border-b border-slate-200">
        <NavLink to="/dashboard" end className={tabClass}>
          Schedule
        </NavLink>
        <NavLink to="/dashboard/insights" className={tabClass}>
          Insights
        </NavLink>
      </nav>
      <Outlet />
    </>
  )
}
