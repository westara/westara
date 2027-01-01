import "server-only";

import { sql } from "drizzle-orm";

import {
  buildFunnelAttribution,
  buildFunnelWeeks,
  countFirstNetWorthCohort,
  countFirstSessionRealBookCohort,
  countPaidStartUnknown,
  FUNNEL_ATTRIBUTION_WINDOW_DAYS,
  type FunnelAttributionReport,
  type FunnelHouseholdFact,
  type FunnelWeek,
  paidStartUnknownFromCell,
} from "@/lib/analytics/funnel-shared";
import { withServiceDb } from "@/lib/db";

export type ProductFunnelReport = {
  weeks: FunnelWeek[];
  /**
   * Current paid SaaS households whose first card payment week is unknown.
   * Not limited to the signup lookback, and not a weekly conversion.
   */
  paidStartUnknown: number;
  /**
   * Sign-ups in the last 7 days, and how many reached a real total in that
   * window. Counts stay here. The bot digest publishes only the suppressed rate.
   */
  netWorth7d: { signUps: number; reached: number };
  /**
   * Sign-ups in the last 7 days, and how many reached a real book on the
   * same Berlin day onboarding finished. Counts stay here.
   */
  firstSession7d: { signUps: number; reached: number };
  /**
   * Rolling 28-day aggregate signup attribution (`utm_source`, `utm_campaign`, `ref`)
   * joined to cohort outcomes. Counts only, no user identifiers.
   */
  attribution28d: FunnelAttributionReport;
};

const LOOKBACK_MS = 100 * 86_400_000;

/**
 * Tables: households (created_at, is_demo, owner_id), users.email,
 * user_settings.locale, household_billing (trial + first_paid_at for a card
 * payment; an active card plan with null first_paid_at is the separate
 * paid-start-unknown figure, not a conversion),
 * billing_btcpay_invoices.settled_at, import_jobs.completed_at,
 * account_statements (camt/csv), accounts.created_at after the 60s
 * starter-shell window (no starter flag on accounts; see
 * FUNNEL_STARTER_ACCOUNT_WINDOW_MS), broker connections
 * (etoro / wealthapi / ibkr), household_login_days.
 * First real net worth is the earliest timestamp only: a non-zero holding,
 * an included illiquid or receivable with a non-zero book value, or a loan
 * with a non-zero remaining principal. Amounts are not selected.
 * First real book is the earliest timestamp only: a booking, a non-zero
 * account value, or a non-zero holding. Amounts, payees, and names are
 * not selected. Minutes are measured from profiles.onboarding_completed_at.
 * Referrer is not read or stored here. Umami owns the site referrer split.
 */
