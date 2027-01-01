import { describe, expect, it } from "vitest";

import {
  nextReleaseVersion,
  planReleaseTags,
  resolveReleaseVersion,
} from "../../../scripts/release-version.mjs";

/**
 * Fake first-parent history c0..c{n-1}; `tags` maps tag -> commit index.
 * HEAD is the last commit. `shallow` flips to false once unshallow is fetched.
 */
function repo(opts: {
  n: number;
  tags?: Record<string, number>;
  shallow?: boolean;
  fetchedTags?: Record<string, number>;
  unshallowedTags?: Record<string, number>;
}) {
  const state = {
    tags: { ...(opts.tags ?? {}) },
    shallow: opts.shallow ?? false,
    fetches: [] as string[][],
  };
  const idx = (ref: string) =>
    ref === "HEAD" ? opts.n - 1 : Number(ref.slice(1));
  const run = (...args: string[]): string[] => {
    const [cmd, flag, ref] = args;
    if (cmd === "rev-parse") return [String(state.shallow)];
    if (cmd === "tag" && flag === "--points-at") {
      return Object.entries(state.tags)
        .filter(([, i]) => i === idx(ref))
        .map(([t]) => t);
    }
    if (cmd === "tag" && flag === "--merged") {
      return Object.entries(state.tags)
        .filter(([, i]) => i <= idx(ref))
        .map(([t]) => t);
    }
    if (cmd === "rev-list") {
      const [from, to] = args[3].split("..");
      const out: string[] = [];
      for (let i = state.tags[from] + 1; i <= idx(to); i++) out.push(`c${i}`);
      return out;
    }
    throw new Error(`unexpected git ${args.join(" ")}`);
  };
  const fetchGit = (args: string[]) => {
    state.fetches.push(args);
    if (args.includes("--unshallow")) {
      Object.assign(state.tags, opts.unshallowedTags ?? opts.fetchedTags);
      if (opts.unshallowedTags) state.shallow = false;
    } else {
      Object.assign(state.tags, opts.fetchedTags);
    }
  };
  return { run, fetchGit, state };
}

describe("nextReleaseVersion", () => {
  it("seeds 1.1.0 -> 1.1.1 with no tags", () => {
    expect(nextReleaseVersion([])).toBe("1.1.1");
  });

  it("ignores v1.0.0 as a base", () => {
    expect(nextReleaseVersion(["v1.0.0"])).toBe("1.1.1");
  });

  it("steps consecutively and picks the highest tag", () => {
    expect(nextReleaseVersion(["v1.1.0"])).toBe("1.1.1");
    expect(nextReleaseVersion(["v1.1.0", "v1.1.2", "v1.1.10"])).toBe("1.1.11");
    expect(nextReleaseVersion(["v1.1.149"])).toBe("1.1.150");
  });

  it("rolls the minor over after patch 150", () => {
    expect(nextReleaseVersion(["v1.2.149"])).toBe("1.2.150");
    expect(nextReleaseVersion(["v1.2.150"])).toBe("1.3.0");
    expect(nextReleaseVersion(["v1.1.150"])).toBe("1.2.0");
    expect(nextReleaseVersion(["v1.2.150", "v1.2.3"])).toBe("1.3.0");
  });

  it("keeps counting past the old limit of 50", () => {
    expect(nextReleaseVersion(["v1.2.50"])).toBe("1.2.51");
    expect(nextReleaseVersion(["v1.2.9"])).toBe("1.2.10");
  });

  it("ignores pre-release and odd tags", () => {
    const odd = [
      "BETA-3",
      "v1.1.0-beta.1",
      "v2",
      "v1.1.9x",
      "1.1.9",
      "v9.9.9-rc.1",
    ];
    expect(nextReleaseVersion([...odd, "v1.1.3"])).toBe("1.1.4");
  });
});

