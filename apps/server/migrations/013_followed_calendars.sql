-- Calendars that follow an address on the internet. The address can hold a secret, so it is encrypted.
ALTER TABLE calendars ADD COLUMN source bytea;
ALTER TABLE calendars ADD COLUMN source_zone text;
-- What the other server said about its file, to ask only for changes.
ALTER TABLE calendars ADD COLUMN source_tag text;
ALTER TABLE calendars ADD COLUMN source_modified text;
ALTER TABLE calendars ADD COLUMN source_read_at timestamptz;
ALTER TABLE calendars ADD COLUMN source_next_at timestamptz;
ALTER TABLE calendars ADD COLUMN source_trouble text;
ALTER TABLE calendars ADD COLUMN source_fails integer NOT NULL DEFAULT 0;
CREATE INDEX calendars_source ON calendars (source_next_at) WHERE source IS NOT NULL;
