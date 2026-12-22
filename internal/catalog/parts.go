package catalog

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"maps"
	"math/big"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/CosmoGao/rollbook/internal/audit"
	"github.com/CosmoGao/rollbook/internal/auth"
)

// Purchase 保存整笔实付的十进制文本。空串为未知，0 为已知免费。
type Purchase struct {
	Date     string `json:"date,omitempty"`
	Amount   string `json:"amount,omitempty"`
	Currency string `json:"currency,omitempty"`
}

type Warranty struct {
	Months int    `json:"warranty_months,omitempty"`
	Until  string `json:"warranty_until,omitempty"`
}

type PartData struct {
	Category string            `json:"category"`
	State    string            `json:"state"`
	Brand    string            `json:"brand,omitempty"`
	Model    string            `json:"model,omitempty"`
	Serial   string            `json:"serial,omitempty"`
	Storage  string            `json:"storage,omitempty"`
	Specs    map[string]string `json:"specs,omitempty"`
	Warranty
	ReplaceOn     string `json:"replace_on,omitempty"`
	ReplaceReason string `json:"replace_reason,omitempty"`
}

type Part struct {
	ReservedFor  string     `json:"reserved_for,omitempty"`
	ReservedHost string     `json:"reserved_host,omitempty"`
	ReservedOn   string     `json:"reserved_on,omitempty"`
	HostID       string     `json:"host_id,omitempty"`
	HostName     string     `json:"host_name,omitempty"`
	HostRev      int64      `json:"host_rev,omitempty"`
	Slot         string     `json:"slot,omitempty"`
	History      []PartMove `json:"history,omitempty"`
	ID           string     `json:"id"`
	Rev          int64      `json:"rev"`
	Data         PartData   `json:"part"`
	PurchaseID   string     `json:"purchase_id"`
	Purchase     Purchase   `json:"purchase"`
	Quantity     int        `json:"quantity"`
	Expires      string     `json:"expires,omitempty"`
}

type PartChange struct {
	Part     PartData  `json:"part"`
	Purchase *Purchase `json:"purchase,omitempty"`
	Quantity int       `json:"quantity,omitempty"`
}

var (
	amountPattern   = regexp.MustCompile(`^(0|[1-9][0-9]{0,14})(\.[0-9]{1,2})?$`)
	currencyPattern = regexp.MustCompile(`^[A-Z]{3}$`)
	partPattern     = regexp.MustCompile(`^part:[a-f0-9]{12}-[0-9]{2}$`)
)

func validDay(s string) bool {
	if s == "" {
		return true
	}
	d, err := time.Parse(time.DateOnly, s)
	return err == nil && d.Year() > 0
}

func (p Purchase) Validate() error {
	if !validDay(p.Date) {
		return invalidField("date", "日期无效", "YYYY-MM-DD")
	}
	if p.Amount != "" && !amountPattern.MatchString(p.Amount) {
		return invalidField("amount", "金额须为非负数，最多两位小数", "0.00")
	}
	if (p.Amount != "" || p.Currency != "") && !currencyPattern.MatchString(p.Currency) {
		return invalidField("currency", "请填写三位大写币种代码", "CNY / USD")
	}
	return nil
}

// Expiry 显式截止日优先。按自然月加到同日，目标月缺少该日则取月末。
func (w Warranty) Expiry(start string) (string, error) {
	if w.Months < 0 || w.Months > 1200 {
		return "", invalidField("warranty_months", "字段值不符合模型约束", "0–1200")
	}
	if !validDay(w.Until) {
		return "", invalidField("warranty_until", "日期无效", "YYYY-MM-DD")
	}
	if w.Until != "" || start == "" || w.Months == 0 {
		return w.Until, nil
	}
	d, err := time.Parse(time.DateOnly, start)
	if err != nil {
		return "", ErrInvalid
	}
	last := time.Date(d.Year(), d.Month()+time.Month(w.Months)+1, 0, 0, 0, 0, 0, time.UTC)
	if last.Year() > 9999 {
		return "", invalidField("warranty_months", "日期无效", "≤ 9999-12-31")
	}
	return last.AddDate(0, 0, min(0, d.Day()-last.Day())).Format(time.DateOnly), nil
}

