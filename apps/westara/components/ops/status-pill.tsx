import {
  CaptainStatusDot,
  CaptainStatusPill,
} from "@/components/captain/status-pill";
import {
  type OpsStatusKey,
  opsHealthPill,
  opsToneToCaptainTone,
  resolveOpsStatusTone,
} from "@/lib/ops/ops-status-tone";
import { cn } from "@/lib/utils";

type StatusPillProps = {
  /** Key in `opsStatusTone`. Colour comes only from that map. */
  status: OpsStatusKey;
  label: string;
  className?: string;
  title?: string;
  "aria-label"?: string;
  /**
   * Dot only, for icon-sized chrome (collapsed nav).
   * The label stays the accessible name. Page badges use the pill.
   */
  appearance?: "pill" | "dot";
};

/**
 * Ops status badge. Dot + short label, one height, quiet tint.
 * Green only when `status` is a confirmed-OK key in `opsStatusTone`.
 */
export function StatusPill({
  status,
  label,
  className,
  title,
  "aria-label": ariaLabel,
  appearance = "pill",
}: StatusPillProps) {
  const tone = opsToneToCaptainTone(resolveOpsStatusTone(status));
  const name = ariaLabel ?? label;
  if (appearance === "dot") {
    return (
      <span
        role="status"
        title={title ?? name}
        aria-label={name}
        className={cn("inline-flex shrink-0", className)}
      >
        <CaptainStatusDot tone={tone} />
      </span>
    );
  }
  return (
    <CaptainStatusPill
      tone={tone}
      label={label}
      className={className}
      aria-label={ariaLabel}
      title={title ?? ariaLabel}
    />
  );
}

/** Health rollup badge. `ok` + an off/unloaded detail does not go green. */
export function HealthStatusPill({
  status,
  detail,
  okLabel,
  warnLabel,
  errorLabel,
  className,
  title,
}: {
  status: "ok" | "warn" | "error";
  detail?: string | null;
  okLabel?: string;
  warnLabel?: string;
  errorLabel?: string;
  className?: string;
  title?: string;
}) {
  const pill = opsHealthPill(status, detail, {
    ok: okLabel,
    warn: warnLabel,
    error: errorLabel,
  });
  return (
    <StatusPill
      status={pill.status}
      label={pill.label}
      className={className}
      title={title}
    />
  );
}
