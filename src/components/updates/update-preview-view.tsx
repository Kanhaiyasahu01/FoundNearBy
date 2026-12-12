import { redirect } from "next/navigation";
import { PageIntro } from "@/components/app/page-intro";
import { MonthlyReport } from "@/components/reports/monthly-report";
import { ReportMonthPicker } from "@/components/reports/report-month-picker";
import { ReportsNav } from "@/components/reports/reports-nav";
import { EmailFrame } from "@/components/updates/email-frame";
import { requireRole } from "@/server/auth/guards";
import { UserRole } from "@/server/auth/roles";
import { getWorkspace } from "@/server/business/access";
import { loadFirstScanAt, loadMapsReport } from "@/server/local-intel-app/report";
import { parseReportMonth, reportMonthOptions, type ReportMonth } from "@/server/local-intel-app/report-months";
import { needsOnboarding } from "@/server/business/progress";
import { loadPostAutopilot } from "@/server/posts/autopilot-store";
import { buildUpdate, type UpdateKind } from "@/server/updates/model";
import { loadUpdateInput } from "@/server/updates/load";
import { renderUpdate } from "@/server/updates/render";
import { monthlyWindow } from "@/server/updates/windows";

type PreviewProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function parseKind(raw: string | string[] | undefined): UpdateKind {
  return (Array.isArray(raw) ? raw[0] : raw) === "monthly" ? "monthly" : "weekly";
}

/**
 * The weekly update and the monthly report, drawn exactly as the email will look, from this business's
 * real data. A preview only: nothing is sent from here. The email is shown in a frame that cannot run
 * scripts, so what you see is the email and never part of the page.
 */
export async function UpdatePreviewView({ searchParams }: PreviewProps = {}) {
  await requireRole([UserRole.OWNER, UserRole.AGENCY]);
  const workspace = await getWorkspace();
  if (needsOnboarding(workspace) || !workspace?.business) redirect("/onboarding");

  const params = searchParams ? await searchParams : {};
  const kind = parseKind(params.kind);
  const businessId = workspace.business.id;
  const now = new Date();

  // Past reports (monthly only): which months can be opened, and which one was asked for. A month that cannot be opened is
  // ignored and the latest report is shown, so a bad address never breaks the page.
  let months: ReportMonth[] = [];
  let selected: ReportMonth | null = null;
  if (kind === "monthly") {
    const [{ config }, firstScanAt] = await Promise.all([loadPostAutopilot(businessId), loadFirstScanAt(businessId)]);
    const last = monthlyWindow(now, config.timeZone).firstDay;
    months = reportMonthOptions({ lastComplete: { year: last.year, month: last.month }, firstScanAt, timeZone: config.timeZone });
    selected = parseReportMonth(params.month, months);
  }

  const loaded = await loadUpdateInput(businessId, kind, now, selected ? { year: selected.year, month: selected.month } : undefined);
  // The numbers are for the month shown. The maps show the latest scans, or, for a past month, the scans as they stood at its end.
  // The reads are short database lookups, after the slower Google reads above.
  const maps =
    kind === "monthly" && loaded
      ? await loadMapsReport({ businessId, before: selected ? loaded.window.end : new Date(now.getTime() + 60_000) })
      : null;
  const mapsNote = selected ? `Showing your scans as they were at the end of ${selected.label}.` : "Showing your latest scans.";
  const email = loaded
    ? renderUpdate(buildUpdate(loaded.input), { businessName: loaded.input.businessName, unsubscribeUrl: null, preview: true })
    : null;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageIntro
        eyebrow="Reports"
        title={kind === "weekly" ? "Weekly update" : "Monthly report"}
        description={
          kind === "weekly"
            ? "A short note on what FoundNearBy did last week and how customers found you, for owners who do not open the app."
            : "Last month in one page: how customers found you, where you show up on Google Maps, what FoundNearBy did, and what they searched for."
        }
      />
      <ReportsNav active={kind} />
      {kind === "monthly" ? <ReportMonthPicker months={months} selectedKey={selected?.key ?? null} /> : null}

      {email && loaded ? (
        <>
          {maps ? (
            <div className="mt-5">
              <MonthlyReport input={loaded.input} window={loaded.window} maps={maps} mapsNote={mapsNote} />
              <h2 className="mt-8 text-base font-semibold text-ink">The email version</h2>
              <p className="mt-0.5 text-xs text-brand-muted">The same month as it goes out by email. Maps cannot be shown in an email, so it carries the numbers and a link.</p>
            </div>
          ) : null}
          <dl className="mt-5 grid gap-3 rounded-2xl border border-line bg-card px-4 py-3 text-sm sm:grid-cols-2">
            <div className="min-w-0 sm:col-span-2">
              <dt className="text-xs font-semibold text-brand-muted">Subject</dt>
              <dd className="mt-0.5 break-words font-semibold text-ink">{email.subject}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-brand-muted">Covers</dt>
              <dd className="mt-0.5 text-ink">{loaded.window.label}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-brand-muted">Goes out</dt>
              <dd className="mt-0.5 text-ink">
                {kind === "weekly" ? "Monday morning" : "First days of the month"}, {loaded.timeZone}
              </dd>
            </div>
          </dl>

          <p className="mt-4 text-xs font-semibold text-brand-muted">Preview of the email</p>
          <div className="mt-2">
            <EmailFrame title={`Preview: ${email.subject}`} html={email.html} />
          </div>
          <p className="mt-3 text-xs text-brand-muted">
            This is a preview from your real data. Nothing is sent from here, and sending by email is not switched on yet.
          </p>
        </>
      ) : (
        <p className="mt-6 rounded-xl bg-paper-deep px-4 py-3 text-sm text-brand-muted">We could not build the preview right now.</p>
      )}
    </div>
  );
}
