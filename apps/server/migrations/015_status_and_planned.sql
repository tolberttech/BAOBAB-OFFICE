-- What people say about themselves: whether they want to be disturbed, and a few words, for a time or until they change it.
CREATE TABLE statuses (
  user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  state text NOT NULL DEFAULT 'free' CHECK (state IN ('free', 'busy', 'quiet', 'away')),
  words text NOT NULL DEFAULT '',
  until timestamptz
);
-- Messages that are sent later. The id becomes the id of the message, so that it is sent once.
CREATE TABLE planned_messages (
  id uuid PRIMARY KEY,
  chat_id uuid NOT NULL REFERENCES chats ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  data jsonb NOT NULL,
  send_at timestamptz NOT NULL,
  problem text
);
CREATE INDEX planned_due ON planned_messages (send_at) WHERE problem IS NULL;
CREATE INDEX planned_user ON planned_messages (user_id);
