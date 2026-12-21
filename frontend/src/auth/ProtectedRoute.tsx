import { Navigate, Outlet, useLocation } from 'react-router-dom'
import type { Role } from '../api/types'
import { PageSpinner } from '../components/ui'
import { homePath, useAuth } from './auth-context'

/** Renders child routes only for a signed-in user, and only for `role` when given. */
export function ProtectedRoute({ role }: { role?: Role }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) return <PageSpinner />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (role && user.role !== role) return <Navigate to={homePath(user.role)} replace />
  return <Outlet />
}

/** For /login and /register: a signed-in user is sent to their home page. */
export function GuestRoute() {
  const { user, loading } = useAuth()
  if (loading) return <PageSpinner />
  if (user) return <Navigate to={homePath(user.role)} replace />
  return <Outlet />
}

export function HomeRedirect() {
  const { user, loading } = useAuth()
  if (loading) return <PageSpinner />
  return <Navigate to={user ? homePath(user.role) : '/login'} replace />
}
