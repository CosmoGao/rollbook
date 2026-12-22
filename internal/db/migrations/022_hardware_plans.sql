-- 每台设备每季度按类别汇总一条有效需求。更换提醒不直接生成需求。
CREATE TABLE hardware_plans (
 id TEXT PRIMARY KEY NOT NULL,
 rev INTEGER NOT NULL CHECK(rev>0),
 host_id TEXT NOT NULL REFERENCES hosts(id) ON DELETE RESTRICT,
 category TEXT NOT NULL,
 planned_on TEXT NOT NULL,
 target_qty INTEGER NOT NULL CHECK(target_qty BETWEEN 0 AND 9999),
 unit_price TEXT NOT NULL,
 currency TEXT NOT NULL,
 reason TEXT NOT NULL,
 cancelled INTEGER NOT NULL DEFAULT 0 CHECK(cancelled IN (0,1))
) STRICT;
CREATE UNIQUE INDEX hardware_plan_quarter ON hardware_plans(
 host_id,category,substr(planned_on,1,4),(CAST(substr(planned_on,6,2) AS INTEGER)-1)/3
) WHERE cancelled=0;

-- 沿用具体到已装实物。同一计划中一件只能抵扣一次，跨计划最多一处有效预留。
CREATE TABLE part_reservations (
 id TEXT PRIMARY KEY NOT NULL,
 plan_id TEXT NOT NULL REFERENCES hardware_plans(id) ON DELETE RESTRICT,
 part_id TEXT NOT NULL REFERENCES parts(id) ON DELETE RESTRICT,
 state TEXT NOT NULL CHECK(state IN ('kept','active','fulfilled','released')),
 move_id TEXT REFERENCES part_moves(id) ON DELETE RESTRICT,
 updated_at TEXT NOT NULL,
 reason TEXT NOT NULL,
 CHECK(state='released' OR (state='active')=(move_id IS NULL))
) STRICT;
CREATE UNIQUE INDEX reservation_stock ON part_reservations(part_id) WHERE state='active';
CREATE UNIQUE INDEX reservation_fulfilled ON part_reservations(part_id) WHERE state='fulfilled';
CREATE UNIQUE INDEX reservation_unit ON part_reservations(plan_id,part_id) WHERE state<>'released';
CREATE INDEX reservation_part ON part_reservations(part_id,state);
CREATE INDEX reservation_plan ON part_reservations(plan_id);