describe("resolveReleaseVersion", () => {
  it("prefers a valid WESTARA_VERSION override", () => {
    expect(
      resolveReleaseVersion(
        { WESTARA_VERSION: "v1.4.2" },
        repo({ n: 1 }).run,
        undefined,
        undefined,
        () => null,
      ),
    ).toBe("1.4.2");
    expect(
      resolveReleaseVersion(
        { WESTARA_VERSION: "junk" },
        repo({ n: 2, tags: { "v1.1.7": 1 } }).run,
        () => {},
        undefined,
        () => null,
      ),
    ).toBe("1.1.7");
  });

  it("uses the tag on HEAD", () => {
    const r = repo({ n: 5, tags: { "v1.1.7": 4 } });
    expect(
      resolveReleaseVersion({}, r.run, r.fetchGit, undefined, () => null),
    ).toBe("1.1.7");
  });

  it("counts first-parent commits since the latest tag, with rollover", () => {
    const one = repo({ n: 4, tags: { "v1.1.3": 2 } });
    expect(
      resolveReleaseVersion({}, one.run, one.fetchGit, undefined, () => null),
    ).toBe("1.1.4");
    const three = repo({ n: 6, tags: { "v1.1.3": 2 } });
    expect(
      resolveReleaseVersion(
        {},
        three.run,
        three.fetchGit,
        undefined,
        () => null,
      ),
    ).toBe("1.1.6");
    const roll = repo({ n: 5, tags: { "v1.1.149": 1 } });
    expect(
      resolveReleaseVersion({}, roll.run, roll.fetchGit, undefined, () => null),
    ).toBe("1.2.1");
  });

  it("restarts the count from a tagged commit in the middle", () => {
    const r = repo({ n: 6, tags: { "v1.1.0": 0, "v1.1.9": 3 } });
    expect(
      resolveReleaseVersion({}, r.run, r.fetchGit, undefined, () => null),
    ).toBe("1.1.11");
  });

  it("returns the seed in a full clone before the first tag", () => {
    const r = repo({ n: 5, tags: { "v1.0.0": 1 } });
    expect(
      resolveReleaseVersion({}, r.run, r.fetchGit, undefined, () => null),
    ).toBe("1.1.1");
    expect(r.state.fetches).toEqual([]);
  });

  it("is null without git", () => {
    expect(
      resolveReleaseVersion(
        {},
        () => {
          throw new Error("no git");
        },
        () => {},
        undefined,
        () => null,
      ),
    ).toBeNull();
  });

  it("shallow: fetches tags once and resolves", () => {
    const r = repo({
      n: 3,
      shallow: true,
      fetchedTags: { "v1.1.5": 1 },
    });
    expect(
      resolveReleaseVersion({}, r.run, r.fetchGit, undefined, () => null),
    ).toBe("1.1.6");
    expect(r.state.fetches).toEqual([["--tags", "--quiet", "origin"]]);
  });

  it("shallow: unshallows when the tag fetch is not enough", () => {
    const r = repo({
      n: 3,
      shallow: true,
      unshallowedTags: { "v1.1.5": 0 },
    });
    expect(
      resolveReleaseVersion({}, r.run, r.fetchGit, undefined, () => null),
    ).toBe("1.1.7");
    expect(r.state.fetches.map((a) => a[0])).toEqual(["--tags", "--unshallow"]);
  });

  it("shallow: unknown (null) when fetches fail, never throws", () => {
    const offline = () => {
      throw new Error("offline");
    };
    const r = repo({ n: 3, shallow: true });
    expect(
      resolveReleaseVersion({}, r.run, r.fetchGit, offline, () => null),
    ).toBeNull();
    const boom = repo({ n: 3, shallow: true });
    expect(
      resolveReleaseVersion({}, boom.run, offline, offline, () => null),
    ).toBeNull();
  });

  describe("export stamp", () => {
    const noGit = () => {
      throw new Error("not a git repository");
    };
    const never = () => {};
    it("uses the stamp when there is no git", () => {
      expect(
        resolveReleaseVersion({}, noGit, never, noGit, () => "1.1.14"),
      ).toBe("1.1.14");
    });
    it("lets WESTARA_VERSION win over the stamp", () => {
      expect(
        resolveReleaseVersion(
          { WESTARA_VERSION: "1.2.3" },
          noGit,
          never,
          noGit,
          () => "1.1.14",
        ),
      ).toBe("1.2.3");
    });
    it("lets git tags win over the stamp", () => {
      const r = repo({ n: 3, tags: { "v1.1.5": 2 } });
      expect(
        resolveReleaseVersion({}, r.run, r.fetchGit, noGit, () => "1.1.14"),
      ).toBe("1.1.5");
    });
    it("ignores an invalid stamp", () => {
      expect(
        resolveReleaseVersion({}, noGit, never, noGit, () => null),
      ).toBeNull();
    });
  });

  describe("ls-remote (shallow clone without tags)", () => {
    const SHA = "a".repeat(40);
    const OTHER = "b".repeat(40);
    const remote = (tags: string[], main: string) => {
      const calls: string[][] = [];
      const fn = (args: string[]) => {
        calls.push(args);
        return args.includes("--tags")
          ? tags
          : main
            ? [`${main}\trefs/heads/main`]
            : [];
      };
      return { fn, calls };
    };
    const go = (
      env: Record<string, string>,
      ls: (args: string[], ms: number) => string[],
    ) => {
      const r = repo({ n: 3, shallow: true });
      return resolveReleaseVersion(env, r.run, r.fetchGit, ls, () => null);
    };

    it("uses the release tag that points at the built commit", () => {
      const { fn } = remote(
        [`${OTHER}\trefs/tags/v1.1.1`, `${SHA}\trefs/tags/v1.1.2`],
        OTHER,
      );
      expect(go({ VERCEL_GIT_COMMIT_SHA: SHA }, fn)).toBe("1.1.2");
    });

    it("peels annotated tags (^{} line holds the commit)", () => {
      const { fn } = remote(
        [
          `${OTHER}\trefs/tags/v1.1.2`,
          `${SHA}\trefs/tags/v1.1.2^{}`,
          `${"c".repeat(40)}\trefs/tags/v1.1.1`,
        ],
        OTHER,
      );
      expect(go({ VERCEL_GIT_COMMIT_SHA: SHA }, fn)).toBe("1.1.2");
    });

    it("untagged tip of main gets the next version", () => {
      const { fn, calls } = remote(
        [`${OTHER}\trefs/tags/v1.1.1`, `${OTHER}\trefs/tags/v1.1.2`],
        SHA,
      );
      expect(go({ VERCEL_GIT_COMMIT_SHA: SHA }, fn)).toBe("1.1.3");
      expect(calls[0]).toEqual(["--tags", "origin"]);
    });

    it("another untagged commit stays unresolved", () => {
      const { fn } = remote([`${OTHER}\trefs/tags/v1.1.2`], OTHER);
      expect(go({ VERCEL_GIT_COMMIT_SHA: SHA }, fn)).toBeNull();
    });

    it("ls-remote failure falls back (null), never throws", () => {
      expect(
        go({ VERCEL_GIT_COMMIT_SHA: SHA }, () => {
          throw new Error("auth");
        }),
      ).toBeNull();
    });

    it("retries with a token URL only when a token is in env", () => {
      const calls: string[][] = [];
      const ls = (args: string[]) => {
        calls.push(args);
        if (args.includes("origin")) throw new Error("auth");
        return args.includes("--tags") ? [`${SHA}\trefs/tags/v1.1.9`] : [];
      };
      const env = {
        VERCEL_GIT_COMMIT_SHA: SHA,
        GITHUB_TOKEN: "tok",
        VERCEL_GIT_REPO_OWNER: "o",
        VERCEL_GIT_REPO_SLUG: "r",
      };
      expect(go(env, ls)).toBe("1.1.9");
      expect(go({ VERCEL_GIT_COMMIT_SHA: SHA }, ls)).toBeNull();
    });
  });

  it("shallow with a reachable tag does not fetch", () => {
    const r = repo({ n: 4, shallow: true, tags: { "v1.1.2": 2 } });
    expect(
      resolveReleaseVersion({}, r.run, r.fetchGit, undefined, () => null),
    ).toBe("1.1.3");
    expect(r.state.fetches).toEqual([]);
  });
});

