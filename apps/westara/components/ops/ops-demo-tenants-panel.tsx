"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { OpsConfirmSheet } from "@/components/ops/ops-detail-sheet";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { copyOpsText } from "@/components/ops/staff-mfa-copy";
import { HealthStatusPill, StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type {
  DemoHouseholdId,
  DemoRole,
  DemoTotpState,
} from "@/fixtures/demo/types";
import {
  DEMO_CREATE_CONFIRM,
  DEMO_PASSWORD_CONFIRM,
  DEMO_RESET_CONFIRM,
  type DemoTenantAction,
  type DemoTenantPosture,
  type DemoTenantSignIn,
  demoTenantFinding,
  isDemoHouseholdKey,
} from "@/lib/demo/demo-tenant-ops-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { buildOpsTenantDetailPath } from "@/lib/ops/tenant-search-shared";
import { cn } from "@/lib/utils";

type DemoTenantRow = {
  key: string;
  planLabel: string;
  email: string;
  present: boolean;
  blocked: boolean;
  lastResetAt: string | null;
  householdId: string | null;
  signIns: DemoTenantSignIn[];
  totp: DemoTotpState;
};

type DemoTenantList = {
  households: DemoTenantRow[];
  posture: DemoTenantPosture;
};

const QUERY_KEY = ["ops", "demo-tenants"] as const;

const EMPTY_POSTURE: DemoTenantPosture = {
  writes: "refused",
  passwordSet: false,
  totpSet: false,
};

const ROLE_LABEL: Record<DemoRole, string> = {
  owner: "Owner",
  member: "Member",
  viewer: "Viewer",
};

const PASSWORD_ALPHABET =
  "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

type DemoSheet =
  | { kind: "create-missing" }
  | { kind: "reset-all" }
  | { kind: "reset-one"; householdKey: DemoHouseholdId }
  | {
      kind: "password";
      householdKey: DemoHouseholdId;
      present: boolean;
      logins: number;
    };

function generateDemoPassword(): string {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const byte of bytes) {
    out += PASSWORD_ALPHABET[byte % PASSWORD_ALPHABET.length] ?? "";
  }
  return out;
}

function confirmFor(action: DemoTenantAction): string {
  if (action.action === "create-missing") return DEMO_CREATE_CONFIRM;
  if (action.action === "set-password") return DEMO_PASSWORD_CONFIRM;
  return DEMO_RESET_CONFIRM;
}

function sheetTitle(sheet: DemoSheet | null): string {
  if (sheet?.kind === "create-missing") return "Create missing demo tenants";
  if (sheet?.kind === "reset-all") return "Reset every demo tenant";
  if (sheet?.kind === "password") {
    return sheet.present ? "Reset password" : "Create with a password";
  }
  return "Reset this demo tenant";
}

function sheetDescription(sheet: DemoSheet | null): string {
  if (sheet?.kind === "password" && sheet.present) {
    const logins = `${sheet.logins} login${sheet.logins === 1 ? "" : "s"}`;
    return `Sets a new password on ${logins}. The book stays. A later Reset puts the environment password back.`;
  }
  if (sheet?.kind === "password") {
    return "This tenant is missing. This creates the catalog book and sets the password. A later Reset puts the environment password back.";
  }
  return "This replaces demo books only. A real household is refused and nothing is written.";
}

function totpLabel(totp: DemoTotpState): string | null {
  if (totp === "on") return "2FA on";
  if (totp === "pending") return "2FA pending";
  return null;
}

