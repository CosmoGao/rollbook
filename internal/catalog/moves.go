package catalog

import (
	"context"
	"database/sql"
	"encoding/json"
	"slices"
	"strings"
	"time"

	"github.com/CosmoGao/rollbook/internal/audit"
	"github.com/CosmoGao/rollbook/internal/auth"
)

type Destination struct {
	State   string `json:"state"`
	Storage string `json:"storage,omitempty"`
	HostID  string `json:"host_id,omitempty"`
	Slot    string `json:"slot,omitempty"`
}

type Move struct {
	ID  string `json:"id"`
	Rev int64  `json:"rev"`
	Destination
}

type MoveBatch struct {
	Moves      []Move           `json:"moves"`
	HostRevs   map[string]int64 `json:"host_revs,omitempty"`
	RetireHost string           `json:"retire_host,omitempty"`
}

// 流转提议的主对象可能是配件。按 host_revs 的键查找全部来源、目标和退役设备。
const pendingMoveHosts = `SELECT c.id AS change_id, h.key AS host_id, h.value AS host_rev
 FROM changes c CROSS JOIN json_each(c.diff_json,'$.host_revs') h
 WHERE c.action='move_parts' AND c.state='待确认'`

type PartMove struct {
	Rev      int64       `json:"rev"`
	At       string      `json:"moved_at"`
	Reason   string      `json:"reason"`
	From     Destination `json:"from"`
	FromName string      `json:"from_name,omitempty"`
	To       Destination `json:"to"`
	ToName   string      `json:"to_name,omitempty"`
}

