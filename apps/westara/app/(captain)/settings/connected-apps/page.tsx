import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { McpConnectionsSettings } from "@/components/captain/settings/mcp-connections-settings";
import { getSession } from "@/lib/auth/session";
import { isMcpConnectorEnabled } from "@/lib/captain/mcp/mcp-flags";
import { mcpResourceUri } from "@/lib/captain/mcp/mcp-shared";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("mcp");
  return { title: t("title"), description: t("description") };
}

export default async function McpConnectedAppsPage() {
  const session = await getSession();
  const userId = session?.user?.id;
  const t = await getTranslations("mcp");

  // The connector ships dark. With the flag off there is no surface.
  if (!isMcpConnectorEnabled()) {
    notFound();
  }

  return (
    <CaptainPageShell
      title={t("title")}
      description={t("description")}
      compact
      showDescription
      descriptionClassName="text-pretty text-sm leading-relaxed md:text-sm md:leading-relaxed"
      className="profile-page-shell mcp-connected-apps"
    >
      {userId ? (
        <McpConnectionsSettings mcpServerUrl={mcpResourceUri()} />
      ) : null}
    </CaptainPageShell>
  );
}
