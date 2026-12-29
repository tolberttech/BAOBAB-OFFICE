-- A link with which people without an account ask to come into the calls of a chat. Somebody in the call lets them in, or not.
CREATE TABLE call_links (
  id uuid PRIMARY KEY,
  chat_id uuid NOT NULL UNIQUE REFERENCES chats ON DELETE CASCADE,
  token_hash bytea NOT NULL UNIQUE,
  -- Encrypted, so that people of the chat can copy the link again but a stolen database does not open calls.
  token bytea NOT NULL,
  created_by uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX call_links_by ON call_links (created_by);
CREATE TRIGGER rule BEFORE INSERT OR UPDATE ON call_links FOR EACH ROW EXECUTE FUNCTION rule_link();
