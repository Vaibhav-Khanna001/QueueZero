import { createContext, useContext } from 'react'
import type { RegisterInput, Role, User } from '../api/types'

export interface AuthContextValue {
  user: User | null
  /** True while a stored token is being checked on page load. */
  loading: boolean
  login: (email: string, password: string) => Promise<User>
  register: (input: RegisterInput) => Promise<User>
  logout: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}

/** Where each role lands after signing in. */
export const homePath = (role: Role): string =>
  role === 'DOCTOR' ? '/dashboard' : '/doctors'
