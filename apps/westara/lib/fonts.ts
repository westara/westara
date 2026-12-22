import { Inter } from "next/font/google";

/**
 * Signed-in app and auth sans — Inter.
 * The public website uses Source Serif 4, Source Sans 3, and JetBrains Mono
 * (`apps/marketing-web` phase2-frame). Money in the app uses Geist Mono.
 */
const inter = Inter({
  subsets: ["latin", "latin-ext"],
  variable: "--font-inter",
  display: "swap",
  preload: true,
  adjustFontFallback: true,
  fallback: ["system-ui", "Segoe UI", "Arial", "sans-serif"],
});

/** Signed-in app UI body, nav, prose */
export const fontSans = inter;

/**
 * CTA / sidebar labels — same face as body (weight + tracking only).
 * Kept as a named export so `shellFontClassName` and call sites stay stable.
 */
export const fontCta = inter;

/** Product auth chrome — same Inter as the signed-in app. The public website does not use this. */
export const fontMarketing = inter;

export const shellFontClassName = `${fontSans.variable} font-sans`;

export const marketingSurfaceClassName = `${fontMarketing.variable} marketing-surface`;
