import { useEffect } from 'react'

/** Sets the browser tab title, e.g. "My appointments · QueueZero". */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} · QueueZero`
  }, [title])
}
