-- Where a form may be shown inside another website: nowhere (null), everywhere (empty), or only on the websites named.
ALTER TABLE forms ADD COLUMN frames text[];
