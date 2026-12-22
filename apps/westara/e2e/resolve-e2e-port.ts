import { execSync } from "node:child_process";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const DEFAULT_PORT = 3003;
const PORT_SCAN_END = 3010;
const PORT_CACHE_FILE = resolve(process.cwd(), ".playwright-e2e-port");

/** Clears the cached E2E port (call once at the start of `pnpm test:e2e`). */
export function clearE2ePortCache(): void {
  try {
    unlinkSync(PORT_CACHE_FILE);
  } catch {
    // ignore missing file
  }
}

function readCachedPort(): number | null {
  if (!existsSync(PORT_CACHE_FILE)) return null;
  const parsed = Number.parseInt(
    readFileSync(PORT_CACHE_FILE, "utf8").trim(),
    10,
  );
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function writeCachedPort(port: number): void {
  writeFileSync(PORT_CACHE_FILE, String(port), "utf8");
}

/** True when a process is listening on TCP port (macOS/Linux). */
export function isPortInUseSync(port: number): boolean {
  try {
    const out = execSync(`lsof -nP -iTCP:${port} -sTCP:LISTEN`, {
      stdio: ["ignore", "pipe", "ignore"],
      encoding: "utf8",
    });
    return out.trim().length > 0;
  } catch {
    return false;
  }
}

export function findAvailablePortSync(
  start: number,
  end = PORT_SCAN_END,
): number | null {
  for (let port = start; port <= end; port++) {
    if (!isPortInUseSync(port)) return port;
  }
  return null;
}

export type ResolveE2ePortOptions = {
  /** When true, never scan for an alternate port (CI). */
  strictDefault?: boolean;
};

export function resolveE2ePort(options: ResolveE2ePortOptions = {}): number {
  if (process.env.PLAYWRIGHT_PORT) {
    const parsed = Number.parseInt(process.env.PLAYWRIGHT_PORT, 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (process.env.PLAYWRIGHT_BASE_URL) {
    try {
      const { port } = new URL(process.env.PLAYWRIGHT_BASE_URL);
      if (port) {
        const parsed = Number.parseInt(port, 10);
        if (Number.isFinite(parsed) && parsed > 0) return parsed;
      }
    } catch {
      // ignore invalid PLAYWRIGHT_BASE_URL
    }
  }

  const cached = readCachedPort();
  if (cached != null) return cached;

  if (options.strictDefault || process.env.PLAYWRIGHT_SKIP_WEBSERVER) {
    writeCachedPort(DEFAULT_PORT);
    return DEFAULT_PORT;
  }

  let port = DEFAULT_PORT;
  if (isPortInUseSync(DEFAULT_PORT)) {
    const alternate = findAvailablePortSync(DEFAULT_PORT + 1);
    if (alternate == null) {
      throw new Error(
        `No free port found between :${DEFAULT_PORT} and :${PORT_SCAN_END}. Stop pnpm dev or set PLAYWRIGHT_PORT.`,
      );
    }
    console.warn(
      `[playwright] :${DEFAULT_PORT} is in use (e.g. pnpm dev) — E2E will use :${alternate}. Set PLAYWRIGHT_PORT to override.`,
    );
    port = alternate;
  }

  writeCachedPort(port);
  return port;
}
