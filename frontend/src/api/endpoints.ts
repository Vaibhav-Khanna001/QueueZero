import { api } from './client'
import type {
  Appointment,
  AuthResponse,
  Doctor,
  Insights,
  NotificationFeed,
  PublishManyInput,
  PublishSlotsInput,
  RegisterInput,
  Review,
  Slot,
  User,
  VisitOutcome,
} from './types'

export const authApi = {
  login: (email: string, password: string) =>
    api<AuthResponse>('/auth/login', { method: 'POST', body: { email, password } }),
  register: (input: RegisterInput) => api<AuthResponse>('/auth/register', { method: 'POST', body: input }),
  me: () => api<User>('/auth/me'),
}

export const doctorsApi = {
  list: () => api<Doctor[]>('/doctors'),
  reviews: (doctorId: string) => api<Review[]>(`/doctors/${doctorId}/reviews`),
  slots: (doctorId: string, from: string, to: string) =>
    api<Slot[]>(`/doctors/${doctorId}/slots`, { query: { from, to } }),
}

export const slotsApi = {
  publish: (input: PublishSlotsInput) => api<{ created: number }>('/slots', { method: 'POST', body: input }),
  publishMany: (input: PublishManyInput) =>
    api<{ created: number; skipped: number }>('/slots/batch', { method: 'POST', body: input }),
  remove: (id: string) => api<null>(`/slots/${id}`, { method: 'DELETE' }),
}

export const appointmentsApi = {
  book: (slotId: string, reason?: string) =>
    api<Appointment>('/appointments', { method: 'POST', body: { slotId, reason } }),
  mine: (range?: { from: string; to: string }) => api<Appointment[]>('/appointments/me', { query: range }),
  cancel: (id: string) => api<Appointment>(`/appointments/${id}/cancel`, { method: 'PATCH' }),
  reschedule: (id: string, slotId: string) =>
    api<Appointment>(`/appointments/${id}/reschedule`, { method: 'POST', body: { slotId } }),
  review: (id: string, rating: number, comment?: string) =>
    api<Appointment>(`/appointments/${id}/review`, { method: 'POST', body: { rating, comment } }),
  setOutcome: (id: string, status: VisitOutcome) =>
    api<Appointment>(`/appointments/${id}/outcome`, { method: 'PATCH', body: { status } }),
  setNotes: (id: string, notes: string) =>
    api<Appointment>(`/appointments/${id}/notes`, { method: 'PATCH', body: { notes } }),
}

export const patientsApi = {
  history: (patientId: string) => api<Appointment[]>(`/patients/${patientId}/appointments`),
}

/** The browser's IANA time zone, so the API groups days the way the doctor sees them. */
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone

export const insightsApi = {
  get: (from: string, to: string) => api<Insights>('/insights', { query: { from, to, tz: timeZone } }),
}

export const notificationsApi = {
  feed: () => api<NotificationFeed>('/notifications'),
  markAllRead: () => api<null>('/notifications/read', { method: 'POST' }),
}

export const demoApi = {
  startRace: () => api<{ slotId: string; tokens: string[] }>('/demo/race', { method: 'POST' }),
  bookAs: (token: string, slotId: string) =>
    api<Appointment>('/appointments', { method: 'POST', body: { slotId }, token }),
}

/** React Query keys, in one place so mutations can invalidate the right data. */
export const queryKeys = {
  doctors: ['doctors'] as const,
  slots: (doctorId: string) => ['doctors', doctorId, 'slots'] as const,
  myAppointments: ['appointments', 'me'] as const,
  insights: ['insights'] as const,
  notifications: ['notifications'] as const,
  reviews: (doctorId: string) => ['doctors', doctorId, 'reviews'] as const,
  patientHistory: (patientId: string) => ['appointments', 'patient', patientId] as const,
}
