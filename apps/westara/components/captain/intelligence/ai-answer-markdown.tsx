"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, MouseEvent } from "react";
import { memo, useMemo } from "react";
import type { Components, Options } from "react-markdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import {
  type AskAnswerTreeOptions,
  closeStreamingAskMarkdown,
  preprocessAskAnswerMarkdown,
  remarkAskAnswer,
} from "@/lib/captain/ai/ai-answer-markdown-shared";
import { cn } from "@/lib/utils";

/**
 * Ask Westara answer renderer (P4 §4e). Safe markdown subset only: paragraphs,
 * bold, lists, one small heading style, in-app links from the allowlist,
 * numbered source markers / source lines and small tables (2–4 rows, ≤ 3
 * columns). Raw HTML, images, code, quotes, rules and italics never render.
 */

export const ASK_ANSWER_ALLOWED_ELEMENTS = [
  "p",
  "strong",
  "ul",
  "ol",
  "li",
  "h3",
  "a",
  "br",
  "section",
  "span",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
] as const;

type AiAnswerMarkdownProps = {
  markdown: string;
  /** Serialized person filter of the open view, carried into source links. */
  person?: string | null;
  sourceAria?: (n: number, label: string) => string;
  /** Called after an in-app link is clicked (the sheet closes on phone). */
  onNavigate?: () => void;
  className?: string;
};

function hasClass(className: string | undefined, name: string): boolean {
  return (className ?? "").split(/\s+/).includes(name);
}

function buildComponents(onNavigate?: () => void): Components {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey) return;
    onNavigate?.();
  };
  return {
    a: ({ href, className, children, node: _node, ...rest }) => {
      if (
        typeof href !== "string" ||
        !href.startsWith("/") ||
        href.startsWith("//")
      ) {
        return <span>{children}</span>;
      }
      const aria = (rest as ComponentProps<"a">)["aria-label"];
      return (
        <Link
          href={href}
          className={className}
          aria-label={aria}
          onClick={handleClick}
        >
          {children}
          {hasClass(className, "ask-src") ? (
            <ChevronRight className="ask-src__chev" aria-hidden />
          ) : null}
        </Link>
      );
    },
    table: ({ children, node: _node }) => (
      <div className="ask-table-wrap">
        <table className="ask-table">{children}</table>
      </div>
    ),
  };
}

function AiAnswerMarkdownInner({
  markdown,
  person = null,
  sourceAria,
  onNavigate,
  className,
}: AiAnswerMarkdownProps) {
  const source = closeStreamingAskMarkdown(
    preprocessAskAnswerMarkdown(markdown),
  );
  const components = useMemo(() => buildComponents(onNavigate), [onNavigate]);
  const remarkPlugins = useMemo(() => {
    const options: AskAnswerTreeOptions = { person, sourceAria };
    return [remarkGfm, [remarkAskAnswer, options]] as unknown as NonNullable<
      Options["remarkPlugins"]
    >;
  }, [person, sourceAria]);

  return (
    <div className={cn("ask-md", className)} data-slot="ask-answer-markdown">
      <ReactMarkdown
        remarkPlugins={remarkPlugins}
        components={components}
        allowedElements={[...ASK_ANSWER_ALLOWED_ELEMENTS]}
        unwrapDisallowed
        skipHtml
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}

export const AiAnswerMarkdown = memo(AiAnswerMarkdownInner);
