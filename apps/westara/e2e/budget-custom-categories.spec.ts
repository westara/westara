import { ensureE2eCashAccountId } from "./helpers/budget-fixtures";
import { expect, test } from "./test";

const E2E_CATEGORY = "E2E Custom Cafés";

test.describe("Budget custom categories API", () => {
  test.afterEach(async ({ request }) => {
    await request.patch("/api/settings/budget/categories", {
      data: { categories: [] },
    });
  });

  test("GET returns household category list", async ({ request }) => {
    const res = await request.get("/api/settings/budget/categories");
    expect(res.ok()).toBeTruthy();
    const body = (await res.json()) as {
      ok?: boolean;
      categories?: unknown[];
    };
    expect(body.ok).toBe(true);
    expect(Array.isArray(body.categories)).toBe(true);
  });

  test("PATCH persists custom labels for transaction validation", async ({
    request,
  }) => {
    const patchRes = await request.patch("/api/settings/budget/categories", {
      data: {
        categories: [
          {
            label: E2E_CATEGORY,
            flow: "expense",
            defaultKind: "variable",
            defaultRecurrence: "monthly",
          },
        ],
      },
    });
    expect(patchRes.ok()).toBeTruthy();

    const getRes = await request.get("/api/settings/budget/categories");
    const body = (await getRes.json()) as {
      categories?: Array<{ label: string; flow: string }>;
    };
    expect(body.categories).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: E2E_CATEGORY, flow: "expense" }),
      ]),
    );

    const accountId = await ensureE2eCashAccountId(request);
    const txRes = await request.post("/api/budget/transactions", {
      data: {
        date: "2026-07-15",
        payee: "E2E custom category",
        amount: 12.5,
        flow: "expense",
        category: E2E_CATEGORY,
        accountId,
      },
    });
    expect(txRes.status()).toBe(201);
  });

  test("PATCH removing a custom category cascade-deletes budget data", async ({
    request,
  }) => {
    const keepLabel = "E2E Custom Keep";
    await request.patch("/api/settings/budget/categories", {
      data: { categories: [] },
    });
    const patchRes = await request.patch("/api/settings/budget/categories", {
      data: {
        categories: [
          {
            label: E2E_CATEGORY,
            flow: "expense",
            defaultKind: "variable",
            defaultRecurrence: "monthly",
          },
          {
            label: keepLabel,
            flow: "expense",
            defaultKind: "variable",
            defaultRecurrence: "monthly",
          },
        ],
      },
    });
    expect(patchRes.ok()).toBeTruthy();

    // Plan line first: posting a transaction materializes a variable rollup
    // row for the same bucket, and POST /entries then 409s DUPLICATE_CATEGORY.
    const entryRes = await request.post("/api/budget/entries", {
      data: {
        year: 2026,
        month: 7,
        category: E2E_CATEGORY,
        flow: "expense",
        entryKind: "variable",
        planned: 40,
      },
    });
    expect(entryRes.ok()).toBeTruthy();

    const accountId = await ensureE2eCashAccountId(request);
    const txRes = await request.post("/api/budget/transactions", {
      data: {
        date: "2026-07-15",
        payee: "E2E custom category cascade",
        amount: 12.5,
        flow: "expense",
        category: E2E_CATEGORY,
        accountId,
      },
    });
    expect(txRes.status()).toBe(201);

    const ruleRes = await request.post("/api/budget/rules", {
      data: {
        payeeContains: "E2E custom cascade cafe",
        category: E2E_CATEGORY,
        flow: "expense",
      },
    });
    expect(ruleRes.ok()).toBeTruthy();

    const removeRes = await request.patch("/api/settings/budget/categories", {
      data: {
        categories: [
          {
            label: keepLabel,
            flow: "expense",
            defaultKind: "variable",
            defaultRecurrence: "monthly",
          },
        ],
      },
    });
    expect(removeRes.ok()).toBeTruthy();
    const removedBody = (await removeRes.json()) as {
      categories?: Array<{ label: string }>;
    };
    expect(removedBody.categories).toEqual(
      expect.arrayContaining([expect.objectContaining({ label: keepLabel })]),
    );
    expect(removedBody.categories).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: E2E_CATEGORY }),
      ]),
    );

    const txList = await request.get(
      `/api/budget/transactions?year=2026&month=7&category=${encodeURIComponent(E2E_CATEGORY)}`,
    );
    expect(txList.ok()).toBeTruthy();
    const txBody = (await txList.json()) as {
      rows?: Array<{ category: string }>;
    };
    expect(
      (txBody.rows ?? []).filter((row) => row.category === E2E_CATEGORY),
    ).toEqual([]);

    const entriesRes = await request.get("/api/budget/entries");
    expect(entriesRes.ok()).toBeTruthy();
    const entriesBody = (await entriesRes.json()) as {
      rows?: Array<{ category: string }>;
    };
    expect(
      (entriesBody.rows ?? []).filter((row) => row.category === E2E_CATEGORY),
    ).toEqual([]);

    const rulesRes = await request.get("/api/budget/rules");
    expect(rulesRes.ok()).toBeTruthy();
    const rulesBody = (await rulesRes.json()) as {
      rows?: Array<{ category: string }>;
    };
    expect(
      (rulesBody.rows ?? []).filter((row) => row.category === E2E_CATEGORY),
    ).toEqual([]);
  });

  test("PATCH renaming a custom category keeps budget rows", async ({
    request,
  }) => {
    const renamed = "E2E Custom Cafés Renamed";
    await request.patch("/api/settings/budget/categories", {
      data: { categories: [] },
    });
    const patchRes = await request.patch("/api/settings/budget/categories", {
      data: {
        categories: [
          {
            label: E2E_CATEGORY,
            flow: "expense",
            defaultKind: "variable",
            defaultRecurrence: "monthly",
          },
        ],
      },
    });
    expect(patchRes.ok()).toBeTruthy();

    const accountId = await ensureE2eCashAccountId(request);
    const txRes = await request.post("/api/budget/transactions", {
      data: {
        date: "2026-07-16",
        payee: "E2E custom category rename",
        amount: 8.5,
        flow: "expense",
        category: E2E_CATEGORY,
        accountId,
      },
    });
    expect(txRes.status()).toBe(201);

    const renameRes = await request.patch("/api/settings/budget/categories", {
      data: {
        categories: [
          {
            label: renamed,
            flow: "expense",
            defaultKind: "fixed",
            defaultRecurrence: "monthly",
          },
        ],
        rename: {
          from: { label: E2E_CATEGORY, flow: "expense" },
          to: { label: renamed, flow: "expense" },
        },
      },
    });
    expect(renameRes.ok()).toBeTruthy();

    const kept = await request.get(
      `/api/budget/transactions?year=2026&month=7&category=${encodeURIComponent(renamed)}`,
    );
    expect(kept.ok()).toBeTruthy();
    const keptBody = (await kept.json()) as {
      rows?: Array<{ category: string; payee: string }>;
    };
    expect(
      (keptBody.rows ?? []).some(
        (row) =>
          row.category === renamed &&
          row.payee === "E2E custom category rename",
      ),
    ).toBe(true);

    const dropped = await request.get(
      `/api/budget/transactions?year=2026&month=7&category=${encodeURIComponent(E2E_CATEGORY)}`,
    );
    const droppedBody = (await dropped.json()) as {
      rows?: Array<{ category: string }>;
    };
    expect(
      (droppedBody.rows ?? []).filter((row) => row.category === E2E_CATEGORY),
    ).toEqual([]);
  });

  test("POST spending without an account is rejected", async ({ request }) => {
    const txRes = await request.post("/api/budget/transactions", {
      data: {
        date: "2026-07-15",
        payee: "E2E unlinked spend",
        amount: 9.5,
        flow: "expense",
        category: "Groceries",
      },
    });
    expect(txRes.status()).toBe(400);
    const body = (await txRes.json()) as { code?: string };
    expect(body.code).toBe("VALIDATION_ERROR");
  });
});
