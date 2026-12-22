"use client";

import { cn } from "@/lib/utils";

export function IntelligenceMarkdown({
  content,
  className,
}: {
  content: string;
  className?: string;
}) {
  const blocks = content.split(/\n(?=### )/);

  return (
    <div className={cn("space-y-3 text-sm leading-relaxed", className)}>
      {blocks.map((block) => {
        const lines = block.split("\n");
        const title = lines[0]?.startsWith("### ")
          ? lines[0].replace(/^###\s*/, "")
          : null;
        const body = title ? lines.slice(1).join("\n") : block;

        return (
          <div key={block.slice(0, 48)}>
            {title ? (
              <p className="mb-1 font-medium text-foreground">{title}</p>
            ) : null}
            <div className="whitespace-pre-wrap text-muted-foreground">
              {body.trim()}
            </div>
          </div>
        );
      })}
    </div>
  );
}
