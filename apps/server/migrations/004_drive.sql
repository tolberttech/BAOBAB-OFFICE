-- Drive: folders, files of any kind, and links for people without an account.
CREATE TABLE folders (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  parent_id uuid REFERENCES folders ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  trashed_at timestamptz,
  -- The folder that was put in the trash and took this one with it.
  trashed_with uuid
);
CREATE INDEX folders_owner ON folders (owner_id, parent_id);
CREATE INDEX folders_parent ON folders (parent_id);

CREATE TABLE folder_shares (
  folder_id uuid NOT NULL REFERENCES folders ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('viewer', 'editor')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (folder_id, user_id)
);
CREATE INDEX folder_shares_user ON folder_shares (user_id);

ALTER TABLE files DROP CONSTRAINT files_kind_check;
ALTER TABLE files ADD CONSTRAINT files_kind_check CHECK (kind IN ('document', 'spreadsheet', 'presentation', 'file'));
ALTER TABLE files ADD COLUMN folder_id uuid REFERENCES folders ON DELETE CASCADE;
ALTER TABLE files ADD COLUMN trashed_with uuid;
ALTER TABLE files ADD COLUMN content_id uuid;
CREATE INDEX files_folder ON files (folder_id);

-- The bytes of an uploaded file, in parts, so that an upload can go on where it stopped. A new upload of the same file is a new row: the older ones are its history.
CREATE TABLE contents (
  id uuid PRIMARY KEY,
  file_id uuid NOT NULL REFERENCES files ON DELETE CASCADE,
  name text NOT NULL,
  size bigint NOT NULL,
  part_size integer NOT NULL,
  complete boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES users ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX contents_file ON contents (file_id, created_at DESC);

CREATE TABLE parts (
  content_id uuid NOT NULL REFERENCES contents ON DELETE CASCADE,
  n integer NOT NULL,
  data bytea NOT NULL,
  PRIMARY KEY (content_id, n)
);

CREATE TABLE links (
  id uuid PRIMARY KEY,
  file_id uuid UNIQUE REFERENCES files ON DELETE CASCADE,
  folder_id uuid UNIQUE REFERENCES folders ON DELETE CASCADE,
  token_hash bytea NOT NULL UNIQUE,
  -- Encrypted, so that the owner can copy the link again but a stolen database does not open files.
  token bytea NOT NULL,
  password_hash text,
  expires_at timestamptz,
  created_by uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  opened bigint NOT NULL DEFAULT 0,
  CHECK ((file_id IS NULL) <> (folder_id IS NULL))
);

-- Every folder a person can open because someone shared it or a folder above it. "editor" comes before "viewer", so the smaller one is the stronger.
CREATE FUNCTION folders_of(person uuid) RETURNS TABLE (id uuid, role text) LANGUAGE sql STABLE AS $$
  WITH RECURSIVE r AS (
    SELECT s.folder_id, s.role FROM folder_shares s WHERE s.user_id = person
    UNION SELECT f.id, r.role FROM folders f JOIN r ON f.parent_id = r.folder_id
  ) SELECT folder_id, min(role) FROM r GROUP BY folder_id
$$;

-- A folder and all folders above it. The top one has the highest number.
CREATE FUNCTION folder_path(folder uuid) RETURNS TABLE (id uuid, name text, up integer) LANGUAGE sql STABLE AS $$
  WITH RECURSIVE r AS (
    SELECT f.id, f.name, f.parent_id, 0 AS up FROM folders f WHERE f.id = folder
    UNION ALL SELECT f.id, f.name, f.parent_id, r.up + 1 FROM folders f JOIN r ON f.id = r.parent_id WHERE r.up < 100
  ) SELECT id, name, up FROM r
$$;

-- A folder and all folders inside it.
CREATE FUNCTION folder_tree(folder uuid) RETURNS TABLE (id uuid) LANGUAGE sql STABLE AS $$
  WITH RECURSIVE r AS (SELECT folder AS id UNION SELECT f.id FROM folders f JOIN r ON f.parent_id = r.id) SELECT id FROM r
$$;
