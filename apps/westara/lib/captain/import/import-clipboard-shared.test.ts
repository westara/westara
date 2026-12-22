import { describe, expect, it, vi } from "vitest";

import { readImportClipboardText } from "@/lib/captain/import/import-clipboard-shared";

function item(types: Record<string, string>): ClipboardItem {
  return {
    types: Object.keys(types),
    getType: async (type: string) => new Blob([types[type] ?? ""]),
  } as unknown as ClipboardItem;
}

describe("readImportClipboardText", () => {
  it("uses text from clipboard.read when readText would be blank", async () => {
    const readText = vi.fn(async () => "");
    const text = await readImportClipboardText({
      read: async () => [item({ "text/plain": "Date,Type\n2026-01-01,Buy" })],
      readText,
    });
    expect(text).toEqual({
      ok: true,
      text: "Date,Type\n2026-01-01,Buy",
    });
    expect(readText).not.toHaveBeenCalled();
  });

  it("reads an HTML table when plain text is missing", async () => {
    const text = await readImportClipboardText({
      read: async () => [
        item({
          "text/html":
            "<table><tr><td>Datum</td><td>Betrag</td></tr><tr><td>01.02.2026</td><td>12,00</td></tr></table>",
        }),
      ],
      readText: async () => "",
    });
    expect(text).toEqual({
      ok: true,
      text: "Datum\tBetrag\n01.02.2026\t12,00",
    });
  });

  it("retries readText after permission is granted on a blank first read", async () => {
    const readText = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce("")
      .mockResolvedValueOnce("Date,Amount\n2026-01-01,1");
    const text = await readImportClipboardText({
      read: async () => [item({ "text/plain": "  " })],
      readText,
    });
    expect(text).toEqual({
      ok: true,
      text: "Date,Amount\n2026-01-01,1",
    });
    expect(readText).toHaveBeenCalledTimes(2);
  });

  it("does not call the clipboard empty when permission is denied", async () => {
    const readText = vi.fn(async () => "secret");
    const denied = new DOMException("denied", "NotAllowedError");
    const text = await readImportClipboardText({
      read: async () => {
        throw denied;
      },
      readText,
    });
    expect(text).toEqual({ ok: false, reason: "denied" });
    expect(readText).not.toHaveBeenCalled();
  });

  it("reports an actually empty clipboard", async () => {
    const text = await readImportClipboardText({
      read: async () => [],
      readText: async () => "  ",
    });
    expect(text).toEqual({ ok: false, reason: "empty" });
  });
});
