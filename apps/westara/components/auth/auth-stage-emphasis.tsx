import type { ReactNode } from "react";

/** The words of a headline that carry the softer italic (`<em>` in the copy). */
export const stageEmphasis = {
  em: (chunks: ReactNode) => <em>{chunks}</em>,
};
