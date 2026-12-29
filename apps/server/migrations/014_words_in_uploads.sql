-- Uploaded files can be found by the words in them. The words stand where those of our own documents stand, in files.body.
-- read_content is the upload whose words were read. It is written before reading begins, so a file that breaks the reader is tried once and not for ever.
ALTER TABLE files ADD COLUMN read_content uuid;
CREATE INDEX files_unread ON files (updated_at) WHERE content_id IS NOT NULL AND read_content IS DISTINCT FROM content_id;
