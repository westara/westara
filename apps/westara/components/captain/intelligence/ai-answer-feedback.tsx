"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useRef, useState } from "react";

import { submitAiAnswerFeedback } from "@/lib/captain/ai/ai-answer-feedback-client";
import type {
  AiFeedbackRating,
  AiFeedbackReasonCategory,
  AiFeedbackTask,
} from "@/lib/captain/ai/ai-answer-feedback-shared";
import { cn } from "@/lib/utils";

const REASON_ORDER: AiFeedbackReasonCategory[] = [
  "wrong_number",
  "wrong_scope",
  "not_helpful",
  "other",
];

type AiAnswerFeedbackCopy = {
  up: string;
  down: string;
  thanks: string;
  wrongBecause: string;
  reasons: Record<AiFeedbackReasonCategory, string>;
};

type AiAnswerFeedbackProps = {
  task: AiFeedbackTask;
  fingerprint: string;
  toolNames?: string[];
  copy: AiAnswerFeedbackCopy;
  className?: string;
};

export function AiAnswerFeedback(props: AiAnswerFeedbackProps) {
  return <AiAnswerFeedbackLive key={props.fingerprint} {...props} />;
}

function AiAnswerFeedbackLive({
  task,
  fingerprint,
  toolNames,
  copy,
  className,
}: AiAnswerFeedbackProps) {
  const [choice, setChoice] = useState<AiFeedbackRating | null>(null);
  const [showReasons, setShowReasons] = useState(false);
  const requestSeq = useRef(0);
  const savedRef = useRef(false);

  async function send(
    rating: AiFeedbackRating,
    reasonCategory?: AiFeedbackReasonCategory,
  ) {
    const seq = ++requestSeq.current;
    setChoice(rating);
    setShowReasons(rating === "down" && reasonCategory == null);
    const ok = await submitAiAnswerFeedback({
      task,
      rating,
      fingerprint,
      toolNames,
      reasonCategory,
    });
    if (ok) savedRef.current = true;
    if (seq !== requestSeq.current) return;
    if (ok) return;
    if (reasonCategory != null && savedRef.current) {
      setShowReasons(true);
      return;
    }
    savedRef.current = false;
    setChoice(null);
    setShowReasons(false);
  }

  return (
    <div className={cn("ai-answer-feedback", className)}>
      <div className="ai-answer-feedback__votes">
        <button
          type="button"
          className="ai-answer-feedback__vote captain-focus-ring captain-touch"
          aria-label={copy.up}
          aria-pressed={choice === "up"}
          disabled={choice != null}
          onClick={() => void send("up")}
        >
          <ThumbsUp aria-hidden />
        </button>
        <button
          type="button"
          className="ai-answer-feedback__vote captain-focus-ring captain-touch"
          aria-label={copy.down}
          aria-pressed={choice === "down"}
          disabled={choice != null}
          onClick={() => void send("down")}
        >
          <ThumbsDown aria-hidden />
        </button>
        {choice != null && !showReasons ? (
          <span className="ai-answer-feedback__thanks" role="status">
            {copy.thanks}
          </span>
        ) : null}
      </div>
      {showReasons ? (
        <fieldset className="ai-answer-feedback__reasons">
          <legend className="ai-answer-feedback__why">
            {copy.wrongBecause}
          </legend>
          {REASON_ORDER.map((reason) => (
            <button
              key={reason}
              type="button"
              className="ai-answer-feedback__reason captain-focus-ring captain-touch"
              onClick={() => {
                void send("down", reason);
              }}
            >
              {copy.reasons[reason]}
            </button>
          ))}
        </fieldset>
      ) : null}
    </div>
  );
}
