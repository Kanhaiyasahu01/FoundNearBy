import { useSyncExternalStore } from "react"

const MOBILE_BREAKPOINT = 768

/**
 * Subscribe to the md breakpoint without setState-in-effect.
 * shadcn ships an effect-based version; this keeps the same API while
 * satisfying react-hooks/set-state-in-effect.
 */
function subscribe(onStoreChange: () => void) {
  const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
  mql.addEventListener("change", onStoreChange)
  return () => mql.removeEventListener("change", onStoreChange)
}

function getSnapshot() {
  return window.innerWidth < MOBILE_BREAKPOINT
}

/** SSR / prerender: assume desktop so the icon sidebar mounts first. */
function getServerSnapshot() {
  return false
}

export function useIsMobile() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
