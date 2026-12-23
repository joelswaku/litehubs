-- A phone without network keeps its actions and sends them later. When the
-- network drops after the server did the work but before the answer arrived,
-- the phone sends the same action again with the same key: the first answer
-- is returned instead of doing the work twice (chat message, leave request,
-- vehicle departure, daily report, clock-in…).

CREATE TABLE api_idempotency_keys (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key text NOT NULL,
  method text NOT NULL,
  path text NOT NULL,
  status_code integer,
  response jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  PRIMARY KEY (id),
  CONSTRAINT api_idempotency_keys_unique UNIQUE (user_id, idempotency_key),
  CONSTRAINT api_idempotency_keys_key_length CHECK (char_length(idempotency_key) BETWEEN 8 AND 100)
);

CREATE INDEX api_idempotency_keys_created_idx ON api_idempotency_keys (created_at);

COMMENT ON TABLE api_idempotency_keys IS
  'Answers to actions sent by the phone app with an Idempotency-Key; a repeat gets the stored answer. Rows older than 30 days are removed.';
