type PageIntroProps = {
  eyebrow: string;
  title: string;
  description: string;
};

/** Screen heading. Compact on phones so content starts above the fold. */
export function PageIntro({ eyebrow, title, description }: PageIntroProps) {
  return (
    <div>
      <span className="inline-flex rounded-full bg-lime/70 px-3 py-1 text-xs font-semibold text-accent-ink">
        {eyebrow}
      </span>
      <h1 className="mt-3 font-display text-2xl font-semibold tracking-tight text-ink md:mt-4 md:text-4xl">
        {title}
      </h1>
      <p className="mt-1.5 max-w-2xl text-sm text-brand-muted md:mt-2 md:text-base">
        {description}
      </p>
    </div>
  );
}
