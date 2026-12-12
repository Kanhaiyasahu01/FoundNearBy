/**
 * How long Google takes to show a change made to a profile, in practice: about 10 minutes. Every read-back that
 * follows a change waits this long first (an approved change is re-read after it, and "I've done this" schedules a
 * re-check after it), so nothing asks Google about a change before Google can answer.
 */
export const GOOGLE_UPDATE_DELAY_MS = 10 * 60 * 1000;
