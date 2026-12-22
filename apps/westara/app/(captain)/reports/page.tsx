import { redirect } from "next/navigation";

import { REPORTS_NAV_ITEMS } from "@/lib/captain/reports/reports-nav-shared";

/** /reports has no index. Open the first Berichte tab and keep the query. */
export default async function ReportsIndexPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") query.set(key, value);
    else if (Array.isArray(value)) {
      for (const entry of value) query.append(key, entry);
    }
  }
  const href = REPORTS_NAV_ITEMS[0].href;
  const search = query.toString();
  redirect(search ? `${href}?${search}` : href);
}
