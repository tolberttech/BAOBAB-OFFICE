-- Notebooks: a new kind of file.
ALTER TABLE files DROP CONSTRAINT files_kind_check;
ALTER TABLE files ADD CONSTRAINT files_kind_check CHECK (kind IN ('document', 'spreadsheet', 'presentation', 'form', 'plan', 'notebook', 'file'));
