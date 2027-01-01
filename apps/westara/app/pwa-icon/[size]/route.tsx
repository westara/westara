import { readFile } from "node:fs/promises";
import path from "node:path";

const ALLOWED = new Set(["192", "512"]);

/**
 * PWA manifest icons — dark cacao Westara crane/W tiles from `public/brand`.
 * 512 is also referenced as maskable (mark already has safe padding).
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ size: string }> },
) {
  const { size: sizeParam } = await context.params;
  if (!ALLOWED.has(sizeParam)) {
    return new Response("Not found", { status: 404 });
  }

  const fileName = sizeParam === "512" ? "pwa-512.png" : `pwa-${sizeParam}.png`;
  const file = path.join(process.cwd(), "public/brand", fileName);
  const data = await readFile(file);

  return new Response(data, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    },
  });
}
