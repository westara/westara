"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { MERCHANT_LOGOS_OPS_QUERY_KEY } from "@/components/ops/merchant-logos-ops-queue";
import { OpsPageTabs } from "@/components/ops/ops-detail-sheet";
import { StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { MerchantLogoVerdict } from "@/lib/captain/merchants/merchant-logo-queue-shared";
import {
  merchantLogoPhraseFromDomain,
  merchantLogoPinDomain,
} from "@/lib/captain/merchants/merchant-logo-queue-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import type { CaptainLocale } from "@/lib/i18n/config";
import type {
  MerchantLogoSeed,
  MerchantLogoSeedLogo,
} from "@/lib/ops/merchant-logo-seed-shared";
import {
  MERCHANT_LOGO_SEED_PROBE_LIMIT,
  MERCHANT_LOGO_SEED_TABS,
  merchantLogoSeedAliasPhrases,
  merchantLogoSeedsForLocale,
} from "@/lib/ops/merchant-logo-seed-shared";
import { OPS_COCKPIT_QUERY_KEY } from "@/lib/ops/ops-cockpit-query-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";

const SEED_QUERY_KEY = ["ops-merchant-logo-seeds"] as const;

type SeedStatus = {
  id: string;
  verdict: MerchantLogoVerdict | null;
  lockedCategory: string | null;
  logo: MerchantLogoSeedLogo;
};

type SeedStatusResponse = {
  locale: CaptainLocale;
  keyConfigured: boolean;
  rows: SeedStatus[];
};

type CheckResponse = {
  locale: CaptainLocale;
  keyConfigured: boolean;
  probed: number;
  halted: boolean;
  rows: { seedId: string; domain: string; logo: MerchantLogoSeedLogo }[];
};

const ACTION_BUTTON =
  "h-10 border-[var(--ops-border)] bg-[var(--ops-panel)] sm:h-10";

function logoLabel(logo: MerchantLogoSeedLogo): string {
  if (logo === "confirmed") return "Confirmed";
  if (logo === "unconfirmed") return "Unconfirmed";
  return "Not checked";
}

function logoStatus(
  logo: MerchantLogoSeedLogo,
): "confirmed" | "pending" | "not_probed" {
  if (logo === "confirmed") return "confirmed";
  if (logo === "unconfirmed") return "pending";
  return "not_probed";
}

export function MerchantLogoSeeds() {
  const [open, setOpen] = useState(false);

  return (
    <details
      className="text-sm text-[var(--ops-muted)]"
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
      }}
    >
      <summary className="captain-focus-ring inline-flex min-h-11 cursor-pointer list-none items-center gap-2 hover:text-[var(--ops-fg)] sm:min-h-9 [&::-webkit-details-marker]:hidden">
        <span className="text-[var(--ops-fg)]">Suggested seeds</span>
        <span className="font-normal">
          Most of this catalog is already pinned
        </span>
      </summary>
      {open ? (
        <div className="mt-3">
          <SeedCatalog />
        </div>
      ) : null}
    </details>
  );
}