describe("planReleaseTags", () => {
  it("first run (no tag >= 1.1.0): only the given sha gets v1.1.1", () => {
    const r = repo({ n: 5, tags: { "v1.0.0": 0 } });
    expect(planReleaseTags(r.run, "c4")).toEqual([
      { sha: "c4", tag: "v1.1.1", prev: "" },
    ]);
  });

  it("tags every untagged commit since the latest tag, oldest first", () => {
    const r = repo({ n: 5, tags: { "v1.1.4": 1 } });
    expect(planReleaseTags(r.run, "c4")).toEqual([
      { sha: "c2", tag: "v1.1.5", prev: "v1.1.4" },
      { sha: "c3", tag: "v1.1.6", prev: "v1.1.5" },
      { sha: "c4", tag: "v1.1.7", prev: "v1.1.6" },
    ]);
  });

  it("is empty when the sha is already tagged", () => {
    const r = repo({ n: 3, tags: { "v1.1.4": 2 } });
    expect(planReleaseTags(r.run, "c2")).toEqual([]);
  });

  it("starts after the highest tag; older untagged commits are left alone", () => {
    const r = repo({ n: 5, tags: { "v1.1.1": 0, "v1.1.8": 2 } });
    expect(planReleaseTags(r.run, "c4")).toEqual([
      { sha: "c3", tag: "v1.1.9", prev: "v1.1.8" },
      { sha: "c4", tag: "v1.1.10", prev: "v1.1.9" },
    ]);
  });

  it("rolls the minor over at patch 150", () => {
    const r = repo({ n: 4, tags: { "v1.1.149": 0 } });
    expect(planReleaseTags(r.run, "c3").map((p) => p.tag)).toEqual([
      "v1.1.150",
      "v1.2.0",
      "v1.2.1",
    ]);
  });

  it("agrees with resolve for the last planned commit", () => {
    const r = repo({ n: 6, tags: { "v1.1.149": 1 } });
    const last = planReleaseTags(r.run, "HEAD").at(-1);
    expect(last?.tag.slice(1)).toBe(
      resolveReleaseVersion({}, r.run, r.fetchGit, undefined, () => null),
    );
  });
});