func partHistory(ctx context.Context, q offlineQuerier, id string) ([]PartMove, error) {
	rows, err := q.QueryContext(ctx, `SELECT part_rev,moved_at,reason,from_state,from_storage,
 lag(coalesce(host_id,''),1,'') OVER seq,lag(host_name,1,'') OVER seq,lag(slot,1,'') OVER seq,
 state,storage,coalesce(host_id,''),host_name,slot FROM part_moves WHERE part_id=?
 WINDOW seq AS (ORDER BY part_rev) ORDER BY part_rev DESC`, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []PartMove
	for rows.Next() {
		var m PartMove
		if err = rows.Scan(&m.Rev, &m.At, &m.Reason, &m.From.State, &m.From.Storage, &m.From.HostID, &m.FromName, &m.From.Slot, &m.To.State, &m.To.Storage, &m.To.HostID, &m.ToName, &m.To.Slot); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func physical(kind string) bool {
	return slices.Contains(hostKinds, kind) && !slices.Contains([]string{"虚拟机", "LXC", "容器", "显示器"}, kind)
}

func checkTransition(before PartData, dest Destination) error {
	if !slices.Contains([]string{"installed", "idle", "repair", "retired"}, dest.State) {
		return invalidField("state", "字段值不符合模型约束", "installed / idle / repair / retired")
	}
	if before.State == "retired" {
		return invalidField("state", "退役件不可再次流转，请核对实物状态", "")
	}
	if dest.State == "installed" {
		if dest.HostID == "" || dest.Storage != "" || before.State == "repair" {
			return invalidField("host_id", "请先返库，再选择在用实体设备安装", "")
		}
	} else if dest.HostID != "" || dest.Slot != "" {
		return invalidField("slot", "未装机的配件不能指定设备或槽位", "")
	}
	return nil
}

func closeMove(ctx context.Context, tx *sql.Tx, id, now string) error {
	_, err := tx.ExecContext(ctx, "UPDATE part_moves SET removed_at=? WHERE part_id=? AND removed_at IS NULL", now, id)
	return err
}

func recordMove(ctx context.Context, tx *sql.Tx, before Part, dest Destination, name, reason, now string) error {
	id, err := newID("move:")
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO part_moves(id,part_id,part_rev,moved_at,reason,from_state,from_storage,state,storage,host_id,host_name,slot)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, id, before.ID, before.Rev+1, now, reason, before.Data.State, before.Data.Storage, dest.State, dest.Storage, null(dest.HostID), name, dest.Slot)
	if err != nil && strings.Contains(err.Error(), "part_moves_slot") {
		return &ConflictError{Fields: []FieldError{{Field: "slot", Reason: "槽位已被占用，请核对设备和槽位", References: []string{dest.HostID, dest.Slot}}}}
	}
	if err != nil {
		return storageError(err, Object{})
	}
	return moveReservations(ctx, tx, before, dest, id, now, reason)
}

func (b MoveBatch) target() (string, string, int64) {
	if b.RetireHost != "" {
		return b.RetireHost, "host", b.HostRevs[b.RetireHost]
	}
	if len(b.Moves) > 0 {
		return b.Moves[0].ID, "part", b.Moves[0].Rev
	}
	return "", "", 0
}

// MoveParts 提议在保存点内完整试跑，审批时以相同校验重新执行。
func (s Service) MoveParts(ctx context.Context, p auth.Principal, raw []byte, reason, via string, propose bool) (any, error) {
	var b MoveBatch
	if err := decodePartJSON(raw, &b); err != nil {
		return nil, err
	}
	pending := propose || (!p.IsUser() && (p.Level == auth.Propose || b.RetireHost != ""))
	op := auth.Update
	if pending {
		op = auth.ProposeChange
	}
	if err := auth.Authorize(p, op, ""); err != nil {
		return nil, err
	}
	if !reasonOK(reason) || via == "" {
		return nil, ErrInvalid
	}
	tx, err := s.Store.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if pending {
		if _, err = tx.ExecContext(ctx, "SAVEPOINT move_trial"); err != nil {
			return nil, err
		}
	}
	if err = applyMoves(ctx, tx, b, actorName(p), reason); err != nil {
		return nil, err
	}
	state := "已生效"
	if pending {
		if _, err = tx.ExecContext(ctx, "ROLLBACK TO move_trial; RELEASE move_trial"); err != nil {
			return nil, err
		}
		state = "待确认"
	}
	id, typ, rev := b.target()
	change, err := audit.AppendTx(ctx, tx, audit.Entry{ObjectID: id, ObjectType: typ, Action: "move_parts", Diff: b, Actor: p, Via: via, Reason: reason, State: state, BaseRev: rev})
	if err != nil {
		return nil, err
	}
	return map[string]string{"id": change, "object_id": id, "state": state}, tx.Commit()
}

func applyMoves(ctx context.Context, tx *sql.Tx, b MoveBatch, actor, reason string) error {
	if !reasonOK(reason) || (len(b.Moves) == 0 && b.RetireHost == "") {
		return ErrInvalid
	}
	before := make(map[string]Part)
	touched := make(map[string]bool)
	checkAll := make(map[string]bool)
	if b.RetireHost != "" {
		touched[b.RetireHost] = true
		checkAll[b.RetireHost] = true
	}
	for i := range b.Moves {
		m := &b.Moves[i]
		m.Slot = strings.TrimSpace(m.Slot)
		if _, dup := before[m.ID]; dup || m.Rev < 1 || !partPattern.MatchString(m.ID) {
			return ErrInvalid
		}
		p, err := scanPart(tx.QueryRowContext(ctx, partSelect+" WHERE p.id=?", m.ID))
		if err != nil {
			return err
		}
		if p.Rev != m.Rev {
			return ErrConflict
		}
		if err = checkTransition(p.Data, m.Destination); err != nil {
			return err
		}
		before[m.ID] = p
		if p.HostID != "" {
			touched[p.HostID] = true
			if p.Data.Category == "motherboard" && m.HostID != p.HostID {
				checkAll[p.HostID] = true
			}
		}
		if m.HostID != "" {
			// 新板进入已有主板的设备时，不能只上报新板而跳过旧板核对。
			if p.Data.Category == "motherboard" && p.HostID != m.HostID {
				var hasBoard bool
				err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM part_moves m JOIN parts p ON p.id=m.part_id
    WHERE m.host_id=? AND m.removed_at IS NULL AND p.data_json->>'category'='motherboard')`, m.HostID).Scan(&hasBoard)
				if err != nil {
					return err
				}
				if hasBoard {
					checkAll[m.HostID] = true
				}
			}
			touched[m.HostID] = true
		}
	}
	if len(touched) != len(b.HostRevs) {
		return invalidField("host_revs", "请提供所有原设备和目标设备的当前版本", "")
	}
	hosts := map[string]Object{}
	for id := range touched {
		h, err := get(ctx, tx, id)
		if err != nil {
			return err
		}
		if h.Type != "host" || !physical(str(h.Fields["kind"])) {
			return invalidField("host_id", "请使用实体设备", "")
		}
		if h.Rev != b.HostRevs[id] {
			return ErrConflict
		}
		if h.RetiredAt != "" {
			return invalidField("host_id", "设备已退役", "")
		}
		hosts[id] = h
	}
	for _, m := range b.Moves {
		if m.HostID != "" && (hosts[m.HostID].Status != "在用" || m.HostID == b.RetireHost) {
			return invalidField("host_id", "不能装入停用、计划中或退役设备", "")
		}
	}
	now := time.Now().UTC().Format(time.RFC3339Nano)
	// 全部先释放再写入，允许同批交换槽位，与提交顺序无关。
	for id := range before {
		if err := closeMove(ctx, tx, id, now); err != nil {
			return err
		}
	}
	for id := range checkAll {
		var missing string
		err := tx.QueryRowContext(ctx, "SELECT part_id FROM part_moves WHERE host_id=? AND removed_at IS NULL LIMIT 1", id).Scan(&missing)
		if err == nil {
			return &ValidationError{Fields: []FieldError{{Field: "moves", Reason: "换板或退役前须逐件确认去向和槽位", References: []string{missing}}}}
		}
		if err != sql.ErrNoRows {
			return err
		}
	}
	for _, m := range b.Moves {
		p := before[m.ID]
		if err := recordMove(ctx, tx, p, m.Destination, hosts[m.HostID].Name, reason, now); err != nil {
			return err
		}
		p.Data.State = m.State
		p.Data.Storage = m.Storage
		data, _ := json.Marshal(p.Data)
		if _, err := tx.ExecContext(ctx, "UPDATE parts SET data_json=?,rev=rev+1 WHERE id=?", string(data), m.ID); err != nil {
			return err
		}
	}
	for id, h := range hosts {
		if id == b.RetireHost {
			if err := retirePlans(ctx, tx, id, reason, now); err != nil {
				return err
			}
			h.Status = "停用"
			if _, err := tx.ExecContext(ctx, "INSERT INTO host_retirements(id,retired_at,reason) VALUES(?,?,?)", id, now, reason); err != nil {
				return err
			}
		}
		if _, err := tx.ExecContext(ctx, "UPDATE objects SET status=?,rev=rev+1,updated_at=?,updated_by=? WHERE id=?", h.Status, now, actor, id); err != nil {
			return err
		}
	}
	return nil
}

// validateHardwareHost 也用于普通编辑，防止把已装机或已退役的设备改为实例。
func validateHardwareHost(ctx context.Context, tx *sql.Tx, o Object) error {
	var retired, used bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM host_retirements WHERE id=?),
 EXISTS(SELECT 1 FROM part_moves WHERE host_id=?)`, o.ID, o.ID).Scan(&retired, &used); err != nil {
		return err
	}
	if !physical(str(o.Fields["kind"])) {
		var planned bool
		if err := tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM hardware_plans WHERE host_id=? AND cancelled=0 AND category<>'monitor')", o.ID).Scan(&planned); err != nil {
			return err
		}
		if planned {
			return invalidField("kind", "变更设备类别前请先取消季度计划", "")
		}
	}
	if retired && o.Status != "停用" {
		return invalidField("status", "已退役设备不可恢复", "停用")
	}
	if (retired || used) && !physical(str(o.Fields["kind"])) {
		return invalidField("kind", "有装拆记录的设备必须保留实体身份", "")
	}
	return nil
}

// ValidateHardwareHosts 合并导入可修改设备，但不能改变有装拆记录的实体身份或恢复退役设备。
func ValidateHardwareHosts(ctx context.Context, tx *sql.Tx) error {
	rows, err := tx.QueryContext(ctx, `SELECT h.kind,o.type,o.status,r.id IS NOT NULL,
 EXISTS(SELECT 1 FROM part_moves m WHERE m.host_id=h.id AND m.removed_at IS NULL)
 FROM hosts h JOIN objects o ON h.id=o.id LEFT JOIN host_retirements r ON h.id=r.id
 WHERE r.id IS NOT NULL OR EXISTS(SELECT 1 FROM part_moves m WHERE m.host_id=h.id)`)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var kind, typ, status string
		var retired, active bool
		if err = rows.Scan(&kind, &typ, &status, &retired, &active); err != nil {
			return err
		}
		if !physical(kind) || typ != "host" || retired && (status != "停用" || active) {
			return ErrInvalid
		}
	}
	return rows.Err()
}

