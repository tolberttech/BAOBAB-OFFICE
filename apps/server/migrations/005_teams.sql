-- Teams, their channels, and chats between people.
CREATE TABLE teams (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  about text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE team_members (
  team_id uuid NOT NULL REFERENCES teams ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'member')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, user_id)
);
CREATE INDEX team_members_user ON team_members (user_id);

-- direct: two people, or notes to oneself. group: chosen people. channel: a team, or with closed some people of it.
CREATE TABLE chats (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('direct', 'group', 'channel')),
  team_id uuid REFERENCES teams ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  about text NOT NULL DEFAULT '',
  closed boolean NOT NULL DEFAULT false,
  main boolean NOT NULL DEFAULT false,
  pair text UNIQUE,
  created_by uuid REFERENCES users ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'channel') = (team_id IS NOT NULL))
);
CREATE INDEX chats_team ON chats (team_id);
CREATE TABLE chat_members (
  chat_id uuid NOT NULL REFERENCES chats ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chat_id, user_id)
);
CREATE INDEX chat_members_user ON chat_members (user_id);

-- What one person has done with a chat: read up to a message, muted it, pinned it.
CREATE TABLE chat_state (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  chat_id uuid NOT NULL REFERENCES chats ON DELETE CASCADE,
  read_to bigint NOT NULL DEFAULT 0,
  muted boolean NOT NULL DEFAULT false,
  pinned boolean NOT NULL DEFAULT false,
  PRIMARY KEY (user_id, chat_id)
);
CREATE INDEX chat_state_chat ON chat_state (chat_id);
CREATE TABLE blocks (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  other_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  PRIMARY KEY (user_id, other_id)
);

-- n gives the order. rev grows with every change, so that a device can ask for what is new since it was last connected.
CREATE SEQUENCE message_rev;
CREATE TABLE messages (
  id uuid PRIMARY KEY,
  chat_id uuid NOT NULL REFERENCES chats ON DELETE CASCADE,
  n bigint NOT NULL UNIQUE,
  rev bigint NOT NULL,
  user_id uuid REFERENCES users ON DELETE SET NULL,
  body text NOT NULL DEFAULT '',
  event jsonb,
  reply_to uuid REFERENCES messages ON DELETE SET NULL,
  mentions uuid[] NOT NULL DEFAULT '{}',
  everyone boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  words tsvector GENERATED ALWAYS AS (to_tsvector('simple', body)) STORED
);
CREATE INDEX messages_chat ON messages (chat_id, n DESC);
CREATE INDEX messages_rev ON messages (rev);
CREATE INDEX messages_reply ON messages (reply_to);
CREATE INDEX messages_words ON messages USING gin (words);
CREATE TABLE reactions (
  message_id uuid NOT NULL REFERENCES messages ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  emoji text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, emoji)
);
-- role is what the people of the chat may do with the file. It is empty when the sender could not give that away.
CREATE TABLE message_files (
  message_id uuid NOT NULL REFERENCES messages ON DELETE CASCADE,
  n integer NOT NULL,
  file_id uuid REFERENCES files ON DELETE SET NULL,
  name text NOT NULL,
  kind text NOT NULL,
  role text CHECK (role IN ('viewer', 'editor')),
  PRIMARY KEY (message_id, n)
);
CREATE INDEX message_files_file ON message_files (file_id);

-- Every chat a person is in. All reading and writing in Teams goes through this.
CREATE FUNCTION chats_of(person uuid) RETURNS TABLE (id uuid) LANGUAGE sql STABLE AS $$
  SELECT m.chat_id FROM chat_members m WHERE m.user_id = person
  UNION ALL SELECT c.id FROM team_members t JOIN chats c ON c.team_id = t.team_id WHERE t.user_id = person AND NOT c.closed
$$;
CREATE FUNCTION people_of(chat uuid) RETURNS TABLE (id uuid) LANGUAGE sql STABLE AS $$
  SELECT m.user_id FROM chat_members m WHERE m.chat_id = chat
  UNION ALL SELECT t.user_id FROM chats c JOIN team_members t ON t.team_id = c.team_id WHERE c.id = chat AND NOT c.closed
$$;
-- Files shared with a person by name, or sent in one of their chats. The stronger right counts.
CREATE FUNCTION shares_of(person uuid) RETURNS TABLE (file_id uuid, role text) LANGUAGE sql STABLE AS $$
  SELECT x.file_id, min(x.role) FROM (
    SELECT s.file_id, s.role FROM shares s WHERE s.user_id = person
    UNION ALL SELECT f.file_id, f.role FROM message_files f JOIN messages m ON m.id = f.message_id WHERE f.role IS NOT NULL AND f.file_id IS NOT NULL AND m.chat_id IN (SELECT c.id FROM chats_of(person) c)
  ) x GROUP BY x.file_id
$$;
