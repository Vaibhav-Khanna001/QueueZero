import { useSyncExternalStore } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { serverWaking } from '../api/client'
import { useAuth } from '../auth/auth-context'
import { NotificationBell } from './NotificationBell'

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-2 text-sm font-medium transition-colors ${
    isActive ? 'bg-teal-50 text-teal-800' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
  }`

export function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const waking = useSyncExternalStore(serverWaking.subscribe, serverWaking.get)

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold tracking-tight">
            <img src="/favicon.svg" alt="" className="size-7" />
            QueueZero
          </Link>

          {user && (
            <nav className="flex gap-1" aria-label="Main">
              {user.role === 'DOCTOR' ? (
                <NavLink to="/dashboard" className={navClass}>
                  Dashboard
                </NavLink>
              ) : (
                <>
                  <NavLink to="/doctors" className={navClass}>
                    Find a doctor
                  </NavLink>
                  <NavLink to="/appointments" className={navClass}>
                    My appointments
                  </NavLink>
                </>
              )}
            </nav>
          )}

          <div className="ml-auto flex items-center gap-3">
            {user ? (
              <>
                <NotificationBell viewAllTo={user.role === 'DOCTOR' ? '/dashboard' : '/appointments'} />
                <span className="hidden text-sm text-slate-600 sm:inline">
                  {user.name}
                  <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                    {user.role === 'DOCTOR' ? 'Doctor' : 'Patient'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Log out
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login" className={navClass}>
                  Log in
                </NavLink>
                <Link
                  to="/register"
                  className="rounded-md bg-teal-700 px-3 py-2 text-sm font-medium text-white hover:bg-teal-800"
                >
                  Register
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {waking && (
        <div
          role="status"
          className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm text-amber-900"
        >
          The server is waking up, this can take up to a minute. Your request will go through on its own.
        </div>
      )}

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <Outlet />
      </main>
    </div>
  )
}
