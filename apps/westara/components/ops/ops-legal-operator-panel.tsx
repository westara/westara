"use client";

import type { LegalOperatorFormInput } from "@captain/marketing-shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/lib/captain/toast/captain-toast";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { formatOpsRelative } from "@/lib/ops/ops-time-shared";

const QUERY_KEY = ["ops-legal-operator"] as const;

type OperatorResponse = {
  form: LegalOperatorFormInput;
  source: "ops" | "defaults";
  updatedAt: string | null;
  canWrite: boolean;
  error?: string;
};

type FieldSpec = {
  key: keyof LegalOperatorFormInput;
  label: string;
  hint: string;
  multiline?: boolean;
  required?: boolean;
};

const GROUPS: { title: string; fields: FieldSpec[] }[] = [
  {
    title: "Company",
    fields: [
      {
        key: "operatorName",
        label: "Legal name",
        hint: "Name on Imprint — e.g. Nina Beispiel und Max Beispiel GbR",
        required: true,
      },
      {
        key: "legalForm",
        label: "Legal form",
        hint: "GbR, eGbR, GmbH…",
        required: true,
      },
      {
        key: "serviceName",
        label: "Brand",
        hint: "Service name on Imprint — Westara",
        required: true,
      },
      {
        key: "email",
        label: "Legal email",
        hint: "Public contact on Imprint and mail",
        required: true,
      },
    ],
  },
  {
    title: "People and address",
    fields: [
      {
        key: "partners",
        label: "Partners",
        hint: "One name per line",
        multiline: true,
        required: true,
      },
      {
        key: "address",
        label: "Address",
        hint: "Street, then PLZ city, then country",
        multiline: true,
        required: true,
      },
    ],
  },
  {
    title: "Optional on public pages",
    fields: [
      {
        key: "phone",
        label: "Phone",
        hint: "Leave blank to keep it off Imprint, privacy, terms, and mail",
      },
      {
        key: "vatId",
        label: "VAT ID",
        hint: "USt-IdNr. · leave blank to keep it off Imprint",
      },
    ],
  },
  {
    title: "Policy",
    fields: [
      {
        key: "jurisdiction",
        label: "Governing law",
        hint: "Shown on Imprint",
        required: true,
      },
      {
        key: "policyVersion",
        label: "Last updated",
        hint: "Stand date on legal pages — YYYY-MM-DD",
        required: true,
      },
    ],
  },
];

export function OpsLegalOperatorPanel() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<LegalOperatorFormInput | null>(null);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => fetchOpsJson<OperatorResponse>("/api/ops/legal-operator"),
  });

  const form = draft ?? data?.form ?? null;

  const save = useMutation({
    mutationFn: (payload: LegalOperatorFormInput) =>
      fetchOpsJson<OperatorResponse>("/api/ops/legal-operator", {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: (next) => {
      setDraft(null);
      queryClient.setQueryData(QUERY_KEY, {
        ...next,
        canWrite: next.canWrite ?? true,
      });
      void queryClient.invalidateQueries({
        queryKey: ["legal-operator-footer"],
      });
      void queryClient.invalidateQueries({ queryKey: ["ops-legal-posture"] });
      toast.success("Company identity saved");
    },
    onError: (err: Error) => {
      toast.error(err.message || "Could not save legal identity");
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-4" role="status" aria-busy="true">
        <span className="sr-only">Loading legal identity…</span>
        <Skeleton className="h-48 w-full bg-[var(--ops-hover)]" />
      </div>
    );
  }

  if (error || !form) {
    return (
      <OpsErrorCard
        title="Could not load legal identity"
        message={error instanceof Error ? error.message : "Unknown error"}
        onRetry={() => void refetch()}
        retrying={isFetching}
      />
    );
  }

  const sourceLabel =
    data?.source === "ops"
      ? data.updatedAt
        ? `Saved in Ops · ${formatOpsRelative(data.updatedAt)}`
        : "Saved in Ops"
      : "Catalog defaults — save to pin this record";

  return (
    <Card className="border-[var(--ops-border)]">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Company identity</CardTitle>
        <CardDescription>
          One record for Imprint, Privacy, Terms, the site footer, and every
          transactional email. Super admin can save without a deploy.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-sm text-[var(--ops-muted)]">
          {sourceLabel}
          {!data?.canWrite ? " · view only" : ""}
        </p>

        {GROUPS.map((group) => (
          <section key={group.title} className="space-y-3">
            <h3 className="text-sm font-medium uppercase tracking-wide text-[var(--ops-muted)]">
              {group.title}
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {group.fields.map((field) => {
                const value = form[field.key];
                const id = `legal-op-${field.key}`;
                return (
                  <label
                    key={field.key}
                    className="space-y-1 text-sm"
                    htmlFor={id}
                  >
                    <span className="text-sm font-medium uppercase tracking-wide text-[var(--ops-muted)]">
                      {field.label}
                    </span>
                    {field.multiline ? (
                      <textarea
                        id={id}
                        rows={3}
                        disabled={!data?.canWrite || save.isPending}
                        value={value}
                        required={field.required}
                        onChange={(event) =>
                          setDraft({ ...form, [field.key]: event.target.value })
                        }
                        className="captain-input captain-focus-ring min-h-20 w-full resize-y text-sm"
                      />
                    ) : (
                      <input
                        id={id}
                        type={field.key === "email" ? "email" : "text"}
                        disabled={!data?.canWrite || save.isPending}
                        value={value}
                        required={field.required}
                        onChange={(event) =>
                          setDraft({ ...form, [field.key]: event.target.value })
                        }
                        className="captain-input captain-focus-ring h-10 w-full text-sm"
                      />
                    )}
                    <span className="block text-sm text-[var(--ops-muted)]">
                      {field.hint}
                    </span>
                  </label>
                );
              })}
            </div>
          </section>
        ))}

        {data?.canWrite ? (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={save.isPending || !draft}
              onClick={() => {
                if (draft) save.mutate(draft);
              }}
            >
              {save.isPending ? "Saving…" : "Save identity"}
            </Button>
            {draft ? (
              <Button
                size="sm"
                variant="outline"
                disabled={save.isPending}
                onClick={() => setDraft(null)}
              >
                Discard
              </Button>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-[var(--ops-muted)]">
            Only a super admin can change this record
          </p>
        )}
      </CardContent>
    </Card>
  );
}
