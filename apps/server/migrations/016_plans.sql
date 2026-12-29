-- Plans: a new kind of file, and its tasks once more as rows, so that everyone finds theirs across all plans.
ALTER TABLE files DROP CONSTRAINT files_kind_check;
ALTER TABLE files ADD CONSTRAINT files_kind_check CHECK (kind IN ('document', 'spreadsheet', 'presentation', 'form', 'plan', 'file'));

-- Written anew from the plan each time it is stored. The plan itself is what counts.
CREATE TABLE tasks (
  file_id uuid NOT NULL REFERENCES files ON DELETE CASCADE,
  id text NOT NULL,
  n integer NOT NULL,
  title text NOT NULL,
  list text NOT NULL,
  -- Days without a zone: it is due when that day ends where the person is.
  start_on date,
  due_on date,
  done_on date,
  priority smallint NOT NULL,
  state text NOT NULL,
  steps integer NOT NULL,
  steps_done integer NOT NULL,
  -- No reference to users: a plan may name somebody whose account is gone.
  people uuid[] NOT NULL,
  PRIMARY KEY (file_id, id)
);
CREATE INDEX tasks_people ON tasks USING gin (people);

-- The day for which a device was told in the morning what is due.
ALTER TABLE notice_devices ADD COLUMN told_on date;
