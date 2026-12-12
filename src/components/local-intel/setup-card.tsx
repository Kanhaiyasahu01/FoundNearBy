import { MapPinIcon } from "lucide-react";
import { SubmitButton } from "@/components/ui/submit-button";
import { Field, inputClass, primaryButtonClass } from "@/components/forms/field";
import { formatDistance, RADIUS_PRESETS_M } from "@/server/local-intel";
import { autoSetupAction, saveMapsSetupAction } from "@/server/local-intel-app/actions";
import type { MapsRankingData } from "@/server/local-intel-app/load";
import { AREA_LABEL, AREA_TYPES, LANGUAGE_OPTIONS, areaForRadius } from "@/server/local-intel-app/setup-model";

type Ready = Extract<MapsRankingData, { state: "ready" }>;

/** Odd grid sizes from 3 up to the plan's limit. */
function gridChoices(max: number): number[] {
  const sizes: number[] = [];
  for (let n = 3; n <= max; n += 2) sizes.push(n);
  return sizes;
}

/**
 * The testing version's setup tool. In production there is no setup: the AI agent reads the connected Google listing and does
 * it by itself. Here one button does exactly what the agent does (the place ID, the map location, the language and the country
 * from Google, and keywords from the category and city). Entering things by hand is a last resort for a listing that Google
 * returns no map location for (or the fake Google used in development), and is tucked away on purpose.
 */
export function SetupCard({ data }: { data: Ready }) {
  const { subject, limits } = data;
  const placeId = subject?.placeId ?? data.profilePlaceId ?? "";
  const country = subject?.countryIso ?? "";
  const area = subject ? areaForRadius(subject.radiusM) : "city";
  const currentGrid = subject?.gridSize ?? Math.min(5, limits.gridSize);

  return (
    <section className="mt-4 rounded-3xl border border-line bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-lime/50 text-accent-ink">
          <MapPinIcon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-ink">Map setup (testing tool)</h2>
          <p className="mt-0.5 text-xs text-brand-muted">
            In production your AI agent does this by itself. {subject ? `Set up: ${subject.keywords.length} keyword${subject.keywords.length === 1 ? "" : "s"}, ${subject.gridSize} × ${subject.gridSize} grid.` : "Not set up yet."}
          </p>
        </div>
      </div>

      <form action={autoSetupAction} className="mt-4">
        <SubmitButton pendingLabel="Reading Google…" className={primaryButtonClass}>
          {subject ? "Set up again from Google" : "Set up from Google"}
        </SubmitButton>
        <p className="mt-1.5 text-xs text-brand-muted">
          Reads your connected Google profile (free): the map location, place ID, language and country, then builds keywords from your category and city.
        </p>
      </form>

      <details className="mt-4 rounded-2xl border border-line px-4 py-2">
        <summary className="flex min-h-11 cursor-pointer list-none items-center text-xs font-semibold text-ink">
          Google has no map location for this listing? Enter it by hand (testing only)
        </summary>
        <form action={saveMapsSetupAction} className="mt-2 flex flex-col gap-4 pb-2">
          <Field label="Google place ID" htmlFor="placeId" hint="Results are matched to your business by this ID only, never by name. It starts with ChIJ.">
            <input id="placeId" name="placeId" defaultValue={placeId} required className={inputClass} autoComplete="off" />
          </Field>
          <Field
            label="Map location"
            htmlFor="latlng"
            hint="Paste the full Google Maps link, or the two numbers (right-click your business in Google Maps). Example: 28.6139, 77.2090"
          >
            <input
              id="latlng"
              name="latlng"
              defaultValue={subject ? `${subject.lat}, ${subject.lng}` : ""}
              required
              inputMode="decimal"
              placeholder="latitude, longitude"
              className={inputClass}
              autoComplete="off"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Country" htmlFor="country" hint="Two letters, like IN or US.">
              <input id="country" name="country" defaultValue={country} required maxLength={2} className={`${inputClass} uppercase`} autoComplete="off" />
            </Field>
            <Field label="Language" htmlFor="language" hint="What customers search in.">
              <select id="language" name="language" defaultValue={subject?.languageCode ?? ""} required className={inputClass}>
                <option value="" disabled>
                  Choose…
                </option>
                {LANGUAGE_OPTIONS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Keywords" htmlFor="keywords" hint={`One per line, up to ${limits.keywordsPerSubject}.`}>
            <textarea id="keywords" name="keywords" required rows={3} defaultValue={subject?.keywords.join("\n") ?? ""} className={`${inputClass} h-auto py-3`} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Grid size" htmlFor="gridSize" hint="More squares cost more per real scan.">
              <select id="gridSize" name="gridSize" defaultValue={String(currentGrid)} className={inputClass}>
                {gridChoices(limits.gridSize).map((n) => (
                  <option key={n} value={n}>
                    {n} × {n} ({n * n} points)
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Area" htmlFor="area" hint="How far from the business to look.">
              <select id="area" name="area" defaultValue={area} className={inputClass}>
                {AREA_TYPES.map((a) => (
                  <option key={a} value={a}>
                    {AREA_LABEL[a]} ({formatDistance(RADIUS_PRESETS_M[a], "km")} / {formatDistance(RADIUS_PRESETS_M[a], "mi")})
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <SubmitButton pendingLabel="Saving…" className={primaryButtonClass}>
            Save by hand
          </SubmitButton>
        </form>
      </details>
    </section>
  );
}
