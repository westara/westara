import { describe, expect, it } from "vitest";

import {
  REPORT_CARDS,
  reportSectionsForFocus,
} from "@/lib/captain/reports/report-catalog-shared";
import {
  newReportRun,
  parseReportDownloadRequest,
  reportDownloadHref,
  reportsHrefWithoutDownload,
  reportYearOptions,
} from "@/lib/captain/reports/report-download-shared";
import de from "@/messages/de.json";

const HOUSEHOLD = ["snapshot", "yearEnd", "accounts", "statement", "budget"];
const PORTFOLIO = ["holdings", "closed", "dividends", "realized", "ai"];

const idsFor = (focus: "household" | "portfolio" | "unified") =>
  reportSectionsForFocus(focus).flatMap((section) =>
    section.cards.map((card) => card.id),
  );

describe("report cards by focus", () => {
  it("shows household focus only the household reports", () => {
    expect(idsFor("household")).toEqual(HOUSEHOLD);
  });

  it("shows every report in investing and full focus", () => {
    expect(idsFor("portfolio")).toEqual([...HOUSEHOLD, ...PORTFOLIO]);
    expect(idsFor("unified")).toEqual([...HOUSEHOLD, ...PORTFOLIO]);
  });

  it("has copy for every card", () => {
    for (const { id } of REPORT_CARDS) {
      expect(de.reports.hub.cards[id].title, id).not.toBe("");
      expect(de.reports.hub.cards[id].description, id).not.toBe("");
    }
  });
});

describe("report download request", () => {
  it("offers this year and the five before", () => {
    expect(reportYearOptions(2026)).toEqual([
      2026, 2025, 2024, 2023, 2022, 2021,
    ]);
  });

  it("reads a download and falls back to this year", () => {
    const params = { pdf: "dividends", run: "abc1" };
    expect(
      parseReportDownloadRequest({ ...params, year: "2024" }, 2026),
    ).toEqual({ id: "dividends", year: 2024, run: "abc1" });
    for (const year of ["1999", "nope", undefined]) {
      expect(parseReportDownloadRequest({ ...params, year }, 2026)?.year).toBe(
        2026,
      );
    }
  });

  it("accepts the run id a click makes", () => {
    const run = newReportRun();
    expect(parseReportDownloadRequest({ pdf: "ai", run }, 2026)?.run).toBe(run);
  });

  it("ignores unknown reports and odd run ids", () => {
    expect(parseReportDownloadRequest({}, 2026)).toBeNull();
    expect(
      parseReportDownloadRequest({ pdf: "secrets", run: "a" }, 2026),
    ).toBeNull();
    expect(
      parseReportDownloadRequest({ pdf: "ai", run: "<script>" }, 2026),
    ).toBeNull();
    expect(
      parseReportDownloadRequest({ pdf: ["ai", "ai"], run: "a" }, 2026),
    ).toBeNull();
  });

  it("keeps the person filter and leaves no trace afterwards", () => {
    const href = reportDownloadHref(
      { id: "closed", year: 2025, run: "x2" },
      "person=me",
    );
    expect(href).toBe("/reports?person=me&pdf=closed&year=2025&run=x2");
    expect(reportsHrefWithoutDownload(href.split("?")[1] ?? "")).toBe(
      "/reports?person=me",
    );
    expect(reportsHrefWithoutDownload("pdf=ai&year=2026&run=a")).toBe(
      "/reports",
    );
  });
});
