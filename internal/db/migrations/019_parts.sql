-- 实物不是宿主或拓扑节点。整套实付只存一次，成员有独立版本。
CREATE TABLE purchases (
 id TEXT PRIMARY KEY NOT NULL,
 quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 99),
 data_json TEXT NOT NULL CHECK(json_valid(data_json) AND json_type(data_json)='object')
) STRICT;
CREATE TABLE parts (
 id TEXT PRIMARY KEY NOT NULL,
 purchase_id TEXT NOT NULL REFERENCES purchases(id) ON DELETE RESTRICT,
 rev INTEGER NOT NULL DEFAULT 1 CHECK(rev>0),
 data_json TEXT NOT NULL CHECK(json_valid(data_json) AND json_type(data_json)='object')
) STRICT;
CREATE INDEX parts_purchase ON parts(purchase_id);
