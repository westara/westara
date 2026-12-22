import { describe, expect, it } from "vitest";

import { positionMetadataDraftDirty } from "@/lib/captain/fleet/fleet-position-details-shared";

describe("positionMetadataDraftDirty", () => {
  const saved = { name: "Strategy Inc", notes: "" };

  it("is clean when the draft matches the book", () => {
    expect(positionMetadataDraftDirty(saved, saved)).toBe(false);
  });

  it("is dirty when the display name or the note changes", () => {
    expect(
      positionMetadataDraftDirty({ name: "Booking", notes: "" }, saved),
    ).toBe(true);
    expect(
      positionMetadataDraftDirty({ name: saved.name, notes: "Lot A" }, saved),
    ).toBe(true);
  });
});
