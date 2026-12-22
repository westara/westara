import { NextResponse } from "next/server";
import { z } from "zod";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { buildListingSearchQueries } from "@/lib/captain/pricing/instrument-search-shared";
import type { YahooSearchMatch } from "@/lib/captain/pricing/yahoo-search-client";
import { searchTickersViaYahoo } from "@/lib/captain/pricing/yahoo-search-client";

const querySchema = z
  .object({
    q: z.string().trim().max(128).optional(),
    name: z.string().trim().max(128).optional(),
    isin: z.string().trim().max(12).optional(),
    wkn: z.string().trim().max(6).optional(),
    listing: z.string().trim().max(32).optional(),
    displaySymbol: z.string().trim().max(32).optional(),
    assetClass: z
      .enum(["us_equity", "eu_equity", "etf"])
      .optional()
      .default("eu_equity"),
  })
  .refine(
    (body) =>
      Boolean(body.q?.trim()) ||
      Boolean(body.name?.trim()) ||
      Boolean(body.isin?.trim()) ||
      Boolean(body.listing?.trim()) ||
      Boolean(body.displaySymbol?.trim()),
    { message: "Enter a company name, ISIN, or listing symbol to search." },
  );

function mergeSearchResults(
  batches: YahooSearchMatch[],
  limit: number,
): YahooSearchMatch[] {
  const seen = new Set<string>();
  const merged: YahooSearchMatch[] = [];
  for (const match of batches) {
    if (seen.has(match.symbol)) continue;
    seen.add(match.symbol);
    merged.push(match);
    if (merged.length >= limit) break;
  }
  return merged;
}

export async function GET(request: Request) {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const { searchParams } = new URL(request.url);
  let parsed: z.infer<typeof querySchema>;
  try {
    parsed = querySchema.parse({
      q: searchParams.get("q") ?? undefined,
      name: searchParams.get("name") ?? undefined,
      isin: searchParams.get("isin") ?? undefined,
      wkn: searchParams.get("wkn") ?? undefined,
      listing: searchParams.get("listing") ?? undefined,
      displaySymbol: searchParams.get("displaySymbol") ?? undefined,
      assetClass: searchParams.get("assetClass") ?? undefined,
    });
  } catch (err) {
    const message =
      err instanceof z.ZodError
        ? (err.issues[0]?.message ?? "Invalid query")
        : "Invalid query";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const preferEuListing =
    parsed.assetClass === "eu_equity" || parsed.assetClass === "etf";

  const queries = parsed.q?.trim()
    ? [parsed.q.trim()]
    : buildListingSearchQueries({
        listingInput: parsed.listing,
        instrumentName: parsed.name,
        displaySymbol: parsed.displaySymbol,
        isin: parsed.isin,
        wkn: parsed.wkn,
      });

  if (!queries.length) {
    return NextResponse.json(
      { error: "Enter a company name or ISIN to search." },
      { status: 400 },
    );
  }

  // Dual-region search: prefer the form's market first, then the other side so
  // dual-listed names (BKNG / PCE1.F) both appear regardless of current class.
  const batches: YahooSearchMatch[] = [];
  for (const query of queries) {
    const [preferred, alternate] = await Promise.all([
      searchTickersViaYahoo(query, {
        preferEuListing,
        limit: 8,
      }),
      searchTickersViaYahoo(query, {
        preferEuListing: !preferEuListing,
        limit: 8,
      }),
    ]);
    batches.push(...preferred, ...alternate);
    if (batches.length >= 12) break;
  }

  const results = mergeSearchResults(batches, 12);
  return NextResponse.json({ ok: true, results, queriesTried: queries });
}
