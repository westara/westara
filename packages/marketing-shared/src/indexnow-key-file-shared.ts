import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { isIndexNowKey } from "./indexnow-shared";

/**
 * Read the committed marketing public key file.
 * The filename stem must equal the file contents. Two matching files are refused.
 */
export function readCommittedIndexNowKey(publicDir: string): string | null {
  let names: string[];
  try {
    names = readdirSync(publicDir);
  } catch {
    return null;
  }
  const found: string[] = [];
  for (const name of names) {
    if (!name.endsWith(".txt")) continue;
    const stem = name.slice(0, -4);
    if (!isIndexNowKey(stem)) continue;
    let text = "";
    try {
      text = readFileSync(path.join(publicDir, name), "utf8").trim();
    } catch {
      continue;
    }
    if (text === stem) found.push(stem);
  }
  return found.length === 1 ? (found[0] ?? null) : null;
}
