"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  X,
  XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import {
  COPY_LINT_SURFACES,
  type CopyLintSurface,
  lintMarketingCopy,
} from "@/lib/ops/marketing-copy-lint-shared";
import { cn } from "@/lib/utils";

type Props = {
  liveBankSyncPublic?: boolean;
  btcPayPublic?: boolean;
};

const SURFACE_OPTIONS = COPY_LINT_SURFACES.map((item) => ({
  value: item.id,
  label:
    item.id === "social_post"
      ? "Social post"
      : item.id === "public_title"
        ? "Off-site title"
        : "Notizen",
}));

/**
 * Interactive canonical copy kill-test (`feature-canon.md` + `bot-instructions.md`).
 * Pure client evaluation — nothing is saved or sent.
 */
export function OpsMarketingCopyLintCard({
  liveBankSyncPublic = false,
  btcPayPublic = false,
}: Props) {
  const [surface, setSurface] = useState<CopyLintSurface>("social_post");
  const [draft, setDraft] = useState("");

  const result = useMemo(
    () =>
      lintMarketingCopy(draft, {
        surface,
        liveBankSyncPublic,
        btcPayPublic,
      }),
    [draft, surface, liveBankSyncPublic, btcPayPublic],
  );

  return (
    <Card className="flex flex-col border-[var(--ops-border)] bg-[var(--ops-panel)]">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldAlert
                className="size-4 text-[var(--ops-muted)]"
                aria-hidden
              />
              Copy kill-test
            </CardTitle>
            <CardDescription>
              Paste a Grok or Postiz draft to check red lines before scheduling.
            </CardDescription>
          </div>
          <div className="shrink-0">
            <VerdictPill
              status={result.status}
              blockCount={result.blockCount}
              warnCount={result.warnCount}
            />
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-3">
        <SegmentedControl
          aria-label="Copy surface"
          value={surface}
          onChange={setSurface}
          options={SURFACE_OPTIONS}
        />

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label
              htmlFor="ops-copy-lint-draft"
              className="text-xs font-medium text-[var(--ops-muted)]"
            >
              Draft text
            </Label>
            {draft.length > 0 ? (
              <Button
                type="button"
                size="xs"
                variant="ghost"
                className="gap-1 text-[var(--ops-muted)]"
                onClick={() => setDraft("")}
              >
                <X className="size-3" aria-hidden />
                Clear
              </Button>
            ) : null}
          </div>
          <Textarea
            id="ops-copy-lint-draft"
            className="min-h-[112px] resize-y text-sm"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Paste an X thread hook, YouTube title, LinkedIn post, or Notizen draft…"
          />
        </div>

        {result.status === "empty" ? (
          <p className="text-xs leading-relaxed text-[var(--ops-muted)]">
            Checks advice claims, VAT (§ 19 UStG), Family-trial lock, privacy
            overclaims, AI vendor leaks, IBAN/email PII, bare “Westara” titles,
            and missing UTMs.
          </p>
        ) : result.findings.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2.5 text-sm text-[var(--ops-fg)]">
            <CheckCircle2
              className="size-4 shrink-0 text-emerald-500"
              aria-hidden
            />
            <span>No canon violations found. Still apply human review.</span>
          </div>
        ) : (
          <ul className="m-0 list-none divide-y divide-[var(--ops-border)] rounded-lg border border-[var(--ops-border)] bg-[var(--ops-bg)]/40 p-0">
            {result.findings.map((item) => (
              <li key={item.ruleId} className="space-y-1 px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                      item.severity === "block"
                        ? "bg-red-500/15 text-red-600 dark:text-red-400"
                        : "bg-amber-500/15 text-amber-700 dark:text-amber-300",
                    )}
                  >
                    {item.severity === "block" ? (
                      <XCircle className="size-3" aria-hidden />
                    ) : (
                      <AlertTriangle className="size-3" aria-hidden />
                    )}
                    {item.severity === "block" ? "Blocked" : "Review"}
                  </span>
                  <span className="text-sm font-medium text-[var(--ops-fg)]">
                    {item.label}
                  </span>
                  <code className="rounded bg-[var(--ops-panel)] px-1.5 py-0.5 font-mono text-xs text-[var(--ops-muted)]">
                    {item.match}
                  </code>
                </div>
                <p className="text-xs leading-relaxed text-[var(--ops-muted)]">
                  {item.fix}
                </p>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-auto border-t border-[var(--ops-border)] pt-2.5 text-xs text-[var(--ops-muted)]">
          Active gates: Live bank sync{" "}
          <strong className="font-medium text-[var(--ops-fg)]">
            {liveBankSyncPublic ? "live" : "gated (sandbox)"}
          </strong>{" "}
          · Bitcoin pay{" "}
          <strong className="font-medium text-[var(--ops-fg)]">
            {btcPayPublic ? "live" : "gated"}
          </strong>
        </p>
      </CardContent>
    </Card>
  );
}

function VerdictPill({
  status,
  blockCount,
  warnCount,
}: {
  status: "empty" | "pass" | "warn" | "block";
  blockCount: number;
  warnCount: number;
}) {
  if (status === "empty") {
    return (
      <span className="inline-flex items-center rounded-full border border-[var(--ops-border)] px-2.5 py-0.5 text-xs text-[var(--ops-muted)]">
        Idle
      </span>
    );
  }
  if (status === "pass") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="size-3.5" aria-hidden />
        Pass
      </span>
    );
  }
  if (status === "warn") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
        <AlertTriangle className="size-3.5" aria-hidden />
        Review · {warnCount}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-red-500/35 bg-red-500/10 px-2.5 py-0.5 text-xs font-medium text-red-700 dark:text-red-300">
      <XCircle className="size-3.5" aria-hidden />
      Blocked · {blockCount}
    </span>
  );
}
