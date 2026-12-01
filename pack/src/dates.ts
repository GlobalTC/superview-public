/**
 * Date helpers. "Today" is always the real current date unless a caller passes an explicit
 * ISO date (tests and overdue what-if checks do). Nothing is pinned to a fixed calendar day.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Current date as YYYY-MM-DD in the given IANA timezone (the doc's timezone in a Pack call). */
export function todayIso(timezone?: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/** Returns the explicit override when given (validated), otherwise the current date. */
export function resolveToday(today?: string | null, timezone?: string): string {
  const trimmed = (today || "").trim();
  if (!trimmed) return todayIso(timezone);
  if (!ISO_DATE.test(trimmed)) {
    throw new Error(`Invalid date "${trimmed}": expected YYYY-MM-DD.`);
  }
  return trimmed;
}