export function OpsDemoTenantsPanel() {
  const queryClient = useQueryClient();
  const [sheet, setSheet] = useState<DemoSheet | null>(null);
  const [phrase, setPhrase] = useState("");
  const [draftPassword, setDraftPassword] = useState("");
  const [passwordSaved, setPasswordSaved] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async (): Promise<DemoTenantList> => {
      const response = await fetch("/api/ops/demo-tenants");
      if (!response.ok) throw new Error("Could not load demo tenants");
      return response.json();
    },
  });

  const mutation = useMutation({
    mutationFn: async (action: DemoTenantAction) => {
      const response = await fetch("/api/ops/demo-tenants", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: action.action,
          confirm: confirmFor(action),
          householdKey:
            action.action === "reset-one" || action.action === "set-password"
              ? action.householdKey
              : "",
          ...(action.action === "set-password"
            ? { password: action.password }
            : {}),
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        users?: number;
      } | null;
      if (!response.ok) {
        throw new Error(body?.error ?? "Could not update demo tenants");
      }
      return body?.users ?? 0;
    },
    onSuccess: async (users, action) => {
      await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      if (action.action === "set-password") {
        setPasswordSaved(users);
        return;
      }
      setSheet(null);
      setPhrase("");
      setDraftPassword("");
      setPasswordSaved(null);
      setMessage(
        users === 0
          ? "No demo tenants were missing."
          : `Updated ${users} demo login${users === 1 ? "" : "s"}.`,
      );
    },
  });

  const rows = query.data?.households ?? [];
  const posture = query.data?.posture ?? EMPTY_POSTURE;
  const blocked = rows.some((row) => row.blocked);
  const missing = rows.filter((row) => !row.present && !row.blocked).length;
  const finding = query.data
    ? demoTenantFinding({ ...posture, blocked })
    : null;
  const writesAllowed = posture.writes !== "refused";
  const canWrite = writesAllowed && posture.passwordSet && !blocked;
  const quiet =
    query.data != null &&
    !finding &&
    !blocked &&
    missing === 0 &&
    posture.writes !== "refused";
  const missingNeedsTotp = rows.some(
    (row) =>
      !row.present &&
      !row.blocked &&
      row.signIns.some((person) => person.totp !== "off"),
  );
  const expectedPhrase =
    sheet?.kind === "create-missing"
      ? DEMO_CREATE_CONFIRM
      : sheet?.kind === "password"
        ? DEMO_PASSWORD_CONFIRM
        : DEMO_RESET_CONFIRM;

  function closeSheet() {
    setSheet(null);
    setPhrase("");
    setDraftPassword("");
    setPasswordSaved(null);
  }

  function open(next: DemoSheet) {
    setMessage(null);
    setPhrase("");
    setDraftPassword("");
    setPasswordSaved(null);
    mutation.reset();
    setSheet(next);
  }

  function rowNeedsTotp(row: DemoTenantRow): boolean {
    return row.signIns.some((person) => person.totp !== "off");
  }

  return (
    <div className="space-y-4">
      <OpsPageHeader
        title="Demo tenants"
        backHref="/ops"
        description="Six catalog logins. Create and reset stay on localhost and the Neon e2e branch."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={query.isFetching}
              aria-label={query.isFetching ? "Refreshing…" : "Refresh"}
              onClick={() => void query.refetch()}
            >
              <RefreshCw
                className={cn("size-3.5", query.isFetching && "ops-spin")}
                aria-hidden
              />
              Refresh
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={
                !canWrite ||
                mutation.isPending ||
                (missingNeedsTotp && !posture.totpSet)
              }
              onClick={() => open({ kind: "create-missing" })}
            >
              Create missing
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={
                !canWrite ||
                !posture.totpSet ||
                mutation.isPending ||
                rows.length === 0
              }
              onClick={() => open({ kind: "reset-all" })}
            >
              Reset all
            </Button>
          </div>
        }
      />

      {query.error ? (
        <OpsErrorCard
          title="Could not load demo tenants"
          message={
            query.error instanceof Error
              ? query.error.message
              : "Try again in a moment."
          }
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : (
        <DemoTenantStatus
          posture={posture}
          finding={finding}
          missing={missing}
          quiet={quiet}
          loaded={query.data != null}
        />
      )}

      {message ? (
        <p className="text-sm text-[var(--ops-muted)]">{message}</p>
      ) : null}

      {query.isLoading ? (
        <p className="text-sm text-[var(--ops-muted)]" role="status">
          Loading…
        </p>
      ) : null}

      {rows.length > 0 ? (
        <OpsTableFrame>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Plan</TableHead>
                <TableHead>Login</TableHead>
                <TableHead>Last reset</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const extra = row.signIns.filter(
                  (person) => person.email !== row.email,
                );
                const twoFactor = totpLabel(row.totp);
                return (
                  <TableRow key={row.key}>
                    <TableCell data-label="Plan" className="text-sm">
                      {row.planLabel}
                    </TableCell>
                    <TableCell
                      data-label="Login"
                      className="max-w-none whitespace-normal text-sm"
                    >
                      <p className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-mono text-[var(--ops-fg)]">
                          {row.email}
                        </span>
                        {twoFactor ? (
                          <span className="text-[var(--ops-muted)]">
                            {twoFactor}
                          </span>
                        ) : null}
                        <button
                          type="button"
                          className="captain-focus-ring text-[var(--ops-muted)] underline-offset-2 hover:text-[var(--ops-fg)] hover:underline"
                          onClick={() =>
                            void copyOpsText(
                              row.email,
                              "Email copied",
                              "message",
                            )
                          }
                        >
                          Copy
                        </button>
                      </p>
                      {extra.length > 0 ? (
                        <details className="mt-1 text-[var(--ops-muted)]">
                          <summary className="captain-focus-ring cursor-pointer">
                            {extra.length} more logins
                          </summary>
                          <ul className="mt-1 space-y-1">
                            {extra.map((person) => (
                              <li key={person.email}>
                                <span className="font-mono text-[var(--ops-fg)]">
                                  {person.email}
                                </span>
                                {` · ${ROLE_LABEL[person.role]}`}
                                <button
                                  type="button"
                                  className="captain-focus-ring ml-2 underline-offset-2 hover:text-[var(--ops-fg)] hover:underline"
                                  onClick={() =>
                                    void copyOpsText(
                                      person.email,
                                      "Email copied",
                                      "message",
                                    )
                                  }
                                >
                                  Copy
                                </button>
                              </li>
                            ))}
                          </ul>
                        </details>
                      ) : null}
                    </TableCell>
                    <TableCell
                      data-label="Last reset"
                      className="text-sm text-[var(--ops-muted)]"
                    >
                      {formatOpsWhen(row.lastResetAt)}
                    </TableCell>
                    <TableCell data-label="Status">
                      <DemoRowStatus row={row} />
                    </TableCell>
                    <TableCell data-label="Actions" className="text-right">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {row.householdId ? (
                          <Link
                            href={buildOpsTenantDetailPath(row.householdId)}
                            className="captain-focus-ring text-sm text-[var(--ops-fg)] underline-offset-2 hover:underline"
                          >
                            Tenant
                          </Link>
                        ) : null}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={
                            !writesAllowed ||
                            row.blocked ||
                            mutation.isPending ||
                            (!row.present &&
                              rowNeedsTotp(row) &&
                              !posture.totpSet)
                          }
                          onClick={() => {
                            if (!isDemoHouseholdKey(row.key)) return;
                            open({
                              kind: "password",
                              householdKey: row.key,
                              present: row.present,
                              logins: row.signIns.length,
                            });
                          }}
                        >
                          Password
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={
                            !canWrite ||
                            row.blocked ||
                            mutation.isPending ||
                            (rowNeedsTotp(row) && !posture.totpSet)
                          }
                          onClick={() => {
                            if (!isDemoHouseholdKey(row.key)) return;
                            open({
                              kind: "reset-one",
                              householdKey: row.key,
                            });
                          }}
                        >
                          Reset
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </OpsTableFrame>
      ) : null}

      <OpsConfirmSheet
        open={sheet !== null}
        onOpenChange={(openSheet) => {
          if (!openSheet) closeSheet();
        }}
        title={sheetTitle(sheet)}
        description={sheetDescription(sheet)}
        confirmLabel={
          sheet?.kind === "password"
            ? passwordSaved != null
              ? "Close"
              : "Save"
            : sheet?.kind === "create-missing"
              ? "Create"
              : "Reset"
        }
        confirmDisabled={
          sheet?.kind === "password" && passwordSaved != null
            ? false
            : phrase !== expectedPhrase ||
              (sheet?.kind === "password" && draftPassword.length < 10)
        }
        busy={mutation.isPending}
        onConfirm={() => {
          if (sheet?.kind === "password" && passwordSaved != null) {
            closeSheet();
            return;
          }
          if (phrase !== expectedPhrase || !sheet) return;
          if (sheet.kind === "password") {
            if (draftPassword.length < 10) return;
            mutation.mutate({
              action: "set-password",
              householdKey: sheet.householdKey,
              password: draftPassword,
            });
            return;
          }
          if (sheet.kind === "reset-one") {
            mutation.mutate({
              action: "reset-one",
              householdKey: sheet.householdKey,
            });
            return;
          }
          mutation.mutate({ action: sheet.kind });
        }}
        summary={
          <div className="space-y-3">
            {mutation.error ? (
              <p className="text-sm text-[var(--ops-muted)]">
                {mutation.error instanceof Error
                  ? mutation.error.message
                  : "Could not update demo tenants"}
              </p>
            ) : null}
            {sheet?.kind === "password" ? (
              <PasswordField
                value={draftPassword}
                saved={passwordSaved}
                onChange={setDraftPassword}
                onGenerate={() => setDraftPassword(generateDemoPassword())}
              />
            ) : null}
            {sheet?.kind !== "password" || passwordSaved == null ? (
              <label className="block text-sm text-[var(--ops-fg)]">
                Type {expectedPhrase} to confirm
                <input
                  value={phrase}
                  onChange={(event) => setPhrase(event.target.value)}
                  className="captain-input captain-focus-ring mt-1 h-11 w-full px-2.5 font-mono text-sm sm:h-10"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
            ) : null}
          </div>
        }
      />
    </div>
  );
}

