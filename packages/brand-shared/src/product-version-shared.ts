/**
 * Public product version. One string for the app, the site, health, and Sentry.
 * Grammar: MAJOR.MINOR.PATCH with optional -beta.N or -rc.N (N starts at 1).
 * Every merge to main is tagged vX.Y.Z by scripts/release-version.mjs
 * (patch 0-150, then the minor goes up). next.config.ts inlines that version as
 * NEXT_PUBLIC_WESTARA_PRODUCT_VERSION; the constant below is the fallback.
 * pnpm version:beta, version:rc, version:release, version:patch cut a fallback.
 * The build stamp (date · commit) stays a separate line.
 * Decision: docs/adr/0005-product-version.md
 */

export const WESTARA_PRODUCT_VERSION_FALLBACK = "1.1.0";

/** Direct env read so Next inlines it. Invalid or empty falls back. */
const BUILD_VERSION = process.env.NEXT_PUBLIC_WESTARA_PRODUCT_VERSION?.trim();

export const WESTARA_PRODUCT_VERSION =
  BUILD_VERSION && /^\d+\.\d+\.\d+(?:-(?:beta|rc)\.\d+)?$/.test(BUILD_VERSION)
    ? BUILD_VERSION
    : WESTARA_PRODUCT_VERSION_FALLBACK;

const VERSION_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(beta|rc)\.(0|[1-9]\d*))?$/;

export type WestaraReleaseChannel = "beta" | "rc" | "stable";

export type WestaraProductVersion = {
  raw: string;
  major: number;
  minor: number;
  patch: number;
  channel: WestaraReleaseChannel;
  /** Set for beta and rc. Null on a stable version. */
  pre: number | null;
};

export function parseWestaraProductVersion(
  value: string,
): WestaraProductVersion | null {
  const raw = value.trim();
  const match = VERSION_RE.exec(raw);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  const tag = match[4];
  if (tag !== "beta" && tag !== "rc") {
    return { raw, major, minor, patch, channel: "stable", pre: null };
  }
  const pre = Number(match[5]);
  if (!Number.isInteger(pre) || pre < 1) return null;
  return { raw, major, minor, patch, channel: tag, pre };
}

function assertProductVersion(value: string): WestaraProductVersion {
  const parsed = parseWestaraProductVersion(value);
  if (!parsed || parsed.raw !== value) {
    throw new Error(`Invalid Westara product version: ${value}`);
  }
  return parsed;
}

/** Parsed form of {@link WESTARA_PRODUCT_VERSION}. Invalid constants fail at load. */
export const WESTARA_PRODUCT_VERSION_INFO = assertProductVersion(
  WESTARA_PRODUCT_VERSION,
);

export function formatWestaraProductVersion(
  version: WestaraProductVersion,
): string {
  const core = `${version.major}.${version.minor}.${version.patch}`;
  if (version.channel === "stable" || version.pre == null) return core;
  return `${core}-${version.channel}.${version.pre}`;
}

/**
 * Header pill. Beta uses the localized word. RC is `RC N` in every locale.
 * A stable version has no pill.
 */
export function westaraReleasePillLabel(
  version: WestaraProductVersion,
  betaLabel: string,
): string | null {
  if (version.channel === "stable") return null;
  if (version.channel === "rc") return `RC ${version.pre}`;
  return betaLabel;
}

export type WestaraVersionStep = "beta" | "rc" | "release" | "patch";

export const WESTARA_VERSION_STEPS = [
  "beta",
  "rc",
  "release",
  "patch",
] as const satisfies readonly WestaraVersionStep[];

function withVersion(
  current: WestaraProductVersion,
  next: Pick<WestaraProductVersion, "minor" | "patch" | "channel" | "pre">,
): WestaraProductVersion {
  const draft: WestaraProductVersion = {
    raw: "",
    major: current.major,
    minor: next.minor,
    patch: next.patch,
    channel: next.channel,
    pre: next.pre,
  };
  return { ...draft, raw: formatWestaraProductVersion(draft) };
}

/**
 * Next public version for one deliberate cut.
 * Beta increments, or opens the next minor after a release.
 * RC freezes the current core. Release drops the suffix.
 * Patch is a fix on a plain version only.
 */
export function bumpWestaraProductVersion(
  current: WestaraProductVersion,
  step: WestaraVersionStep,
): WestaraProductVersion {
  if (step === "beta") {
    if (current.channel === "beta") {
      return withVersion(current, {
        minor: current.minor,
        patch: current.patch,
        channel: "beta",
        pre: (current.pre ?? 0) + 1,
      });
    }
    if (current.channel === "rc") {
      throw new Error(
        `${current.raw} is a release candidate. Use version:release to ship it, or version:rc for another candidate.`,
      );
    }
    return withVersion(current, {
      minor: current.minor + 1,
      patch: 0,
      channel: "beta",
      pre: 1,
    });
  }

  if (step === "rc") {
    if (current.channel === "beta") {
      return withVersion(current, {
        minor: current.minor,
        patch: current.patch,
        channel: "rc",
        pre: 1,
      });
    }
    if (current.channel === "rc") {
      return withVersion(current, {
        minor: current.minor,
        patch: current.patch,
        channel: "rc",
        pre: (current.pre ?? 0) + 1,
      });
    }
    throw new Error(
      `${current.raw} is already released. The next line starts with version:beta.`,
    );
  }

  if (step === "release") {
    if (current.channel === "stable") {
      throw new Error(
        `${current.raw} is already the release. A fix is version:patch.`,
      );
    }
    return withVersion(current, {
      minor: current.minor,
      patch: current.patch,
      channel: "stable",
      pre: null,
    });
  }

  if (current.channel !== "stable") {
    throw new Error(
      `${current.raw} is still a ${current.channel}. Use version:release before a patch.`,
    );
  }
  return withVersion(current, {
    minor: current.minor,
    patch: current.patch + 1,
    channel: "stable",
    pre: null,
  });
}

/** SemVer precedence. A pre-release sorts before the same core. beta before rc. */
export function compareWestaraProductVersion(
  a: WestaraProductVersion,
  b: WestaraProductVersion,
): number {
  const core = a.major - b.major || a.minor - b.minor || a.patch - b.patch;
  if (core !== 0) return core < 0 ? -1 : 1;
  if (a.channel === "stable" && b.channel === "stable") return 0;
  if (a.channel === "stable") return 1;
  if (b.channel === "stable") return -1;
  if (a.channel !== b.channel) return a.channel === "beta" ? -1 : 1;
  return (a.pre ?? 0) - (b.pre ?? 0);
}
