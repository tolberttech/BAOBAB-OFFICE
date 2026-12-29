-- Whether people of the same teams may see when somebody is busy. Never with what.
ALTER TABLE users ADD COLUMN shows_busy boolean NOT NULL DEFAULT false;
