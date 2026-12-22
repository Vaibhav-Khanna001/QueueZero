import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { notificationsApi, queryKeys } from '../api/endpoints'
import type { Notification } from '../api/types'
import { notificationText, timeAgo } from '../lib/notifications'
import { useNotifications } from '../lib/useNotifications'

export function NotificationList({
  items,
  now,
  highlight,
}: {
  items: Notification[]
  now: number
  highlight?: Set<string>
}) {
  return (
    <ul className="divide-y divide-slate-100">
      {items.map((n) => (
        <li key={n.id} className="flex gap-3 px-4 py-3">
          <span
            aria-hidden="true"
            className={`mt-1.5 size-2 shrink-0 rounded-full ${highlight?.has(n.id) ? 'bg-teal-600' : 'bg-transparent'}`}
          />
          <span className="min-w-0">
            <span className="block text-sm text-slate-800">{notificationText(n)}</span>
            <span className="block text-xs text-slate-500">{timeAgo(n.createdAt, now)}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

export function NotificationBell({ viewAllTo }: { viewAllTo: string }) {
  const queryClient = useQueryClient()
  const { data } = useNotifications()
  const [open, setOpen] = useState(false)
  // Unread when the panel opened, so they stay marked while it is open.
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const [openedAt, setOpenedAt] = useState(0)
  const root = useRef<HTMLDivElement>(null)

  const markRead = useMutation({
    mutationFn: notificationsApi.markAllRead,
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
  })

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const toggle = () => {
    if (!open) {
      setFresh(new Set(data?.items.filter((n) => !n.readAt).map((n) => n.id)))
      setOpenedAt(Date.now())
      if (data?.unread) markRead.mutate()
    }
    setOpen(!open)
  }

  const unread = markRead.isPending || markRead.isSuccess ? 0 : (data?.unread ?? 0)

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        className="relative rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-700"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          className="size-5"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M14.857 17.082a24 24 0 0 0 5.454-1.31A8.97 8.97 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.97 8.97 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.3 24.3 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0"
          />
        </svg>
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 grid min-w-4.5 place-items-center rounded-full bg-rose-600 px-1 text-[11px] leading-4.5 font-semibold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-20 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
          <p className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900">Notifications</p>
          {data?.items.length ? (
            <div className="max-h-96 overflow-y-auto">
              <NotificationList items={data.items} now={openedAt} highlight={fresh} />
            </div>
          ) : (
            <p className="px-4 py-6 text-center text-sm text-slate-500">
              Nothing yet. Bookings, cancellations and reviews show up here.
            </p>
          )}
          <Link
            to={viewAllTo}
            onClick={() => setOpen(false)}
            className="block border-t border-slate-100 px-4 py-2.5 text-center text-sm font-medium text-teal-700 hover:bg-slate-50"
          >
            {viewAllTo === '/dashboard' ? 'Go to dashboard' : 'Go to my appointments'}
          </Link>
        </div>
      )}
    </div>
  )
}
