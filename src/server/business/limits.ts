/**
 * Most businesses one organization holds. The switcher and the overview both
 * read this many, so creating more would make them silently drop out of view.
 * Kept in its own file so server code can use it without loading the auth stack.
 */
export const BUSINESS_LIST_LIMIT = 50;
