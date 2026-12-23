import {
  isUmamiTrackerEnabled,
  UMAMI_APP_DATA_DOMAINS,
  UMAMI_APP_HOSTS,
  umamiRequestHostname,
} from "@captain/marketing-shared";
import type { Metadata, Viewport } from "next";
import { Geist_Mono } from "next/font/google";
import { headers } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";

import { ConsentAnalytics } from "@/components/captain/consent-analytics";
import { CookieConsentBar } from "@/components/captain/cookie-consent-bar";
import { CaptainInlineScript } from "@/components/captain/inline-script";
import { PwaChunkRecovery } from "@/components/captain/pwa-chunk-recovery";
import { SplashB } from "@/components/captain/splash-b";
import { CaptainThemeColorMeta } from "@/components/captain/theme-color-meta";
import { ThemeQueryHandoff } from "@/components/captain/theme-query-handoff";
import { UmamiTracker } from "@/components/captain/umami-tracker";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  WESTARA_BRAND_ASSETS,
  westaraPwaIconSrc,
} from "@/lib/captain/brand/captain-mark-tokens";
import {
  CAPTAIN_CONSENT_BOOTSTRAP_SCRIPT,
  CAPTAIN_CONSENT_CLICK_SCRIPT,
} from "@/lib/captain/cookie-consent-bootstrap-script";
import { PWA_DEV_PURGE_SCRIPT } from "@/lib/captain/core/pwa-dev-shared";
import { CAPTAIN_PWA_DISPLAY_BOOTSTRAP_SCRIPT } from "@/lib/captain/core/pwa-display-shared";
import { CAPTAIN_PWA_BIP_BOOTSTRAP_SCRIPT } from "@/lib/captain/core/pwa-install-shared";
import { CAPTAIN_PWA_STARTUP_IMAGES } from "@/lib/captain/core/pwa-manifest-shared";
import { buildSplashGateScript } from "@/lib/captain/splash/splash-b-shared";
import { appThemePaletteAttribute } from "@/lib/captain/theme/app-palette-shared";
import { getShellHtmlSnapshot } from "@/lib/captain/theme/shell-html-props";
import { CAPTAIN_SIDEBAR_BOOTSTRAP_SCRIPT } from "@/lib/captain/theme/sidebar-bootstrap-script";
import { CAPTAIN_THEME_BOOTSTRAP_SCRIPT } from "@/lib/captain/theme/theme-bootstrap-script";
import { buildCaptainViewportThemeColor } from "@/lib/captain/theme/theme-color-shared";
import { buildDeploymentRuntime } from "@/lib/deployment/runtime";
import { fontSans } from "@/lib/fonts";
import { rootClientMessages } from "@/lib/i18n/client-messages-shared";
import { CAPTAIN_LOCALE_BOOTSTRAP_SCRIPT } from "@/lib/i18n/locale-bootstrap-script";
import { PRODUCT_PAGE_ROBOTS } from "@/lib/seo/product-robots-shared";
import { cn } from "@/lib/utils";
import { DeploymentProvider } from "@/providers/deployment-provider";
import { QueryProvider } from "@/providers/query-provider";
import { AuthSessionProvider } from "@/providers/session-provider";
import { ThemeProvider } from "@/providers/theme-provider";

import "./globals.css";

