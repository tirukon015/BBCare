-- 0009: record what the AI step did for every retrieval run, so a failing gateway or an
-- unparseable model reply is visible to staff instead of disappearing behind the generic
-- "here are matching guides" fallback.
ALTER TABLE support.retrieval_runs
  ADD COLUMN ai_outcome text CHECK (ai_outcome IN ('answer', 'abstain', 'unavailable', 'skipped')),
  ADD COLUMN ai_reason  text CHECK (char_length(ai_reason) <= 200);
CREATE INDEX retrieval_runs_ai_outcome_idx ON support.retrieval_runs (ai_outcome, created_at DESC);
