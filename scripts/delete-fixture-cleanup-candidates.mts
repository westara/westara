/**
 * PHASE 2 — DO NOT RUN until the owner reviews fixture-cleanup-candidates.md.
 *
 * Deletes disposable fixture users on the production database only.
 * Default is ROLLBACK. Even a rollback still executes DELETE inside the
 * transaction. Do not start this file to "see what happens".
 *
 * Aborts before any DELETE when:
 * - pg-connection-string's host is not the production compute
 *   (ep-misty-silence-asv3urzz, direct or pooler, on neon.tech)
 *   The client is opened with those parsed fields, not the raw URL.
 * - any candidate email is not a disposable fixture
 * - any candidate shares a household with a real user
 * - a fixture owns or belongs to an is_demo household
 * - a household a fixture owns or belongs to has a demo email on it
 * - any fixture household still has a Stripe customer id
 *
 * Candidate households are locked before those checks. The checks run again
 * on that locked read. Immediately before the user delete, and again after
 * the fixture-owned households are removed, the script locks and re-reads
 * households, memberships, and the fixture user rows. A new household,
 * membership, demo book, or real-tenant link rolls back. Immediately before
 * DELETE FROM users, each locked user's email must still match the fixture
 * regex. After the deletes, and before COMMIT, the script re-asserts the
 * set of real user and household links.
 *
 *   pnpm exec tsx --tsconfig tsconfig.scripts.json scripts/delete-fixture-cleanup-candidates.mts
 *   pnpm exec tsx --tsconfig tsconfig.scripts.json scripts/delete-fixture-cleanup-candidates.mts -- --commit
 *
 * --commit is still refused while Stripe customers or ambiguous households remain.
 */
import { config } from "dotenv";
import pg from "pg";

import {
  ambiguousFixtureHouseholdIds,
  assertFixtureBookUnchangedBeforeUserDelete,
  assertFixtureUsersStillDisposable,
  assertListedFixturesAreDisposable,
  assertRealTenantLinksUnchanged,
  type CleanupHousehold,
  demoEmailSqlLiteral,
  fixtureDemoCleanupHouseholdIds,
  fixtureEmailSqlLiteral,
  productionFixtureDeleteHost,
  realTenantLinksFromBook,
} from "../apps/westara/lib/ops/fixture-cleanup-checks";
import { resolveEnvLocal } from "./repo-paths.mts";

const envLocal = resolveEnvLocal();
if (envLocal) config({ path: envLocal });

const commit = process.argv.includes("--commit");

type Person = { id: string; email: string; klass: string };

const LOAD_SQL = `
SELECT u.id::text AS id, lower(u.email) AS email,
  CASE
    WHEN lower(u.email) ~ ${demoEmailSqlLiteral()} THEN 'demo'
    WHEN lower(u.email) = 'captain@example.com' THEN 'shared_e2e'
    WHEN lower(u.email) ~ ${fixtureEmailSqlLiteral()} THEN 'fixture'
    ELSE 'real'
  END AS klass
FROM users u
`;

const HOUSEHOLD_SQL = `
SELECT h.id::text AS id,
       h.owner_id::text AS owner_id,
       h.is_demo AS is_demo,
       coalesce(
         array_agg(hm.user_id::text) FILTER (WHERE hm.user_id IS NOT NULL),
         '{}'::text[]
       ) AS member_ids
FROM households h
LEFT JOIN household_members hm ON hm.household_id = h.id
GROUP BY h.id, h.owner_id, h.is_demo
`;

type HouseholdRow = {
  id: string;
  owner_id: string;
  is_demo: boolean;
  member_ids: string[] | null;
};

type DeleteHousehold = CleanupHousehold & { isDemo: boolean };

function asHouseholds(rows: readonly HouseholdRow[]): DeleteHousehold[] {
  return rows.map((row) => ({
    id: row.id,
    ownerId: row.owner_id,
    memberIds: row.member_ids ?? [],
    isDemo: row.is_demo,
  }));
}

