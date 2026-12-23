CREATE TABLE config (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  from_address text,
  region text,
  configuration_set text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE emails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content_hash text NOT NULL,
  to_address text NOT NULL,
  from_address text,
  subject text NOT NULL,
  html text NOT NULL,
  text_body text NOT NULL,
  attachments jsonb NOT NULL DEFAULT '[]',
  status text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'failed')),
  attempts integer NOT NULL DEFAULT 1,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  resent_at timestamptz
);

CREATE INDEX emails_hash_idx ON emails (content_hash);
CREATE INDEX emails_created_idx ON emails (created_at DESC);
