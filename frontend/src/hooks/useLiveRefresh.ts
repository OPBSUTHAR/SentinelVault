import { useEffect, useRef } from 'react'

/** Re-run a loader on an interval + when the tab becomes visible/focused again. */
export function useLiveRefresh(fn: () => void | Promise<void>, ms: number, enabled = true) {
  const fnRef = useRef(fn)
  fnRef.current = fn

  useEffect(() => {
    if (!enabled) return
    const run = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      void fnRef.current()
    }
    const timer = window.setInterval(run, ms)
    window.addEventListener('focus', run)
    document.addEventListener('visibilitychange', run)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', run)
      document.removeEventListener('visibilitychange', run)
    }
  }, [ms, enabled])
}
