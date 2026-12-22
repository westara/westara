import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import type { z } from "zod";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  getBudgetCustomCategoriesForActor,
  setBudgetCustomCategoriesForActor,
} from "@/lib/captain/budget/budget-custom-categories";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { budgetCustomCategoriesPatchSchema } from "@/lib/validations";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const categories = await getBudgetCustomCategoriesForActor(
    userId,
    personFilterFromRequestUrl(request.url),
  );
  return NextResponse.json({ ok: true, categories });
}

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof budgetCustomCategoriesPatchSchema>;
  try {
    body = budgetCustomCategoriesPatchSchema.parse(await request.json());
  } catch (err) {
    return mapApiError(err, {
      route: "settings.budget.categories.patch",
      userId,
      requestId,
      fallbackMessage: "Invalid categories payload.",
    });
  }

  try {
    await assertCanWriteCaptainData(userId);
    const { categories, ruleDuplicates } =
      await setBudgetCustomCategoriesForActor(
        userId,
        body.categories,
        personFilterFromRequestUrl(request.url),
        body.rename ?? null,
      );
    revalidatePath("/(captain)", "layout");
    revalidatePath("/budget");
    revalidatePath("/budget/spend");
    revalidatePath("/budget/rules");
    return NextResponse.json({
      ok: true,
      categories,
      ruleDuplicates,
    });
  } catch (err) {
    return mapApiError(err, {
      route: "settings.budget.categories.patch",
      userId,
      requestId,
      fallbackMessage: "Could not save categories.",
    });
  }
}
