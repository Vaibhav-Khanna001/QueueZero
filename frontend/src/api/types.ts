export type Role = 'DOCTOR' | 'PATIENT'

export interface User {
  id: string
  name: string
  email: string
  role: Role
  specialization: string | null
}

export interface AuthResponse {
  accessToken: string
  user: User
}

export interface RegisterInput {
  name: string
  email: string
  password: string
  role: Role
  specialization?: string
}

export interface Doctor {
  id: string
  name: string
  specialization: string | null
}

export type SlotStatus = 'AVAILABLE' | 'BOOKED'

export interface Slot {
  id: string
  startsAt: string
  endsAt: string
  status: SlotStatus
}

export type AppointmentStatus = 'CONFIRMED' | 'CANCELLED'

export interface Appointment {
  id: string
  status: AppointmentStatus
  slotId: string
  reason: string | null
  createdAt: string
  cancelledAt: string | null
  slot: Omit<Slot, 'status'> & { doctor: Doctor }
  /** Only present in a doctor's view. */
  patient?: { id: string; name: string }
}

export interface PublishSlotsInput {
  startsAt: string
  endsAt: string
  slotMinutes: number
}
