package catalog

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"regexp"
	"slices"
	"strings"

	"github.com/CosmoGao/rollbook/internal/auth"
)

// Monitor 和设备共用 rev。单屏采购不进入配件套装计数，保修到期日只在读取时计算。
type Monitor struct {
	State      string   `json:"state"`
	Brand      string   `json:"brand,omitempty"`
	Size       *float64 `json:"size_inches,omitempty"`
	Resolution string   `json:"resolution,omitempty"`
	Refresh    *float64 `json:"refresh_hz,omitempty"`
	Interfaces []string `json:"interfaces,omitempty"`
	Watts      *int     `json:"usb_c_watts,omitempty"`
	Purchase   Purchase `json:"purchase"`
	Warranty
	ReplaceOn     string `json:"replace_on,omitempty"`
	ReplaceReason string `json:"replace_reason,omitempty"`
}

var MonitorStates = []string{"unknown", "in_use", "idle", "repair", "retired"}
var MonitorInterfaces = []string{"HDMI", "DisplayPort", "Mini DisplayPort", "USB-C", "Thunderbolt", "DVI", "VGA", "Mini HDMI", "Micro HDMI", "USB-A"}
var pixels = regexp.MustCompile(`^[1-9][0-9]{0,5}x[1-9][0-9]{0,5}$`)

func decodeMonitor(raw []byte) (Monitor, string, error) {
	var m Monitor
	if CheckSecrets(string(raw)) != nil {
		return m, "", secretField("fields.monitor")
	}
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if d.Decode(&m) != nil || !slices.Contains(MonitorStates, m.State) {
		return m, "", invalidField("fields.monitor", "请检查显示器字段和使用状态", strings.Join(MonitorStates, " / "))
	}
	if m.Size != nil && *m.Size <= 0 {
		return m, "", invalidField("fields.monitor.size_inches", "尺寸必须大于零", "in")
	}
	if m.Refresh != nil && *m.Refresh <= 0 {
		return m, "", invalidField("fields.monitor.refresh_hz", "刷新率必须大于零", "Hz")
	}
	if m.Resolution != "" && !pixels.MatchString(m.Resolution) {
		return m, "", invalidField("fields.monitor.resolution", "请按宽x高填写像素", "3840x2160")
	}
	for i, v := range m.Interfaces {
		if !slices.Contains(MonitorInterfaces, v) || slices.Contains(m.Interfaces[:i], v) {
			return m, "", invalidField("fields.monitor.interfaces", "请选择有效且不重复的接口", strings.Join(MonitorInterfaces, " / "))
		}
	}
	if m.Watts != nil && (*m.Watts < 0 || *m.Watts > 0 && !slices.Contains(m.Interfaces, "USB-C")) {
		return m, "", invalidField("fields.monitor.usb_c_watts", "供电功率须为非负整数，正值需选择 USB-C", "W")
	}
	if !validDay(m.ReplaceOn) {
		return m, "", invalidField("replace_on", "日期无效", "YYYY-MM-DD")
	}
	if err := m.Purchase.Validate(); err != nil {
		return m, "", err
	}
	expires, err := m.Expiry(m.Purchase.Date)
	return m, expires, err
}

// 补录前核对目标设备。恢复及合并时传空 ID，核对导入后的全部显示器。
func validateMonitorMoves(ctx context.Context, tx *sql.Tx, id string) error {
	var change string
	err := tx.QueryRowContext(ctx, `SELECT change_id FROM (`+pendingMoveHosts+`)
 WHERE host_id=?1 OR (?1='' AND host_id IN (SELECT id FROM monitors)) LIMIT 1`, id).Scan(&change)
	if err == sql.ErrNoRows {
		return nil
	}
	if err != nil {
		return err
	}
	return &ValidationError{Fields: []FieldError{{
		Field: "fields.kind", Reason: "请先处理该设备待确认的配件流转提议", References: []string{change},
	}}}
}

func saveMonitor(ctx context.Context, tx *sql.Tx, o *Object) error {
	if o.Type != "host" || str(o.Fields["kind"]) != "显示器" {
		return nil
	}
	raw, err := json.Marshal(o.Fields["monitor"])
	if err != nil {
		return ErrInvalid
	}
	m, expires, err := decodeMonitor(raw)
	if err != nil {
		return err
	}
	raw, err = json.Marshal(m)
	if err != nil {
		return err
	}
	o.WarrantyExpires = expires
	_, err = tx.ExecContext(ctx, `INSERT INTO monitors(id,data_json) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json`, o.ID, string(raw))
	return err
}

