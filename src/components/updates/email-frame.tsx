"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Makes a tap on a link in the preview open in the app's own page, not inside the small frame. */
function openLinksInPage(html: string): string {
  return html.replace("<head>", '<head><base target="_top">');
}

/**
 * The email, drawn in a frame that grows to the email's own height, so a phone scrolls the page once
 * instead of scrolling a box inside the page. The frame has no `allow-scripts`, so nothing inside it
 * can run code; `allow-same-origin` is only there so we can read its height, and a link opens the
 * page only when the owner taps it.
 */
export function EmailFrame({ html, title }: { html: string; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(640);

  const measure = useCallback(() => {
    const root = ref.current?.contentDocument?.documentElement;
    if (root) setHeight(Math.ceil(root.scrollHeight) + 4);
  }, []);

  // A turned phone or a resized window re-flows the email, so measure again.
  useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  return (
    <iframe
      ref={ref}
      title={title}
      sandbox="allow-same-origin allow-top-navigation-by-user-activation"
      srcDoc={openLinksInPage(html)}
      onLoad={measure}
      style={{ height }}
      className="block w-full rounded-3xl border border-line bg-white"
    />
  );
}