// PartSpecs 同时用于写入校验和 MCP 参数说明。数值规格使用表中固定单位。
var PartSpecs = map[string][]string{
	"hdd":         {"capacity_gb", "size", "interface", "protocol"},
	"ssd":         {"capacity_gb", "size", "interface", "protocol"},
	"memory":      {"capacity_gb", "generation", "speed_mts", "form", "ecc", "buffer"},
	"psu":         {"watts", "form", "connectors", "redundant"},
	"motherboard": {"form", "chipset", "socket", "memory_type", "memory_slots", "m2", "sata"},
	"cpu":         {"socket", "cores", "threads", "power"},
	"other":       {"description"},
}

// 数值规格与固定单位共用于校验及筛选。槽数、接口数等计数不带单位。
var numericPartSpecs = map[string]string{
	"capacity_gb": "gb", "watts": "w", "speed_mts": "mt/s",
	"memory_slots": "", "m2": "", "sata": "", "cores": "", "threads": "",
}

func (d PartData) validate() error {
	keys, ok := PartSpecs[d.Category]
	if !ok {
		return invalidField("category", "字段值不符合模型约束", "hdd / ssd / memory / psu / motherboard / cpu / other")
	}
	if !slices.Contains([]string{"idle", "repair", "retired", "installed"}, d.State) {
		return invalidField("state", "字段值不符合模型约束", "idle / repair / retired / installed")
	}
	if !validDay(d.ReplaceOn) {
		return invalidField("replace_on", "日期无效", "YYYY-MM-DD")
	}
	for k, v := range d.Specs {
		if !slices.Contains(keys, k) {
			return invalidField("specs", "规格与类别不符", strings.Join(keys, ", "))
		}
		if strings.TrimSpace(v) == "" {
			return invalidField(k, "字段值不符合模型约束", "非空字符串")
		}
		if k == "ecc" || k == "redundant" {
			if v != "yes" && v != "no" {
				return invalidField(k, "字段值不符合模型约束", "yes / no")
			}
		}
		if _, numeric := numericPartSpecs[k]; numeric {
			n, e := strconv.ParseUint(v, 10, 32)
			if e != nil || (n == 0 && !slices.Contains([]string{"memory_slots", "m2", "sata"}, k)) {
				return invalidField(k, "请输入有效的规格整数", "")
			}
		}
	}
	if d.Specs["cores"] != "" && d.Specs["threads"] != "" {
		cores, _ := strconv.Atoi(d.Specs["cores"])
		threads, _ := strconv.Atoi(d.Specs["threads"])
		if threads < cores {
			return invalidField("threads", "线程数不能小于核心数", "")
		}
	}
	return nil
}

