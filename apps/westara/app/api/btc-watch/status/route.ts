import { NextResponse } from "next/server";
import { z } from "zod";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getBtcWatchConnectionForAccount } from "@/lib/captain/btc-watch/btc-watch-service";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  accountId: z.string().uuid(),
});

export async function GET(request: Request) {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    accountId: url.searchParams.get("accountId"),
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid accountId" }, { status: 400 });
  }

  const connection = await getBtcWatchConnectionForAccount(
    userId,
    parsed.data.accountId,
  );
  return NextResponse.json({ connection });
}
