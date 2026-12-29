-- Answers of a form that arrive in a spreadsheet by themselves.
-- Each answer has a number within its form that is never given twice, also after answers are deleted.
ALTER TABLE forms ADD COLUMN numbered integer NOT NULL DEFAULT 0;
ALTER TABLE form_answers ADD COLUMN no integer;
UPDATE form_answers a SET no = x.no FROM (SELECT id, row_number() OVER (PARTITION BY file_id ORDER BY n) AS no FROM form_answers) x WHERE x.id = a.id;
UPDATE forms f SET numbered = (SELECT coalesce(max(no), 0) FROM form_answers WHERE file_id = f.file_id);
ALTER TABLE form_answers ALTER COLUMN no SET NOT NULL;
CREATE UNIQUE INDEX form_answers_no ON form_answers (file_id, no);

CREATE TABLE flows (
  id uuid PRIMARY KEY,
  form_id uuid NOT NULL REFERENCES forms ON DELETE CASCADE,
  -- The spreadsheet, and the sheet in it.
  file_id uuid NOT NULL REFERENCES files ON DELETE CASCADE,
  tab text NOT NULL,
  -- The columns made so far, and the words and clock of the person who set it up.
  known jsonb NOT NULL,
  heads jsonb NOT NULL,
  zone text NOT NULL,
  -- The number of the last answer brought over, and how many other changes are still to be brought.
  last integer NOT NULL DEFAULT 0,
  stale integer NOT NULL DEFAULT 0,
  -- Answers arrive only while this person may see them and may change the spreadsheet.
  made_by uuid REFERENCES users ON DELETE SET NULL,
  trouble text CHECK (trouble IN ('access', 'gone', 'room', 'error')),
  -- When something last happened in the form, and until when one server process has this to itself.
  poked_at timestamptz NOT NULL DEFAULT now(),
  held_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX flows_form ON flows (form_id);
CREATE INDEX flows_file ON flows (file_id);
CREATE INDEX flows_made_by ON flows (made_by);
