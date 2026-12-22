package catalog

import (
	"context"
	"database/sql"
	"encoding/json"
	"regexp"
	"time"

	"github.com/CosmoGao/rollbook/internal/audit"
	"github.com/CosmoGao/rollbook/internal/auth"
)

type PlanChange struct {
	Action  string           `json:"action"`
	ID      string           `json:"id"`
	Rev     int64            `json:"rev"`
	HostID  string           `json:"host_id"`
	HostRev int64            `json:"host_rev"`
	Plan    *PlanFields      `json:"plan,omitempty"`
	Keep    map[string]int64 `json:"keep,omitempty"`
	PartID  string           `json:"part_id,omitempty"`
	PartRev int64            `json:"part_rev,omitempty"`
}

var planPattern = regexp.MustCompile(`^plan:[a-f0-9]{32}$`)
var reservationPattern = regexp.MustCompile(`^reservation:[a-f0-9]{32}$`)

func (f PlanFields) validate() error {
	_, part := PartSpecs[f.Category]
	if !part && f.Category != "monitor" && f.Category != "device" {
		return ErrInvalid
	}
	if f.PlannedOn == "" || !validDay(f.PlannedOn) {
		return invalidField("planned_on", "日期无效", "YYYY-MM-DD")
	}
	if f.TargetQty < 0 || f.TargetQty > 9999 || (!part && f.TargetQty > 1) {
		return invalidField("target_qty", "字段值不符合模型约束", "0–9999 / 0–1")
	}
	return (Purchase{Amount: f.UnitPrice, Currency: f.Currency}).Validate()
}

func decodePlanChange(raw []byte) (PlanChange, error) {
	var c PlanChange
	if err := decodePartJSON(raw, &c); err != nil {
		return c, err
	}
	var required struct {
		Rev  *int64 `json:"rev"`
		Plan *struct {
			Target *int `json:"target_qty"`
		} `json:"plan"`
	}
	if json.Unmarshal(raw, &required) != nil || required.Rev == nil || c.Rev < 0 || c.HostID == "" || c.HostRev < 1 {
		return c, ErrInvalid
	}
	switch c.Action {
	case "save":
		if c.Plan == nil || required.Plan.Target == nil || c.PartID != "" || c.PartRev != 0 || len(c.Keep) > c.Plan.TargetQty {
			return c, ErrInvalid
		}
		if err := c.Plan.validate(); err != nil {
			return c, err
		}
		for id, rev := range c.Keep {
			if !partPattern.MatchString(id) || rev < 1 {
				return c, ErrInvalid
			}
		}
	case "reserve", "release", "cancel":
		if c.Plan != nil || c.Keep != nil || c.Rev == 0 {
			return c, ErrInvalid
		}
		if c.Action == "cancel" {
			if c.PartID != "" || c.PartRev != 0 {
				return c, ErrInvalid
			}
		} else if !partPattern.MatchString(c.PartID) || c.PartRev < 1 {
			return c, ErrInvalid
		}
	default:
		return c, ErrInvalid
	}
	return c, nil
}

// API Key 的预留始终需要网页人工确认。试跑回滚后只写待审记录。
func (s Service) ChangePlan(ctx context.Context, p auth.Principal, raw []byte, reason, via string, propose bool) (any, error) {
	c, err := decodePlanChange(raw)
	if err != nil {
		return nil, err
	}
	pending := propose || (!p.IsUser() && (p.Level == auth.Propose || c.Action == "reserve"))
	op := auth.Update
	if pending {
		op = auth.ProposeChange
	}
	if err = auth.Authorize(p, op, ""); err != nil {
		return nil, err
	}
	if !reasonOK(reason) || via == "" || (c.ID == "") != (c.Rev == 0) {
		return nil, ErrInvalid
	}
	if c.ID == "" {
		c.ID, err = newID("plan:")
		if err != nil {
			return nil, err
		}
	}
	tx, err := s.Store.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if pending {
		if _, err = tx.ExecContext(ctx, "SAVEPOINT plan_trial"); err != nil {
			return nil, err
		}
	}
	if err = applyPlan(ctx, tx, c, reason); err != nil {
		return nil, err
	}
	state := "已生效"
	if pending {
		if _, err = tx.ExecContext(ctx, "ROLLBACK TO plan_trial; RELEASE plan_trial"); err != nil {
			return nil, err
		}
		state = "待确认"
	}
	id, err := audit.AppendTx(ctx, tx, audit.Entry{ObjectID: c.ID, ObjectType: "plan", Action: "change_plan", Diff: c, Actor: p, Via: via, Reason: reason, State: state, BaseRev: c.Rev})
	if err != nil {
		return nil, err
	}
	if !pending && c.Action == "reserve" {
		if err = recordReservationBase(ctx, tx, id, c); err != nil {
			return nil, err
		}
	}
	return map[string]string{"id": id, "object_id": c.ID, "state": state}, tx.Commit()
}

