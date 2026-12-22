-- Reply wish stored with the feedback item.
-- Nullable so an absent value is not a stored yes. Default false.
-- LEGAL-REVIEW-PENDING — Legal is reviewing reply-wish storage.
-- Row policies from 0046 and FORCE RLS from 0132 already cover every column.
-- Table grants already cover columns added later; no extra privilege change.

ALTER TABLE "user_feedback"
  ADD COLUMN IF NOT EXISTS "reply_requested" boolean DEFAULT false;
