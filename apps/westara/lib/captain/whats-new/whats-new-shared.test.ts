import {
  CHANGELOG_LOCALES,
  getChangelogEntries,
} from "@captain/marketing-shared/changelog-shared";
import { describe, expect, it } from "vitest";
import {
  selectCurrentWhatsNewRelease,
  selectWhatsNewRelease,
  validateWhatsNewDismiss,
  validateWhatsNewVote,
} from "@/lib/captain/whats-new/whats-new-shared";
import { WHATS_NEW_COMMENT_MAX } from "@/lib/captain/whats-new/whats-new-sheet-shared";

const BEFORE = new Date("2020-01-01T00:00:00.000Z");

function bullet(text: string) {
  return { en: text, de: `${text} de` };
}

function entry(input: {
  id: string;
  date: string;
  status?: string;
  headline?: string;
  bullets?: string[];
}) {
  const headline = input.headline ?? input.id;
  return {
    id: input.id,
    date: input.date,
    status: input.status,
    headline: { en: headline, de: `${headline} de` },
    summary: { en: `${headline} summary`, de: `${headline} summary de` },
    bullets: {
      neu: (input.bullets ?? ["First change"]).map((text) => bullet(text)),
    },
    sources: ["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"],
  };
}

const source = {
  entries: [
    entry({
      id: "2026-11-01-secret-coming",
      date: "2026-11-01",
      status: "COMING",
      headline: "Coming soon feature",
      bullets: ["Hidden coming bullet"],
    }),
    entry({
      id: "2026-10-23-live",
      date: "2026-10-23",
      status: "live",
      headline: "Live headline",
      bullets: ["Live bullet", "Second bullet"],
    }),
    entry({
      id: "2026-10-01-older",
      date: "2026-10-01",
      headline: "Older headline",
    }),
  ],
};

describe("selectWhatsNewRelease", () => {
  it("shows the newest LIVE release and drops COMING", () => {
    const selected = selectWhatsNewRelease({
      source,
      locale: "en",
      userCreatedAt: BEFORE,
      dismissedReleaseIds: [],
    });
    expect(selected?.releaseId).toBe("2026-10-23-live");
    expect(selected?.headline).toBe("Live headline");
    expect(selected?.updates.map((update) => update.id)).toEqual([
      "neu:0",
      "neu:1",
    ]);
    expect(selected?.updates.map((update) => update.text)).toEqual([
      "Live bullet",
      "Second bullet",
    ]);
    expect(JSON.stringify(selected)).not.toContain("Coming soon");
    expect(JSON.stringify(selected)).not.toContain("aaaaaaaa");
  });

  it("uses the same localized sentences as the public mapper", () => {
    const selected = selectWhatsNewRelease({
      source,
      locale: "de",
      userCreatedAt: BEFORE,
      dismissedReleaseIds: [],
    });
    expect(selected?.headline).toBe("Live headline de");
    expect(selected?.summary).toBe("Live headline summary de");
    expect(selected?.updates[0]?.text).toBe("Live bullet de");
    expect(selected?.updates[0]?.groupLabel).toBe("Neu");
  });

  it("does not walk back after the newest LIVE release is dismissed", () => {
    expect(
      selectWhatsNewRelease({
        source,
        locale: "en",
        userCreatedAt: BEFORE,
        dismissedReleaseIds: ["2026-10-23-live"],
      }),
    ).toBeNull();
  });

  it("hides the release from accounts created on or after that UTC day", () => {
    expect(
      selectWhatsNewRelease({
        source,
        locale: "en",
        userCreatedAt: new Date("2026-10-23T00:00:00.000Z"),
        dismissedReleaseIds: [],
      }),
    ).toBeNull();
    expect(
      selectWhatsNewRelease({
        source,
        locale: "en",
        userCreatedAt: new Date("2026-10-22T23:59:59.999Z"),
        dismissedReleaseIds: [],
      })?.releaseId,
    ).toBe("2026-10-23-live");
  });

  it("renders nothing when every entry is COMING or another status", () => {
    expect(
      selectWhatsNewRelease({
        source: {
          entries: [
            entry({
              id: "2026-11-01-secret-coming",
              date: "2026-11-01",
              status: "coming",
            }),
            entry({
              id: "2026-10-02-planned",
              date: "2026-10-02",
              status: "planned",
            }),
          ],
        },
        locale: "en",
        userCreatedAt: BEFORE,
        dismissedReleaseIds: [],
      }),
    ).toBeNull();
  });

  it("matches the public changelog entry in every locale", () => {
    for (const locale of CHANGELOG_LOCALES) {
      const selected = selectCurrentWhatsNewRelease(locale, BEFORE, []);
      const published = getChangelogEntries(locale)[0];
      expect(selected?.releaseId, locale).toBe(published?.id);
      expect(selected?.headline, locale).toBe(published?.headline);
      expect(selected?.summary, locale).toBe(published?.summary);
      expect(selected?.dateLabel, locale).toBe(published?.dateLabel);
      expect(selected?.footnote, locale).toBe(published?.footnote);
      expect(
        selected?.updates.map((update) => update.text),
        locale,
      ).toEqual(
        published?.groups.flatMap((group) =>
          group.items.map((item) => item.text),
        ),
      );
      expect(
        selected?.updates.map((update) => update.groupLabel),
        locale,
      ).toEqual(
        published?.groups.flatMap((group) =>
          group.items.map(() => group.label),
        ),
      );
    }
  });
});

describe("validateWhatsNewVote", () => {
  const live = {
    releaseId: "2026-10-23-live",
    updateId: "neu:0",
    value: "up" as const,
    comment: "  Helps me  ",
  };

  it("trims the comment and keeps one payload for a later upsert", () => {
    const first = validateWhatsNewVote(source, live);
    const second = validateWhatsNewVote(source, {
      ...live,
      value: "down",
      comment: "   ",
    });
    expect(first).toEqual({
      ok: true,
      vote: {
        releaseId: "2026-10-23-live",
        updateId: "neu:0",
        value: "up",
        comment: "Helps me",
      },
    });
    expect(second).toEqual({
      ok: true,
      vote: {
        releaseId: "2026-10-23-live",
        updateId: "neu:0",
        value: "down",
        comment: null,
      },
    });
  });

  it("rejects a long comment, a COMING release, and an unknown bullet", () => {
    expect(
      validateWhatsNewVote(source, {
        ...live,
        comment: "x".repeat(WHATS_NEW_COMMENT_MAX + 1),
      }).ok,
    ).toBe(false);
    expect(
      validateWhatsNewVote(source, {
        ...live,
        comment: "x".repeat(WHATS_NEW_COMMENT_MAX),
      }).ok,
    ).toBe(true);
    expect(
      validateWhatsNewVote(source, {
        ...live,
        releaseId: "2026-11-01-secret-coming",
      }).ok,
    ).toBe(false);
    expect(
      validateWhatsNewVote(source, { ...live, updateId: "neu:9" }).ok,
    ).toBe(false);
    expect(validateWhatsNewVote(source, { ...live, value: "yes" }).ok).toBe(
      false,
    );
  });

  it("accepts a dismiss only for a LIVE release id", () => {
    expect(
      validateWhatsNewDismiss(source, { releaseId: "2026-10-23-live" }),
    ).toEqual({
      ok: true,
      releaseId: "2026-10-23-live",
    });
    expect(
      validateWhatsNewDismiss(source, {
        releaseId: "2026-11-01-secret-coming",
      }).ok,
    ).toBe(false);
    expect(validateWhatsNewDismiss(source, { releaseId: "nope" }).ok).toBe(
      false,
    );
  });
});