/** Money / KPIs / tabular meta — only second face in product */
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/** Absolute origin for Open Graph / icon URLs (crawlers need absolute). */
function productMetadataBase(): URL {
  const candidates = [
    process.env.NEXTAUTH_URL,
    process.env.AUTH_URL,
    process.env.NEXT_PUBLIC_CAPTAIN_APP_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
  ];
  for (const raw of candidates) {
    const value = raw?.trim();
    if (!value) continue;
    try {
      return new URL(value.includes("://") ? value : `https://${value}`);
    } catch {
      /* try next candidate */
    }
  }
  return new URL("http://localhost:3003");
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("metadata");

  return {
    metadataBase: productMetadataBase(),
    title: t("appTitle"),
    description: t("appDescription"),
    applicationName: t("appTitle"),
    // Product host is not SEO — marketing (www) owns index. follow:true keeps
    // deep links to www from auth chrome useful if a bot ever fetches a page.
    robots: PRODUCT_PAGE_ROBOTS,
    icons: {
      /**
       * Tab icon — same 64×64 transparent gold crane as marketing.
       * `app/icon.png` is those same bytes, so Next’s `/icon` matches.
       * Bump `WESTARA_PWA_ICON_VERSION` with SW CACHE_VERSION on glyph cutovers.
       */
      icon: [
        {
          url: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.tabFavicon),
          type: "image/png",
          sizes: "64x64",
        },
      ],
      apple: [
        {
          url: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.appleTouch),
          sizes: "180x180",
          type: "image/png",
        },
      ],
    },
    appleWebApp: {
      capable: true,
      // Opaque status bar. A transparent status bar keeps iOS 26/27's top
      // scroll-pocket blur on, and the page cannot turn that blur off.
      // Product Vercel ignoreCommand only builds when this tree changes.
      statusBarStyle: "default",
      title: "Westara",
      startupImage: CAPTAIN_PWA_STARTUP_IMAGES.map((entry) => ({
        url: westaraPwaIconSrc(entry.url),
        media: entry.media,
      })),
    },
    formatDetection: {
      telephone: false,
    },
    other: {
      "mobile-web-app-capable": "yes",
    },
    openGraph: {
      images: [
        {
          url: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.og),
          width: 1200,
          height: 630,
          alt: "Westara",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      images: [westaraPwaIconSrc(WESTARA_BRAND_ASSETS.og)],
    },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const shell = await getShellHtmlSnapshot();
  return {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    interactiveWidget: "resizes-content",
    themeColor: buildCaptainViewportThemeColor(shell.themePreference),
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  const headerStore = await headers();
  const [shell, deploymentRuntime, messages] = await Promise.all([
    getShellHtmlSnapshot(),
    buildDeploymentRuntime({ locale: locale === "de" ? "de" : "en" }),
    getMessages(),
  ]);
  const clientMessages = rootClientMessages(messages);
  const umami = isUmamiTrackerEnabled({
    websiteId: process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID,
    host: process.env.NEXT_PUBLIC_UMAMI_HOST,
    vercelEnv: process.env.VERCEL_ENV,
    requestHostname: umamiRequestHostname(
      headerStore.get("x-forwarded-host") ?? headerStore.get("host"),
    ),
    allowedHosts: UMAMI_APP_HOSTS,
    dataDomains: UMAMI_APP_DATA_DOMAINS,
  });

  return (
    <html
      lang={locale}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={cn(
        fontSans.variable,
        geistMono.variable,
        "h-full antialiased",
        shell.themeClass,
      )}
      data-captain-theme-pref={shell.themePreference}
      data-palette={appThemePaletteAttribute(shell.palette)}
      data-captain-locale={locale}
      {...(shell.sidebarCollapsed
        ? { "data-captain-sidebar-collapsed": shell.sidebarCollapsed }
        : {})}
      {...(deploymentRuntime.mode === "sovereign"
        ? { "data-captain-deployment": "sovereign" }
        : {})}
      style={{ colorScheme: shell.themeClass }}
    >
      <head>
        <CaptainInlineScript
          id="captain-locale-bootstrap"
          html={CAPTAIN_LOCALE_BOOTSTRAP_SCRIPT}
        />
        <CaptainInlineScript
          id="captain-theme-bootstrap"
          html={CAPTAIN_THEME_BOOTSTRAP_SCRIPT}
        />
        <CaptainInlineScript
          id="captain-sidebar-bootstrap"
          html={CAPTAIN_SIDEBAR_BOOTSTRAP_SCRIPT}
        />
        {/* Read-only: hides the SSR cookie banner for a stored choice (SaaS only). */}
        {deploymentRuntime.mode !== "sovereign" ? (
          <CaptainInlineScript
            id="captain-consent-bootstrap"
            html={CAPTAIN_CONSENT_BOOTSTRAP_SCRIPT}
          />
        ) : null}
        <CaptainInlineScript
          id="captain-pwa-display-bootstrap"
          html={CAPTAIN_PWA_DISPLAY_BOOTSTRAP_SCRIPT}
        />
        <CaptainInlineScript
          id="captain-pwa-bip-bootstrap"
          html={CAPTAIN_PWA_BIP_BOOTSTRAP_SCRIPT}
        />
        <CaptainInlineScript
          id="wst-splash-gate"
          html={buildSplashGateScript()}
        />
        {process.env.NODE_ENV !== "production" ? (
          <CaptainInlineScript
            id="captain-pwa-dev-purge"
            html={PWA_DEV_PURGE_SCRIPT}
          />
        ) : null}
      </head>
      <body className="min-h-full flex flex-col font-sans">
        {/* Banner buttons work before hydration; writes only on a choice (SaaS only). */}
        {deploymentRuntime.mode !== "sovereign" ? (
          <CaptainInlineScript
            id="captain-consent-click"
            html={CAPTAIN_CONSENT_CLICK_SCRIPT}
          />
        ) : null}
        <SplashB />
        <ThemeProvider
          initialSnapshot={{
            preference: shell.themePreference,
            resolvedTheme: shell.themeClass,
          }}
        >
          <ThemeQueryHandoff />
          <CaptainThemeColorMeta />
          <DeploymentProvider runtime={deploymentRuntime}>
            <AuthSessionProvider>
              <QueryProvider>
                <NextIntlClientProvider
                  locale={locale}
                  messages={clientMessages}
                >
                  <TooltipProvider>{children}</TooltipProvider>
                  <PwaChunkRecovery />
                  <Toaster />
                  {deploymentRuntime.mode !== "sovereign" ? (
                    <CookieConsentBar />
                  ) : null}
                </NextIntlClientProvider>
              </QueryProvider>
            </AuthSessionProvider>
          </DeploymentProvider>
        </ThemeProvider>
        {/* Web Analytics + Speed Insights only after optional cookie consent (SaaS only). */}
        {deploymentRuntime.mode !== "sovereign" ? <ConsentAnalytics /> : null}
        {/*
          Cookieless Umami. The website id is NEXT_PUBLIC_UMAMI_WEBSITE_ID
          (confirm it in the Umami UI). Preview and other hosts stay off.
        */}
        {umami ? (
          <UmamiTracker
            websiteId={umami.websiteId}
            dataDomains={umami.dataDomains ?? UMAMI_APP_DATA_DOMAINS}
          />
        ) : null}
      </body>
    </html>
  );
}
