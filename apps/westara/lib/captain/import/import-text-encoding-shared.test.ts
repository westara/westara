import { describe, expect, it } from "vitest";

import {
  decodeImportedText,
  repairReplacementChars,
} from "@/lib/captain/import/import-text-encoding-shared";

function concatBytes(...parts: Array<Uint8Array | string>): Uint8Array {
  const chunks = parts.map((part) =>
    typeof part === "string" ? new TextEncoder().encode(part) : part,
  );
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

describe("decodeImportedText", () => {
  it("keeps UTF-8 CAMT with München", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?><Nm>Musterbank München eG</Nm>`;
    expect(decodeImportedText(new TextEncoder().encode(xml))).toContain(
      "München",
    );
  });

  it("decodes ISO-8859-1 CAMT so latin-1 ü is not �", () => {
    const bytes = concatBytes(
      `<?xml version="1.0" encoding="ISO-8859-1"?><Nm>Musterbank M`,
      new Uint8Array([0xfc]),
      `nchen eG</Nm>`,
    );
    const text = decodeImportedText(bytes);
    expect(text).toContain("München");
    expect(text).not.toContain("\uFFFD");
  });

  it("falls back to Windows-1252 when UTF-8 is invalid", () => {
    const bytes = concatBytes("M", new Uint8Array([0xfc]), "ller GmbH");
    expect(decodeImportedText(bytes)).toBe("Müller GmbH");
  });

  it("decodes ISO-8859-2 CAMT Polish a-ogonek", () => {
    const bytes = concatBytes(
      `<?xml version="1.0" encoding="ISO-8859-2"?><Nm>Bank `,
      new Uint8Array([0xb1]),
      `</Nm>`,
    );
    expect(decodeImportedText(bytes)).toContain("ą");
  });

  it("decodes Windows-1252 French e-acute", () => {
    const bytes = concatBytes("Caf", new Uint8Array([0xe9]));
    expect(decodeImportedText(bytes)).toBe("Café");
  });
});

describe("repairReplacementChars", () => {
  it("restores München from a stored replacement char", () => {
    expect(repairReplacementChars("Musterbank M\uFFFDnchen eG")).toBe(
      "Musterbank München eG",
    );
  });

  it("prefers an intact household sibling over the dictionary", () => {
    expect(
      repairReplacementChars("Musterbank M\uFFFDnchen eG", [
        "Musterbank München eG",
      ]),
    ).toBe("Musterbank München eG");
  });

  it("leaves intact names alone", () => {
    expect(repairReplacementChars("Musterbank München eG")).toBe(
      "Musterbank München eG",
    );
  });
});