function SeedCatalog() {
  const queryClient = useQueryClient();
  const [locale, setLocale] = useState<CaptainLocale>("en");
  const [skipped, setSkipped] = useState<Record<string, true>>({});
  const [domains, setDomains] = useState<Record<string, string>>({});
  const [checks, setChecks] = useState<Record<string, MerchantLogoSeedLogo>>(
    {},
  );
  const [note, setNote] = useState<string | null>(null);
  const grouped = merchantLogoSeedsForLocale(locale);
  const status = useQuery({
    queryKey: [...SEED_QUERY_KEY, locale],
    queryFn: () =>
      fetchOpsJson<SeedStatusResponse>(
        `/api/ops/merchant-logos/seeds?locale=${locale}`,
      ),
  });
  const byId = new Map((status.data?.rows ?? []).map((row) => [row.id, row]));

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: [...SEED_QUERY_KEY, locale] }),
      queryClient.invalidateQueries({ queryKey: MERCHANT_LOGOS_OPS_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: OPS_COCKPIT_QUERY_KEY }),
    ]);
  };

  const check = useMutation({
    mutationFn: async (again: boolean) => {
      const rows = [...grouped.local, ...grouped.shared]
        .filter((item) => !skipped[item.id])
        .map((item) => ({
          seedId: item.id,
          domain: domains[item.id] ?? item.domain,
        }));
      return fetchOpsJson<CheckResponse>("/api/ops/merchant-logos/seeds", {
        method: "POST",
        body: JSON.stringify({ action: "check", locale, again, rows }),
      });
    },
    onSuccess: (result) => {
      setChecks((current) => {
        const next = { ...current };
        for (const row of result.rows) {
          next[`${row.seedId}:${row.domain}`] = row.logo;
        }
        return next;
      });
      if (!result.keyConfigured) {
        setNote("Logo.dev keys are unset, so unchecked rows are unconfirmed.");
        return;
      }
      if (result.halted) {
        setNote(
          "Logo.dev paused further checks. Confirmed rows stay. Check again for the rest.",
        );
        return;
      }
      const unchecked = result.rows.some((row) => row.logo === "unchecked");
      setNote(
        unchecked
          ? `Checked ${result.probed} domains. Up to ${MERCHANT_LOGO_SEED_PROBE_LIMIT} each click.`
          : null,
      );
    },
    onError: (err: Error) => {
      toast.error(err.message || "Could not check Logo.dev");
    },
  });

  const pin = useMutation({
    mutationFn: async (input: {
      seedId: string;
      domain: string;
      name: string;
    }) => {
      const saved = await fetchOpsJson<{
        label: string;
        domain: string;
        category: string | null;
        warnings: string[];
      }>("/api/ops/merchant-logos/seeds", {
        method: "POST",
        body: JSON.stringify({
          action: "pin",
          seedId: input.seedId,
          domain: input.domain,
        }),
      });
      return { ...saved, name: input.name, seedId: input.seedId };
    },
    onSuccess: async (saved) => {
      setChecks((current) => ({
        ...current,
        [`${saved.seedId}:${saved.domain}`]: "confirmed",
      }));
      if (saved.category) {
        toast.success(`Pinned ${saved.name} as ${saved.category}`);
      } else {
        toast.success(`Pinned ${saved.name}`);
      }
      if (saved.warnings.length > 0) {
        toast.error(saved.warnings[0] ?? "An extra name was not saved.");
      }
      await refresh();
    },
    onError: (err: Error) => {
      toast.error(err.message || "Could not pin that shop");
    },
  });

  const reject = useMutation({
    mutationFn: async (input: { seedId: string; name: string }) => {
      const saved = await fetchOpsJson<{ label: string }>(
        "/api/ops/merchant-logos/seeds",
        {
          method: "POST",
          body: JSON.stringify({ action: "reject", seedId: input.seedId }),
        },
      );
      return { ...saved, name: input.name };
    },
    onSuccess: async (saved) => {
      toast.success(`Rejected ${saved.name}`);
      await refresh();
    },
    onError: (err: Error) => {
      toast.error(err.message || "Could not reject that shop");
    },
  });

  const pending = pin.isPending || reject.isPending;
  const visibleLocal = grouped.local.filter((item) => !skipped[item.id]);
  const visibleShared = grouped.shared.filter((item) => !skipped[item.id]);
  const hidden = Object.keys(skipped).length;

  function draftDomain(item: MerchantLogoSeed): string {
    return domains[item.id] ?? item.domain;
  }

  function logoFor(item: MerchantLogoSeed): MerchantLogoSeedLogo {
    const domain =
      merchantLogoPinDomain(draftDomain(item)) ??
      draftDomain(item).trim().toLowerCase();
    const checked = checks[`${item.id}:${domain}`];
    if (checked) return checked;
    if (domain === item.domain) return byId.get(item.id)?.logo ?? "unchecked";
    return "unchecked";
  }

  function renderRow(item: MerchantLogoSeed) {
    const domain = draftDomain(item);
    const row = byId.get(item.id);
    const phrase = merchantLogoPhraseFromDomain(domain);
    const onCatalog = merchantLogoPinDomain(domain) === item.domain;
    const aliases = merchantLogoSeedAliasPhrases(item, domain);
    const logo = logoFor(item);
    const pinnedHere =
      onCatalog &&
      row?.verdict === "pinned" &&
      row.lockedCategory === item.category;
    const rejected = onCatalog && row?.verdict === "rejected";
    return (
      <li
        key={item.id}
        className="flex flex-col gap-2 border-t border-[var(--ops-border)] py-3 first:border-t-0"
      >
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="min-w-0 lg:w-56">
            <p className="m-0 text-sm font-medium text-[var(--ops-fg)]">
              {item.name}
            </p>
            <p className="m-0 text-sm text-[var(--ops-muted)]">
              {item.category}
              {aliases.length > 0
                ? ` · Also matches ${aliases.join(", ")}`
                : ""}
            </p>
          </div>
          <Input
            value={domain}
            aria-label={`Domain for ${item.name}`}
            spellCheck={false}
            className="h-10 font-mono text-sm lg:min-w-0 lg:flex-1"
            onChange={(event) =>
              setDomains((current) => ({
                ...current,
                [item.id]: event.target.value,
              }))
            }
          />
          <StatusPill status={logoStatus(logo)} label={logoLabel(logo)} />
          {row?.verdict === "pinned" ? (
            <StatusPill status="done" label="Pinned" />
          ) : null}
          {rejected ? <StatusPill status="dismissed" label="Rejected" /> : null}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              className="ops-primary-action h-10"
              disabled={pending || pinnedHere || rejected || !phrase}
              onClick={() =>
                pin.mutate({ seedId: item.id, domain, name: item.name })
              }
            >
              Pin
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className={ACTION_BUTTON}
              disabled={pending}
              onClick={() =>
                setSkipped((current) => ({ ...current, [item.id]: true }))
              }
            >
              Skip
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className={ACTION_BUTTON}
              disabled={
                pending ||
                !onCatalog ||
                rejected ||
                row?.verdict === "pinned" ||
                !phrase
              }
              onClick={() =>
                reject.mutate({ seedId: item.id, name: item.name })
              }
            >
              Reject
            </Button>
          </div>
        </div>
        {!phrase ? (
          <p className="m-0 text-sm text-[var(--ops-muted)]">
            This domain has no shop name we can store. Enter another domain
            before pin or reject.
          </p>
        ) : null}
      </li>
    );
  }

  const unchecked = [...visibleLocal, ...visibleShared].some(
    (item) => logoFor(item) === "unchecked",
  );

  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
      <CardHeader className="gap-3 pb-2">
        <div>
          <CardTitle className="text-sm">Suggested seeds</CardTitle>
          <CardDescription>
            Common shops for this language, then the shared set. Check Logo.dev,
            then pin the ones you want. A pin stores the picture first, then the
            category. Nothing is pinned on its own.
          </CardDescription>
        </div>
        <OpsPageTabs
          tabs={MERCHANT_LOGO_SEED_TABS}
          activeTab={locale}
          onTabChange={(next) => {
            setNote(null);
            setLocale(next);
          }}
          aria-label="Suggested seed language"
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={ACTION_BUTTON}
            disabled={check.isPending}
            onClick={() => check.mutate(!unchecked)}
          >
            {check.isPending ? "Checking…" : "Check Logo.dev"}
          </Button>
          {note ? (
            <p className="m-0 text-sm text-[var(--ops-muted)]">{note}</p>
          ) : (
            <p className="m-0 text-sm text-[var(--ops-muted)]">
              Up to {MERCHANT_LOGO_SEED_PROBE_LIMIT} Logo.dev calls each click.
              A cached file counts as confirmed.
            </p>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {status.error ? (
          <p className="m-0 text-sm text-[var(--ops-muted)]">
            {status.error.message || "Could not load pin status."} The list
            below is still the static set.
          </p>
        ) : null}
        <section>
          <h3 className="m-0 text-sm font-medium text-[var(--ops-fg)]">
            This language
          </h3>
          {visibleLocal.length === 0 ? (
            <p className="m-0 mt-2 text-sm text-[var(--ops-muted)]">
              No local shops left in this view.
            </p>
          ) : (
            <ul className="m-0 mt-1 list-none p-0">
              {visibleLocal.map(renderRow)}
            </ul>
          )}
        </section>
        <section>
          <h3 className="m-0 text-sm font-medium text-[var(--ops-fg)]">
            Shared
          </h3>
          {visibleShared.length === 0 ? (
            <p className="m-0 mt-2 text-sm text-[var(--ops-muted)]">
              No shared shops left in this view.
            </p>
          ) : (
            <ul className="m-0 mt-1 list-none p-0">
              {visibleShared.map(renderRow)}
            </ul>
          )}
        </section>
        {hidden > 0 ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={ACTION_BUTTON}
            onClick={() => setSkipped({})}
          >
            Show skipped
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
