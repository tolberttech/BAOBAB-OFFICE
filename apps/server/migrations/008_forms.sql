-- Forms: a new kind of file, the address where people answer, and their answers.
ALTER TABLE files DROP CONSTRAINT files_kind_check;
ALTER TABLE files ADD CONSTRAINT files_kind_check CHECK (kind IN ('document', 'spreadsheet', 'presentation', 'form', 'file'));

CREATE TABLE forms (
  file_id uuid PRIMARY KEY REFERENCES files ON DELETE CASCADE,
  -- The address, as a hash to find it and encrypted to show it again.
  token bytea NOT NULL,
  token_hash bytea NOT NULL UNIQUE,
  open boolean NOT NULL DEFAULT false,
  -- Only people with an account may answer.
  signed boolean NOT NULL DEFAULT false,
  once boolean NOT NULL DEFAULT false,
  -- Names of signed-in people are kept with their answers.
  named boolean NOT NULL DEFAULT true,
  opens_at timestamptz,
  closes_at timestamptz,
  most integer,
  notify boolean NOT NULL DEFAULT true,
  -- Questions as they were answered, so that answers stay readable when a question is changed or deleted.
  asked jsonb NOT NULL DEFAULT '[]',
  -- About how much room the answers take, to stop floods.
  bytes bigint NOT NULL DEFAULT 0
);

CREATE TABLE form_answers (
  -- Made on the device that answers, so that sending twice keeps one.
  id uuid PRIMARY KEY,
  file_id uuid NOT NULL REFERENCES forms ON DELETE CASCADE,
  -- Grows with every answer, to ask for what is new.
  n bigint GENERATED ALWAYS AS IDENTITY,
  at timestamptz NOT NULL DEFAULT now(),
  user_id uuid REFERENCES users ON DELETE SET NULL,
  -- For forms that keep no names but let everyone answer once: a keyed hash, which cannot be turned back into a person without the key of the server.
  who bytea,
  seconds integer,
  data jsonb NOT NULL,
  -- Marks given by hand, by question.
  given jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX form_answers_file ON form_answers (file_id, n);
CREATE INDEX form_answers_who ON form_answers (file_id, who);
CREATE INDEX form_answers_user ON form_answers (user_id);
