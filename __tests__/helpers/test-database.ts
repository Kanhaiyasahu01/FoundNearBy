/**
 * Database integration tests are destructive (they create and delete rows), so
 * they only run against a database whose name ends in `_test`. Anything else
 * (your dev database, a production URL) is refused and the suite is skipped.
 */
export function testDatabaseName(): string | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  try {
    const name = new URL(url).pathname.replace(/^\//, "");
    return name.endsWith("_test") ? name : null;
  } catch {
    return null;
  }
}

/** `describe` when a safe test database is configured, otherwise a visibly skipped block. */
export const describeWithTestDatabase: jest.Describe =
  testDatabaseName() ? describe : describe.skip;
