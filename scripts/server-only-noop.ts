/**
 * Stand-in for the `server-only` marker when code runs in the worker process.
 * That package throws unless Next's server bundler resolves it; the worker is
 * a trusted server process, so the guard has nothing to protect here.
 */
export {};
