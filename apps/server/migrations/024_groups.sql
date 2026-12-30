-- Groups of an organisation, such as the teachers or one department. What is shared with a group opens for everyone who is in it at that moment.
CREATE TABLE org_groups (
  id uuid PRIMARY KEY,
  org_id uuid NOT NULL REFERENCES orgs ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX org_groups_name ON org_groups (org_id, lower(name));
CREATE TABLE group_people (
  group_id uuid NOT NULL REFERENCES org_groups ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX group_people_user ON group_people (user_id);
CREATE TABLE group_shares (
  group_id uuid NOT NULL REFERENCES org_groups ON DELETE CASCADE,
  file_id uuid REFERENCES files ON DELETE CASCADE,
  folder_id uuid REFERENCES folders ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('viewer', 'editor')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((file_id IS NULL) <> (folder_id IS NULL)),
  UNIQUE (group_id, file_id),
  UNIQUE (group_id, folder_id)
);
CREATE INDEX group_shares_file ON group_shares (file_id) WHERE file_id IS NOT NULL;
CREATE INDEX group_shares_folder ON group_shares (folder_id) WHERE folder_id IS NOT NULL;

-- A group and everything around it stays inside its organisation, whatever way something comes about.
CREATE FUNCTION rule_group_person() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM must_meet((SELECT org_id FROM org_groups WHERE id = NEW.group_id) = (SELECT org_id FROM users WHERE id = NEW.user_id)); RETURN NEW; END $$;
CREATE TRIGGER rule BEFORE INSERT ON group_people FOR EACH ROW EXECUTE FUNCTION rule_group_person();
CREATE FUNCTION rule_group_share() RETURNS trigger LANGUAGE plpgsql AS $$ DECLARE boss uuid := coalesce((SELECT owner_id FROM files WHERE id = NEW.file_id), (SELECT owner_id FROM folders WHERE id = NEW.folder_id)); BEGIN PERFORM must_meet((SELECT org_id FROM org_groups WHERE id = NEW.group_id) = (SELECT org_id FROM users WHERE id = boss) AND (NEW.folder_id IS NULL OR NOT EXISTS (SELECT 1 FROM files f WHERE f.folder_id IN (SELECT id FROM folder_tree(NEW.folder_id)) AND NOT may_meet(f.owner_id, boss)))); RETURN NEW; END $$;
CREATE TRIGGER rule BEFORE INSERT ON group_shares FOR EACH ROW EXECUTE FUNCTION rule_group_share();
-- Whoever leaves is in none of its groups any more, and what was theirs is not shared with them.
CREATE FUNCTION rule_group_leave() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN DELETE FROM group_people WHERE user_id = NEW.id; DELETE FROM group_shares WHERE file_id IN (SELECT id FROM files WHERE owner_id = NEW.id) OR folder_id IN (SELECT id FROM folders WHERE owner_id = NEW.id); RETURN NULL; END $$;
CREATE TRIGGER group_leave AFTER UPDATE OF org_id ON users FOR EACH ROW WHEN (NEW.org_id IS DISTINCT FROM OLD.org_id) EXECUTE FUNCTION rule_group_leave();
CREATE FUNCTION rule_group_file() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN DELETE FROM group_shares s USING org_groups g WHERE g.id = s.group_id AND s.file_id = NEW.id AND g.org_id IS DISTINCT FROM (SELECT org_id FROM users WHERE id = NEW.owner_id); RETURN NULL; END $$;
CREATE TRIGGER group_owner AFTER UPDATE OF owner_id ON files FOR EACH ROW WHEN (NEW.owner_id IS DISTINCT FROM OLD.owner_id) EXECUTE FUNCTION rule_group_file();

-- Both functions as before, with the groups.
CREATE OR REPLACE FUNCTION folders_of(person uuid) RETURNS TABLE (id uuid, role text) LANGUAGE sql STABLE AS $$
  WITH RECURSIVE r AS (
    SELECT x.folder_id, x.role FROM (SELECT s.folder_id, s.role FROM folder_shares s WHERE s.user_id = person UNION ALL SELECT s.folder_id, s.role FROM group_people p JOIN group_shares s ON s.group_id = p.group_id WHERE p.user_id = person AND s.folder_id IS NOT NULL) x
    UNION SELECT f.id, r.role FROM folders f JOIN r ON f.parent_id = r.folder_id
  ) SELECT folder_id, min(role) FROM r GROUP BY folder_id
$$;
CREATE OR REPLACE FUNCTION shares_of(person uuid) RETURNS TABLE (file_id uuid, role text) LANGUAGE sql STABLE AS $$
  SELECT x.file_id, min(x.role) FROM (
    SELECT s.file_id, s.role FROM shares s WHERE s.user_id = person
    UNION ALL SELECT s.file_id, s.role FROM group_people p JOIN group_shares s ON s.group_id = p.group_id WHERE p.user_id = person AND s.file_id IS NOT NULL
    UNION ALL SELECT f.file_id, f.role FROM message_files f JOIN messages m ON m.id = f.message_id WHERE f.role IS NOT NULL AND f.file_id IS NOT NULL AND m.chat_id IN (SELECT c.id FROM chats_of(person) c)
  ) x GROUP BY x.file_id
$$;
