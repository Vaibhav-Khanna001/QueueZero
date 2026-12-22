const API_URL = import.meta.env.VITE_API_URL.replace(/\/$/, '')
const TOKEN_KEY = 'queuezero.token'

export const tokenStore = {
  get: (): string | null => localStorage.getItem(TOKEN_KEY),
  set: (token: string): void => localStorage.setItem(TOKEN_KEY, token),
  clear: (): void => localStorage.removeItem(TOKEN_KEY),
}

/** An HTTP error from the API, or status 0 when the API could not be reached. */
export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

let onUnauthorized: (() => void) | null = null

/** Called when an authenticated request gets 401, e.g. because the token expired. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
  query?: Record<string, string | undefined>
  /** Send this token instead of the signed-in user's (the race demo's throwaway patients). */
  token?: string
}

export async function api<T>(
  path: string,
  { method = 'GET', body, query, token: as }: RequestOptions = {},
): Promise<T> {
  const token = as ?? tokenStore.get()
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) params.set(key, value)
  }
  const url = `${API_URL}${path}${params.size ? `?${params}` : ''}`

  const send = () =>
    fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  // Reads, auth and demo set-up are safe to repeat; a booking or cancel is not, so it fails fast instead.
  const repeatable = method === 'GET' || path.startsWith('/auth/') || path.startsWith('/demo/')
  const res = await (repeatable ? sendWhileWaking(send) : sendOnce(send))

  const data: unknown = res.status === 204 ? null : await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && token && !as) onUnauthorized?.()
    throw new ApiError(res.status, errorMessage(data, res.statusText))
  }
  return data as T
}

const UNREACHABLE = 'Cannot reach the server. Check your connection and try again.'
const WAKE_TIMEOUT_MS = 90_000
const RETRY_DELAY_MS = 3_000
const SLOW_MS = 3_000
// Render's proxy answers these (without CORS headers, so fetch usually just throws) while the API starts.
const isWaking = (res: Response) => res.status === 502 || res.status === 503 || res.status === 504

async function sendOnce(send: () => Promise<Response>): Promise<Response> {
  try {
    return await send()
  } catch {
    throw new ApiError(0, UNREACHABLE)
  }
}

/** The free API host sleeps when idle and takes up to a minute to wake, so keep retrying until then. */
async function sendWhileWaking(send: () => Promise<Response>): Promise<Response> {
  const deadline = Date.now() + WAKE_TIMEOUT_MS
  let waiting = false
  const markWaiting = () => {
    if (waiting) return
    waiting = true
    setWaitingRequests(waitingRequests + 1)
  }
  // Render usually holds the first request open while the API boots instead of failing it, so a slow answer counts too.
  const slow = setTimeout(markWaiting, SLOW_MS)
  try {
    for (;;) {
      const res = await send().catch(() => null)
      if (res && !isWaking(res)) return res
      if (Date.now() + RETRY_DELAY_MS > deadline) {
        if (res) return res
        throw new ApiError(0, UNREACHABLE)
      }
      markWaiting()
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
    }
  } finally {
    clearTimeout(slow)
    if (waiting) setWaitingRequests(waitingRequests - 1)
  }
}

let waitingRequests = 0
const wakingListeners = new Set<() => void>()

function setWaitingRequests(count: number): void {
  waitingRequests = count
  wakingListeners.forEach((listener) => listener())
}

/** For useSyncExternalStore: true while any request is waiting for the API to wake up. */
export const serverWaking = {
  get: (): boolean => waitingRequests > 0,
  subscribe: (listener: () => void): (() => void) => {
    wakingListeners.add(listener)
    return () => wakingListeners.delete(listener)
  },
}

/** Nest errors carry `message` as a string or, for validation errors, a list of strings. */
function errorMessage(data: unknown, fallback: string): string {
  if (data && typeof data === 'object' && 'message' in data) {
    const { message } = data
    if (Array.isArray(message)) return message.join('. ')
    if (typeof message === 'string') return message
  }
  return fallback || 'Something went wrong'
}
