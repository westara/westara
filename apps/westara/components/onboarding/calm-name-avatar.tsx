import { CaptainMark } from "@/components/captain/captain-mark";
import { calmNameInitial } from "@/lib/onboarding/calm-onboarding-shared";

/**
 * The person's own disc above the name field: the crane until there is a name,
 * then its first letter. Decorative, the field says it all to a screen reader.
 */
export function CalmNameAvatar({ name }: { name: string }) {
  const initial = calmNameInitial(name);
  return (
    <span className="calm-avatar" aria-hidden data-testid="calm-avatar">
      {/* The key replays the short entrance when the letter changes. */}
      <span key={initial || "crane"} className="calm-avatar__face">
        {initial || <CaptainMark size={48} title="" />}
      </span>
    </span>
  );
}
