import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { RadarContentSkeleton } from "@/components/captain/captain-loading-skeletons";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { RadarPageClient } from "@/components/captain/radar-page-client";
import { getSession } from "@/lib/auth/session";
import { parseWarRoomSymbolsParam } from "@/lib/captain/ai/stock-intelligence-client-shared";
import { getXaiIntegrationStatus } from "@/lib/captain/integrations/xai-integration";
import { captainDisplayNameFromEmail } from "@/lib/captain/profile/user-display";
import { getRadarFleetScan } from "@/lib/captain/radar";
import { canAccessRadarPreviewServer } from "@/lib/captain/radar/radar-preview-access";
import { parseRadarTab } from "@/lib/captain/radar/radar-tab-shared";
import { getWatchlistRows } from "@/lib/captain/radar/watchlist";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.radar");
  return { title: t("title"), description: t("description") };
}

type RadarPageProps = {
  searchParams: Promise<{
    tab?: string;
    symbol?: string;
    symbols?: string;
  }>;
};

export default async function RadarPage({ searchParams }: RadarPageProps) {
  const session = await getSession();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  // Coming soon for general captains — ops staff only (fail-closed).
  if (!(await canAccessRadarPreviewServer(userId))) {
    redirect("/bridge");
  }

  const params = await searchParams;
  const initialTab = parseRadarTab(params.tab);
  const warRoomSymbols = parseWarRoomSymbolsParam(
    params.symbol,
    params.symbols,
  );
  const initialSymbol = warRoomSymbols[0];

  const [scan, watchlist, xai, t] = await Promise.all([
    getRadarFleetScan(userId),
    getWatchlistRows(userId),
    getXaiIntegrationStatus(userId),
    getTranslations("pages.radar"),
  ]);

  const captainName =
    session?.user?.name?.trim() ||
    captainDisplayNameFromEmail(session?.user?.email ?? "captain@example.com");

  return (
    <CaptainPageShell
      eyebrow={t("eyebrow")}
      title={t("title")}
      description={t("shellDescription")}
      infoTip={t("shellInfo")}
      wide
      compact
      showDescription
    >
      <Suspense fallback={<RadarContentSkeleton />}>
        <RadarPageClient
          scan={scan}
          watchlist={watchlist}
          captainName={captainName}
          xaiStatus={{
            configured: xai.configured,
            keySource: xai.keySource,
            grokIncludedWithPlan: xai.grokIncludedWithPlan,
            platformGrokEnabled: xai.platformGrokEnabled,
          }}
          initialTab={initialTab}
          initialSymbol={initialSymbol}
          initialWarRoomSymbols={warRoomSymbols}
        />
      </Suspense>
    </CaptainPageShell>
  );
}
