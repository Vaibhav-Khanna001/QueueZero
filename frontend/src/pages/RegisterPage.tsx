import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { Role } from '../api/types'
import { homePath, useAuth } from '../auth/auth-context'
import { Button, Card, ErrorBanner, Field } from '../components/ui'
import { messageOf } from '../lib/errors'
import { useDocumentTitle } from '../lib/useDocumentTitle'

const roles: { value: Role; label: string; description: string }[] = [
  { value: 'PATIENT', label: 'Patient', description: 'Book appointments' },
  { value: 'DOCTOR', label: 'Doctor', description: 'Publish your hours' },
]

export function RegisterPage() {
  useDocumentTitle('Create an account')
  const { register } = useAuth()
  const navigate = useNavigate()
  const [role, setRole] = useState<Role>('PATIENT')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setError(null)
    setSubmitting(true)
    try {
      const user = await register({
        name: String(form.get('name')),
        email: String(form.get('email')),
        password: String(form.get('password')),
        role,
        ...(role === 'DOCTOR' && { specialization: String(form.get('specialization')) }),
      })
      navigate(homePath(user.role), { replace: true })
    } catch (err) {
      setError(messageOf(err))
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <Card className="sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight">Create your account</h1>
        <p className="mt-1 text-sm text-slate-600">It takes less than a minute.</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <fieldset>
            <legend className="text-sm font-medium text-slate-700">I am a</legend>
            <div className="mt-1 grid grid-cols-2 gap-2">
              {roles.map((option) => (
                <label
                  key={option.value}
                  className={`cursor-pointer rounded-lg border px-3 py-2 text-center transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-teal-700 ${
                    role === option.value
                      ? 'border-teal-600 bg-teal-50 text-teal-900'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="role"
                    value={option.value}
                    checked={role === option.value}
                    onChange={() => setRole(option.value)}
                    className="sr-only"
                  />
                  <span className="block text-sm font-semibold">{option.label}</span>
                  <span className="block text-xs text-slate-500">{option.description}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {error && <ErrorBanner>{error}</ErrorBanner>}

          <Field
            label="Full name"
            name="name"
            autoComplete="name"
            required
            minLength={2}
            maxLength={80}
            placeholder={role === 'DOCTOR' ? 'Dr. Asha Rao' : 'Riya Sharma'}
          />
          <Field label="Email" name="email" type="email" autoComplete="email" required />
          <Field
            label="Password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={72}
            hint="At least 8 characters."
          />
          {role === 'DOCTOR' && (
            <Field
              label="Specialization"
              name="specialization"
              required
              minLength={2}
              maxLength={80}
              placeholder="General Physician"
            />
          )}

          <Button type="submit" loading={submitting} className="w-full">
            Create account
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-teal-700 underline underline-offset-4">
            Log in
          </Link>
        </p>
      </Card>
    </div>
  )
}
