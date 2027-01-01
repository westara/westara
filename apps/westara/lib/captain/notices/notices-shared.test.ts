import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  applyNoticeHide,
  EMPTY_NOTICE_HIDE_MAP,
  isNoticeHidden,
  markNoticesSeen,
  NOTICE_ACTION_SNOOZE_MS,
  NOTICE_HINT_DISMISS_MS,
  NOTICE_TOAST_VISIBLE_MS,
  type NoticeCandidate,
  nextNoticeWakeMs,
  noticeHideMapForUser,
  noticeHideUntil,
  noticeIsAlert,
  noticeStaysAlert,
  parseNoticeHideStore,
  selectPageNotices,
} from "@/lib/captain/notices/notices-shared";

const HOUR = 60 * 60 * 1000;

function notice(
  partial: Partial<NoticeCandidate> & Pick<NoticeCandidate, "id">,
): NoticeCandidate {
  return {
    kind: "action",
    priority: 1,
    placement: "banner",
    raisedAt: 0,
    ...partial,
  };
}

describe("notice hide windows", () => {
  it("snoozes an action for 24 hours and a hint for 14 days", () => {
    expect(noticeHideUntil("action", 1_000)).toBe(
      1_000 + NOTICE_ACTION_SNOOZE_MS,
    );
    expect(noticeHideUntil("hint", 1_000)).toBe(1_000 + NOTICE_HINT_DISMISS_MS);
    expect(NOTICE_ACTION_SNOOZE_MS).toBe(24 * HOUR);
    expect(NOTICE_HINT_DISMISS_MS).toBe(14 * 24 * HOUR);
    expect(NOTICE_TOAST_VISIBLE_MS).toBe(6_000);
  });

  it("stays hidden until hiddenUntil and is visible at that instant", () => {
    const entry = { hiddenUntil: 5_000 };
    expect(isNoticeHidden(entry, 4_999)).toBe(true);
    expect(isNoticeHidden(entry, 5_000)).toBe(false);
    expect(isNoticeHidden(undefined, 5_000)).toBe(false);
    expect(isNoticeHidden({ hiddenUntil: null }, 5_000)).toBe(false);
  });

  it("keeps seenAt when a notice is snoozed", () => {
    const seen = markNoticesSeen(
      EMPTY_NOTICE_HIDE_MAP,
      [{ id: "a", kind: "action" }],
      10,
    );
    const hidden = applyNoticeHide(seen, "a", "action", 20);
    expect(hidden.a).toEqual({
      kind: "action",
      hiddenUntil: 20 + NOTICE_ACTION_SNOOZE_MS,
      seenAt: 10,
    });
  });

  it("returns the same map when every notice is already seen", () => {
    const seen = markNoticesSeen(
      EMPTY_NOTICE_HIDE_MAP,
      [{ id: "a", kind: "action" }],
      10,
    );
    expect(markNoticesSeen(seen, [{ id: "a", kind: "action" }], 99)).toBe(seen);
  });
});

describe("noticeIsAlert", () => {
  it("alerts only an unseen urgent notice", () => {
    expect(noticeIsAlert({ urgent: true, seenAt: null })).toBe(true);
    expect(noticeIsAlert({ urgent: true, seenAt: undefined })).toBe(true);
    expect(noticeIsAlert({ urgent: true, seenAt: 0 })).toBe(false);
    expect(noticeIsAlert({ urgent: false, seenAt: null })).toBe(false);
  });

  it("keeps the alert for the visit after seenAt is written", () => {
    expect(
      noticeStaysAlert({
        urgent: true,
        seenAt: 5,
        announcedThisVisit: true,
      }),
    ).toBe(true);
    expect(
      noticeStaysAlert({
        urgent: true,
        seenAt: 5,
        announcedThisVisit: false,
      }),
    ).toBe(false);
    expect(
      noticeStaysAlert({
        urgent: true,
        seenAt: null,
        announcedThisVisit: false,
      }),
    ).toBe(true);
  });
});

