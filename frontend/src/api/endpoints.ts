import { api } from './client'
import type {
  Appointment,
  AuthResponse,
  Doctor,
  PublishSlotsInput,
  RegisterInput,
  Slot,
  User,
} from './types'

export const authApi = {
  login: (email: string, password: string) =>
    api<AuthResponse>('/auth/login', { method: 'POST', body: { email, password } }),
  register: (input: RegisterInput) =>
    api<AuthResponse>('/auth/register', { method: 'POST', body: input }),
  me: () => api<User>('/auth/me'),
}

export const doctorsApi = {
  list: () => api<Doctor[]>('/doctors'),
  slots: (doctorId: string, from: string, to: string) =>
    api<Slot[]>(`/doctors/${doctorId}/slots`, { query: { from, to } }),
}

export const slotsApi = {
  publish: (input: PublishSlotsInput) =>
    api<{ created: number }>('/slots', { method: 'POST', body: input }),
}

export const appointmentsApi = {
  book: (slotId: string, reason?: string) =>
    api<Appointment>('/appointments', { method: 'POST', body: { slotId, reason } }),
  mine: () => api<Appointment[]>('/appointments/me'),
  cancel: (id: string) =>
    api<Appointment>(`/appointments/${id}/cancel`, { method: 'PATCH' }),
}

/** React Query keys, in one place so mutations can invalidate the right data. */
export const queryKeys = {
  doctors: ['doctors'] as const,
  slots: (doctorId: string) => ['doctors', doctorId, 'slots'] as const,
  myAppointments: ['appointments', 'me'] as const,
}
