import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CaptainStepProgress } from "@/components/captain/captain-step-progress";

const steps = [
  { id: "focus", label: "Goals" },
  { id: "household", label: "Household" },
  { id: "complete", label: "Launch" },
];

function renderRail(currentStep: string, layout: "compact" | "horizontal") {
  return renderToStaticMarkup(
    <CaptainStepProgress
      layout={layout}
      steps={steps}
      currentStep={currentStep}
      aria-label="Onboarding progress"
    />,
  );
}

describe("CaptainStepProgress compact rail", () => {
  it("keeps every step name on a reserved line under its number", () => {
    const onFirst = renderRail("focus", "compact");
    const onSecond = renderRail("household", "compact");

    for (const html of [onFirst, onSecond]) {
      expect(html).toContain("<ol");
      expect(html).toContain("Goals");
      expect(html).toContain("Household");
      expect(html).toContain("Launch");
      expect(html).not.toContain("sr-only");
      expect(html).toContain("truncate");
    }

    expect(onFirst).toContain('aria-current="step"');
    expect(onFirst.match(/aria-current="step"/g)).toHaveLength(1);
    expect(onSecond.match(/aria-current="step"/g)).toHaveLength(1);
  });

  it("leaves horizontal labels screen-reader only below sm", () => {
    const html = renderRail("household", "horizontal");

    expect(html).toContain("sr-only");
    expect(html).not.toContain("<ol");
    expect(html).toContain("Household");
  });
});
