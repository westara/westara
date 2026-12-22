import type { Metadata } from "next";
import { redirect } from "next/navigation";

/**
 * Platform was merged into Cockpit (`/ops`).
 * Preserve bookmarks: `/ops/platform` and common hashes land on Cockpit anchors.
 * Hash is client-only — Next redirect cannot forward `#jobs`; links in-app use `/ops#…`.
 */
export const metadata: Metadata = {
  title: "Platform · Captain Ops",
};

export default function OpsPlatformRedirectPage() {
  redirect("/ops");
}