describe("noticeHideMapForUser", () => {
  it("ignores another user's map", () => {
    const store = {
      alice: {
        "hint.btc.hh1": {
          kind: "hint" as const,
          hiddenUntil: 50,
          seenAt: 1,
        },
      },
      bob: {
        "billing.payment.hh2": {
          kind: "action" as const,
          hiddenUntil: 80,
          seenAt: null,
        },
      },
    };
    expect(noticeHideMapForUser(store, "alice")).toBe(store.alice);
    expect(noticeHideMapForUser(store, "bob")).toEqual(store.bob);
    expect(noticeHideMapForUser(store, "alice")).not.toEqual(
      noticeHideMapForUser(store, "bob"),
    );
    expect(noticeHideMapForUser(store, "carol")).toBe(EMPTY_NOTICE_HIDE_MAP);
    expect(noticeHideMapForUser(store, "")).toBe(EMPTY_NOTICE_HIDE_MAP);
  });
});

describe("nextNoticeWakeMs", () => {
  it("wakes at the next hide that is still ahead of now", () => {
    expect(
      nextNoticeWakeMs({ a: { hiddenUntil: 50 }, b: { hiddenUntil: 20 } }, 10),
    ).toBe(20);
    expect(nextNoticeWakeMs({ a: { hiddenUntil: 50 } }, 50)).toBeNull();
    expect(nextNoticeWakeMs({ a: { hiddenUntil: null } }, 10)).toBeNull();
    expect(nextNoticeWakeMs({}, 10)).toBeNull();
  });
});

describe("selectPageNotices", () => {
  const hides = (
    id: string,
    until: number,
  ): Record<string, { hiddenUntil: number }> => ({
    [id]: { hiddenUntil: until },
  });

  it("keeps one banner, demotes the next action, and drops the rest", () => {
    const third = notice({ id: "c", priority: 100, raisedAt: 1 });
    const second = notice({ id: "b", priority: 200, raisedAt: 1 });
    const first = notice({ id: "a", priority: 300, raisedAt: 1 });
    const input = [third, second, first];
    const selected = selectPageNotices(input, {}, 0);
    expect(selected.map((item) => [item.id, item.placement])).toEqual([
      ["a", "banner"],
      ["b", "inline"],
    ]);
    expect(second.placement).toBe("banner");
    expect(selected[1]).not.toBe(second);
  });

  it("promotes the next action after the banner is snoozed", () => {
    const selected = selectPageNotices(
      [
        notice({ id: "a", priority: 300 }),
        notice({ id: "b", priority: 200 }),
        notice({ id: "c", priority: 100 }),
      ],
      hides("a", 50),
      49,
    );
    expect(selected.map((item) => [item.id, item.placement])).toEqual([
      ["b", "banner"],
      ["c", "inline"],
    ]);
  });

  it("places every action before a higher-priority hint", () => {
    const selected = selectPageNotices(
      [
        notice({
          id: "hint",
          kind: "hint",
          priority: 999,
          placement: "inline",
        }),
        notice({ id: "act", kind: "action", priority: 1, placement: "banner" }),
      ],
      {},
      0,
    );
    expect(selected.map((item) => item.id)).toEqual(["act", "hint"]);
  });

  it("breaks a priority tie toward the older notice, then the id", () => {
    const selected = selectPageNotices(
      [
        notice({ id: "new", priority: 10, raisedAt: 50 }),
        notice({ id: "b", priority: 10, raisedAt: 20 }),
        notice({ id: "a", priority: 10, raisedAt: 20 }),
      ],
      {},
      0,
    );
    expect(selected.map((item) => [item.id, item.placement])).toEqual([
      ["a", "banner"],
      ["b", "inline"],
    ]);
  });

  it("leaves an authored inline action out of the banner", () => {
    const selected = selectPageNotices(
      [
        notice({ id: "card", priority: 400, placement: "inline" }),
        notice({ id: "page", priority: 100, placement: "banner" }),
      ],
      {},
      0,
    );
    expect(selected.map((item) => [item.id, item.placement])).toEqual([
      ["page", "banner"],
      ["card", "inline"],
    ]);
  });

  it("drops a hint banner while an action banner is open", () => {
    const selected = selectPageNotices(
      [
        notice({ id: "act", kind: "action", placement: "banner" }),
        notice({ id: "hint", kind: "hint", placement: "banner", priority: 40 }),
      ],
      {},
      0,
    );
    expect(selected.map((item) => item.id)).toEqual(["act"]);
  });

  it("keeps one slot and one hint toast", () => {
    const selected = selectPageNotices(
      [
        notice({ id: "s1", kind: "hint", placement: "slot", priority: 10 }),
        notice({ id: "s2", kind: "hint", placement: "slot", priority: 40 }),
        notice({ id: "t1", kind: "hint", placement: "toast", priority: 5 }),
        notice({ id: "t2", kind: "hint", placement: "toast", priority: 15 }),
        notice({ id: "in", kind: "hint", placement: "inline", priority: 1 }),
      ],
      {},
      0,
    );
    expect(selected.map((item) => [item.id, item.placement])).toEqual([
      ["s2", "slot"],
      ["in", "inline"],
      ["t2", "toast"],
    ]);
  });

  it("drops action toasts and duplicate ids", () => {
    const selected = selectPageNotices(
      [
        notice({ id: "a", kind: "action", placement: "toast", priority: 9 }),
        notice({ id: "b", kind: "action", placement: "banner", priority: 1 }),
        notice({ id: "b", kind: "action", placement: "banner", priority: 50 }),
      ],
      {},
      0,
    );
    expect(selected.map((item) => item.id)).toEqual(["b"]);
    expect(selected[0]?.priority).toBe(1);
  });

  it("shows a hint banner when no action banner is open", () => {
    const selected = selectPageNotices(
      [notice({ id: "hint", kind: "hint", placement: "banner", priority: 40 })],
      {},
      0,
    );
    expect(selected.map((item) => item.placement)).toEqual(["banner"]);
  });
});

