-- A calendar belongs to a person or to a team. An event is kept whole, as packages/calendar describes it.
CREATE TABLE calendars (
  id uuid PRIMARY KEY,
  owner_id uuid REFERENCES users ON DELETE CASCADE,
  team_id uuid UNIQUE REFERENCES teams ON DELETE CASCADE,
  name text NOT NULL,
  color text NOT NULL,
  main boolean NOT NULL DEFAULT false,
  rev bigint NOT NULL DEFAULT 0,
  feed_hash bytea UNIQUE,
  feed bytea,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((owner_id IS NULL) <> (team_id IS NULL))
);
CREATE INDEX calendars_owner ON calendars (owner_id);
CREATE UNIQUE INDEX calendars_main ON calendars (owner_id) WHERE main;
CREATE TABLE calendar_people (
  calendar_id uuid NOT NULL REFERENCES calendars ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('viewer', 'editor')),
  PRIMARY KEY (calendar_id, user_id)
);
CREATE INDEX calendar_people_user ON calendar_people (user_id);
-- How one person sees a calendar.
CREATE TABLE calendar_state (
  calendar_id uuid NOT NULL REFERENCES calendars ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  color text,
  hidden boolean NOT NULL DEFAULT false,
  PRIMARY KEY (calendar_id, user_id)
);
CREATE TABLE events (
  id uuid PRIMARY KEY,
  calendar_id uuid NOT NULL REFERENCES calendars ON DELETE CASCADE,
  data jsonb NOT NULL,
  -- The number of the calendar when this event last changed. A device asks for what came after the number it knows.
  rev bigint NOT NULL,
  created_by uuid REFERENCES users ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX events_calendar ON events (calendar_id, rev);
-- Events that went to another calendar, so that devices which know only the old one forget them.
CREATE TABLE events_left (
  calendar_id uuid NOT NULL REFERENCES calendars ON DELETE CASCADE,
  event_id uuid NOT NULL,
  rev bigint NOT NULL,
  PRIMARY KEY (calendar_id, event_id)
);
CREATE TABLE guests (
  event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  answer text NOT NULL DEFAULT 'none' CHECK (answer IN ('none', 'yes', 'no', 'maybe')),
  asked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id)
);
CREATE INDEX guests_user ON guests (user_id);
-- Every calendar a person can open, with their strongest right.
CREATE FUNCTION calendars_of(person uuid) RETURNS TABLE (id uuid, role text) LANGUAGE sql STABLE AS $$
  SELECT c.id, 'owner' FROM calendars c WHERE c.owner_id = person
  UNION ALL SELECT c.id, 'editor' FROM calendars c JOIN team_members t ON t.team_id = c.team_id WHERE t.user_id = person
  UNION ALL SELECT p.calendar_id, p.role FROM calendar_people p WHERE p.user_id = person
$$;
