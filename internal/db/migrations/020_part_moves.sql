-- 每行是一次流转后的去向，下一次流转关闭上一行。旧件首次流转前没有历史。
CREATE TABLE part_moves (
 id TEXT PRIMARY KEY NOT NULL,
 part_id TEXT NOT NULL REFERENCES parts(id) ON DELETE RESTRICT,
 part_rev INTEGER NOT NULL CHECK(part_rev > 1),
 moved_at TEXT NOT NULL CHECK(julianday(moved_at) IS NOT NULL),
 removed_at TEXT,
 reason TEXT NOT NULL CHECK(length(trim(reason))>0),
 from_state TEXT NOT NULL CHECK(from_state IN ('idle','installed','repair')),
 from_storage TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('idle','installed','repair','retired')),
 storage TEXT NOT NULL,
 host_id TEXT REFERENCES hosts(id) ON DELETE RESTRICT,
 host_name TEXT NOT NULL,
 slot TEXT NOT NULL,
 CHECK((state='installed' AND host_id IS NOT NULL AND storage='') OR
       (state<>'installed' AND host_id IS NULL AND host_name='' AND slot='')),
 UNIQUE(part_id,part_rev)
) STRICT;
CREATE UNIQUE INDEX part_moves_current ON part_moves(part_id) WHERE removed_at IS NULL;
CREATE UNIQUE INDEX part_moves_slot ON part_moves(host_id,lower(trim(slot)))
 WHERE removed_at IS NULL AND host_id IS NOT NULL AND trim(slot)<>'';
CREATE INDEX part_moves_host ON part_moves(host_id,removed_at);

-- 退役是永久标记，与可恢复的停用快照分离。
CREATE TABLE host_retirements (
 id TEXT PRIMARY KEY NOT NULL REFERENCES hosts(id) ON DELETE RESTRICT,
 retired_at TEXT NOT NULL CHECK(julianday(retired_at) IS NOT NULL),
 reason TEXT NOT NULL CHECK(length(trim(reason))>0)
) STRICT;
