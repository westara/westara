import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

/** Tab title: Haushalt. */
export async function generateMetadata(): Promise<Metadata> {
  const [tNav, tCharts] = await Promise.all([
    getTranslations("nav"),
    getTranslations("bridge.charts"),
  ]);
  return {
    title: tNav("items.householdDashboard"),
    description: tCharts("dashboardHouseholdDescription"),
  };
}
