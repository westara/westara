import { describe, expect, it } from "vitest";

import {
  BANK_AIS_DEPOT_TAPE_PREFIX,
  BANK_AIS_SIGN_IN_MARKER,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  accountsSurfaceNoticeDrafts,
  bankConnectionNoticeDraft,
  bankConnectionNoticeKind,
  billingNoticeDrafts,
  bridgeNoticeDrafts,
  importNoticeDrafts,
  isNoticeFixtureEnabled,
  type NoticeBankConnection,
  noticeImportFileId,
  noticeProviderLabel,
  noticeSyncCauseFor,
  withNoticeFixture,
} from "@/lib/captain/notices/notice-sources-shared";
import {
  applyNoticeHide,
  selectPageNotices,
} from "@/lib/captain/notices/notices-shared";

const NOW = new Date("2026-10-04T12:00:00.000Z");

function connection(
  partial: Partial<NoticeBankConnection> &
    Pick<NoticeBankConnection, "id" | "status">,
): NoticeBankConnection {
  return {
    accountId: null,
    institutionName: "Bank",
    accessExpiresAt: null,
    lastError: null,
    updatedAt: "2026-10-01T00:00:00.000Z",
    createdAt: "2026-09-01T00:00:00.000Z",
    ...partial,
  };
}

describe("bankConnectionNoticeKind", () => {
  it("follows the hub: tape is quiet, sign-in renews, expiry beats an error", () => {
    expect(
      bankConnectionNoticeKind(connection({ id: "p", status: "pending" }), NOW),
    ).toBeNull();
    expect(
      bankConnectionNoticeKind(connection({ id: "r", status: "revoked" }), NOW),
    ).toBeNull();
    expect(
      bankConnectionNoticeKind(
        connection({
          id: "tape",
          status: "linked",
          lastError: `${BANK_AIS_DEPOT_TAPE_PREFIX}positions_only`,
        }),
        NOW,
      ),
    ).toBeNull();
    expect(
      bankConnectionNoticeKind(
        connection({
          id: "sign",
          status: "linked",
          lastError: BANK_AIS_SIGN_IN_MARKER,
        }),
        NOW,
      ),
    ).toBe("reauth");
    expect(
      bankConnectionNoticeKind(
        connection({
          id: "exp",
          status: "error",
          accessExpiresAt: "2026-10-01T00:00:00.000Z",
          lastError: "upstream timeout",
        }),
        NOW,
      ),
    ).toBe("reauth");
    expect(
      bankConnectionNoticeKind(
        connection({
          id: "err",
          status: "linked",
          lastError: "upstream timeout",
        }),
        NOW,
      ),
    ).toBe("sync");
    expect(
      bankConnectionNoticeKind(
        connection({
          id: "soon",
          status: "linked",
          accessExpiresAt: "2026-10-10T00:00:00.000Z",
        }),
        NOW,
      ),
    ).toBe("reauth");
  });
});

