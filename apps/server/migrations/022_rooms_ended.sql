-- An administrator may end a booking: single days, or all of them. The event keeps the room by name and says who ended it and why.
ALTER TABLE event_rooms ADD COLUMN ended jsonb NOT NULL DEFAULT '[]';
ALTER TABLE event_rooms ADD COLUMN over boolean NOT NULL DEFAULT false;
ALTER TABLE event_rooms ADD COLUMN ended_by text;
ALTER TABLE event_rooms ADD COLUMN ended_why text NOT NULL DEFAULT '';
