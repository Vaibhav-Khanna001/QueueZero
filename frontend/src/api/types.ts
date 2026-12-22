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
  /** Present in the directory listing. */
  rating?: { average: number | null; count: number }
  nextAvailableAt?: string | null
}

export interface Review {
  rating: number
  comment: string | null
  reviewedAt: string | null
  patientName: string
}

export type SlotStatus = 'AVAILABLE' | 'BOOKED'

export interface Slot {
  id: string
  startsAt: string
  endsAt: string
  status: SlotStatus
}

export type AppointmentStatus = 'CONFIRMED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW'
export type VisitOutcome = 'COMPLETED' | 'NO_SHOW'

export interface Appointment {
  id: string
  status: AppointmentStatus
  slotId: string
  reason: string | null
  createdAt: string
  cancelledAt: string | null
  /** When the doctor marked the visit completed or no-show. */
  outcomeAt: string | null
  /** The doctor's private notes. Only present in a doctor's view. */
  notes?: string | null
  rating?: number | null
  review?: string | null
  reviewedAt?: string | null
  slot: Omit<Slot, 'status'> & { doctor: Doctor }
  /** Only present in a doctor's view. */
  patient?: { id: string; name: string }
}

export interface PublishSlotsInput {
  startsAt: string
  endsAt: string
  slotMinutes: number
}

export interface SlotWindow {
  startsAt: string
  endsAt: string
}

export interface PublishManyInput {
  windows: SlotWindow[]
  slotMinutes: number
}

export interface DayInsight {
  /** Local date, YYYY-MM-DD. */
  date: string
  completed: number
  noShow: number
  cancelled: number
  upcoming: number
}

export interface Insights {
  totals: {
    booked: number
    completed: number
    noShow: number
    cancelled: number
    noShowRate: number | null
  }
  perDay: DayInsight[]
  /** weekday: 0 = Sunday. */
  heatmap: { weekday: number; hour: number; count: number }[]
}

export type NotificationType = 'BOOKED' | 'CANCELLED' | 'RESCHEDULED' | 'VISIT_COMPLETED' | 'VISIT_NO_SHOW' | 'REVIEWED'

export interface Notification {
  id: string
  type: NotificationType
  actorName: string
  startsAt: string
  previousStartsAt: string | null
  rating: number | null
  readAt: string | null
  createdAt: string
}

export interface NotificationFeed {
  unread: number
  items: Notification[]
}
