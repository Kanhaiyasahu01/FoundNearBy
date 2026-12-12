"use client";

type LocalTimeProps = {
  /** ISO instant from the server. */
  iso: string;
};

/**
 * Renders an instant in the viewer's own timezone. The server has no idea of the
 * owner's zone, so formatting happens in the browser; the server pass renders
 * the same text in UTC and `suppressHydrationWarning` covers the expected diff.
 */
export function LocalTime({ iso }: LocalTimeProps) {
  const text = new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {text}
    </time>
  );
}
