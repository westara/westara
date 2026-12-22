import { redirect } from "next/navigation";

import { getSession } from "@/lib/auth/session";
import { canAccessRadarPreviewServer } from "@/lib/captain/radar/radar-preview-access";

type IntelligenceRedirectProps = {
  searchParams: Promise<{
    tab?: string;
  }>;
};

/** Legacy route — household AI moved to /budget/intelligence; stock to Radar War Room. */
export default async function IntelligenceRedirectPage({
  searchParams,
}: IntelligenceRedirectProps) {
  const params = await searchParams;
  if (params.tab === "stock" || params.tab === "war-room") {
    const session = await getSession();
    const userId = session?.user?.id;
    if (userId && (await canAccessRadarPreviewServer(userId))) {
      redirect("/radar?tab=war-room");
    }
    // Non-staff: War Room is coming soon — calm home, not a dead Radar bounce.
    redirect("/bridge");
  }
  redirect("/budget/intelligence");
}