func decodePartJSON(raw []byte, dest any) error {
	if CheckSecrets(string(raw)) != nil {
		return secretField("part")
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if dec.Decode(dest) != nil || dec.Decode(new(any)) != io.EOF {
		return ErrInvalid
	}
	return nil
}

// 预留期间允许修改存放位置和保修信息，但不能替换已确认的实物或规格。
func (d PartData) sameHardware(other PartData) bool {
	return d.Category == other.Category && d.Model == other.Model && d.Brand == other.Brand &&
		d.Serial == other.Serial && maps.Equal(d.Specs, other.Specs)
}

func (p *Part) validate() error {
	if !partPattern.MatchString(p.ID) || p.PurchaseID != purchaseFor(p.ID) || p.Quantity < 1 || p.Quantity > 99 {
		return ErrInvalid
	}
	index, _ := strconv.Atoi(p.ID[len(p.ID)-2:])
	if index < 1 || index > p.Quantity {
		return ErrInvalid
	}
	if err := p.Data.validate(); err != nil {
		return err
	}
	if err := p.Purchase.Validate(); err != nil {
		return err
	}
	var err error
	p.Expires, err = p.Data.Expiry(p.Purchase.Date)
	return err
}

// part:<12 位采购随机码>-<两位序号>。调用前已校验编号格式。
func purchaseFor(id string) string {
	code, _, _ := strings.Cut(strings.TrimPrefix(id, "part:"), "-")
	return "purchase:" + code
}

const partSelect = `SELECT p.id,p.rev,p.data_json,b.id,b.quantity,b.data_json,
 coalesce(m.host_id,''),coalesce(o.name,''),coalesce(o.rev,0),coalesce(m.slot,''),coalesce(r.plan_id,''),coalesce(h.host_id,''),coalesce(h.planned_on,''),
 p.data_json->>'category',p.data_json->>'state'
 FROM parts p LEFT JOIN part_reservations r ON r.part_id=p.id AND r.state='active'
 LEFT JOIN hardware_plans h ON h.id=r.plan_id JOIN purchases b ON p.purchase_id=b.id
 LEFT JOIN part_moves m ON m.part_id=p.id AND m.removed_at IS NULL LEFT JOIN objects o ON m.host_id=o.id`

func scanPart(row interface{ Scan(...any) error }) (Part, error) {
	var p Part
	var data, buy []byte
	var category, state string
	if err := row.Scan(&p.ID, &p.Rev, &data, &p.PurchaseID, &p.Quantity, &buy, &p.HostID, &p.HostName, &p.HostRev, &p.Slot, &p.ReservedFor, &p.ReservedHost, &p.ReservedOn, &category, &state); err != nil {
		return p, err
	}
	if err := decodePartJSON(data, &p.Data); err != nil {
		return p, err
	}
	if err := decodePartJSON(buy, &p.Purchase); err != nil {
		return p, err
	}
	// SQL 库存筛选与 Go 校验必须读取相同的字段，防止备份中的重复键产生歧义。
	if p.Data.Category != category || p.Data.State != state || (p.ReservedFor != "" && state != "idle") {
		return p, ErrInvalid
	}
	if (p.Data.State == "installed") != (p.HostID != "") {
		return p, ErrInvalid
	}
	err := p.validate()
	return p, err
}

// ValidateParts 在恢复事务内检查整套数量、成员编号、日期与按类别约束。
func ValidateParts(ctx context.Context, tx *sql.Tx) error {
	var bad int
	if err := tx.QueryRowContext(ctx, `SELECT count(*) FROM purchases b WHERE quantity<>(SELECT count(*) FROM parts p WHERE p.purchase_id=b.id)`).Scan(&bad); err != nil {
		return err
	}
	if bad != 0 {
		return ErrInvalid
	}
	// 避免导入同名通用对象将实物挂到宿主或依赖上。
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM objects WHERE id GLOB 'part:*' OR id GLOB 'purchase:*'").Scan(&bad); err != nil {
		return err
	}
	if bad != 0 {
		return ErrInvalid
	}
	if err := validatePartRows(ctx, tx, partSelect); err != nil {
		return err
	}
	return validateMoves(ctx, tx)
}

func validatePartRows(ctx context.Context, tx *sql.Tx, stmt string, args ...any) error {
	rows, err := tx.QueryContext(ctx, stmt, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		if _, err := scanPart(rows); err != nil {
			return err
		}
	}
	return rows.Err()
}

type PartList struct {
	Items   []Part            `json:"items"`
	Totals  map[string]string `json:"totals"`
	Unknown int               `json:"unknown_purchases"`
}

// 明确的数值条件只比较对应规格，避免型号、其他字段或相邻容量污染采购合计。
func partMatcher(term string) func(Part) bool {
	term = strings.ToLower(strings.TrimSpace(term))
	key, value, keyed := strings.Cut(term, "=")
	key, value = strings.TrimSpace(key), strings.TrimSpace(value)
	if !keyed {
		for k, unit := range numericPartSpecs {
			if unit == "" || !strings.HasSuffix(term, unit) {
				continue
			}
			number := strings.TrimSpace(strings.TrimSuffix(term, unit))
			if _, err := strconv.ParseUint(number, 10, 64); err == nil {
				key, value, keyed = k, number, true
				break
			}
		}
	}
	if _, numeric := numericPartSpecs[key]; keyed && numeric {
		want, err := strconv.ParseUint(value, 10, 32)
		if err != nil {
			return func(Part) bool { return false }
		}
		return func(item Part) bool {
			v, ok := item.Data.Specs[key]
			if !ok {
				return false
			}
			got, err := strconv.ParseUint(v, 10, 32)
			return err == nil && got == want
		}
	}
	contains := func(v string) bool { return strings.Contains(strings.ToLower(v), term) }
	return func(item Part) bool {
		d := item.Data
		if term == "" || contains(item.ID) || contains(item.PurchaseID) || contains(d.Brand+" "+d.Model) ||
			contains(item.HostName) || contains(item.Slot) || contains(item.HostID) || contains(d.Serial) || contains(d.Storage) || contains(d.Category) {
			return true
		}
		for k, v := range d.Specs {
			if unit := numericPartSpecs[k]; contains(k+"="+v) || (unit != "" && contains(v+" "+unit)) {
				return true
			}
		}
		return false
	}
}

