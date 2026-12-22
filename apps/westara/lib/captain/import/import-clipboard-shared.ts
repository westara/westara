/**
 * Read a pasted table from the clipboard.
 * Chrome's readText() resolves to "" when clipboard-read is still "prompt",
 * so a copied CSV looks empty. read() asks for permission and sees the text.
 */

export type ImportClipboardRead =
  | { ok: true; text: string }
  | { ok: false; reason: "empty" | "denied" };

type ClipboardReader = {
  read?: () => Promise<ClipboardItems>;
  readText: () => Promise<string>;
};

export async function readImportClipboardText(
  clipboard: ClipboardReader,
): Promise<ImportClipboardRead> {
  let permissionGranted = false;

  if (typeof clipboard.read === "function") {
    try {
      const text = await textFromClipboardItems(await clipboard.read());
      permissionGranted = true;
      if (text.trim()) return { ok: true, text };
    } catch (err) {
      if (isClipboardDenied(err)) return { ok: false, reason: "denied" };
    }
  }

  try {
    const text = await clipboard.readText();
    if (text.trim()) return { ok: true, text };
    // A permission prompt can resolve the first read as blank. Once granted,
    // a second read sees the text without another click.
    if (permissionGranted) {
      const again = await clipboard.readText();
      if (again.trim()) return { ok: true, text: again };
    }
  } catch (err) {
    if (isClipboardDenied(err)) return { ok: false, reason: "denied" };
    return { ok: false, reason: "denied" };
  }

  return { ok: false, reason: "empty" };
}

async function textFromClipboardItems(items: ClipboardItems): Promise<string> {
  const chunks: string[] = [];
  for (const item of items) {
    const plain = await itemText(item, "text/plain");
    if (plain.trim()) {
      chunks.push(plain);
      continue;
    }
    const csv = await itemText(item, "text/csv");
    if (csv.trim()) {
      chunks.push(csv);
      continue;
    }
    const html = await itemText(item, "text/html");
    const fromHtml = plainTextFromHtml(html);
    if (fromHtml.trim()) chunks.push(fromHtml);
  }
  return chunks.join("\n");
}

async function itemText(item: ClipboardItem, type: string): Promise<string> {
  if (!item.types.includes(type)) return "";
  return (await item.getType(type)).text();
}

function plainTextFromHtml(html: string): string {
  return html
    .replace(/<tr\b[^>]*>/gi, "\n")
    .replace(/<\/t[dh]>/gi, "\t")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .split("\n")
    .map((line) => line.replace(/\t+$/u, "").trim())
    .filter((line) => line.length > 0)
    .join("\n");
}

function isClipboardDenied(err: unknown): boolean {
  if (!err || typeof err !== "object" || !("name" in err)) return false;
  const name = String(err.name);
  return name === "NotAllowedError" || name === "SecurityError";
}
