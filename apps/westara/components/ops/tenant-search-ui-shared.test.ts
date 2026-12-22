import { describe, expect, it } from "vitest";

import { ownerNotesOptInPresentation } from "./tenant-search-ui-shared";

describe("ownerNotesOptInPresentation", () => {
  it("uses Ops notes-stats labels", () => {
    expect(ownerNotesOptInPresentation("confirmed")).toEqual({
      label: "Confirmed",
      tone: "ok",
    });
    expect(ownerNotesOptInPresentation("pending")).toEqual({
      label: "Pending",
      tone: "warn",
    });
    expect(ownerNotesOptInPresentation("withdrawn")).toEqual({
      label: "Withdrawn",
      tone: "warn",
    });
    expect(ownerNotesOptInPresentation("dismissed")).toEqual({
      label: "Not now",
      tone: "neutral",
    });
    expect(ownerNotesOptInPresentation("neverAsked")).toEqual({
      label: "—",
      tone: "empty",
    });
  });
});
