-- A school, a clinic or a company. A person is in one at most.
CREATE TABLE orgs (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  rules jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE users ADD COLUMN org_id uuid REFERENCES orgs ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN org_role text NOT NULL DEFAULT 'member' CHECK (org_role IN ('owner', 'admin', 'member'));
-- Whether the account was made for the organisation. Only over such accounts have its administrators power.
ALTER TABLE users ADD COLUMN managed boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN suspended_at timestamptz;
ALTER TABLE users ADD COLUMN must_change boolean NOT NULL DEFAULT false;
CREATE INDEX users_org ON users (org_id) WHERE org_id IS NOT NULL;
CREATE TABLE org_invites (
  id uuid PRIMARY KEY,
  org_id uuid NOT NULL REFERENCES orgs ON DELETE CASCADE,
  token_hash bytea NOT NULL UNIQUE,
  token bytea NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'member')),
  uses_left integer NOT NULL,
  used integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  created_by uuid REFERENCES users ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX org_invites_org ON org_invites (org_id);
-- What happened while somebody was in the organisation. The name stays when the account goes.
ALTER TABLE audit ADD COLUMN org_id uuid REFERENCES orgs ON DELETE CASCADE;
ALTER TABLE audit ADD COLUMN actor text;
CREATE INDEX audit_org ON audit (org_id, id DESC) WHERE org_id IS NOT NULL;

-- Sharing outside an organisation. The rule is kept here, so that no way of sharing can forget it: 'all', 'people' (only named people with accounts, no open addresses) or 'none'.
CREATE FUNCTION outside_rule(person uuid) RETURNS text LANGUAGE sql STABLE AS $$ SELECT coalesce((SELECT o.rules->>'outside' FROM users u JOIN orgs o ON o.id = u.org_id WHERE u.id = person), 'all') $$;
CREATE FUNCTION may_meet(a uuid, b uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT a IS NULL OR b IS NULL OR a = b OR coalesce((SELECT org_id FROM users WHERE id = a) = (SELECT org_id FROM users WHERE id = b), false) OR (outside_rule(a) <> 'none' AND outside_rule(b) <> 'none') $$;
CREATE FUNCTION must_meet(ok boolean) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'outside' USING ERRCODE = 'BO001'; END IF; END $$;
CREATE FUNCTION rule_share() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM must_meet(may_meet((SELECT owner_id FROM files WHERE id = NEW.file_id), NEW.user_id)); RETURN NEW; END $$;
CREATE TRIGGER rule BEFORE INSERT ON shares FOR EACH ROW EXECUTE FUNCTION rule_share();
CREATE FUNCTION rule_folder_share() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM must_meet(may_meet((SELECT owner_id FROM folders WHERE id = NEW.folder_id), NEW.user_id) AND NOT EXISTS (SELECT 1 FROM files f WHERE f.folder_id IN (SELECT id FROM folder_tree(NEW.folder_id)) AND NOT may_meet(f.owner_id, NEW.user_id))); RETURN NEW; END $$;
CREATE TRIGGER rule BEFORE INSERT ON folder_shares FOR EACH ROW EXECUTE FUNCTION rule_folder_share();
-- A file or folder that is put into a folder is seen by everyone who sees that folder. What is made in a folder belongs to the owner of the folder, so only moving can cross a border.
CREATE FUNCTION folder_meets(folder uuid, person uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT NOT EXISTS (SELECT 1 FROM folder_path(folder) p JOIN folders f ON f.id = p.id WHERE NOT may_meet(f.owner_id, person) OR EXISTS (SELECT 1 FROM folder_shares s WHERE s.folder_id = f.id AND NOT may_meet(s.user_id, person)) OR (outside_rule(person) <> 'all' AND EXISTS (SELECT 1 FROM links l WHERE l.folder_id = f.id))) $$;
CREATE FUNCTION rule_file_place() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.folder_id IS NOT NULL THEN PERFORM must_meet(folder_meets(NEW.folder_id, NEW.owner_id)); END IF; RETURN NEW; END $$;
CREATE TRIGGER rule_move BEFORE UPDATE OF folder_id ON files FOR EACH ROW WHEN (NEW.folder_id IS DISTINCT FROM OLD.folder_id) EXECUTE FUNCTION rule_file_place();
CREATE FUNCTION rule_folder_place() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.parent_id IS NOT NULL THEN PERFORM must_meet(folder_meets(NEW.parent_id, NEW.owner_id)); END IF; RETURN NEW; END $$;
CREATE TRIGGER rule_move BEFORE UPDATE OF parent_id ON folders FOR EACH ROW WHEN (NEW.parent_id IS DISTINCT FROM OLD.parent_id) EXECUTE FUNCTION rule_folder_place();
CREATE FUNCTION rule_link() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM must_meet(outside_rule(NEW.created_by) = 'all'); RETURN NEW; END $$;
CREATE TRIGGER rule BEFORE INSERT ON links FOR EACH ROW EXECUTE FUNCTION rule_link();
CREATE FUNCTION rule_team_member() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM must_meet(NOT EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = NEW.team_id AND NOT may_meet(m.user_id, NEW.user_id))); RETURN NEW; END $$;
CREATE TRIGGER rule BEFORE INSERT ON team_members FOR EACH ROW EXECUTE FUNCTION rule_team_member();
CREATE FUNCTION rule_chat_member() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM must_meet(NOT EXISTS (SELECT 1 FROM chat_members m WHERE m.chat_id = NEW.chat_id AND NOT may_meet(m.user_id, NEW.user_id))); RETURN NEW; END $$;
CREATE TRIGGER rule BEFORE INSERT ON chat_members FOR EACH ROW EXECUTE FUNCTION rule_chat_member();
CREATE FUNCTION rule_chat_file() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.role IS NOT NULL THEN PERFORM must_meet(NOT EXISTS (SELECT 1 FROM messages m, LATERAL people_of(m.chat_id) p, files f WHERE m.id = NEW.message_id AND f.id = NEW.file_id AND NOT may_meet(f.owner_id, p.id))); END IF; RETURN NEW; END $$;
CREATE TRIGGER rule BEFORE INSERT ON message_files FOR EACH ROW EXECUTE FUNCTION rule_chat_file();
CREATE FUNCTION rule_calendar_person() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM must_meet(may_meet((SELECT owner_id FROM calendars WHERE id = NEW.calendar_id), NEW.user_id)); RETURN NEW; END $$;
CREATE TRIGGER rule BEFORE INSERT ON calendar_people FOR EACH ROW EXECUTE FUNCTION rule_calendar_person();
CREATE FUNCTION rule_guest() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM must_meet(may_meet((SELECT created_by FROM events WHERE id = NEW.event_id), NEW.user_id)); RETURN NEW; END $$;
CREATE TRIGGER rule BEFORE INSERT ON guests FOR EACH ROW EXECUTE FUNCTION rule_guest();
CREATE FUNCTION rule_feed() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM must_meet(outside_rule(NEW.owner_id) = 'all'); RETURN NEW; END $$;
CREATE TRIGGER rule BEFORE UPDATE OF feed ON calendars FOR EACH ROW WHEN (NEW.feed IS NOT NULL) EXECUTE FUNCTION rule_feed();
