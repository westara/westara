import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { McpConsentScreen } from "@/components/captain/settings/mcp-consent-screen";
import { getSession } from "@/lib/auth/session";
import { isMcpConnectorEnabled } from "@/lib/captain/mcp/mcp-flags";
import { mcpClientLabel, mcpPublicOrigin } from "@/lib/captain/mcp/mcp-shared";
import { getAuthChromeHrefs } from "@/lib/deployment/auth-chrome-hrefs";
import { isSovereign } from "@/lib/deployment/mode";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ client_id?: string }>;
}): Promise<Metadata> {
  const [params, t] = await Promise.all([searchParams, getTranslations("mcp")]);
  const client = mcpClientLabel(params.client_id?.trim() ?? "");
  return {
    title: t("consentTitle"),
    description: client
      ? t("consentLead", { client })
      : t("consentDescription"),
  };
}

export default async function McpAuthorizePage({
  searchParams,
}: {
  searchParams: Promise<{
    client_id?: string;
    redirect_uri?: string;
    scope?: string;
    code_challenge?: string;
    code_challenge_method?: string;
    state?: string;
    resource?: string;
  }>;
}) {
  const [params, session] = await Promise.all([searchParams, getSession()]);

  // The connector ships dark. With the flag off there is no consent screen.
  if (!(await isMcpConnectorEnabled())) {
    notFound();
  }

  // The captain must be signed in to consent.
  if (!session?.user?.id) {
    redirect("/login");
  }

  const clientId = params.client_id?.trim() ?? "";
  const redirectUri = params.redirect_uri?.trim() ?? "";
  const codeChallenge = params.code_challenge?.trim() ?? "";
  const scope = params.scope?.trim() ?? "";

  // Without the core OAuth parameters there is nothing to consent to.
  if (!clientId || !redirectUri || !codeChallenge || !scope) {
    redirect("/settings/connected-apps");
  }

  const [t, legal] = await Promise.all([
    getTranslations("mcp"),
    getAuthChromeHrefs(),
  ]);

  return (
    <CaptainPageShell
      title={t("consentTitle")}
      description={t("consentLead", {
        client: mcpClientLabel(clientId),
      })}
      compact
      showDescription
      className="profile-page-shell"
    >
      <McpConsentScreen
        issuer={mcpPublicOrigin()}
        privacyHref={isSovereign() ? undefined : legal.privacyHref}
        request={{
          clientId,
          redirectUri,
          scope,
          codeChallenge,
          codeChallengeMethod: params.code_challenge_method?.trim() || "S256",
          state: params.state?.trim() || null,
          resource: params.resource?.trim() || null,
        }}
      />
    </CaptainPageShell>
  );
}
