/** What an owner sees for a field Google changed (the names Google's `diffMask` uses). */
const FIELD_LABEL: Record<string, string> = {
  serviceItems: "Services",
  "profile.description": "Description",
  profile: "Description",
  phoneNumbers: "Phone number",
  websiteUri: "Website",
  regularHours: "Opening hours",
  specialHours: "Special hours",
  moreHours: "More hours",
  categories: "Categories",
  title: "Business name",
  storefrontAddress: "Address",
  serviceArea: "Service area",
  labels: "Labels",
};

export type GoogleSuggestionRow = {
  /** What Google changed, in the owner's words. */
  label: string;
  /** Extra lines, for example the names of the services Google added. */
  items: readonly string[];
};

/** A readable label for a field name Google sent, falling back to a cleaned version of the raw name. */
export function fieldLabel(field: string): string {
  const known = FIELD_LABEL[field];
  if (known) return known;
  const last = field.split(".").pop() ?? field;
  const spaced = last.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * The rows that say what Google suggests on the listing: one per changed field, with the services
 * Google added listed under "Services". The same field twice shows once. Pure.
 */
export function describeGoogleSuggestions(input: {
  fields: readonly string[];
  services: readonly string[];
}): GoogleSuggestionRow[] {
  const rows: GoogleSuggestionRow[] = [];
  const seen = new Set<string>();
  for (const field of input.fields) {
    const label = fieldLabel(field);
    if (seen.has(label)) continue;
    seen.add(label);
    rows.push({ label, items: field === "serviceItems" ? input.services : [] });
  }
  return rows;
}