// 只在预留生效时写审计快照，保存点试跑生成的预留编号不能作为确认依据。
func recordReservationBase(ctx context.Context, tx *sql.Tx, changeID string, c PlanChange) error {
	var snapshot string
	err := tx.QueryRowContext(ctx, `SELECT json_object('reservation_id',r.id,'part',json(p.data_json))
 FROM part_reservations r JOIN parts p ON p.id=r.part_id
 WHERE r.plan_id=? AND r.part_id=? AND r.state='active'`, c.ID, c.PartID).Scan(&snapshot)
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, "UPDATE changes SET base_object_json=? WHERE id=?", snapshot, changeID)
	return err
}

func applyPlan(ctx context.Context, tx *sql.Tx, c PlanChange, reason string) error {
	if !planPattern.MatchString(c.ID) || !reasonOK(reason) {
		return ErrInvalid
	}
	h, err := get(ctx, tx, c.HostID)
	if err != nil {
		return err
	}
	if h.Type != "host" || h.Rev != c.HostRev {
		return ErrConflict
	}
	var p HardwarePlan
	if c.Rev > 0 {
		p, err = scanPlan(tx.QueryRowContext(ctx, planSelect+" WHERE id=?", c.ID))
		if err != nil {
			return err
		}
		if p.HostID != h.ID || p.Cancelled || p.Rev != c.Rev {
			return ErrConflict
		}
		if err = p.loadUnits(ctx, tx); err != nil {
			return err
		}
	}
	now := time.Now().UTC().Format(time.RFC3339Nano)
	if c.Action == "cancel" {
		return cancelPlan(ctx, tx, c.ID, reason, now)
	}
	if c.Action == "save" {
		f := c.Plan
		kind := str(h.Fields["kind"])
		if h.RetiredAt != "" || (f.Category == "monitor" && kind != "显示器") || (f.Category != "monitor" && !physical(kind)) {
			return invalidField("host_id", "请选择对应类别且未退役的设备", "")
		}
		if c.Rev == 0 {
			_, err = tx.ExecContext(ctx, `INSERT INTO hardware_plans(id,rev,host_id,category,planned_on,target_qty,unit_price,currency,reason) VALUES(?,1,?,?,?,?,?,?,?)`, c.ID, h.ID, f.Category, f.PlannedOn, f.TargetQty, f.UnitPrice, f.Currency, reason)
		} else {
			if p.Category != f.Category {
				return ErrInvalid
			}
			if len(c.Keep)+p.ReuseQty > f.TargetQty {
				return invalidField("target_qty", "请先释放多余预留或调整沿用数量", "")
			}
			_, err = tx.ExecContext(ctx, `UPDATE hardware_plans SET rev=rev+1,planned_on=?,target_qty=?,unit_price=?,currency=?,reason=? WHERE id=?`, f.PlannedOn, f.TargetQty, f.UnitPrice, f.Currency, reason, c.ID)
		}
		if err != nil {
			return storageError(err, Object{})
		}
		return saveKept(ctx, tx, c, p.Reservations, reason, now)
	}
	part, err := scanPart(tx.QueryRowContext(ctx, partSelect+" WHERE p.id=?", c.PartID))
	if err != nil {
		return err
	}
	if part.Rev != c.PartRev {
		return ErrConflict
	}
	if c.Action == "reserve" {
		if p.Shortage == 0 || part.ReservedFor != "" || part.Data.State != "idle" || part.Data.Category != p.Category || h.RetiredAt != "" {
			return &ConflictError{Fields: []FieldError{{Field: "part_id", Reason: "请核对采购缺口、类别及可用库存"}}}
		}
		if err = addUnit(ctx, tx, c.ID, c.PartID, "active", nil, reason, now); err != nil {
			return err
		}
	} else {
		if part.ReservedFor != c.ID {
			return ErrConflict
		}
		if _, err = tx.ExecContext(ctx, `UPDATE part_reservations SET state='released',reason=?,updated_at=? WHERE part_id=? AND state='active'`, reason, now, c.PartID); err != nil {
			return err
		}
	}
	if _, err = tx.ExecContext(ctx, "UPDATE parts SET rev=rev+1 WHERE id=?", c.PartID); err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, "UPDATE hardware_plans SET rev=rev+1 WHERE id=?", c.ID)
	return err
}