export async function loadProductFunnelWeeks(
  now: Date = new Date(),
): Promise<ProductFunnelReport> {
  const since = new Date(now.getTime() - LOOKBACK_MS).toISOString();
  const [weekResult, archivedDeletedResult, unknownResult] =
    await withServiceDb(async (db) => {
      const weeks = await db.execute(sql`
      SELECT
        h.created_at AS signed_up_at,
        h.is_demo AS is_demo,
        u.email AS owner_email,
        COALESCE(NULLIF(btrim(us.locale), ''), 'en') AS locale,
        hb.signup_trial_used_at AS trial_used_at,
        -- Any recorded first card payment counts, including after Day 34 and
        -- after later churn (do not gate on current active subscription_status).
        CASE
          WHEN hb.first_paid_at IS NOT NULL
          THEN hb.first_paid_at
          ELSE NULL
        END AS stripe_paid_at,
        (
          SELECT MIN(hba.first_paid_at)
          FROM household_billing_archive hba
          WHERE hba.household_id = h.id
            AND hba.first_paid_at IS NOT NULL
        ) AS archive_paid_at,
        (
          hb.billing_mode = 'subscription'
          AND hb.plan_id IN ('saas_pro', 'saas_family')
          AND hb.subscription_status = 'active'
          AND COALESCE(hb.payment_method, '') <> 'btcpay'
          AND hb.first_paid_at IS NULL
        ) AS stripe_paid_start_unknown,
        (
          SELECT MIN(i.settled_at)
          FROM billing_btcpay_invoices i
          WHERE i.household_id = h.id
            AND i.status = 'settled'
            AND i.plan_id IN ('saas_pro', 'saas_family')
        ) AS btcpay_paid_at,
        (
          SELECT MIN(td.issued_at)
          FROM billing_tax_documents td
          WHERE td.household_id = h.id
            AND td.kind = 'invoice'
            AND td.gross_cents > 0
        ) AS tax_invoice_paid_at,
        (
          SELECT MIN(v.ts)
          FROM (
            SELECT ij.completed_at AS ts
            FROM import_jobs ij
            WHERE ij.status = 'completed'
              AND ij.completed_at IS NOT NULL
              AND ij.user_id IN (
                SELECT h.owner_id
                UNION
                SELECT m.user_id
                FROM household_members m
                WHERE m.household_id = h.id
              )
            UNION ALL
            SELECT ast.created_at
            FROM account_statements ast
            WHERE ast.source IN ('camt', 'csv', 'csv_manual')
              AND ast.user_id IN (
                SELECT h.owner_id
                UNION
                SELECT m.user_id
                FROM household_members m
                WHERE m.household_id = h.id
              )
            UNION ALL
            SELECT a.created_at
            FROM accounts a
            WHERE a.household_id = h.id
              -- No starter flag. Skip shells created with the household.
              AND a.created_at > h.created_at + interval '60 seconds'
            UNION ALL
            SELECT c.created_at
            FROM etoro_connect_connections c
            WHERE (c.last_synced_at IS NOT NULL OR c.status = 'active')
              AND c.user_id IN (
                SELECT h.owner_id
                UNION
                SELECT m.user_id
                FROM household_members m
                WHERE m.household_id = h.id
              )
            UNION ALL
            SELECT c.created_at
            FROM wealthapi_connect_connections c
            WHERE (c.last_synced_at IS NOT NULL OR c.status = 'active')
              AND c.user_id IN (
                SELECT h.owner_id
                UNION
                SELECT m.user_id
                FROM household_members m
                WHERE m.household_id = h.id
              )
            UNION ALL
            SELECT c.created_at
            FROM ibkr_connect_connections c
            WHERE (c.last_synced_at IS NOT NULL OR c.status = 'active')
              AND c.user_id IN (
                SELECT h.owner_id
                UNION
                SELECT m.user_id
                FROM household_members m
                WHERE m.household_id = h.id
              )
          ) v
        ) AS first_import_at,
        pr.onboarding_completed_at AS onboarding_completed_at,
        -- first_real_book_at: earliest booking, non-zero value, or holding.
        -- Timestamp only. The amount and the payee are not selected.
        (
          SELECT MIN(v.ts)
          FROM (
            SELECT bt.created_at AS ts
            FROM budget_transactions bt
            WHERE bt.amount <> 0
              AND (bt.split_role IS NULL OR bt.split_role <> 'leg')
              AND bt.user_id IN (
                SELECT h.owner_id
                UNION
                SELECT m.user_id
                FROM household_members m
                WHERE m.household_id = h.id
              )
            UNION ALL
            SELECT a.created_at AS ts
            FROM accounts a
            WHERE a.household_id = h.id
              AND a.is_active
              AND a.your_value IS NOT NULL
              AND a.your_value <> 0
            UNION ALL
            SELECT hld.created_at AS ts
            FROM holdings hld
            INNER JOIN accounts a ON a.id = hld.account_id
            WHERE a.household_id = h.id
              AND a.is_active
              AND hld.quantity <> 0
          ) v
        ) AS first_real_book_at,
        -- first_net_worth_at: earliest real book. Timestamp only.
        (
          SELECT MIN(v.ts)
          FROM (
            SELECT hld.created_at AS ts
            FROM holdings hld
            INNER JOIN accounts a ON a.id = hld.account_id
            WHERE a.household_id = h.id
              AND a.is_active
              AND hld.quantity <> 0
            UNION ALL
            SELECT a.created_at
            FROM accounts a
            WHERE a.household_id = h.id
              AND a.is_active
              AND a.include_in_total
              AND a.account_type IN (
                'home', 'property', 'vehicle', 'valuable', 'receivable'
              )
              AND a.your_value IS NOT NULL
              AND a.your_value <> 0
            UNION ALL
            SELECT a.created_at
            FROM accounts a
            WHERE a.household_id = h.id
              AND a.is_active
              AND a.account_type = 'loan'
              AND a.remaining_principal IS NOT NULL
              AND a.remaining_principal <> 0
          ) v
        ) AS first_net_worth_at,
        (
          SELECT COALESCE(array_agg(d.day::text ORDER BY d.day), ARRAY[]::text[])
          FROM household_login_days d
          WHERE d.household_id = h.id
        ) AS login_days,
        sa.utm_source AS utm_source,
        sa.utm_medium AS utm_medium,
        sa.utm_campaign AS utm_campaign,
        sa.utm_content AS utm_content,
        sa.ref AS ref_code
      FROM households h
      JOIN users u ON u.id = h.owner_id
      LEFT JOIN profiles pr ON pr.id = h.owner_id
      LEFT JOIN user_settings us ON us.user_id = h.owner_id
      LEFT JOIN household_billing hb ON hb.household_id = h.id
      LEFT JOIN signup_attributions sa ON sa.user_id = h.owner_id
      WHERE h.created_at >= ${since}::timestamptz
    `);
      // Deleted households archived in household_billing_archive keep their
      // signup week and conversion timestamp (no survivorship bias on churn/delete).
      const archivedDeleted = await db.execute(sql`
      SELECT
        MIN(hba.household_created_at) AS signed_up_at,
        false AS is_demo,
        MAX(hba.owner_email) AS owner_email,
        'en' AS locale,
        MIN(hba.signup_trial_used_at) AS trial_used_at,
        MIN(hba.first_paid_at) AS stripe_paid_at,
        NULL::timestamptz AS archive_paid_at,
        false AS stripe_paid_start_unknown,
        NULL::timestamptz AS btcpay_paid_at,
        (
          SELECT MIN(td.issued_at)
          FROM billing_tax_documents td
          WHERE td.kind = 'invoice'
            AND td.gross_cents > 0
            AND td.rail = 'btcpay'
            AND td.source_id IN (
              SELECT x.btcpay_invoice_id
              FROM household_billing_archive x
              WHERE x.household_id = hba.household_id
                AND x.btcpay_invoice_id IS NOT NULL
            )
        ) AS tax_invoice_paid_at,
        NULL::timestamptz AS first_import_at,
        NULL::timestamptz AS onboarding_completed_at,
        NULL::timestamptz AS first_real_book_at,
        NULL::timestamptz AS first_net_worth_at,
        ARRAY[]::text[] AS login_days,
        NULL::text AS utm_source,
        NULL::text AS utm_medium,
        NULL::text AS utm_campaign,
        NULL::text AS utm_content,
        NULL::text AS ref_code
      FROM household_billing_archive hba
      WHERE hba.household_created_at >= ${since}::timestamptz
        AND NOT EXISTS (
          SELECT 1 FROM households h WHERE h.id = hba.household_id
        )
      GROUP BY hba.household_id
    `);
      // paid_start_unknown_households — every active card payer, not the signup window.
      const unknown = await db.execute(sql`
      SELECT
        h.is_demo AS is_demo,
        u.email AS owner_email
      FROM households h
      JOIN users u ON u.id = h.owner_id
      JOIN household_billing hb ON hb.household_id = h.id
      WHERE hb.billing_mode = 'subscription'
        AND hb.plan_id IN ('saas_pro', 'saas_family')
        AND hb.subscription_status = 'active'
        AND COALESCE(hb.payment_method, '') <> 'btcpay'
        AND hb.first_paid_at IS NULL
        AND NOT EXISTS (
          SELECT 1
          FROM household_billing_archive hba
          WHERE hba.household_id = h.id
            AND hba.first_paid_at IS NOT NULL
        )
        AND NOT EXISTS (
          SELECT 1
          FROM billing_tax_documents td
          WHERE td.household_id = h.id
            AND td.kind = 'invoice'
            AND td.gross_cents > 0
        )
    `);
      // paid_start_unknown_households_end
      return [weeks, archivedDeleted, unknown] as const;
    });

  const facts = [
    ...rowsOf(weekResult).map(factFromRow),
    ...rowsOf(archivedDeletedResult).map(factFromRow),
  ];
  return {
    weeks: buildFunnelWeeks(facts, now),
    paidStartUnknown: countPaidStartUnknown(
      rowsOf(unknownResult).map(unknownPaidFact),
    ),
    netWorth7d: countFirstNetWorthCohort(facts, now),
    firstSession7d: countFirstSessionRealBookCohort(facts, now),
    attribution28d: buildFunnelAttribution(
      facts,
      now,
      FUNNEL_ATTRIBUTION_WINDOW_DAYS,
    ),
  };
}