// 恢复时核对每件配件的历史连续性、状态及当前去向。
func validateMoves(ctx context.Context, tx *sql.Tx) error {
	if err := ValidateHardwareHosts(ctx, tx); err != nil {
		return err
	}
	// SQLite 的 trim 默认只识别普通空格，恢复时也要遵守写入时的空白规则。
	rows, err := tx.QueryContext(ctx, `SELECT slot,reason,moved_at FROM part_moves
 UNION ALL SELECT '',reason,retired_at FROM host_retirements`)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var slot, reason, at string
		if err := rows.Scan(&slot, &reason, &at); err != nil {
			return err
		}
		if _, err := time.Parse(time.RFC3339Nano, at); err != nil || strings.TrimSpace(slot) != slot || !reasonOK(reason) {
			return ErrInvalid
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	var bad bool
	err = tx.QueryRowContext(ctx, `WITH seq AS (
 SELECT *,lag(state) OVER w AS prev_state,lag(storage) OVER w AS prev_storage,
 lead(moved_at) OVER w AS next_at FROM part_moves WINDOW w AS (PARTITION BY part_id ORDER BY part_rev))
 SELECT EXISTS(SELECT 1 FROM seq m JOIN parts p ON p.id=m.part_id
 WHERE m.part_rev>p.rev OR removed_at IS NOT next_at OR
 (prev_state IS NULL AND from_state='installed') OR
 (prev_state IS NOT NULL AND (from_state<>prev_state OR from_storage<>prev_storage)) OR
 (from_state='repair' AND state='installed') OR
 (next_at IS NULL AND (state IS NOT (p.data_json->>'state') OR storage<>coalesce(p.data_json->>'storage',''))))
 OR EXISTS(SELECT 1 FROM parts p WHERE p.data_json->>'state'='installed' AND NOT EXISTS(
 SELECT 1 FROM part_moves m WHERE m.part_id=p.id AND m.removed_at IS NULL AND m.host_id IS NOT NULL))`).Scan(&bad)
	if err != nil {
		return err
	}
	if bad {
		return ErrInvalid
	}
	return nil
}