describe("accountsSurfaceNoticeDrafts", () => {
  it("skips an account error already covered by the bank login", () => {
    const drafts = accountsSurfaceNoticeDrafts({
      now: NOW,
      connections: [
        connection({
          id: "c1",
          accountId: "a1",
          status: "error",
          lastError: "upstream timeout",
          institutionName: "Beispielbank",
        }),
      ],
      accounts: [
        {
          id: "a1",
          institutionName: "Beispielbank",
          connectionStatus: "error",
        },
        {
          id: "a2",
          institutionName: null,
          connectionStatus: "error",
          hasEtoroConnect: true,
        },
      ],
      householdId: "hh-1",
    });
    expect(drafts.map((item) => item.id)).toEqual([
      "bank.sync.login.:c1",
      "account.sync.a2",
      "hint.etoro.hh-1",
    ]);
    expect(drafts[0]?.connectionIds).toEqual(["c1"]);
    expect(drafts[0]?.name).toBe("Beispielbank");
    expect(drafts[0]?.syncCause).toBe("failed");
    expect(drafts[1]?.name).toBeUndefined();
    expect(drafts[1]?.opensAccount).toBe(true);
    expect(drafts[0]?.raisedAt).toBe(Date.parse("2026-10-01T00:00:00.000Z"));
  });

  it("reloads a linked login and opens an account that has none", () => {
    const drafts = accountsSurfaceNoticeDrafts({
      now: NOW,
      connections: [
        connection({
          id: "live",
          accountId: "a-live",
          status: "linked",
        }),
      ],
      householdId: null,
      accounts: [
        {
          id: "a-live",
          institutionName: "Bank",
          connectionStatus: "error",
        },
        {
          id: "a-solo",
          institutionName: "Cash",
          connectionStatus: "error",
        },
      ],
    });
    const live = drafts.find((item) => item.id === "account.sync.a-live");
    const solo = drafts.find((item) => item.id === "account.sync.a-solo");
    expect(live?.connectionId).toBe("live");
    expect(live?.opensAccount).toBeUndefined();
    expect(solo?.connectionId).toBeUndefined();
    expect(solo?.opensAccount).toBe(true);
  });

  it("collapses a Revolut login to one sync notice", () => {
    const legal = "Revolut Bank, Zweigniederlassung Deutschland";
    const drafts = accountsSurfaceNoticeDrafts({
      now: NOW,
      householdId: null,
      connections: [
        connection({
          id: "host",
          accountId: "A",
          status: "linked",
          provider: "finapi",
          vendorConnectionId: "v1",
          institutionName: legal,
        }),
        connection({
          id: "err-giro",
          accountId: null,
          status: "error",
          provider: "finapi",
          vendorConnectionId: "v1",
          institutionName: legal,
          lastError: "upstream timeout",
        }),
        connection({
          id: "err-pocket",
          accountId: null,
          status: "error",
          provider: "finapi",
          vendorConnectionId: "v1",
          institutionName: legal,
          lastError: "upstream timeout",
        }),
        connection({
          id: "pending-pocket",
          status: "pending",
          provider: "finapi",
          vendorConnectionId: "v1",
          institutionName: legal,
        }),
        connection({
          id: "revoked-pocket",
          status: "revoked",
          provider: "finapi",
          vendorConnectionId: "v1",
          institutionName: legal,
        }),
      ],
      accounts: [
        {
          id: "A",
          institutionName: "Revolut",
          connectionStatus: "error",
        },
      ],
    });
    const actions = drafts.filter((item) => item.kind === "action");
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({
      id: "bank.sync.login.finapi:v1",
      copyKey: "sync",
      name: legal,
      connectionIds: ["host", "err-giro", "err-pocket"],
    });
    expect(drafts.some((item) => item.id.startsWith("account.sync."))).toBe(
      false,
    );
  });

  it("keeps one notice id for a login no matter the row order", () => {
    const rows = (ids: readonly string[]) =>
      ids.map((id, index) =>
        connection({
          id,
          status: "error",
          provider: "finapi",
          vendorConnectionId: "v1",
          institutionName: "Revolut Bank, Zweigniederlassung Deutschland",
          lastError: "upstream timeout",
          updatedAt: `2026-10-0${index + 1}T00:00:00.000Z`,
        }),
      );
    const forward = accountsSurfaceNoticeDrafts({
      now: NOW,
      householdId: null,
      connections: rows(["a", "b", "c"]),
      accounts: [],
    });
    const reverse = accountsSurfaceNoticeDrafts({
      now: NOW,
      householdId: null,
      connections: rows(["c", "b", "a"]),
      accounts: [],
    });
    const forwardActions = forward.filter((item) => item.kind === "action");
    const reverseActions = reverse.filter((item) => item.kind === "action");
    expect(forwardActions).toHaveLength(1);
    expect(reverseActions).toHaveLength(1);
    expect(forwardActions[0]?.id).toBe("bank.sync.login.finapi:v1");
    expect(reverseActions[0]?.id).toBe(forwardActions[0]?.id);
    expect(new Set(forwardActions[0]?.connectionIds)).toEqual(
      new Set(["a", "b", "c"]),
    );
  });

  it("keeps two notices for two logins", () => {
    const drafts = accountsSurfaceNoticeDrafts({
      now: NOW,
      householdId: null,
      connections: [
        connection({
          id: "a",
          status: "error",
          provider: "finapi",
          vendorConnectionId: "v1",
          lastError: "upstream timeout",
        }),
        connection({
          id: "b",
          status: "error",
          provider: "finapi",
          vendorConnectionId: "v2",
          lastError: "upstream timeout",
        }),
      ],
      accounts: [],
    });
    expect(
      drafts.filter((item) => item.kind === "action").map((item) => item.id),
    ).toEqual(["bank.sync.login.finapi:v1", "bank.sync.login.finapi:v2"]);
  });

  it("groups by requisition when the vendor login id is blank", () => {
    const drafts = accountsSurfaceNoticeDrafts({
      now: NOW,
      householdId: null,
      connections: [
        connection({
          id: "r1",
          status: "error",
          provider: "gocardless",
          vendorConnectionId: "  ",
          requisitionId: "req-9",
          lastError: "upstream timeout",
        }),
        connection({
          id: "r2",
          status: "error",
          provider: "gocardless",
          requisitionId: "req-9",
          lastError: "upstream timeout",
        }),
      ],
      accounts: [],
    });
    expect(drafts.map((item) => item.id)).toEqual([
      "bank.sync.login.gocardless:req-9",
    ]);
    expect(drafts[0]?.connectionIds).toEqual(["r1", "r2"]);
  });

  it("prefers reauth over sync inside one login", () => {
    const drafts = accountsSurfaceNoticeDrafts({
      now: NOW,
      householdId: null,
      connections: [
        connection({
          id: "sync-row",
          accountId: "acct",
          status: "error",
          provider: "finapi",
          vendorConnectionId: "v9",
          institutionName: "Sync Name",
          lastError: "upstream timeout",
          updatedAt: "2026-09-01T00:00:00.000Z",
        }),
        connection({
          id: "reauth-row",
          status: "expired",
          provider: "finapi",
          vendorConnectionId: "v9",
          institutionName: "Reauth Name",
          updatedAt: "2026-10-02T00:00:00.000Z",
        }),
      ],
      accounts: [],
    });
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      id: "bank.reauth.login.finapi:v9",
      copyKey: "reauth",
      connectionId: "reauth-row",
      name: "Reauth Name",
      raisedAt: Date.parse("2026-09-01T00:00:00.000Z"),
    });
    expect(drafts[0]?.connectionIds).toBeUndefined();
  });

  it("drops the login sync once that notice is snoozed", () => {
    const drafts = accountsSurfaceNoticeDrafts({
      now: NOW,
      householdId: null,
      connections: [
        connection({
          id: "host",
          accountId: "A",
          status: "linked",
          provider: "finapi",
          vendorConnectionId: "v1",
          institutionName: "Revolut Bank, Zweigniederlassung Deutschland",
        }),
        connection({
          id: "e1",
          status: "error",
          provider: "finapi",
          vendorConnectionId: "v1",
          lastError: "upstream timeout",
          institutionName: "Revolut Bank, Zweigniederlassung Deutschland",
        }),
        connection({
          id: "e2",
          status: "error",
          provider: "finapi",
          vendorConnectionId: "v1",
          lastError: "upstream timeout",
          institutionName: "Revolut Bank, Zweigniederlassung Deutschland",
        }),
      ],
      accounts: [
        {
          id: "A",
          institutionName: "Revolut",
          connectionStatus: "error",
        },
      ],
    });
    const sync = drafts.filter((item) => item.copyKey === "sync");
    expect(sync).toHaveLength(1);
    const id = sync[0]?.id ?? "";
    const hides = applyNoticeHide({}, id, "action", NOW.getTime());
    const selected = selectPageNotices(drafts, hides, NOW.getTime());
    expect(
      selected.filter((item) => item.copyKey === "sync" || item.id === id),
    ).toEqual([]);
  });
});

