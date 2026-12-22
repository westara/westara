"use client";

import {
  CaptainThemeContextProvider,
  type CaptainThemeInitialSnapshot,
} from "@/providers/captain-theme-context";

/** React-19-safe theme provider — no inline scripts (next-themes is incompatible). */
export function ThemeProvider({
  children,
  initialSnapshot,
}: {
  children: React.ReactNode;
  initialSnapshot: CaptainThemeInitialSnapshot;
}) {
  return (
    <CaptainThemeContextProvider initialSnapshot={initialSnapshot}>
      {children}
    </CaptainThemeContextProvider>
  );
}
