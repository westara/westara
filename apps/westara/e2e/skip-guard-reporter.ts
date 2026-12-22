import { appendFileSync } from "node:fs";
import { relative, resolve } from "node:path";

import type {
  FullResult,
  Reporter,
  TestCase,
  TestResult,
} from "@playwright/test/reporter";

import {
  judgeSkips,
  parseSkipPolicy,
  type SkippedTest,
} from "@/lib/quality/e2e-skip-guard-shared";

const APP_ROOT = resolve(__dirname, "..");

/**
 * Fails or reports runtime `test.skip(...)` per E2E_SKIP_POLICY (see
 * lib/quality/e2e-skip-guard-shared.ts). Only the final attempt of a test counts.
 */
export default class SkipGuardReporter implements Reporter {
  private readonly policy = parseSkipPolicy(process.env.E2E_SKIP_POLICY);
  private readonly skipped = new Map<string, SkippedTest>();

  onTestEnd(test: TestCase, result: TestResult): void {
    if (this.policy === "off") return;
    if (result.status !== "skipped") {
      this.skipped.delete(test.id);
      return;
    }
    const skip = [...result.annotations, ...test.annotations].find(
      (a) => a.type === "skip" || a.type === "fixme",
    );
    this.skipped.set(test.id, {
      file: relative(APP_ROOT, test.location.file).split("\\").join("/"),
      line: test.location.line,
      title: test.title,
      reason: skip?.description ?? "",
    });
  }

  async onEnd(
    result: FullResult,
  ): Promise<{ status?: FullResult["status"] } | undefined> {
    const verdict = judgeSkips([...this.skipped.values()], this.policy);
    for (const line of verdict.annotations) console.log(line);
    const summaryPath = process.env.GITHUB_STEP_SUMMARY;
    if (summaryPath && verdict.summary) {
      try {
        appendFileSync(summaryPath, `${verdict.summary}\n`);
      } catch (err) {
        console.warn(`skip guard: could not write the job summary (${err})`);
      }
    }
    if (verdict.fail && result.status === "passed") {
      console.error(
        `skip guard: ${verdict.unexpected.length} unexpected skip(s) with E2E_SKIP_POLICY=fail; failing the run.`,
      );
      return { status: "failed" };
    }
    return undefined;
  }

  printsToStdio(): boolean {
    return false;
  }
}
