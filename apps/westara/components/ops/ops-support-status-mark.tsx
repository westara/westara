"use client";

/**
 * Waiting chip. Open stays the amber StatusPill. This one uses the ops accent
 * so the two queue states do not read as the same pill.
 */
export function OpsSupportAccentPill({
  label,
  title,
}: {
  label: string;
  title?: string;
}) {
  return (
    <span
      role="status"
      title={title}
      className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--ops-accent)_55%,var(--ops-border))] bg-[color-mix(in_srgb,var(--ops-accent)_18%,transparent)] px-2 py-0.5 text-sm font-medium text-[var(--ops-fg)]"
    >
      <span
        className="size-1.5 shrink-0 rounded-full bg-[var(--ops-accent)]"
        aria-hidden
      />
      {label}
    </span>
  );
}
