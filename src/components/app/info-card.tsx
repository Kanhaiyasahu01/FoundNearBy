type InfoCardProps = {
  title: string;
  description: string;
  badge?: string;
};

export function InfoCard({ title, description, badge }: InfoCardProps) {
  return (
    <div className="rounded-3xl border border-line bg-card p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-display text-lg font-semibold text-ink">{title}</h2>
        {badge ? (
          <span className="shrink-0 rounded-full bg-paper-deep px-2.5 py-0.5 text-xs font-semibold text-brand-muted">
            {badge}
          </span>
        ) : null}
      </div>
      <p className="mt-2 text-sm text-brand-muted">{description}</p>
    </div>
  );
}
