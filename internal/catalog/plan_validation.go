package catalog

import (
	"context"
	"database/sql"
	"encoding/json"
	"time"
)

// ValidatePlans 供整库恢复和合并导入使用。不能仅依赖引用存在，还要核对安装归属与可用库存。
func ValidatePlans(ctx context.Context, tx *sql.Tx) error {
	rows, err := tx.QueryContext(ctx, planSelect)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		p, e := scanPlan(rows)
		if e != nil {
			return e
		}
		if !planPattern.MatchString(p.ID) || !reasonOK(p.Reason) || p.PlanFields.validate() != nil {
			return ErrInvalid
		}
	}
	if err = rows.Err(); err != nil {
		return err
	}
	rows, err = tx.QueryContext(ctx, "SELECT id,updated_at,reason FROM part_reservations")
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id, at, reason string
		if err = rows.Scan(&id, &at, &reason); err != nil {
			return err
		}
		if _, e := time.Parse(time.RFC3339Nano, at); e != nil || !reservationPattern.MatchString(id) || !reasonOK(reason) {
			return ErrInvalid
		}
	}
	if err = rows.Err(); err != nil {
		return err
	}
	// 待审提议可以过期，但身份、引用和提交时的版本基线必须可解析。
	rows, err = tx.QueryContext(ctx, `SELECT diff_json,object_id,object_type,reason,base_rev FROM changes
 WHERE state='待确认' AND action='change_plan'`)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var raw, id, typ, reason string
		var rev int64
		if err = rows.Scan(&raw, &id, &typ, &reason, &rev); err != nil {
			return err
		}
		c, e := planProposal(ctx, tx, raw, id, typ, reason, rev)
		if e != nil {
			return e
		}
		// 保存的 diff 由结构体生成。拒绝重复键及大小写别名，保证引用检查与审批解释一致。
		normalized, e := json.Marshal(c)
		if e != nil || string(normalized) != raw {
			return ErrInvalid
		}
	}
	if err = rows.Err(); err != nil {
		return err
	}
	// 清册与完整备份都包含审计表。核对最近的人工选择，防止仅替换实物编号绕过确认。
	var bad bool
	err = tx.QueryRowContext(ctx, `SELECT EXISTS(
 SELECT 1 FROM hardware_plans p JOIN hosts h ON h.id=p.host_id JOIN objects o ON o.id=h.id
 WHERE o.type<>'host' OR (p.cancelled=0 AND (
 h.kind IN ('虚拟机','容器','LXC') OR (p.category='monitor')<>(h.kind='显示器')
 OR EXISTS(SELECT 1 FROM host_retirements WHERE id=h.id)))
 OR NOT EXISTS(SELECT 1 FROM changes c WHERE c.object_id=p.id AND c.action='change_plan'
  AND c.state='已生效' AND c.base_rev=0 AND c.diff_json->>'action'='save'
  AND c.diff_json->>'host_id'=p.host_id AND c.diff_json->>'$.plan.category'=p.category)
 OR p.target_qty<(SELECT count(*) FROM part_reservations WHERE plan_id=p.id AND state<>'released')
 UNION ALL SELECT 1 FROM part_reservations r JOIN hardware_plans p ON p.id=r.plan_id
 JOIN parts a ON a.id=r.part_id LEFT JOIN part_moves m ON m.id=r.move_id
 WHERE (r.move_id IS NOT NULL AND (m.part_id IS NOT r.part_id OR m.host_id IS NOT p.host_id))
 OR (r.state<>'released' AND (p.cancelled OR p.category IS NOT (a.data_json->>'category')
 OR (r.state='active' AND a.data_json->>'state' IS NOT 'idle')
 OR (r.state IN ('kept','fulfilled') AND (m.removed_at IS NOT NULL OR a.data_json->>'state' IS NOT 'installed'))))
 UNION ALL SELECT 1 FROM part_reservations r WHERE r.state IN ('active','fulfilled') AND (
  SELECT c.diff_json->>'action'='reserve' AND (c.actor_type='user' OR (c.reviewed_by<>'' AND c.reviewed_at<>''))
  FROM changes c WHERE c.object_id=r.plan_id AND c.action='change_plan' AND c.state='已生效'
  AND c.diff_json->>'part_id'=r.part_id ORDER BY c.base_rev DESC LIMIT 1
 ) IS NOT 1
 UNION ALL SELECT 1 FROM part_reservations r WHERE r.state='kept' AND NOT EXISTS(
  SELECT 1 FROM json_each((SELECT c.diff_json FROM changes c WHERE c.object_id=r.plan_id
   AND c.action='change_plan' AND c.state='已生效' AND c.diff_json->>'action'='save'
   ORDER BY c.base_rev DESC LIMIT 1),'$.keep') WHERE key=r.part_id)
 UNION ALL SELECT 1 FROM changes c WHERE (object_type='plan')<>(action='change_plan')
 OR (action='change_plan' AND state='已生效' AND NOT EXISTS(SELECT 1 FROM hardware_plans WHERE id=c.object_id))
 UNION ALL SELECT 1 FROM objects WHERE id GLOB 'plan:*' OR id GLOB 'reservation:*'
 )`).Scan(&bad)
	if err != nil {
		return err
	}
	if bad {
		return ErrInvalid
	}
	return nil
}

// 允许有冲突的提议随备份往返，真正审批时在写事务里重新校验每件实物。
func planProposal(ctx context.Context, tx *sql.Tx, raw, id, typ, reason string, rev int64) (PlanChange, error) {
	c, err := decodePlanChange([]byte(raw))
	if err != nil {
		return c, err
	}
	if typ != "plan" || !planPattern.MatchString(id) || c.ID != id || c.Rev != rev || !reasonOK(reason) {
		return c, ErrInvalid
	}
	var exists bool
	err = tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM hosts WHERE id=?)", c.HostID).Scan(&exists)
	if err == nil && !exists {
		return c, ErrInvalid
	}
	return c, err
}

func (q Query) describePlan(ctx context.Context, f map[string]any) error {
	tx, err := q.Service.Store.DB.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return err
	}
	defer tx.Rollback()
	c, err := decodePlanChange([]byte(str(f["diff_json"])))
	if err != nil {
		return err
	}
	p, err := scanPlan(tx.QueryRowContext(ctx, planSelect+" WHERE id=?", c.ID))
	if err != nil && err != sql.ErrNoRows {
		return err
	}
	if err == nil {
		if err = p.loadUnits(ctx, tx); err != nil {
			return err
		}
		f["base_object"] = p
	}
	f["current_rev"] = p.Rev
	if c.PartID != "" {
		part, e := scanPart(tx.QueryRowContext(ctx, partSelect+" WHERE p.id=?", c.PartID))
		if e != nil && e != sql.ErrNoRows {
			return e
		}
		f["candidate"] = part
		if part.Rev != c.PartRev {
			f["conflicts"] = []string{"rev"}
		}
	}
	var hostRev int64
	if err = tx.QueryRowContext(ctx, "SELECT rev FROM objects WHERE id=?", c.HostID).Scan(&hostRev); err != nil {
		return err
	}
	if hostRev != c.HostRev || p.Rev != c.Rev || p.Cancelled {
		f["conflicts"] = []string{"rev"}
	}
	for id, rev := range c.Keep {
		var current int64
		e := tx.QueryRowContext(ctx, "SELECT rev FROM parts WHERE id=?", id).Scan(&current)
		if e != nil && e != sql.ErrNoRows {
			return e
		}
		if current != rev {
			f["conflicts"] = []string{"rev"}
		}
	}
	return nil
}