describe("parseNoticeHideStore", () => {
  it("drops malformed entries", () => {
    const raw = JSON.stringify({
      user: {
        ok: { kind: "hint", hiddenUntil: 5, seenAt: null },
        bad: { kind: "other" },
        nan: { kind: "action", hiddenUntil: "soon" },
      },
    });
    expect(parseNoticeHideStore(raw)).toEqual({
      user: {
        ok: { kind: "hint", hiddenUntil: 5, seenAt: null },
        nan: { kind: "action", hiddenUntil: null, seenAt: null },
      },
    });
    expect(parseNoticeHideStore("nope")).toBeNull();
    expect(parseNoticeHideStore(null)).toBeNull();
  });
});

const LOCALES = [
  "en",
  "de",
  "es",
  "fr",
  "it",
  "pt",
  "nl",
  "da",
  "pl",
  "el",
  "ru",
] as const;

function snippet(locale: string): Record<string, unknown> {
  const path = join(
    dirname(fileURLToPath(import.meta.url)),
    "../../i18n/namespace-snippets",
    `notices-${locale}.json`,
  );
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
}

function leaves(value: unknown, prefix = ""): { path: string; text: string }[] {
  if (typeof value === "string") return [{ path: prefix, text: value }];
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.entries(value).flatMap(([key, entry]) =>
    leaves(entry, prefix ? `${prefix}.${key}` : key),
  );
}

function wordCount(value: string): number {
  return value.trim().split(/\s+/).filter(Boolean).length;
}

