"use client";

import type { MouseEvent, ReactNode } from "react";
import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import {
  DocHeadingSlugger,
  plainDocHeadingText,
} from "@/lib/docs/doc-markdown-toc-shared";
import { cn } from "@/lib/utils";

function flattenNodeText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(flattenNodeText).join("");
  if (typeof node === "object" && "props" in node) {
    const props = node.props as { children?: ReactNode };
    return flattenNodeText(props.children);
  }
  return "";
}

function scrollToDocHeading(id: string) {
  // Tab hash stays #ui — section jump is element id only (no location.hash fight).
  document.getElementById(id)?.scrollIntoView({
    behavior: "smooth",
    block: "start",
  });
}

function createMarkdownHeading(
  Tag: "h1" | "h2" | "h3" | "h4",
  className: string,
  slugger: DocHeadingSlugger,
): NonNullable<Components["h1"]> {
  function DocMarkdownHeading({ children }: { children?: ReactNode }) {
    const text = plainDocHeadingText(flattenNodeText(children));
    const id = text ? slugger.next(text) : undefined;
    return (
      <Tag id={id} className={cn(className, id && "scroll-mt-24")}>
        {children}
      </Tag>
    );
  }
  DocMarkdownHeading.displayName = `DocMarkdown${Tag.toUpperCase()}`;
  return DocMarkdownHeading;
}

function createMarkdownComponents(slugger: DocHeadingSlugger): Components {
  return {
    h1: createMarkdownHeading(
      "h1",
      "mb-3 mt-1 font-[family-name:var(--font-captain-display)] text-xl font-semibold tracking-tight text-foreground first:mt-0",
      slugger,
    ),
    h2: createMarkdownHeading(
      "h2",
      "mb-2.5 mt-7 border-t border-border/50 pt-5 font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight text-foreground first:mt-0 first:border-t-0 first:pt-0",
      slugger,
    ),
    h3: createMarkdownHeading(
      "h3",
      "mb-2 mt-5 text-sm font-semibold text-foreground",
      slugger,
    ),
    h4: createMarkdownHeading(
      "h4",
      "mb-1.5 mt-4 text-sm font-medium text-foreground",
      slugger,
    ),
    p: ({ children }) => (
      <p className="mb-3 text-sm leading-relaxed text-muted-foreground last:mb-0">
        {children}
      </p>
    ),
    strong: ({ children }) => (
      <strong className="font-semibold text-foreground">{children}</strong>
    ),
    em: ({ children }) => (
      <em className="italic text-foreground/90">{children}</em>
    ),
    a: ({ href, children }) => {
      const isHash = Boolean(href?.startsWith("#"));
      const isHttp = Boolean(href?.startsWith("http"));

      const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
        if (!isHash || !href) return;
        let id: string;
        try {
          id = decodeURIComponent(href.slice(1));
        } catch {
          return;
        }
        if (!id) return;
        event.preventDefault();
        scrollToDocHeading(id);
      };

      return (
        <a
          href={href}
          target={isHttp ? "_blank" : undefined}
          rel={isHttp ? "noopener noreferrer" : undefined}
          onClick={onClick}
          className="font-medium text-foreground underline decoration-[var(--captain-gold)]/40 underline-offset-2 transition-colors hover:decoration-[var(--captain-gold)]"
        >
          {children}
        </a>
      );
    },
    ul: ({ children }) => (
      <ul className="mb-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground marker:text-muted-foreground/50">
        {children}
      </ul>
    ),
    ol: ({ children }) => (
      <ol className="mb-3 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground marker:text-muted-foreground/50">
        {children}
      </ol>
    ),
    li: ({ children }) => <li className="pl-0.5">{children}</li>,
    blockquote: ({ children }) => (
      <blockquote className="mb-3 border-l-2 border-[var(--captain-gold)]/35 pl-3 text-sm italic text-muted-foreground">
        {children}
      </blockquote>
    ),
    hr: () => <hr className="my-6 border-border/60" />,
    code: ({ className, children }) => {
      const isBlock = Boolean(className?.includes("language-"));
      if (isBlock) {
        return (
          <code className="block font-mono text-[12px] leading-relaxed text-foreground/90">
            {children}
          </code>
        );
      }
      return (
        <code className="rounded bg-muted/60 px-1 py-0.5 font-mono text-[12px] text-foreground">
          {children}
        </code>
      );
    },
    pre: ({ children }) => (
      <pre className="mb-3 overflow-x-auto rounded-lg border border-border/60 bg-muted/25 p-3">
        {children}
      </pre>
    ),
    table: ({ children }) => (
      <div className="mb-4 overflow-x-auto rounded-xl border border-border/70">
        <table className="w-full min-w-[20rem] border-collapse text-left text-sm">
          {children}
        </table>
      </div>
    ),
    thead: ({ children }) => (
      <thead className="bg-muted/25 text-muted-foreground">{children}</thead>
    ),
    tbody: ({ children }) => <tbody>{children}</tbody>,
    tr: ({ children }) => (
      <tr className="border-b border-border/50 last:border-0">{children}</tr>
    ),
    th: ({ children }) => (
      <th className="px-3 py-2 align-top text-xs font-semibold uppercase tracking-wide">
        {children}
      </th>
    ),
    td: ({ children }) => (
      <td className="px-3 py-2 align-top text-sm text-muted-foreground">
        {children}
      </td>
    ),
  };
}

/**
 * Calm rendered markdown for in-app reference sheets (GFM tables, lists, code).
 * Headings get stable ids for TOC jump + in-doc hash links.
 */
export function DocMarkdown({
  content,
  className,
}: {
  content: string;
  className?: string;
}) {
  // Fresh slugger each render so a remount/reparse does not suffix-shift ids.
  // Matches extractDocMarkdownToc order on a single walk of the source.
  const components = createMarkdownComponents(new DocHeadingSlugger());

  return (
    <div
      className={cn(
        "doc-md max-w-none selection:bg-[var(--captain-gold)]/20",
        className,
      )}
    >
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