describe("reauth and sync wording", () => {
  it("says consent has ended for an expired access and names the provider", () => {
    const ended = bankConnectionNoticeDraft(
      connection({
        id: "exp",
        status: "linked",
        provider: "finapi",
        accessExpiresAt: "2026-10-01T00:00:00.000Z",
      }),
      NOW,
    );
    expect(ended?.copyKey).toBe("reauth");
    expect(ended?.reauthPhase).toBe("ended");
    expect(ended?.providerLabel).toBe("finAPI GmbH");

    const soon = bankConnectionNoticeDraft(
      connection({
        id: "soon",
        status: "linked",
        provider: "banksapi",
        accessExpiresAt: "2026-10-10T00:00:00.000Z",
      }),
      NOW,
    );
    expect(soon?.reauthPhase).toBe("soon");
    expect(soon?.providerLabel).toBe("BANKSapi");

    const legacy = bankConnectionNoticeDraft(
      connection({
        id: "old",
        status: "expired",
        provider: "gocardless",
      }),
      NOW,
    );
    expect(legacy?.reauthPhase).toBe("ended");
    expect(legacy?.providerLabel).toBe("GoCardless");

    const unknown = bankConnectionNoticeDraft(
      connection({ id: "unk", status: "expired", provider: "tink" }),
      NOW,
    );
    expect(unknown?.providerLabel).toBeUndefined();
    expect(noticeProviderLabel(undefined)).toBeUndefined();
    expect(noticeProviderLabel("finapi")).toBe("finAPI GmbH");
  });

  it("keeps no-data for an empty fetch and calls a timeout a failure", () => {
    const timeout = bankConnectionNoticeDraft(
      connection({
        id: "t",
        status: "linked",
        lastError: "upstream timeout",
      }),
      NOW,
    );
    expect(timeout?.id).toBe("bank.sync.t");
    expect(timeout?.copyKey).toBe("sync");
    expect(timeout?.syncCause).toBe("failed");
    expect(noticeSyncCauseFor("upstream timeout")).toBe("failed");

    const empty = bankConnectionNoticeDraft(
      connection({
        id: "e",
        status: "error",
        lastError: "The bank did not return data. Try again or renew access.",
      }),
      NOW,
    );
    expect(empty?.syncCause).toBe("empty");
    expect(noticeSyncCauseFor("Bank did not return bookings")).toBe("empty");
  });
});

