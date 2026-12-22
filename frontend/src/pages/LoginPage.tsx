import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { homePath, useAuth } from '../auth/auth-context'
import { useDemoLogin } from '../auth/useDemoLogin'
import { Button, Card, ErrorBanner, Field } from '../components/ui'
import { messageOf } from '../lib/errors'
import { useDocumentTitle } from '../lib/useDocumentTitle'

export function LoginPage() {
  useDocumentTitle('Log in')
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const demo = useDemoLogin()

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setError(null)
    setSubmitting(true)
    try {
      const user = await login(String(form.get('email')), String(form.get('password')))
      // Return to the page that sent us here; ProtectedRoute re-checks the role.
      const from = (location.state as { from?: string } | null)?.from
      navigate(from ?? homePath(user.role), { replace: true })
    } catch (err) {
      setError(messageOf(err))
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <Card className="sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight">Welcome back</h1>
        <p className="mt-1 text-sm text-slate-600">Log in to book or manage appointments.</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {error && <ErrorBanner>{error}</ErrorBanner>}
          <Field label="Email" name="email" type="email" autoComplete="email" required autoFocus />
          <Field label="Password" name="password" type="password" autoComplete="current-password" required />
          <Button type="submit" loading={submitting} className="w-full">
            Log in
          </Button>
        </form>

        <div className="mt-6 border-t border-slate-100 pt-6">
          <p className="text-center text-sm text-slate-600">Just looking around? Use a demo account:</p>
          {demo.error && (
            <div className="mt-3">
              <ErrorBanner>{demo.error}</ErrorBanner>
            </div>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              onClick={() => demo.loginAs('DOCTOR')}
              loading={demo.pending === 'DOCTOR'}
              disabled={demo.pending !== null || submitting}
            >
              Demo doctor
            </Button>
            <Button
              variant="secondary"
              onClick={() => demo.loginAs('PATIENT')}
              loading={demo.pending === 'PATIENT'}
              disabled={demo.pending !== null || submitting}
            >
              Demo patient
            </Button>
          </div>
        </div>

        <p className="mt-6 text-center text-sm text-slate-600">
          New here?{' '}
          <Link to="/register" className="font-medium text-teal-700 underline underline-offset-4">
            Create an account
          </Link>
        </p>
      </Card>
    </div>
  )
}
