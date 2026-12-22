import { redirect } from "next/navigation";

import { CALCULATORS_NAV_ITEMS } from "@/lib/captain/calculators/calculators-nav-shared";

/** /calculators has no index. Open the first calculator and keep the query. */
export default async function CalculatorsIndexPage({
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
  const href = CALCULATORS_NAV_ITEMS[0].href;
  const search = query.toString();
  redirect(search ? `${href}?${search}` : href);
}