func (q Query) Parts(ctx context.Context, p auth.Principal, id, category, state, term string) (PartList, error) {
	return q.PartsAt(ctx, p, id, category, state, term, "")
}

func (q Query) PartsAt(ctx context.Context, p auth.Principal, id, category, state, term, hostID string) (PartList, error) {
	result := PartList{Items: []Part{}, Totals: map[string]string{}}
	if err := auth.Authorize(p, auth.View, ""); err != nil {
		return result, err
	}
	tx, err := q.Service.Store.DB.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	rows, err := tx.QueryContext(ctx, partSelect+` WHERE (?='' OR p.id=?) AND (?='' OR json_extract(p.data_json,'$.category')=?) AND (?='' OR json_extract(p.data_json,'$.state')=?) AND (?='' OR m.host_id=?) ORDER BY b.rowid DESC,p.id`, id, id, category, category, state, state, hostID, hostID)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	seen := map[string]bool{}
	totals := map[string]*big.Rat{}
	matches := partMatcher(term)
	for rows.Next() {
		item, err := scanPart(rows)
		if err != nil {
			return result, err
		}
		if !matches(item) {
			continue
		}
		result.Items = append(result.Items, item)
		if seen[item.PurchaseID] {
			continue
		}
		seen[item.PurchaseID] = true
		buy := item.Purchase
		if buy.Amount == "" {
			result.Unknown++
			continue
		}
		if totals[buy.Currency] == nil {
			totals[buy.Currency] = new(big.Rat)
		}
		amount, _ := new(big.Rat).SetString(buy.Amount)
		totals[buy.Currency].Add(totals[buy.Currency], amount)
	}
	for code, value := range totals {
		result.Totals[code] = value.FloatString(2)
	}
	if err = rows.Err(); err != nil {
		return result, err
	}
	if id != "" && len(result.Items) == 1 {
		result.Items[0].History, err = partHistory(ctx, tx, id)
		if err != nil {
			return result, err
		}
	}
	return result, tx.Commit()
}

