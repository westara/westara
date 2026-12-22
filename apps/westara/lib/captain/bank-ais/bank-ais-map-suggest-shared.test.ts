import { describe, expect, it } from "vitest";

import {
  aisMapDraftNeedsGuess,
  applyAisMapGrokSuggestions,
  buildAisMapSuggestCandidates,
  buildAisMapSuggestRemotes,
} from "@/lib/captain/bank-ais/bank-ais-map-suggest-shared";

describe("aisMapDraftNeedsGuess", () => {
  it("skips settled links and skip rows", () => {
    expect(aisMapDraftNeedsGuess({ action: "link", accountId: "acct-1" })).toBe(
      false,
    );
    expect(aisMapDraftNeedsGuess({ action: "skip", accountId: null })).toBe(
      false,
    );
    expect(aisMapDraftNeedsGuess({ action: "create", accountId: null })).toBe(
      true,
    );
    expect(aisMapDraftNeedsGuess({ action: "link", accountId: null })).toBe(
      true,
    );
  });
});

describe("buildAisMapSuggestRemotes", () => {
  it("sends only leftover remotes", () => {
    expect(
      buildAisMapSuggestRemotes(
        [
          { id: "a", remoteDisplayName: "Giro", remoteKind: "cash" },
          {
            id: "b",
            remoteDisplayName: "Termineinlage",
            remoteKind: "savings",
          },
          {
            id: "c",
            remoteDisplayName: "Sonstiges",
            remoteKind: "unknown",
          },
        ],
        {
          a: { action: "link", accountId: "cash-1" },
          b: { action: "create", accountId: null },
          c: { action: "create", accountId: null },
        },
      ),
    ).toEqual([
      {
        id: "b",
        product: "Termineinlage",
        kind: "savings",
        last4: null,
        holder: null,
      },
    ]);
  });
});

describe("buildAisMapSuggestCandidates", () => {
  it("drops already-linked rows", () => {
    expect(
      buildAisMapSuggestCandidates(
        [
          { id: "cash-1", name: "Giro", ibanLast4: "0042" },
          { id: "term-1", name: "Termineinlage", ibanLast4: "0042" },
        ],
        new Set(["cash-1"]),
      ).map((row) => row.id),
    ).toEqual(["term-1"]);
  });
});

describe("applyAisMapGrokSuggestions", () => {
  it("applies only high-confidence unused hostable links", () => {
    const { draft, appliedIds } = applyAisMapGrokSuggestions(
      {
        save: { action: "create", accountId: null },
        giro: { action: "link", accountId: "cash-1" },
      },
      [
        {
          connectionId: "save",
          action: "link",
          accountId: "term-1",
          confidence: "high",
        },
        {
          connectionId: "giro",
          action: "link",
          accountId: "term-2",
          confidence: "high",
        },
      ],
      [
        { id: "cash-1", accountType: "bank_cash" },
        { id: "term-1", accountType: "bank_cash" },
      ],
      [
        { id: "save", remoteKind: "savings" },
        { id: "giro", remoteKind: "cash" },
      ],
    );
    expect(appliedIds).toEqual(["save"]);
    expect(draft.save).toEqual({ action: "link", accountId: "term-1" });
    expect(draft.giro).toEqual({ action: "link", accountId: "cash-1" });
  });

  it("does not link a named other Inhaber onto unlabeled cash", () => {
    const { draft, appliedIds } = applyAisMapGrokSuggestions(
      { save: { action: "create", accountId: null } },
      [
        {
          connectionId: "save",
          action: "link",
          accountId: "mine",
          confidence: "high",
        },
      ],
      [{ id: "mine", accountType: "bank_cash", ownerLabel: null }],
      [
        {
          id: "save",
          remoteKind: "savings",
          remoteHolderName: "Nina Beispiel",
        },
      ],
    );
    expect(appliedIds).toEqual([]);
    expect(draft.save).toEqual({ action: "create", accountId: null });
  });

  it("leaves remotes the captain already edited", () => {
    const { draft, appliedIds } = applyAisMapGrokSuggestions(
      { save: { action: "create", accountId: null } },
      [
        {
          connectionId: "save",
          action: "link",
          accountId: "term-1",
          confidence: "high",
        },
      ],
      [{ id: "term-1", accountType: "bank_cash" }],
      [{ id: "save", remoteKind: "savings" }],
      undefined,
      new Set(["save"]),
    );
    expect(appliedIds).toEqual([]);
    expect(draft.save).toEqual({ action: "create", accountId: null });
  });
});
