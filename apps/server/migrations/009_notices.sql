-- Devices that want notices while Baobab is closed. One for each place where a person is signed in: signing out ends it.
CREATE TABLE notice_devices (
  session_id uuid PRIMARY KEY REFERENCES sessions ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  -- Where the maker of the browser takes letters for it, and what they are sealed with.
  endpoint text NOT NULL UNIQUE,
  seal bytea NOT NULL,
  auth bytea NOT NULL,
  zone text NOT NULL,
  wants jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notice_devices_user ON notice_devices (user_id);
-- When the server must look at an event again because a reminder may be due. Empty: never.
ALTER TABLE events ADD COLUMN wake timestamptz DEFAULT now();
CREATE INDEX events_wake ON events (wake) WHERE wake IS NOT NULL;
-- Every change raises the number of an event, and may move its reminders. One that is due already stays due.
CREATE FUNCTION wake_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.wake := least(OLD.wake, now()); RETURN NEW; END $$;
CREATE TRIGGER events_changed BEFORE UPDATE OF rev ON events FOR EACH ROW EXECUTE FUNCTION wake_event();
