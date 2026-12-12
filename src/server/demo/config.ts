/**
 * The reviewer demo. A demo workspace is an ordinary organization whose id starts with `demo_`; its Google
 * calls are answered by the database-backed demo provider, never by Google.
 */
export const DEMO_ORGANIZATION_PREFIX = "demo_";

/** Demo listings use this prefix, so one can never be mistaken for a real Google resource. */
export const DEMO_LOCATION_PREFIX = "locations/demo-";

/** True for a demo workspace. */
export function isDemoOrganization(organizationId: string): boolean {
  return organizationId.startsWith(DEMO_ORGANIZATION_PREFIX);
}

/** The demo button and provider exist only when `DEMO_LOGIN=on`. */
export function isDemoEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.DEMO_LOGIN?.trim().toLowerCase() === "on";
}