func loadMonitor(ctx context.Context, q rowQuerier, o *Object) error {
	var raw []byte
	if err := q.QueryRowContext(ctx, "SELECT data_json FROM monitors WHERE id=?", o.ID).Scan(&raw); err != nil {
		return err
	}
	_, expires, err := decodeMonitor(raw)
	if err != nil {
		return err
	}
	o.WarrantyExpires = expires
	// 与提议基线反序列化出的字段保持相同形态，避免 JSON 键顺序造成伪冲突。
	var fields map[string]any
	if err = json.Unmarshal(raw, &fields); err != nil {
		return err
	}
	o.Fields["monitor"] = fields
	return nil
}

// 新建、修改和审批在同一事务内检查两端，包括手工写入的宿主边。
func validateMonitorLinks(ctx context.Context, tx *sql.Tx) error {
	var bad bool
	err := tx.QueryRowContext(ctx, `SELECT EXISTS(
 SELECT 1 FROM hosts h JOIN monitors m ON h.parent_host_id=m.id
 UNION ALL SELECT 1 FROM services s JOIN monitors m ON s.host_id=m.id
 UNION ALL SELECT 1 FROM dependencies d JOIN monitors m ON m.id IN (d.from_id,d.to_id) WHERE d.kind='宿主'
 )`).Scan(&bad)
	if err != nil {
		return err
	}
	if bad {
		return invalidField("fields.kind", "显示器不能建立宿主关系", "请先核对设备和服务归属")
	}
	return nil
}

// ValidateMonitors 在备份恢复及合并导入事务内校验设备身份、档案及关联关系。
func ValidateMonitors(ctx context.Context, tx *sql.Tx, released map[string]string) error {
	if err := validateMonitorLinks(ctx, tx); err != nil {
		return err
	}
	if err := validateMonitorMoves(ctx, tx, ""); err != nil {
		return err
	}
	var bad bool
	err := tx.QueryRowContext(ctx, `SELECT EXISTS(
 SELECT 1 FROM hosts h LEFT JOIN monitors m ON h.id=m.id WHERE (h.kind='显示器')<>(m.id IS NOT NULL)
 UNION ALL SELECT 1 FROM monitors m LEFT JOIN objects o ON o.id=m.id WHERE o.type IS NOT 'host'
 )`).Scan(&bad)
	if err != nil {
		return err
	}
	if bad {
		return invalidField("fields.monitor", "显示器类别与档案不一致", "请在设备详情补录显示器")
	}
	if err := validateMonitorIPs(ctx, tx, released, ""); err != nil {
		return err
	}
	rows, err := tx.QueryContext(ctx, `SELECT data_json, EXISTS(
 SELECT 1 FROM json_tree(data_json) GROUP BY parent,key HAVING count(*)>1
 ) FROM monitors`)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var raw []byte
		var duplicate bool
		if err = rows.Scan(&raw, &duplicate); err != nil {
			return err
		}
		m, _, err := decodeMonitor(raw)
		if err != nil {
			return err
		}
		// 拒绝重复键和大小写歧义，避免 SQLite 筛选与 Go 读取得到不同的功率。允许键重排。
		canonical, err := json.Marshal(m)
		var actual, expected map[string]any
		if duplicate || err != nil || json.Unmarshal(raw, &actual) != nil || json.Unmarshal(canonical, &expected) != nil || !sameValue(actual, expected) {
			return ErrInvalid
		}
	}
	return rows.Err()
}

type MonitorFilter struct {
	LocationID string `json:"location_id"`
	State      string `json:"state"`
	Resolution string `json:"resolution"`
	Interface  string `json:"interface"`
	MinWatts   *int   `json:"min_usb_c_watts"`
}

func (q Query) Monitors(ctx context.Context, p auth.Principal, f MonitorFilter) ([]Object, error) {
	if err := auth.Authorize(p, auth.View, ""); err != nil {
		return nil, err
	}
	if strings.EqualFold(f.Resolution, "4K") {
		f.Resolution = "3840x2160"
	}
	if (f.State != "" && !slices.Contains(MonitorStates, f.State)) ||
		(f.Resolution != "" && !pixels.MatchString(f.Resolution)) ||
		(f.MinWatts != nil && *f.MinWatts < 0) {
		return nil, ErrInvalid
	}
	var items []Object
	err := q.collect(ctx, p, `SELECT m.id FROM monitors m JOIN hosts h ON m.id=h.id JOIN objects o ON o.id=h.id
 WHERE (?1='' OR h.location_id=?1) AND (?2='' OR m.data_json->>'state'=?2)
 AND (?2<>'idle' OR o.status='在用')
 AND (?3='' OR m.data_json->>'resolution'=?3)
 AND (?4='' OR EXISTS(SELECT 1 FROM json_each(m.data_json,'$.interfaces') WHERE value=?4 COLLATE NOCASE))
 AND (?5 IS NULL OR m.data_json->>'usb_c_watts'>=?5) ORDER BY o.name,m.id`,
		[]any{f.LocationID, f.State, f.Resolution, f.Interface, f.MinWatts}, &items)
	if err != nil {
		return nil, err
	}
	return q.withContexts(ctx, items)
}
