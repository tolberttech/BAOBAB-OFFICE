-- Whether the status in Teams follows calls and the calendar by itself.
ALTER TABLE users ADD COLUMN status_follows boolean NOT NULL DEFAULT true;