function rowsOf(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && typeof result === "object" && "rows" in result) {
    const rows = (result as { rows: unknown }).rows;
    if (Array.isArray(rows)) return rows as Record<string, unknown>[];
  }
  return [];
}

function isoInstant(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function earlier(left: string | null, right: string | null): string | null {
  if (!left) return right;
  if (!right) return left;
  return left <= right ? left : right;
}

function loginDaysOf(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((day) => String(day).slice(0, 10));
  }
  if (
    typeof value === "string" &&
    value.startsWith("{") &&
    value.endsWith("}")
  ) {
    const inner = value.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(",").map((day) => day.trim().slice(0, 10));
  }
  return [];
}

function isDemoCell(value: unknown): boolean {
  return value === true || value === "t" || value === "true";
}

function unknownPaidFact(row: Record<string, unknown>): FunnelHouseholdFact {
  return {
    signedUpAt: new Date(0).toISOString(),
    locale: "en",
    isDemo: isDemoCell(row.is_demo),
    ownerEmail: typeof row.owner_email === "string" ? row.owner_email : null,
    firstImportAt: null,
    loginDays: [],
    paidStartedAt: null,
    paidStartUnknown: true,
    trialUsedAt: null,
    firstNetWorthAt: null,
    firstRealBookAt: null,
    onboardingCompletedAt: null,
  };
}