// SavePart 创建时先分配整套编号，提议只保留首件编号，审批按相同规则展开。
func (s Service) SavePart(ctx context.Context, p auth.Principal, id string, rev int64, raw []byte, reason, via string, propose bool) (any, error) {
	op := auth.Update
	if propose || (!p.IsUser() && p.Level == auth.Propose) {
		op = auth.ProposeChange
	}
	if err := auth.Authorize(p, op, ""); err != nil {
		return nil, err
	}
	if !reasonOK(reason) || via == "" || rev < 0 || (rev == 0) != (id == "") {
		return nil, ErrInvalid
	}
	if id == "" {
		key, err := newID("")
		if err != nil {
			return nil, err
		}
		id = "part:" + key[:12] + "-01"
	}
	tx, err := s.Store.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	pending := op == auth.ProposeChange
	item, change, err := applyPart(ctx, tx, id, rev, raw, pending, reason)
	if err != nil {
		return nil, err
	}
	state := "已生效"
	if pending {
		state = "待确认"
	}
	changeID, err := audit.AppendTx(ctx, tx, audit.Entry{ObjectID: id, ObjectType: "part", Action: "save_part", Diff: change, Actor: p, Via: via, Reason: reason, State: state, BaseRev: rev})
	if err != nil {
		return nil, err
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	if pending {
		return map[string]string{"id": changeID, "object_id": id, "state": state}, nil
	}
	return item, nil
}

func applyPart(ctx context.Context, tx *sql.Tx, id string, rev int64, raw []byte, preview bool, reason string) (Part, PartChange, error) {
	var change PartChange
	var item Part
	if !partPattern.MatchString(id) || rev < 0 {
		return item, change, ErrInvalid
	}
	if err := decodePartJSON(raw, &change); err != nil {
		return item, change, err
	}
	if rev == 0 {
		if !strings.HasSuffix(id, "-01") || change.Quantity < 1 || change.Quantity > 99 {
			return item, change, invalidField("quantity", "字段值不符合模型约束", "1–99")
		}
		if change.Quantity > 1 && change.Part.Serial != "" {
			return item, change, invalidField("serial", "套装建档后请逐件填写序列号", "")
		}
		item = Part{ID: id, PurchaseID: purchaseFor(id), Quantity: change.Quantity}
		var exists bool
		if err := tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM purchases WHERE id=?)", item.PurchaseID).Scan(&exists); err != nil {
			return item, change, err
		}
		if exists {
			return item, change, ErrConflict
		}
	} else {
		if change.Quantity != 0 {
			return item, change, ErrInvalid
		}
		var err error
		item, err = scanPart(tx.QueryRowContext(ctx, partSelect+" WHERE p.id=?", id))
		if err != nil {
			return item, change, err
		}
		if item.Rev != rev {
			return item, change, ErrConflict
		}
	}
	before := item
	if item.ReservedFor != "" {
		if change.Part.State == "idle" && !change.Part.sameHardware(item.Data) {
			return item, change, invalidField("part", "修改预留件规格前请先取消预留", "")
		}
		if change.Part.State != "idle" {
			item.ReservedFor = ""
			item.ReservedHost = ""
			item.ReservedOn = ""
		}
	}
	if change.Part.State == "installed" || before.Data.State == "installed" {
		if before.Data.State != "installed" || change.Part.State != "installed" || change.Part.Storage != "" || change.Part.Category != before.Data.Category {
			return item, change, invalidField("state", "请通过装拆操作变更已装配件，变更类别前需先拆下", "")
		}
	}
	moved := rev > 0 && (change.Part.State != before.Data.State || change.Part.Storage != before.Data.Storage)
	dest := Destination{State: change.Part.State, Storage: change.Part.Storage}
	if moved {
		if err := checkTransition(before.Data, dest); err != nil {
			return item, change, err
		}
	}
	item.Data = change.Part
	purchaseChanged := change.Purchase != nil && *change.Purchase != item.Purchase
	if change.Purchase != nil {
		item.Purchase = *change.Purchase
	}
	if err := item.validate(); err != nil {
		return item, change, err
	}
	if preview {
		return item, change, nil
	}
	data, _ := json.Marshal(item.Data)
	buy, _ := json.Marshal(item.Purchase)
	item.Rev++
	if moved {
		now := time.Now().UTC().Format(time.RFC3339Nano)
		if err := closeMove(ctx, tx, id, now); err != nil {
			return item, change, err
		}
		if err := recordMove(ctx, tx, before, dest, "", reason, now); err != nil {
			return item, change, err
		}
	}
	if rev == 0 {
		if _, err := tx.ExecContext(ctx, "INSERT INTO purchases(id,quantity,data_json) VALUES(?,?,?)", item.PurchaseID, item.Quantity, string(buy)); err != nil {
			return item, change, err
		}
		for i := 1; i <= item.Quantity; i++ {
			if _, err := tx.ExecContext(ctx, "INSERT INTO parts(id,purchase_id,data_json) VALUES(?,?,?)", fmt.Sprintf("%s%02d", strings.TrimSuffix(id, "01"), i), item.PurchaseID, string(data)); err != nil {
				return item, change, err
			}
		}
	} else {
		if _, err := tx.ExecContext(ctx, "UPDATE parts SET data_json=?,rev=rev+1 WHERE id=?", string(data), id); err != nil {
			return item, change, err
		}
		if purchaseChanged {
			if _, err := tx.ExecContext(ctx, "UPDATE purchases SET data_json=? WHERE id=?", string(buy), item.PurchaseID); err != nil {
				return item, change, err
			}
			if _, err := tx.ExecContext(ctx, "UPDATE parts SET rev=rev+1 WHERE purchase_id=? AND id<>?", item.PurchaseID, id); err != nil {
				return item, change, err
			}
			if err := validatePartRows(ctx, tx, partSelect+" WHERE p.purchase_id=?", item.PurchaseID); err != nil {
				return item, change, err
			}
		}
	}
	return item, change, nil
}
