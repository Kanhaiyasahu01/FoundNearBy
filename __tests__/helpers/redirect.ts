/**
 * `redirect()` from `next/navigation` ends a server action by throwing. Tests
 * mock it to throw this error so they can assert where the action sent the user.
 */
export class Redirected extends Error {
  constructor(readonly path: string) {
    super(`REDIRECT ${path}`);
  }
}

/** The mock `redirect` implementation: always throws `Redirected`. */
export function throwRedirect(path: string): never {
  throw new Redirected(path);
}

/** Run an action and return the path it redirected to (rethrows anything else). */
export async function destination(run: () => Promise<void>): Promise<string> {
  try {
    await run();
  } catch (error) {
    if (error instanceof Redirected) return error.path;
    throw error;
  }
  throw new Error("expected a redirect");
}