function DemoTenantStatus({
  posture,
  finding,
  missing,
  quiet,
  loaded,
}: {
  posture: DemoTenantPosture;
  finding: string | null;
  missing: number;
  quiet: boolean;
  loaded: boolean;
}) {
  if (!loaded) return null;
  const secretTone = (set: boolean) =>
    posture.writes === "refused" ? "idle" : set ? "set" : "missing_required";
  return (
    <div className="space-y-2 rounded-xl border border-[var(--ops-border)] bg-[var(--ops-panel)] px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {finding ? (
          <HealthStatusPill status="warn" warnLabel="Needs a look" />
        ) : null}
        {posture.writes === "refused" ? (
          <StatusPill status="idle" label="Writes off" />
        ) : null}
        {posture.writes === "local" ? (
          <StatusPill status="idle" label="Local" />
        ) : null}
        {posture.writes === "e2e" ? (
          <StatusPill status="idle" label="E2E" />
        ) : null}
        {quiet ? <HealthStatusPill status="ok" okLabel="No action" /> : null}
        {finding ? (
          <p className="text-sm text-[var(--ops-muted)]">{finding}</p>
        ) : null}
        {posture.writes === "refused" ? (
          <p className="text-sm text-[var(--ops-muted)]">
            Production is refused. There is no override.
          </p>
        ) : null}
        {!finding && missing > 0 && posture.writes !== "refused" ? (
          <p className="text-sm text-[var(--ops-muted)]">{missing} missing</p>
        ) : null}
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--ops-muted)]">
        <span>
          Stored passwords cannot be read back. Password on a row sets a new
          one.
        </span>
        <StatusPill
          status={secretTone(posture.passwordSet)}
          label={posture.passwordSet ? "Password set" : "Password not set"}
        />
        <StatusPill
          status={secretTone(posture.totpSet)}
          label={posture.totpSet ? "2FA secret set" : "2FA secret not set"}
        />
      </p>
    </div>
  );
}