describe("page drafts", () => {
  it("scopes the eToro hint to the household", () => {
    const accounts = [
      {
        id: "a-etoro",
        institutionName: null,
        connectionStatus: "linked",
        hasEtoroConnect: true,
      },
    ];
    const idFor = (householdId: string | null) =>
      accountsSurfaceNoticeDrafts({
        now: NOW,
        connections: [],
        accounts,
        householdId,
      })[0]?.id;
    expect(idFor("hh-1")).toBe("hint.etoro.hh-1");
    expect(idFor("hh-2")).toBe("hint.etoro.hh-2");
    expect(idFor(null)).toBe("hint.etoro.personal");
    expect(idFor("  ")).toBe("hint.etoro.personal");
  });

  it("puts the bitcoin line only on a watch-only book", () => {
    expect(bridgeNoticeDrafts(false, "hh-1")).toEqual([]);
    expect(
      bridgeNoticeDrafts(true, "hh-1").map((item) => item.placement),
    ).toEqual(["slot"]);
    expect(bridgeNoticeDrafts(true, "hh-1")[0]?.id).toBe("hint.btc.hh-1");
    expect(bridgeNoticeDrafts(true, null)[0]?.id).toBe("hint.btc.personal");
    expect(bridgeNoticeDrafts(true, "  ")[0]?.id).toBe("hint.btc.personal");
  });

  it("shows payment and the family hint only to the owner", () => {
    expect(
      billingNoticeDrafts({
        isOwner: false,
        planId: "saas_free",
        subscriptionStatus: "past_due",
        householdId: "hh-9",
      }),
    ).toEqual([]);
    expect(
      billingNoticeDrafts({
        isOwner: true,
        planId: "saas_pro",
        subscriptionStatus: "past_due",
        householdId: "hh-9",
      }).map((item) => item.id),
    ).toEqual(["billing.payment.hh-9", "billing.family.hh-9"]);
    expect(
      billingNoticeDrafts({
        isOwner: true,
        planId: "saas_family",
        subscriptionStatus: "active",
        householdId: "hh-9",
      }),
    ).toEqual([]);
    expect(
      billingNoticeDrafts({
        isOwner: true,
        planId: "saas_free",
        subscriptionStatus: "active",
        householdId: " ",
      }),
    ).toEqual([]);
    expect(
      billingNoticeDrafts({
        isOwner: true,
        planId: "saas_free",
        subscriptionStatus: "active",
        householdId: "hh-9",
      }).map((item) => item.copyKey),
    ).toEqual(["family"]);
    expect(
      billingNoticeDrafts({
        isOwner: true,
        planId: "saas_free",
        subscriptionStatus: "active",
        householdId: "hh-2",
      }).map((item) => item.id),
    ).toEqual(["billing.family.hh-2"]);
  });

  it("asks for an import review only while rows are open", () => {
    expect(
      importNoticeDrafts({ step: "choose", issueCount: 2, fileId: "a.csv" }),
    ).toEqual([]);
    expect(
      importNoticeDrafts({ step: "inspect", issueCount: 0, fileId: "a.csv" }),
    ).toEqual([]);
    expect(
      importNoticeDrafts({ step: "confirm", issueCount: 1, fileId: " " }),
    ).toEqual([]);
    expect(
      importNoticeDrafts({
        step: "confirm",
        issueCount: 1,
        fileId: "12.3.Book.csv",
      }).map((item) => item.id),
    ).toEqual(["import.review.12.3.Book.csv", "import.file.12.3.Book.csv"]);
    expect(
      importNoticeDrafts({
        step: "inspect",
        issueCount: 2,
        fileId: "other.csv",
      }).map((item) => item.id),
    ).toEqual(["import.review.other.csv", "import.file.other.csv"]);
    expect(
      noticeImportFileId({ name: "Book.csv", size: 12, lastModified: 3 }),
    ).toBe("12.3.Book.csv");
  });
});

describe("notice fixture", () => {
  it("stays off in production and unless the flag is 1", () => {
    expect(isNoticeFixtureEnabled("production", "1")).toBe(false);
    expect(isNoticeFixtureEnabled("development", "0")).toBe(false);
    expect(isNoticeFixtureEnabled("development", null)).toBe(false);
    expect(isNoticeFixtureEnabled("development", "1")).toBe(true);
  });

  it("fills only a missing kind", () => {
    const real = accountsSurfaceNoticeDrafts({
      now: NOW,
      connections: [
        connection({
          id: "c1",
          status: "error",
          lastError: "upstream timeout",
        }),
      ],
      accounts: [],
      householdId: "hh-1",
    });
    const filled = withNoticeFixture("accounts", real, true);
    expect(filled.map((item) => item.id)).toEqual([
      "bank.sync.login.:c1",
      "fixture.accounts.etoro",
    ]);
    expect(
      withNoticeFixture("accounts", real, false).map((item) => item.id),
    ).toEqual(["bank.sync.login.:c1"]);
  });
});
