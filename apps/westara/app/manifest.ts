import type { MetadataRoute } from "next";

import {
  WESTARA_BRAND_ASSETS,
  westaraPwaIconSrc,
} from "@/lib/captain/brand/captain-mark-tokens";
import {
  CAPTAIN_PWA_CHROME_COLOR,
  CAPTAIN_PWA_DESCRIPTION,
  CAPTAIN_PWA_SCREENSHOTS,
  CAPTAIN_PWA_SHORTCUTS,
  withPwaSourcePath,
} from "@/lib/captain/core/pwa-manifest-shared";

type CaptainWebAppManifest = MetadataRoute.Manifest & {
  handle_links?: "auto" | "preferred" | "not-preferred";
};

export default function manifest(): CaptainWebAppManifest {
  const shortcutIcon = {
    src: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.pwa192),
    sizes: "192x192",
    type: "image/png" as const,
  };

  return {
    id: "/",
    name: "Westara",
    /** Home-screen label under the icon (keep short). */
    short_name: "Westara",
    description: CAPTAIN_PWA_DESCRIPTION,
    start_url: withPwaSourcePath("/bridge"),
    scope: "/",
    display: "standalone",
    // Overlay display modes wait until CaptainsBar has titlebar-area padding.
    display_override: ["standalone"],
    handle_links: "preferred",
    launch_handler: { client_mode: "navigate-existing" },
    background_color: CAPTAIN_PWA_CHROME_COLOR,
    theme_color: CAPTAIN_PWA_CHROME_COLOR,
    categories: ["finance", "productivity"],
    lang: "en",
    dir: "ltr",
    shortcuts: CAPTAIN_PWA_SHORTCUTS.map((shortcut) => ({
      ...shortcut,
      icons: [shortcutIcon],
    })),
    screenshots: CAPTAIN_PWA_SCREENSHOTS.map((shot) => ({
      src: westaraPwaIconSrc(shot.src),
      sizes: shot.sizes,
      type: "image/png",
      form_factor: shot.form_factor,
      label: shot.label,
    })),
    icons: [
      {
        // Largest first — macOS Safari Dock / web apps prefer high-res tiles.
        // `?v=` busts installed-client / SW caches after crane scale cutovers.
        src: westaraPwaIconSrc("/brand/pwa-1024.png"),
        sizes: "1024x1024",
        type: "image/png",
        purpose: "any",
      },
      {
        src: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.pwa512),
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.pwa192),
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.pwaMaskable512),
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: westaraPwaIconSrc(WESTARA_BRAND_ASSETS.appleTouch),
        sizes: "180x180",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
