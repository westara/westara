"use client";

import { useShellCopy } from "@/hooks/use-shell-copy";

export function SkipLink() {
  const shell = useShellCopy();

  return (
    <a href="#main-content" className="captain-skip-link">
      {shell.skipLink}
    </a>
  );
}
