import { redirect } from "next/navigation";

type BudgetDeepRedirectProps = {
  searchParams: Promise<{
    year?: string;
    month?: string;
  }>;
};

/** Legacy route — deep dive is now Actuals (/budget/spend). */
export default async function BudgetDeepRedirect({
  searchParams,
}: BudgetDeepRedirectProps) {
  const params = await searchParams;
  const query = new URLSearchParams();
  if (params.year) query.set("year", params.year);
  if (params.month) query.set("month", params.month);
  const suffix = query.toString();
  redirect(suffix ? `/budget/spend?${suffix}` : "/budget/spend");
}
