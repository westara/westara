import { describe, expect, it, vi } from "vitest";

import {
  CAPTAIN_BANK_IMPORT_SAVED_EVENT,
  CAPTAIN_OPEN_BANK_IMPORT_EVENT,
  CAPTAIN_OPEN_QUICK_IMPORT_EVENT,
  filesFromBankImportEvent,
  notifyBankImportSaved,
  openBankStatementImport,
  QUICK_IMPORT_HELP_HREF,
  quickImportSurfaceFromEvent,
  snapshotImportFiles,
} from "@/lib/captain/import/quick-import-shared";

describe("QUICK_IMPORT_HELP_HREF", () => {
  it("opens the broker-import help article", () => {
    expect(QUICK_IMPORT_HELP_HREF).toBe("/help?item=data-broker-import");
  });
});

describe("quickImportSurfaceFromEvent", () => {
  it("keeps the file picker unless the event asks for the sheet", () => {
    expect(quickImportSurfaceFromEvent(new Event("click"))).toBe("picker");
    expect(
      quickImportSurfaceFromEvent(
        new CustomEvent(CAPTAIN_OPEN_QUICK_IMPORT_EVENT),
      ),
    ).toBe("picker");
    expect(
      quickImportSurfaceFromEvent(
        new CustomEvent(CAPTAIN_OPEN_QUICK_IMPORT_EVENT, {
          detail: { surface: "sheet" },
        }),
      ),
    ).toBe("sheet");
    expect(
      quickImportSurfaceFromEvent(
        new CustomEvent(CAPTAIN_OPEN_QUICK_IMPORT_EVENT, {
          detail: { surface: "other" },
        }),
      ),
    ).toBe("picker");
  });
});

/** A list whose entries disappear when the input is reset. */
function liveFileList(file: File): { list: FileList; clear: () => void } {
  const bucket: File[] = [file];
  const list = {
    get length() {
      return bucket.length;
    },
    item(index: number) {
      return bucket[index] ?? null;
    },
    *[Symbol.iterator](): Generator<File> {
      yield* bucket;
    },
  };
  return {
    list: list as unknown as FileList,
    clear() {
      bucket.length = 0;
    },
  };
}

describe("snapshotImportFiles", () => {
  it("keeps the chosen file after the live list is cleared", () => {
    const file = new File(["buchung"], "kontoauszug.csv", {
      type: "text/csv",
    });
    const live = liveFileList(file);
    const snapshot = snapshotImportFiles(live.list);
    live.clear();
    expect(snapshot).toEqual([file]);
    expect(snapshotImportFiles(live.list)).toEqual([]);
  });
});

describe("openBankStatementImport", () => {
  it("hands the sheet a copy that survives a cleared file input", () => {
    const file = new File(["<xml/>"], "statement.xml", {
      type: "application/xml",
    });
    const live = liveFileList(file);
    const dispatchEvent = vi.fn();
    vi.stubGlobal("window", { dispatchEvent });
    const chosen = snapshotImportFiles(live.list);
    live.clear();
    openBankStatementImport(chosen);
    const event = dispatchEvent.mock.calls[0]?.[0] as CustomEvent;
    expect(event.type).toBe(CAPTAIN_OPEN_BANK_IMPORT_EVENT);
    expect(filesFromBankImportEvent(event)).toEqual([file]);
    vi.unstubAllGlobals();
  });
});

describe("notifyBankImportSaved", () => {
  it("tells the open Actuals page to reload bookings", () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal("window", { dispatchEvent });
    notifyBankImportSaved();
    expect(dispatchEvent).toHaveBeenCalledOnce();
    const event = dispatchEvent.mock.calls[0]?.[0] as CustomEvent;
    expect(event.type).toBe(CAPTAIN_BANK_IMPORT_SAVED_EVENT);
    vi.unstubAllGlobals();
  });
});
