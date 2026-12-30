-- Rooms and things that an organisation lends to its members: a hall, a projector, a car.
CREATE TABLE rooms (
  id uuid PRIMARY KEY,
  org_id uuid NOT NULL REFERENCES orgs ON DELETE CASCADE,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('room', 'thing')),
  place text NOT NULL DEFAULT '',
  seats integer,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX rooms_name ON rooms (org_id, lower(name));
-- What an event has booked. `missing` are the days, by the start they have in the event, on which somebody else had it already.
CREATE TABLE event_rooms (
  event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES rooms ON DELETE CASCADE,
  missing jsonb NOT NULL DEFAULT '[]',
  PRIMARY KEY (event_id, room_id)
);
CREATE INDEX event_rooms_room ON event_rooms (room_id);
-- Whoever goes from an organisation gives back what they booked. Kept here, so that no way of going can forget it.
CREATE FUNCTION rooms_back() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN WITH back AS (DELETE FROM event_rooms x USING rooms r, events e WHERE r.id = x.room_id AND r.org_id = OLD.org_id AND e.id = x.event_id AND e.created_by = OLD.id RETURNING e.id, e.calendar_id), stepped AS (UPDATE calendars c SET rev = rev + 1 WHERE c.id IN (SELECT calendar_id FROM back) RETURNING c.id, c.rev) UPDATE events e SET rev = s.rev FROM stepped s WHERE e.calendar_id = s.id AND e.id IN (SELECT id FROM back); RETURN NEW; END $$;
CREATE TRIGGER rooms_back AFTER UPDATE OF org_id ON users FOR EACH ROW WHEN (OLD.org_id IS NOT NULL AND NEW.org_id IS DISTINCT FROM OLD.org_id) EXECUTE FUNCTION rooms_back();
