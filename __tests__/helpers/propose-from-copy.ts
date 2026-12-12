/**
 * TEST-ONLY. Detection used to propose "make Google match your profile" for description,
 * website, phone and hours. After ADR 0031 the sync refreshes the copy FROM Google, so detect
 * no longer does that. The approval, write-order, apply and read-back features still exist
 * (an AI suggestion or an owner action creates the same kind of action), and their tests need
 * a proposal that differs from Google. This creates exactly what the old detect created: it
 * compares the working copy with the listing Google shows now, saves the differences as
 * waiting actions, and runs the same auto-approve step.
 *
 * Imports are lazy so a suite that skips (no test database) never loads the database client.
 */
export async function proposeFromCopy(businessId: string): Promise<{ createdIds: string[] }> {
  const { loadGbpTarget, readRemoteContact, resolveGbp } = await import("@/server/actions/gbp-target");
  const { detectGbpSuggestions } = await import("@/server/actions/gbp-diff");
  const { GBP_DETECTABLE_FIELDS } = await import("@/server/actions/payload");
  const { saveSuggestions } = await import("@/server/actions/store");
  const { maybeAutoApproveActions } = await import("@/server/automation/auto-approve");

  const target = await loadGbpTarget(businessId);
  if (!target) return { createdIds: [] };
  const ready = await resolveGbp(target.organizationId, target.externalRef);
  if ("unavailable" in ready) return { createdIds: [] };
  const remote = await readRemoteContact(ready, target.organizationId);
  if (!remote) return { createdIds: [] };

  const { createdIds } = await saveSuggestions({
    businessId,
    externalRef: target.externalRef,
    checkedFields: GBP_DETECTABLE_FIELDS,
    suggestions: detectGbpSuggestions(target.canonical, remote),
  });
  await maybeAutoApproveActions(businessId, createdIds);
  return { createdIds };
}
