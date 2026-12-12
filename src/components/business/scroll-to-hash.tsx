"use client";

import { useEffect } from "react";

/** How long to keep looking for a section that has not streamed in yet. */
const GIVE_UP_MS = 5000;

/**
 * Scroll to the section named in the address (`/tools/business#business-services`). The Business page streams in
 * after its shell, so the browser's own jump to a `#section` can run before that section exists and leave the owner
 * at the top. This waits for the section to appear (and also follows later hash changes), then scrolls to it once.
 * Renders nothing.
 */
export function ScrollToHash() {
  useEffect(() => {
    let observer: MutationObserver | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    function stop() {
      observer?.disconnect();
      observer = null;
      if (timer) clearTimeout(timer);
      timer = null;
    }

    function go() {
      stop();
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id) return;
      const reveal = () => {
        const target = document.getElementById(id);
        if (!target) return false;
        target.scrollIntoView({ block: "start" });
        return true;
      };
      if (reveal()) return;
      // Not there yet: wait for it to stream in, but never forever.
      observer = new MutationObserver(() => {
        if (reveal()) stop();
      });
      observer.observe(document.body, { childList: true, subtree: true });
      timer = setTimeout(stop, GIVE_UP_MS);
    }

    go();
    window.addEventListener("hashchange", go);
    return () => {
      stop();
      window.removeEventListener("hashchange", go);
    };
  }, []);

  return null;
}
