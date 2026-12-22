"use client";

import { useQuery } from "@tanstack/react-query";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useDeployment } from "@/hooks/use-deployment";
import {
  FEATURE_KEYS,
  isUnlimitedQuota,
  QUOTA_KEYS,
} from "@/lib/entitlements/catalog-shared";
import { PLAN_CATALOG } from "@/lib/entitlements/plans-shared";

type EntitlementsApiResponse = {
  entitlements: {
    planId: string;
    billingMode: string;
    features: Record<string, boolean>;
    quotas: Record<string, number>;
    supporterTier: string;
    source: string;
  } | null;
  household: { id: string; name: string; role: string } | null;
  isHouseholdOwner: boolean;
};

export function EntitlementsDebugPanel() {
  const runtime = useDeployment();

  const { data, isLoading, error } = useQuery({
    queryKey: ["entitlements-debug"],
    queryFn: async () => {
      const res = await fetch("/api/entitlements");
      if (!res.ok) throw new Error("Failed to load entitlements");
      return (await res.json()) as EntitlementsApiResponse;
    },
  });

  const entitlements = data?.entitlements;
  const planLabel = entitlements
    ? (PLAN_CATALOG[entitlements.planId as keyof typeof PLAN_CATALOG]?.label ??
      entitlements.planId)
    : "—";

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Deployment</CardTitle>
          <CardDescription>
            Mode-driven behavior for this instance
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Badge variant="outline">{runtime.label}</Badge>
          <Badge variant="secondary">
            Registration {runtime.registrationEnabled ? "open" : "closed"}
          </Badge>
          <Badge variant="secondary">
            Turnstile {runtime.turnstileEnforced ? "on" : "off"}
          </Badge>
          {runtime.donationsEnabled ? (
            <Badge variant="secondary">Donations on</Badge>
          ) : null}
          {runtime.subscriptionsEnabled ? (
            <Badge variant="secondary">Subscriptions on</Badge>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Household entitlements</CardTitle>
          <CardDescription>
            Effective plan, features, and quotas for your primary household
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isLoading ? (
            <p className="text-muted-foreground text-sm">Loading…</p>
          ) : null}
          {error ? (
            <p className="text-destructive text-sm">{error.message}</p>
          ) : null}
          {!isLoading && !entitlements ? (
            <p className="text-muted-foreground text-sm">
              No household yet — entitlements will apply after onboarding
              creates your household.
            </p>
          ) : null}
          {entitlements ? (
            <>
              <div className="flex flex-wrap gap-2 text-sm">
                <Badge>{planLabel}</Badge>
                <Badge variant="outline">{entitlements.billingMode}</Badge>
                {entitlements.supporterTier !== "none" ? (
                  <Badge variant="secondary">
                    Supporter · {entitlements.supporterTier}
                  </Badge>
                ) : null}
                {data?.household ? (
                  <span className="text-muted-foreground">
                    {data.household.name} · {data.household.role}
                  </span>
                ) : null}
              </div>

              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Feature</TableHead>
                    <TableHead className="text-right">Enabled</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {FEATURE_KEYS.map((key) => (
                    <TableRow key={key}>
                      <TableCell className="font-mono text-xs">{key}</TableCell>
                      <TableCell className="text-right">
                        {entitlements.features[key] ? "yes" : "no"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Quota</TableHead>
                    <TableHead className="text-right">Limit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {QUOTA_KEYS.map((key) => {
                    const limit = entitlements.quotas[key];
                    return (
                      <TableRow key={key}>
                        <TableCell className="font-mono text-xs">
                          {key}
                        </TableCell>
                        <TableCell className="text-right">
                          {isUnlimitedQuota(limit) ? "unlimited" : limit}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
