import { ExternalLink } from "lucide-react";

type OpsStripeDashboardLinkProps = {
  href: string;
  label?: string;
  /** Short "Stripe" label for dense tables. */
  compact?: boolean;
};

export function OpsStripeDashboardLink({
  href,
  label = "Open in Stripe",
  compact = false,
}: OpsStripeDashboardLinkProps) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="captain-focus-ring inline-flex items-center gap-1 underline-offset-2 hover:underline"
    >
      {compact ? "Stripe" : label}
      <ExternalLink className="size-3" aria-hidden />
    </a>
  );
}
