type OnboardingBriefingPreviewProps = {
  message: string;
};

/**
 * Whisper enter runs once when this node mounts (e.g. first non-empty name).
 * Do **not** key on `message` — that re-ran the enter animation on every
 * keystroke while the captain typed their display name.
 */
export function OnboardingBriefingPreview({
  message,
}: OnboardingBriefingPreviewProps) {
  return (
    <p
      className="onboarding-briefing-preview-enter rounded-lg border border-[var(--captain-gold)]/20 bg-[var(--captain-gold)]/5 px-3 py-2.5 text-sm leading-relaxed text-foreground/80"
      role="status"
      aria-live="polite"
    >
      {message}
    </p>
  );
}