func addUnit(ctx context.Context, tx *sql.Tx, plan, part, state string, move any, reason, now string) error {
	id, err := newID("reservation:")
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO part_reservations(id,plan_id,part_id,state,move_id,reason,updated_at) VALUES(?,?,?,?,?,?,?)`, id, plan, part, state, move, reason, now)
	return storageError(err, Object{})
}

func saveKept(ctx context.Context, tx *sql.Tx, c PlanChange, existing []Reservation, reason, now string) error {
	kept := map[string]bool{}
	for _, r := range existing {
		if r.State != "kept" {
			continue
		}
		if c.Keep[r.PartID] > 0 {
			kept[r.PartID] = true
			continue
		}
		if _, err := tx.ExecContext(ctx, "UPDATE part_reservations SET state='released',reason=?,updated_at=? WHERE id=?", reason, now, r.ID); err != nil {
			return err
		}
	}
	for part, rev := range c.Keep {
		var move string
		err := tx.QueryRowContext(ctx, `SELECT m.id FROM part_moves m JOIN parts p ON p.id=m.part_id WHERE m.part_id=? AND p.rev=? AND m.host_id=? AND m.removed_at IS NULL AND p.data_json->>'category'=?`, part, rev, c.HostID, c.Plan.Category).Scan(&move)
		if err == sql.ErrNoRows {
			return ErrConflict
		}
		if err != nil {
			return err
		}
		if !kept[part] {
			if err = addUnit(ctx, tx, c.ID, part, "kept", move, reason, now); err != nil {
				return err
			}
		}
	}
	return nil
}

func cancelPlan(ctx context.Context, tx *sql.Tx, id, reason, now string) error {
	if _, err := tx.ExecContext(ctx, `UPDATE parts SET rev=rev+1 WHERE id IN (SELECT part_id FROM part_reservations WHERE plan_id=? AND state='active')`, id); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE part_reservations SET state='released',reason=?,updated_at=? WHERE plan_id=? AND state<>'released'`, reason, now, id); err != nil {
		return err
	}
	_, err := tx.ExecContext(ctx, `UPDATE hardware_plans SET rev=rev+1,cancelled=1 WHERE id=?`, id)
	return err
}

// 每一次装拆都经此处。换槽沿用新安装记录，离开原机则撤销抵扣。
func moveReservations(ctx context.Context, tx *sql.Tx, before Part, d Destination, move, now, reason string) error {
	if before.ReservedFor == "" && before.HostID == "" {
		return nil
	}
	if before.ReservedFor != "" {
		// 只换存放位置，不释放预留。
		if d.State == "idle" {
			return nil
		}
		if d.State == "installed" && d.HostID != before.ReservedHost {
			return &ConflictError{Fields: []FieldError{{Field: "host_id", Reason: "配件已为其他设备预留，请先取消预留", References: []string{before.ReservedFor}}}}
		}
	}
	if _, err := tx.ExecContext(ctx, `UPDATE hardware_plans SET rev=rev+1 WHERE id IN
 (SELECT plan_id FROM part_reservations WHERE part_id=? AND state<>'released')`, before.ID); err != nil {
		return err
	}
	if d.State == "installed" && (d.HostID == before.HostID || d.HostID == before.ReservedHost) {
		_, err := tx.ExecContext(ctx, `UPDATE part_reservations SET
 state=CASE WHEN state='active' THEN 'fulfilled' ELSE state END,move_id=?,reason=?,updated_at=?
 WHERE part_id=? AND state<>'released'`, move, reason, now, before.ID)
		return err
	}
	_, err := tx.ExecContext(ctx, `UPDATE part_reservations SET state='released',reason=?,updated_at=?
 WHERE part_id=? AND state<>'released'`, reason, now, before.ID)
	return err
}

func retirePlans(ctx context.Context, tx *sql.Tx, host, reason, now string) error {
	rows, err := tx.QueryContext(ctx, "SELECT id FROM hardware_plans WHERE host_id=? AND cancelled=0", host)
	if err != nil {
		return err
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		if err = rows.Scan(&id); err != nil {
			return err
		}
		ids = append(ids, id)
	}
	if err = rows.Err(); err != nil {
		return err
	}
	for _, id := range ids {
		if err = cancelPlan(ctx, tx, id, reason, now); err != nil {
			return err
		}
	}
	return nil
}