async function main(): Promise<void> {
  console.error(
    "PHASE 2 fixture delete. Default ROLLBACK. Review the candidate list first.",
  );
  const url =
    process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || "";
  const target = productionFixtureDeleteHost(url);
  if (!target.ok) {
    throw new Error(target.message);
  }

  const client = new pg.Client(target.client);
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout = '120s'");

    const listed = (await client.query<Person>(LOAD_SQL)).rows;
    assertListedFixturesAreDisposable(listed);
    const listedIds = listed
      .filter((row) => row.klass === "fixture")
      .map((row) => row.id);
    if (listedIds.length > 0) {
      await client.query(
        `SELECT h.id
         FROM households h
         WHERE h.owner_id = ANY($1::uuid[])
            OR EXISTS (
              SELECT 1 FROM household_members hm
              WHERE hm.household_id = h.id
                AND hm.user_id = ANY($1::uuid[])
            )
         FOR UPDATE OF h`,
        [listedIds],
      );
    }

    const people = (await client.query<Person>(LOAD_SQL)).rows;
    const fixtures = people.filter((row) => row.klass === "fixture");
    const realUsers = people.filter((row) => row.klass === "real");
    assertListedFixturesAreDisposable(people);
    const ids = fixtures.map((row) => row.id);
    if (
      listedIds.length !== ids.length ||
      listedIds.some((id) => !ids.includes(id))
    ) {
      throw new Error("Abort: the fixture set changed. Rolling back.");
    }
    const householdRows = (await client.query<HouseholdRow>(HOUSEHOLD_SQL))
      .rows;
    const households = asHouseholds(householdRows);
    const emailsByUserId = Object.fromEntries(
      people.map((row) => [row.id, row.email]),
    );
    const ambiguous = ambiguousFixtureHouseholdIds({
      fixtureIds: ids,
      households,
      emailsByUserId,
    });
    if (ambiguous.length > 0) {
      throw new Error(
        `Abort: ${ambiguous.length} fixture household(s) are shared with a real user.`,
      );
    }
    const demoHouseholds = fixtureDemoCleanupHouseholdIds({
      fixtureIds: ids,
      households,
      emailsByUserId,
    });
    if (demoHouseholds.length > 0) {
      throw new Error(
        `Abort: a listed id owns or belongs to a demo household (${demoHouseholds.join(", ")}). Demo tenants are not fixture cleanup.`,
      );
    }
    const beforeLinks = realTenantLinksFromBook({ people, households });

    const stripe = await client.query(
      `SELECT count(*)::int AS n
       FROM households h
       JOIN household_billing hb ON hb.household_id = h.id
       WHERE h.owner_id = ANY($1::uuid[])
         AND hb.stripe_customer_id IS NOT NULL`,
      [ids],
    );
    const stripeCount = Number(stripe.rows[0]?.n ?? 0);
    if (stripeCount > 0) {
      throw new Error(
        `Abort: ${stripeCount} fixture household(s) still have a Stripe customer. Clean Stripe first.`,
      );
    }

    const ownedIds = households
      .filter((household) => ids.includes(household.ownerId))
      .map((household) => household.id);

    async function readLockedFixtureBook(): Promise<{
      people: Person[];
      households: DeleteHousehold[];
    }> {
      if (ids.length > 0) {
        await client.query(
          `SELECT h.id
           FROM households h
           WHERE h.owner_id = ANY($1::uuid[])
              OR EXISTS (
                SELECT 1 FROM household_members hm
                WHERE hm.household_id = h.id
                  AND hm.user_id = ANY($1::uuid[])
              )
           FOR UPDATE OF h`,
          [ids],
        );
        await client.query(
          `SELECT hm.household_id
           FROM household_members hm
           WHERE hm.user_id = ANY($1::uuid[])
           FOR UPDATE`,
          [ids],
        );
        await client.query(
          `SELECT id FROM profiles WHERE id = ANY($1::uuid[]) FOR UPDATE`,
          [ids],
        );
        await client.query(
          `SELECT id FROM users WHERE id = ANY($1::uuid[]) FOR UPDATE`,
          [ids],
        );
      }
      return {
        people: (await client.query<Person>(LOAD_SQL)).rows,
        households: asHouseholds(
          (await client.query<HouseholdRow>(HOUSEHOLD_SQL)).rows,
        ),
      };
    }

    function assertBookStillMatches(
      fresh: { people: Person[]; households: DeleteHousehold[] },
      deletedHouseholdIds: readonly string[],
    ): void {
      assertFixtureBookUnchangedBeforeUserDelete({
        fixtureIds: ids,
        emailsByUserId: Object.fromEntries(
          fresh.people.map((row) => [row.id, row.email]),
        ),
        beforeHouseholds: households,
        afterHouseholds: fresh.households,
        deletedHouseholdIds,
        beforeRealLinks: beforeLinks,
        afterRealLinks: realTenantLinksFromBook({
          people: fresh.people,
          households: fresh.households,
        }),
      });
    }

    if (ids.length === 0) {
      console.error("No fixture users. Rolling back.");
    } else {
      // Before any delete, so a membership added to a fixture-owned book
      // is still visible. The second call is immediately before user delete,
      // after those owned books are gone.
      assertBookStillMatches(await readLockedFixtureBook(), []);
      await client.query(
        `DELETE FROM audit_log WHERE user_id = ANY($1::uuid[])`,
        [ids],
      );
      for (const householdId of ownedIds) {
        await client.query(
          `DELETE FROM billing_donation_events WHERE household_id = $1`,
          [householdId],
        );
        await client.query(
          `DELETE FROM billing_btcpay_invoices WHERE household_id = $1`,
          [householdId],
        );
        await client.query(
          `DELETE FROM household_billing WHERE household_id = $1`,
          [householdId],
        );
        await client.query(`DELETE FROM households WHERE id = $1`, [
          householdId,
        ]);
      }
      const freshBeforeUserDelete = await readLockedFixtureBook();
      assertBookStillMatches(freshBeforeUserDelete, ownedIds);
      assertFixtureUsersStillDisposable({
        fixtureIds: ids,
        people: freshBeforeUserDelete.people,
      });
      for (const id of ids) {
        await client.query(`DELETE FROM users WHERE id = $1`, [id]);
      }
    }

    const afterPeople = (await client.query<Person>(LOAD_SQL)).rows;
    const afterHouseholds = asHouseholds(
      (await client.query<HouseholdRow>(HOUSEHOLD_SQL)).rows,
    );
    assertRealTenantLinksUnchanged(
      beforeLinks,
      realTenantLinksFromBook({
        people: afterPeople,
        households: afterHouseholds,
      }),
    );

    if (!commit) {
      await client.query("ROLLBACK");
      console.error(
        `Rolled back. Would delete ${ids.length} fixture user(s). Real users stayed ${realUsers.length}.`,
      );
      return;
    }

    await client.query("COMMIT");
    console.error(`Committed delete of ${ids.length} fixture user(s).`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

await main();
