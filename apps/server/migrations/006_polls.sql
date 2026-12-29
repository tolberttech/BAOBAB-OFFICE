-- A poll belongs to a message, whose words are the question. The choices never change after it was sent, so nobody's vote changes its meaning.
ALTER TABLE messages ADD COLUMN poll jsonb;
ALTER TABLE messages ADD COLUMN pinned_at timestamptz;
CREATE INDEX messages_pinned ON messages (chat_id, pinned_at) WHERE pinned_at IS NOT NULL;
CREATE TABLE votes (
  message_id uuid NOT NULL REFERENCES messages ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  choice integer NOT NULL,
  PRIMARY KEY (message_id, user_id, choice)
);