function DemoRowStatus({ row }: { row: DemoTenantRow }) {
  if (row.blocked) return <StatusPill status="warn" label="Blocked" />;
  if (row.present) return <StatusPill status="ok" label="Ready" />;
  return <StatusPill status="idle" label="Missing" />;
}

function PasswordField({
  value,
  saved,
  onChange,
  onGenerate,
}: {
  value: string;
  saved: number | null;
  onChange: (value: string) => void;
  onGenerate: () => void;
}) {
  return (
    <div className="space-y-2">
      <label className="block text-sm text-[var(--ops-fg)]">
        New password
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          readOnly={saved != null}
          className="captain-input captain-focus-ring mt-1 h-11 w-full px-2.5 font-mono text-sm sm:h-10"
          autoComplete="new-password"
          spellCheck={false}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        {saved == null ? (
          <button
            type="button"
            className="captain-focus-ring text-sm text-[var(--ops-muted)] underline-offset-2 hover:text-[var(--ops-fg)] hover:underline"
            onClick={onGenerate}
          >
            Generate
          </button>
        ) : (
          <p className="text-sm text-[var(--ops-muted)]">
            Saved for {saved} login{saved === 1 ? "" : "s"}. Copy it now. It
            cannot be read back.
          </p>
        )}
        {value ? (
          <button
            type="button"
            className="captain-focus-ring text-sm text-[var(--ops-muted)] underline-offset-2 hover:text-[var(--ops-fg)] hover:underline"
            onClick={() =>
              void copyOpsText(value, "Password copied", "message")
            }
          >
            Copy
          </button>
        ) : null}
      </div>
    </div>
  );
}
