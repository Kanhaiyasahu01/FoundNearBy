import { remoteMatches, type RemoteContact } from "@/server/actions/gbp-diff";
import { GBP_FIELDS, type GbpField } from "@/server/actions/payload";
import {
  GUARD_FIELDS,
  type GuardField,
  type ListingSnapshotData,
  type SnapshotJson,
} from "@/server/guard/snapshot";

/** One watched field that differs between two snapshots of the same listing. */
export type FieldChange = {
  field: GuardField;
  /** Owner-readable values; null when the field was empty. */
  before: string | null;
  after: string | null;
  /** Comparison keys, used to build a stable identity for the change. */
  beforeKey: string | null;
  afterKey: string | null;
  /** Structured old and new value (categories, services); undefined for other fields or old snapshots. */
  beforeData?: SnapshotJson;
  afterData?: SnapshotJson;
};

/**
 * The watched fields whose value changed from `prev` to `next`. Compared by key,
 * so a value Google only reformatted (a phone number's spacing, "www." on a
 * website, extra spaces in a description) is NOT a change. Pure. Order follows
 * `GUARD_FIELDS`.
 */
export function diffSnapshots(
  prev: ListingSnapshotData,
  next: ListingSnapshotData
): FieldChange[] {
  return GUARD_FIELDS.flatMap((field): FieldChange[] => {
    const before = prev[field];
    const after = next[field];
    if (before.key === after.key) return [];
    return [
      {
        field,
        before: before.display,
        after: after.display,
        beforeKey: before.key,
        afterKey: after.key,
        beforeData: before.data,
        afterData: after.data,
      },
    ];
  });
}

/** A value FoundNearBy sent to Google (an approved action that reached SUBMITTED or VERIFIED). */
export type SentByFoundNearBy = { field: GbpField; value: string };

/** Who made a change we noticed. */
export type ChangeSource = "FOUNDNEARBY" | "OUTSIDE";

function isActionField(field: GuardField): field is GuardField & GbpField {
  return (GBP_FIELDS as readonly string[]).includes(field);
}

/**
 * Say who made a change, honestly. Google does not report who edited a listing,
 * so a change is "FOUNDNEARBY" only when one of our own sent actions for that field
 * explains the value Google shows NOW (same comparison as the read-back check).
 * Everything else is "OUTSIDE": the owner on Google, a manager, a customer's
 * suggestion Google accepted, or Google itself. Name and address are never
 * written by FoundNearBy, so they are always OUTSIDE. Pure.
 */
export function attributeChange(
  field: GuardField,
  remote: RemoteContact,
  sent: readonly SentByFoundNearBy[]
): ChangeSource {
  if (!isActionField(field)) return "OUTSIDE";
  const explained = sent.some(
    (item) => item.field === field && remoteMatches(field, item.value, remote)
  );
  return explained ? "FOUNDNEARBY" : "OUTSIDE";
}
