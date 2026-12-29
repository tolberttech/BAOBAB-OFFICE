-- How many unfinished tasks stand before this one.
ALTER TABLE tasks ADD COLUMN waits integer NOT NULL DEFAULT 0;
