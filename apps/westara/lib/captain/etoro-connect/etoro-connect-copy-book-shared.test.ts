import { describe, expect, it } from "vitest";
import {
  ETORO_COPY_BOOK_NAME,
  isEtoroCopyBookName,
  pickLeftoverEtoroCopyBook,
  uniqueCopyBookName,
} from "@/lib/captain/etoro-connect/etoro-connect-copy-book-shared";

describe("uniqueCopyBookName", () => {
  it("uses the canonical name then suffixes", () => {
    expect(uniqueCopyBookName([])).toBe(ETORO_COPY_BOOK_NAME);
    expect(uniqueCopyBookName([ETORO_COPY_BOOK_NAME])).toBe(
      `${ETORO_COPY_BOOK_NAME} · 2`,
    );
    expect(
      uniqueCopyBookName([ETORO_COPY_BOOK_NAME, `${ETORO_COPY_BOOK_NAME} · 2`]),
    ).toBe(`${ETORO_COPY_BOOK_NAME} · 3`);
  });
});

describe("pickLeftoverEtoroCopyBook", () => {
  const copyBook = {
    id: "copy-1",
    name: ETORO_COPY_BOOK_NAME,
    institutionName: "eToro",
  };

  it("reuses an unmapped leftover CopyTrader book", () => {
    expect(
      pickLeftoverEtoroCopyBook({
        depotAccountId: "depot-1",
        takenIds: new Set(),
        shells: [copyBook],
      })?.id,
    ).toBe("copy-1");
  });

  it("does not attach a live sibling map or the parent depot", () => {
    expect(
      pickLeftoverEtoroCopyBook({
        depotAccountId: "depot-1",
        takenIds: new Set(["copy-1"]),
        shells: [copyBook],
      }),
    ).toBeNull();
    expect(
      pickLeftoverEtoroCopyBook({
        depotAccountId: "copy-1",
        takenIds: new Set(),
        shells: [copyBook],
      }),
    ).toBeNull();
  });

  it("does not treat a main depot named CopyTrader as leftover", () => {
    expect(
      pickLeftoverEtoroCopyBook({
        depotAccountId: "depot-1",
        takenIds: new Set(),
        shells: [
          {
            id: "depot-1",
            name: ETORO_COPY_BOOK_NAME,
            institutionName: "eToro",
          },
        ],
      }),
    ).toBeNull();
  });

  it("matches the legacy eToro · Copy leftover name", () => {
    expect(isEtoroCopyBookName("eToro · Copy")).toBe(true);
    expect(
      pickLeftoverEtoroCopyBook({
        depotAccountId: "depot-1",
        takenIds: new Set(),
        shells: [
          {
            id: "legacy",
            name: "eToro · Copy",
            institutionName: "eToro",
          },
        ],
      })?.id,
    ).toBe("legacy");
  });
});
