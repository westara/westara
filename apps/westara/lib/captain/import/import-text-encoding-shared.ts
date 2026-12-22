/**
 * Decode bank files (CAMT XML, CSV) that EU banks often ship as a legacy
 * 8-bit encoding while the browser defaults to UTF-8.
 * UTF-8 `fatal: false` turns a latin-1 ü (0xFC) into U+FFFD (�).
 */

import { nfcDisplayText } from "@/lib/captain/core/european-letters-shared";

export { repairReplacementChars } from "@/lib/captain/core/european-letters-shared";

const XML_ENCODING_RE = /encoding\s*=\s*["']\s*([A-Za-z0-9._-]+)\s*["']/i;

/** WhatWG labels TextDecoder accepts in browsers and Node ICU. */
const ENCODING_ALIASES: Record<string, string> = {
  "utf-8": "utf-8",
  utf8: "utf-8",
  "utf-16": "utf-16le",
  "utf-16le": "utf-16le",
  "utf-16be": "utf-16be",
  "us-ascii": "utf-8",
  ascii: "utf-8",
  "iso-8859-1": "windows-1252",
  "iso8859-1": "windows-1252",
  latin1: "windows-1252",
  "latin-1": "windows-1252",
  "iso-8859-2": "iso-8859-2",
  "iso8859-2": "iso-8859-2",
  "iso-8859-3": "iso-8859-3",
  "iso-8859-4": "iso-8859-4",
  "iso-8859-5": "iso-8859-5",
  "iso-8859-7": "iso-8859-7",
  "iso-8859-9": "iso-8859-9",
  "iso-8859-10": "iso-8859-10",
  "iso-8859-13": "iso-8859-13",
  "iso-8859-14": "iso-8859-14",
  "iso-8859-15": "iso-8859-15",
  "iso-8859-16": "iso-8859-16",
  "windows-1250": "windows-1250",
  cp1250: "windows-1250",
  "windows-1251": "windows-1251",
  cp1251: "windows-1251",
  "windows-1252": "windows-1252",
  cp1252: "windows-1252",
  "windows-1253": "windows-1253",
  cp1253: "windows-1253",
  "windows-1254": "windows-1254",
  cp1254: "windows-1254",
  "windows-1257": "windows-1257",
  cp1257: "windows-1257",
  "koi8-r": "koi8-r",
  "koi8-u": "koi8-u",
};

/** Undeclared 8-bit files — score these and pick the most letter-like. */
const EIGHT_BIT_FALLBACKS = [
  "windows-1252",
  "windows-1250",
  "iso-8859-2",
  "windows-1257",
  "windows-1254",
  "windows-1251",
  "windows-1253",
  "iso-8859-7",
  "iso-8859-15",
] as const;

function sniffXmlEncoding(bytes: Uint8Array): string | null {
  const headLen = Math.min(bytes.length, 240);
  let head = "";
  for (let i = 0; i < headLen; i += 1) {
    const b = bytes[i] ?? 0;
    if (b === 0) continue;
    head += String.fromCharCode(b);
  }
  const match = XML_ENCODING_RE.exec(head);
  return match?.[1] ? canonicalEncodingLabel(match[1]) : null;
}

function canonicalEncodingLabel(raw: string): string {
  const n = raw.trim().toLowerCase().replaceAll("_", "-");
  return ENCODING_ALIASES[n] ?? "windows-1252";
}

function decodeWithLabel(label: string, bytes: Uint8Array): string {
  try {
    return nfcDisplayText(new TextDecoder(label).decode(bytes));
  } catch {
    return nfcDisplayText(new TextDecoder("windows-1252").decode(bytes));
  }
}

function scoreEuropeanDecode(text: string): number {
  let score = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code === 0xfffd) {
      score -= 80;
      continue;
    }
    if (code < 0x20 && code !== 9 && code !== 10 && code !== 13) {
      score -= 25;
      continue;
    }
    if (code >= 0x80 && code < 0xa0) {
      score -= 15;
      continue;
    }
    if (/\p{L}/u.test(ch)) score += 1;
  }
  return score;
}

function decodeBestEightBit(bytes: Uint8Array): string {
  let best = decodeWithLabel("windows-1252", bytes);
  let bestScore = scoreEuropeanDecode(best);
  for (const label of EIGHT_BIT_FALLBACKS) {
    if (label === "windows-1252") continue;
    const text = decodeWithLabel(label, bytes);
    const score = scoreEuropeanDecode(text);
    if (score > bestScore) {
      best = text;
      bestScore = score;
    }
  }
  return best;
}

/** Decode CAMT/CSV bytes — honour XML encoding, else UTF-8 then best 8-bit. */
export function decodeImportedText(bytes: Uint8Array): string {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
  ) {
    return nfcDisplayText(new TextDecoder("utf-8").decode(bytes.subarray(3)));
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return nfcDisplayText(new TextDecoder("utf-16le").decode(bytes));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return nfcDisplayText(new TextDecoder("utf-16be").decode(bytes));
  }

  const xmlEnc = sniffXmlEncoding(bytes);
  if (xmlEnc && xmlEnc !== "utf-8") {
    return decodeWithLabel(xmlEnc, bytes);
  }
  try {
    return nfcDisplayText(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
  } catch {
    return decodeBestEightBit(bytes);
  }
}

export function decodeImportedFileBuffer(buffer: ArrayBuffer): string {
  return decodeImportedText(new Uint8Array(buffer));
}
