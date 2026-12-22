import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Role } from '../api/types'
import { messageOf } from '../lib/errors'
import { homePath, useAuth } from './auth-context'

/** The seeded demo accounts. Their password is public on purpose (see the README). */
export const DEMO_ACCOUNTS: Record<Role, string> = {
  DOCTOR: 'doctor@queuezero.dev',
  PATIENT: 'patient@queuezero.dev',
}
const DEMO_PASSWORD = 'Demo@1234'

/** Signs in as a demo doctor or patient with one click. */
export function useDemoLogin() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [pending, setPending] = useState<Role | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loginAs = async (role: Role) => {
    setPending(role)
    setError(null)
    try {
      const user = await login(DEMO_ACCOUNTS[role], DEMO_PASSWORD)
      navigate(homePath(user.role), { replace: true })
    } catch (err) {
      setError(messageOf(err))
      setPending(null)
    }
  }

  return { loginAs, pending, error }
}