describe("notice copy", () => {
  it("keeps the same keys in every locale", () => {
    const english = leaves(snippet("en"))
      .map((leaf) => leaf.path)
      .sort();
    for (const locale of LOCALES) {
      const keys = leaves(snippet(locale))
        .map((leaf) => leaf.path)
        .sort();
      expect(keys, locale).toEqual(english);
    }
  });

  it("keeps titles short and sentences closed", () => {
    for (const locale of LOCALES) {
      for (const leaf of leaves(snippet(locale))) {
        // The name card asks something. A notice never does.
        const mark = leaf.path === "notices.namePrompt.label" ? /!/ : /[!?]/;
        expect(leaf.text, `${locale}:${leaf.path}`).not.toMatch(mark);
        expect(
          leaf.text.trim().length,
          `${locale}:${leaf.path}`,
        ).toBeGreaterThan(0);
        if (leaf.path.endsWith(".title")) {
          expect(
            wordCount(leaf.text),
            `${locale}:${leaf.path}`,
          ).toBeLessThanOrEqual(5);
          expect(leaf.text.endsWith("."), `${locale}:${leaf.path}`).toBe(false);
        }
        const sentence =
          leaf.path.endsWith(".sentence") ||
          leaf.path.endsWith(".sentencePlain") ||
          leaf.path === "notices.snoozed" ||
          leaf.path === "notices.dismissed" ||
          leaf.path === "notices.fixtureStatus";
        if (sentence) {
          expect(leaf.text.endsWith("."), `${locale}:${leaf.path}`).toBe(true);
        }
        if (leaf.path === "notices.actionFailed") {
          expect(leaf.text.endsWith("."), locale).toBe(false);
        }
      }
    }
  });

  it("uses German du, verb-first buttons, and no decorative ruhig", () => {
    const de = snippet("de") as {
      notices: {
        sync: { action: string; openAction: string };
        reauth: { action: string; title: string; endedTitle: string };
        importReview: { action: string };
        payment: { action: string };
        family: { link: string };
      };
    };
    for (const value of [
      de.notices.sync.action,
      de.notices.sync.openAction,
      de.notices.reauth.action,
      de.notices.importReview.action,
      de.notices.payment.action,
      de.notices.family.link,
    ]) {
      expect(value.split(/\s+/)[0]).toMatch(/^(Lade|Erneuere|Prüfe|Öffne)$/);
    }
    expect(JSON.stringify(de).toLowerCase()).not.toContain("ruhig");
    expect(de.notices.family.link).toBe("Öffne die Tarife");
    const deText = JSON.stringify(de);
    expect(deText).toContain("ist abgelaufen");
    expect(deText).toContain("ist fehlgeschlagen");
    expect(deText).not.toContain("finAPI");
    expect(de.notices.reauth.title).toBe("Zugang läuft ab");
    expect(de.notices.reauth.endedTitle).toBe("Zugang abgelaufen");
  });

  it("gives ended consent its own title in every locale", () => {
    for (const locale of LOCALES) {
      const copy = snippet(locale) as {
        notices: { reauth: { title: string; endedTitle: string } };
      };
      expect(copy.notices.reauth.endedTitle, locale).not.toBe(
        copy.notices.reauth.title,
      );
      expect(copy.notices.reauth.endedTitle, locale).not.toMatch(/[!?.]$/);
    }
  });

  it("uses Lei in Italian, usted in Spanish, and вы in Russian", () => {
    const it = JSON.stringify(snippet("it"));
    expect(it).not.toContain("devi");
    expect(it).not.toContain("tuo");
    expect(it).not.toContain("Carica di");
    expect(it).not.toContain("Controlla ");
    expect(it).not.toContain("Rinnova ");
    expect(it).not.toContain("Apri ");
    expect(it).toContain("Carichi di nuovo");
    expect(it).toContain("Rinnovi l’accesso");
    expect(it).toContain("Apra le tariffe");
    expect(it).toContain("deve ancora");
    expect(it).toContain("Suo controllo");

    const es = JSON.stringify(snippet("es"));
    expect(es).not.toContain("Carga de nuevo");
    expect(es).not.toContain("Renueva ");
    expect(es).not.toContain("Revisa ");
    expect(es).not.toContain("Abre ");
    expect(es).not.toContain("tienes ");
    expect(es).not.toContain("tu revisión");
    expect(es).not.toContain("renuevas");
    expect(es).toContain("Cargue de nuevo");
    expect(es).toContain("Abra la cuenta");
    expect(es).toContain("Renueve el acceso");
    expect(es).toContain("renueva");
    expect(es).not.toContain("y renueve");
    expect(es).toContain("Revise las filas");
    expect(es).toContain("tiene que revisar");
    expect(es).toContain("su revisión");
    expect(es).toContain("Abra las tarifas");

    const ru = JSON.stringify(snippet("ru"));
    expect(ru).toContain("вы");
    expect(ru).toContain("Откройте");
    expect(ru).not.toContain("ты ");
  });
});
