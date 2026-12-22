type OnboardingShellHeaderProps = {
  headerKey: string;
  eyebrow: string;
  title: string;
  reassurance: string;
};

const titleClassName =
  "text-pretty font-[family-name:var(--font-captain-display)] text-[1.75rem] font-semibold leading-[1.2] tracking-[-0.025em] sm:text-[1.9rem] lg:text-3xl";

export function OnboardingShellHeader({
  headerKey,
  eyebrow,
  title,
  reassurance,
}: OnboardingShellHeaderProps) {
  return (
    <div className="min-w-0">
      {/* Type floor: .captain-type-label (12→10) — never raw text-xs on mobile labels */}
      <p className="captain-type-label text-[var(--captain-gold-dim)]">
        {eyebrow}
      </p>
      {/*
        key={headerKey} remounts title/reassurance so .captain-whisper-enter
        re-runs on step change (CSS animations do not re-fire on prop updates).
        mt-3: eyebrow is short gold — needs air before the 28px H1.
      */}
      <div key={headerKey} className="captain-whisper-enter mt-3 sm:mt-3.5">
        <h1 className={titleClassName}>{title}</h1>
        {/* Mobile: reassurance lives on compact progress bar — avoid duplicate step copy */}
        <p className="mt-3 hidden text-sm leading-relaxed text-muted-foreground lg:block">
          {reassurance}
        </p>
      </div>
    </div>
  );
}
