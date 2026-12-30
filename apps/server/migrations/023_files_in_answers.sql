-- Files that people send as answers. They arrive while the form is filled in, and belong to an answer once it is sent.
CREATE TABLE answer_files (
  id uuid PRIMARY KEY,
  file_id uuid NOT NULL REFERENCES forms ON DELETE CASCADE,
  question text NOT NULL,
  -- Who sent it, only until the answer is there: whether a name is kept with the answers is a setting of the form.
  user_id uuid REFERENCES users ON DELETE CASCADE,
  answer_id uuid REFERENCES form_answers ON DELETE CASCADE,
  name text NOT NULL,
  data bytea NOT NULL,
  made_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((user_id IS NULL) = (answer_id IS NOT NULL))
);
CREATE INDEX answer_files_file ON answer_files (file_id);
CREATE INDEX answer_files_answer ON answer_files (answer_id);
CREATE INDEX answer_files_user ON answer_files (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX answer_files_waiting ON answer_files (made_at) WHERE answer_id IS NULL;