function earliestOf(...values: (string | null)[]): string | null {
  let best: string | null = null;
  for (const value of values) {
    best = earlier(best, value);
  }
  return best;
}

function factFromRow(row: Record<string, unknown>): FunnelHouseholdFact {
  const signedUpAt = isoInstant(row.signed_up_at) ?? new Date(0).toISOString();
  const paidStartedAt = earliestOf(
    isoInstant(row.stripe_paid_at),
    isoInstant(row.archive_paid_at),
    isoInstant(row.btcpay_paid_at),
    isoInstant(row.tax_invoice_paid_at),
  );
  return {
    signedUpAt,
    locale: typeof row.locale === "string" ? row.locale : "en",
    isDemo: isDemoCell(row.is_demo),
    ownerEmail: typeof row.owner_email === "string" ? row.owner_email : null,
    firstImportAt: isoInstant(row.first_import_at),
    firstRealBookAt: isoInstant(row.first_real_book_at),
    onboardingCompletedAt: isoInstant(row.onboarding_completed_at),
    loginDays: loginDaysOf(row.login_days),
    paidStartedAt,
    paidStartUnknown:
      paidStartedAt == null &&
      paidStartUnknownFromCell(row.stripe_paid_start_unknown),
    trialUsedAt: isoInstant(row.trial_used_at),
    firstNetWorthAt: isoInstant(row.first_net_worth_at),
    utmSource: typeof row.utm_source === "string" ? row.utm_source : null,
    utmMedium: typeof row.utm_medium === "string" ? row.utm_medium : null,
    utmCampaign: typeof row.utm_campaign === "string" ? row.utm_campaign : null,
    utmContent: typeof row.utm_content === "string" ? row.utm_content : null,
    refCode: typeof row.ref_code === "string" ? row.ref_code : null,
  };
}
