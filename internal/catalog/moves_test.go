package catalog_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"testing"

	"github.com/CosmoGao/rollbook/internal/auth"
	"github.com/CosmoGao/rollbook/internal/backup"
	"github.com/CosmoGao/rollbook/internal/catalog"
	"gopkg.in/yaml.v3"
)

type bench struct {
	t   *testing.T
	ctx context.Context
	catalog.Service
	q    catalog.Query
	user auth.Principal
}

const oldHost = "host:old"
const newHost = "host:new"

func hardware(t *testing.T) bench {
	ctx, _, s, _, user := serviceSetup(t)
	b := bench{t, ctx, s, catalog.Query{Service: s}, user}
	b.asset("location:site", "location", map[string]any{"kind": "站点"})
	for id, kind := range map[string]string{oldHost: "NAS", newHost: "物理机", "host:vm": "虚拟机", "host:lxc": "LXC", "host:container": "容器"} {
		b.asset(id, "host", map[string]any{"kind": kind, "location_id": "location:site"})
	}
	return b
}

func (b bench) asset(id, typ string, f map[string]any) {
	b.t.Helper()
	if _, err := b.Store.Create(b.ctx, catalog.Object{ID: id, Type: typ, Name: id, Fields: f}, "owner"); err != nil {
		b.t.Fatal(err)
	}
}

func (b bench) kit(kind string, n int) []catalog.Part {
	b.t.Helper()
	raw := fmt.Sprintf(`{"quantity":%d,"part":{"category":"%s","model":"Demo","state":"idle","storage":"柜一"},"purchase":{"amount":"128.00","currency":"CNY"}}`, n, kind)
	x, err := b.SavePart(b.ctx, b.user, "", 0, []byte(raw), "建档", "web", false)
	if err != nil {
		b.t.Fatal(err)
	}
	kit, err := b.q.Parts(b.ctx, b.user, "", "", "", x.(catalog.Part).PurchaseID)
	if err != nil || len(kit.Items) != n {
		b.t.Fatal(err, kit)
	}
	return kit.Items
}

func (b bench) read(p catalog.Part) catalog.Part {
	b.t.Helper()
	items, err := b.q.Parts(b.ctx, b.user, p.ID, "", "", "")
	if err != nil || len(items.Items) != 1 {
		b.t.Fatal(err, items)
	}
	return items.Items[0]
}
func install(p catalog.Part, host, slot string) catalog.Move {
	return catalog.Move{ID: p.ID, Rev: p.Rev, Destination: catalog.Destination{State: "installed", HostID: host, Slot: slot}}
}
func removePart(p catalog.Part, state, storage string) catalog.Move {
	return catalog.Move{ID: p.ID, Rev: p.Rev, Destination: catalog.Destination{State: state, Storage: storage}}
}
func (b bench) batch(retire string, moves ...catalog.Move) []byte {
	b.t.Helper()
	revs := map[string]int64{}
	add := func(id string) {
		if id == "" {
			return
		}
		h, err := b.Store.Get(b.ctx, id)
		if err != nil {
			b.t.Fatal(err)
		}
		revs[id] = h.Rev
	}
	add(retire)
	for _, m := range moves {
		add(b.read(catalog.Part{ID: m.ID}).HostID)
		add(m.HostID)
	}
	raw, err := json.Marshal(catalog.MoveBatch{Moves: moves, HostRevs: revs, RetireHost: retire})
	if err != nil {
		b.t.Fatal(err)
	}
	return raw
}
func (b bench) submit(want error, retire string, moves ...catalog.Move) {
	b.t.Helper()
	_, err := b.MoveParts(b.ctx, b.user, b.batch(retire, moves...), "设备更新", "rest", false)
	if !errors.Is(err, want) {
		b.t.Fatalf("流转 %+v: %+v", moves, err)
	}
}

func TestMoveNASAndRestore(t *testing.T) {
	b := hardware(t)
	disks := b.kit("hdd", 4)
	var moves []catalog.Move
	for i, p := range disks {
		moves = append(moves, install(p, oldHost, fmt.Sprintf("Bay%d", i+1)))
	}
	b.submit(nil, "", moves...)
	for i, p := range disks {
		disks[i] = b.read(p)
	}
	d, err := b.q.AssetDetail(b.ctx, b.user, oldHost)
	if err != nil || len(d.Parts) != 4 {
		t.Fatal(d, err)
	}
	// 整机退役必须逐件选择。两个目标槽位发生冲突，前面已写入的行也要回滚。
	b.submit(catalog.ErrInvalid, oldHost, removePart(disks[0], "idle", "A"))
	moves = []catalog.Move{install(disks[0], newHost, "Bay1"), removePart(disks[2], "idle", "备件柜"), removePart(disks[3], "repair", "维修点"), install(disks[1], newHost, " bay1 ")}
	b.submit(catalog.ErrConflict, oldHost, moves...)
	for _, p := range disks {
		if !reflect.DeepEqual(p, b.read(p)) {
			t.Fatal("冲突后残留状态或历史", b.read(p))
		}
	}
	moves[3].Slot = "Bay2"
	b.submit(nil, oldHost, moves...)
	first := b.read(disks[0])
	if first.HostID != newHost || first.Slot != "Bay1" || len(first.History) != 2 || first.History[0].From.HostID != oldHost || first.History[0].Reason != "设备更新" || first.History[0].At == "" {
		t.Fatal(first)
	}
	if b.read(disks[2]).Data.Storage != "备件柜" || b.read(disks[3]).Data.State != "repair" {
		t.Fatal("去向错误")
	}
	hits, err := b.q.Search(b.ctx, b.user, first.ID)
	if err != nil || len(hits) != 1 || hits[0].HostID != newHost || hits[0].SiteID != "location:site" {
		t.Fatal(hits, err)
	}
	device, err := b.Store.Get(b.ctx, oldHost)
	if err != nil || device.Status != "停用" || device.RetiredAt == "" {
		t.Fatal(device, err)
	}
	up := "在用"
	if _, err = b.Update(b.ctx, b.user, oldHost, device.Rev, catalog.Patch{Status: &up}, "恢复", "web"); !errors.Is(err, catalog.ErrInvalid) {
		t.Fatal(err)
	}
	if _, err = b.ProposeDelete(b.ctx, b.user, oldHost, device.Rev, "删除", "rest"); !errors.Is(err, catalog.ErrInvalid) {
		t.Fatal(err)
	}
	if err = b.DeleteAsset(b.ctx, b.user, oldHost, device.Rev, "删除"); !errors.Is(err, catalog.ErrInvalid) {
		t.Fatal(err)
	}
	b.submit(catalog.ErrInvalid, "", install(b.read(disks[2]), oldHost, "Bay3"))
	b.submit(catalog.ErrInvalid, "", install(b.read(disks[3]), newHost, "Bay3"))
	b.submit(nil, "", removePart(b.read(disks[3]), "idle", "返库"))
	name := "新设备改名"
	if _, err = b.Update(b.ctx, b.user, newHost, first.HostRev, catalog.Patch{Name: &name}, "改名", "web"); err != nil {
		t.Fatal(err)
	}
	first = b.read(first)
	if first.HostName != name || first.History[0].ToName != newHost {
		t.Fatal(first)
	}
	var n int
	if err = b.Store.DB.QueryRow("SELECT count(*) FROM dependencies").Scan(&n); err != nil || n != 0 {
		t.Fatal(n, err)
	}
	s := backup.Service{DB: b.Store.DB}
	for _, kind := range []string{"catalog", "full"} {
		data, err := s.Export(b.ctx, kind)
		if err != nil {
			t.Fatal(err)
		}
		f, _, err := backup.Parse(data)
		if err != nil {
			t.Fatal(err)
		}
		b.submit(nil, "", removePart(first, "idle", "临时位置"))
		if err = s.Restore(b.ctx, f); err != nil {
			t.Fatal(kind, err)
		}
		if got := b.read(first); !reflect.DeepEqual(got, first) {
			t.Fatal(got)
		}
		if got, e := b.Store.Get(b.ctx, oldHost); e != nil || got.RetiredAt != device.RetiredAt {
			t.Fatal(got, e)
		}
		for _, h := range f.Tables["hosts"] {
			if h["id"] == newHost {
				h["kind"] = "虚拟机"
			}
		}
		if err = s.Restore(b.ctx, f); err == nil {
			t.Fatal("恢复到了虚拟机")
		}
		f, _, _ = backup.Parse(data)
		for _, row := range f.Tables["part_moves"] {
			if row["host_id"] == newHost && row["slot"] == "Bay2" {
				row["slot"] = "\tBay1"
			}
		}
		if err = s.Restore(b.ctx, f); !errors.Is(err, catalog.ErrInvalid) || b.read(disks[1]).Slot != "Bay2" {
			t.Fatal("恢复绕过槽位约束或未回滚", err)
		}
		f, _, _ = backup.Parse(data)
		f.Tables["part_moves"] = nil
		if err = s.Restore(b.ctx, f); err == nil {
			t.Fatal("缺少安装记录仍能恢复")
		}
	}
}

func TestBoardPSUAndOffline(t *testing.T) {
	b := hardware(t)
	b.asset("network:lan", "network", map[string]any{"cidr": "192.0.2.0/24", "location_id": "location:site"})
	b.asset("ip:work", "ip", map[string]any{"address": "192.0.2.12", "host_id": oldHost})
	b.asset("service:demo", "service", map[string]any{"host_id": oldHost})
	psu, ram, boards := b.kit("psu", 3), b.kit("memory", 2), b.kit("motherboard", 2)
	cpu, card := b.kit("cpu", 1)[0], b.kit("other", 1)[0]
	b.submit(nil, "", install(psu[0], oldHost, "PSU1"), install(psu[1], oldHost, "PSU2"), install(ram[0], oldHost, "A1"), install(ram[1], newHost, "A1"), install(boards[0], oldHost, "板位"), install(cpu, oldHost, ""), install(card, oldHost, " "))
	if b.read(ram[0]).PurchaseID != b.read(ram[1]).PurchaseID {
		t.Fatal("套装关联丢失")
	}
	keep := b.read(psu[1])
	b.submit(nil, "", install(psu[2], oldHost, "psu1"), removePart(b.read(psu[0]), "repair", "维修点"))
	if p := b.read(keep); p.Rev != keep.Rev || p.Slot != "PSU2" || len(p.History) != 1 {
		t.Fatal(p)
	}
	swap := []catalog.Move{removePart(b.read(boards[0]), "retired", "回收"), install(boards[1], oldHost, "板位")}
	b.submit(catalog.ErrInvalid, "", swap...)
	swap = append(swap, install(b.read(ram[0]), oldHost, "B2"), install(b.read(cpu), oldHost, "CPU1"), removePart(b.read(card), "idle", "备件柜"), install(b.read(psu[1]), oldHost, "PSU2"), install(b.read(psu[2]), oldHost, "PSU1"))
	b.submit(nil, "", swap...)
	if b.read(ram[0]).Slot != "B2" || b.read(card).Data.State != "idle" {
		t.Fatal("换板去向错误")
	}
	detail, err := b.q.Inventory(b.ctx, b.user, "host", oldHost)
	if err != nil || len(detail.Parts) != 5 || !reflect.DeepEqual(detail.Services, []string{"service:demo"}) || !reflect.DeepEqual(detail.IPs, []string{"ip:work"}) {
		t.Fatal(detail, err)
	}
	ip, err := b.Store.Get(b.ctx, "ip:work")
	if err != nil || ip.Fields["address"] != "192.0.2.12" {
		t.Fatal(ip, err)
	}
	rev := b.read(cpu).HostRev
	op, err := b.OfflineHost(b.ctx, b.user, oldHost, rev, catalog.OfflineOptions{}, "临时停用")
	if err != nil {
		t.Fatal(err)
	}
	b.submit(catalog.ErrInvalid, "", install(b.read(card), oldHost, ""))
	if b.read(cpu).HostID != oldHost {
		t.Fatal("停用误拆")
	}
	if res, err := b.RestoreHost(b.ctx, b.user, oldHost, op, "恢复"); err != nil || len(res.Restored) != 1 {
		t.Fatal(res, err)
	}
}

func (b bench) race(left, right []byte) {
	b.t.Helper()
	results := make(chan error, 2)
	for _, batch := range [][]byte{left, right} {
		go func() {
			_, err := b.MoveParts(b.ctx, b.user, batch, "并发", "rest", false)
			results <- err
		}()
	}
	a, c := <-results, <-results
	if !(a == nil && errors.Is(c, catalog.ErrConflict) || c == nil && errors.Is(a, catalog.ErrConflict)) {
		b.t.Fatal(a, c)
	}
}

func TestMoveConcurrentSlot(t *testing.T) {
	b := hardware(t)
	p := b.kit("hdd", 2)
	b.race(b.batch("", install(p[0], oldHost, "A1")), b.batch("", install(p[1], oldHost, " a1 ")))
	installed := 0
	for _, initial := range p {
		got := b.read(initial)
		if got.HostID == oldHost && len(got.History) == 1 && got.Rev == 2 && got.HostRev == 2 {
			installed++
		} else if !reflect.DeepEqual(got, initial) {
			t.Fatal("并发冲突产生额外变化", got)
		}
	}
	if installed != 1 {
		t.Fatal("槽位占用数异常", installed)
	}
}

func TestMoveStockEdit(t *testing.T) {
	b := hardware(t)
	p := b.kit("ssd", 1)[0]
	b.submit(nil, "", removePart(p, "repair", "维修点"))
	p = b.read(p)
	raw := []byte(`{"part":{"category":"ssd","state":"idle","storage":"备件柜"}}`)
	proposed, err := b.SavePart(b.ctx, b.user, p.ID, p.Rev, raw, "修复入库", "rest", true)
	if err != nil || !reflect.DeepEqual(b.read(p), p) {
		t.Fatal("库存提议有误", err)
	}
	if _, err = b.Review(b.ctx, b.user, proposed.(map[string]string)["id"], true); err != nil {
		t.Fatal(err)
	}
	p = b.read(p)
	if len(p.History) != 2 || p.History[0].From.Storage != "维修点" || p.History[0].To.Storage != "备件柜" || p.History[0].Reason != "修复入库" {
		t.Fatal("审批后未记录返库", p)
	}
	b.submit(nil, "", removePart(p, "retired", "回收"))
	if _, err = b.SavePart(b.ctx, b.user, p.ID, p.Rev+1, raw, "再次入库", "rest", false); !errors.Is(err, catalog.ErrInvalid) {
		t.Fatal("普通编辑恢复退役件", err)
	}
}

func TestMoveConflictAndGuards(t *testing.T) {
	b := hardware(t)
	p := b.kit("ssd", 1)[0]
	for _, id := range []string{"host:vm", "host:lxc", "host:container"} {
		b.submit(catalog.ErrInvalid, "", install(p, id, ""))
	}
	b.submit(catalog.ErrInvalid, "", install(p, oldHost, "password=example"))
	raw := b.batch("", install(p, oldHost, "M.2"))
	proposal, err := b.MoveParts(b.ctx, b.user, raw, "提议安装", "rest", true)
	if err != nil {
		t.Fatal(err)
	}
	if b.read(p).Rev != p.Rev {
		t.Fatal("提前写入")
	}
	b.race(raw, b.batch("", install(p, newHost, "M.2")))
	if _, err = b.Review(b.ctx, b.user, proposal.(map[string]string)["id"], true); !errors.Is(err, catalog.ErrConflict) {
		t.Fatal(err)
	}
	p = b.read(p)
	if len(p.History) != 1 {
		t.Fatal(p)
	}
	rows, err := b.q.Changes(b.ctx, b.user, p.ID, "待确认")
	if err != nil || len(rows) != 1 || rows[0].Fields["conflicts"] == nil {
		t.Fatal(rows, err)
	}
	for _, propose := range []bool{false, true} {
		if _, err = b.SavePart(b.ctx, b.user, p.ID, p.Rev, []byte(`{"part":{"category":"ssd","state":"idle"}}`), "绕过", "rest", propose); !errors.Is(err, catalog.ErrInvalid) {
			t.Fatal(err)
		}
	}
	patch := catalog.Patch{Fields: map[string]any{"kind": "虚拟机"}}
	if _, err = b.Propose(b.ctx, b.user, p.HostID, p.HostRev, patch, "改类别", "rest"); !errors.Is(err, catalog.ErrInvalid) {
		t.Fatal(err)
	}
	if _, err = b.Update(b.ctx, b.user, p.HostID, p.HostRev, patch, "改类别", "rest"); !errors.Is(err, catalog.ErrInvalid) {
		t.Fatal(err)
	}
}

func TestPreMovementBackup(t *testing.T) {
	b := hardware(t)
	p := b.kit("memory", 2)[0]
	s := backup.Service{DB: b.Store.DB}
	for _, kind := range []string{"catalog", "full"} {
		data, err := s.Export(b.ctx, kind)
		if err != nil {
			t.Fatal(err)
		}
		f, _, err := backup.Parse(data)
		if err != nil {
			t.Fatal(err)
		}
		delete(f.Tables, "part_moves")
		delete(f.Tables, "host_retirements")
		data, err = yaml.Marshal(f)
		if err != nil {
			t.Fatal(err)
		}
		f, _, err = backup.Parse(data)
		if err != nil {
			t.Fatal(err)
		}
		b.submit(nil, "", install(p, oldHost, ""))
		if _, _, err = s.RestorePreview(b.ctx, f); err != nil {
			t.Fatal(err)
		}
		if err = s.Restore(b.ctx, f); err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(b.read(p), p) {
			t.Fatal("旧备份未恢复原库存")
		}
	}
}

func TestMoveHostConflictAndImports(t *testing.T) {
	b := hardware(t)
	p := b.kit("other", 1)[0]
	b.submit(nil, "", install(p, oldHost, "PCIe 1"))
	p = b.read(p)
	batch := b.batch("", install(p, newHost, "PCIe 2"))
	key := auth.Principal{Level: auth.Propose, KeyID: "audit", KeyName: "inventory"}
	v, err := b.MoveParts(b.ctx, key, batch, "迁移阵列卡", "mcp", false)
	if err != nil {
		t.Fatal(err)
	}
	name := "设备改名"
	if _, err = b.Update(b.ctx, b.user, newHost, 1, catalog.Patch{Name: &name}, "盘点", "rest"); err != nil {
		t.Fatal(err)
	}
	if _, err = b.Review(b.ctx, b.user, v.(map[string]string)["id"], true); !errors.Is(err, catalog.ErrConflict) {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(p, b.read(p)) {
		t.Fatal("过期提议写入历史")
	}
	changes, err := b.q.Changes(b.ctx, b.user, newHost, "待确认")
	if err != nil || len(changes) != 1 || changes[0].Fields["conflicts"] == nil {
		t.Fatal(changes, err)
	}
	for _, raw := range [][]byte{
		[]byte(`{"moves":[{"id":"` + p.ID + `","rev":2,"state":"idle","storage":"password=test"}],"host_revs":{"host:old":2}}`),
		[]byte(`{"retire_host":"host:old","host_revs":{"host:old":2},"moves":[]}`),
	} {
		if _, err = b.MoveParts(b.ctx, key, raw, "提议", "rest", false); !errors.Is(err, catalog.ErrInvalid) {
			t.Fatal(err)
		}
	}
	s := backup.Service{DB: b.Store.DB}
	pending, err := s.Submit(b.ctx, []byte(`schema_version: 1
kind: merge
objects:
 - id: host:old
   type: host
   rev: 2
   name: 试图改成容器
   fields: {kind: 容器}
`), key)
	if err != nil {
		t.Fatal(err)
	}
	if err = s.Review(b.ctx, pending.ID, true, "owner"); err == nil {
		t.Fatal("合并导入篡改已装机设备")
	}
	if !reflect.DeepEqual(p, b.read(p)) {
		t.Fatal("合并失败未回滚")
	}
	// 普通编辑在装机前已被提议，不能在审批时更换设备类别。
	q := b.kit("memory", 1)[0]
	proposal, err := b.Propose(b.ctx, key, newHost, 2, catalog.Patch{Fields: map[string]any{"kind": "容器"}}, "改类型", "mcp")
	if err != nil {
		t.Fatal(err)
	}
	b.submit(nil, "", install(q, newHost, "A1"))
	if _, err = b.Review(b.ctx, b.user, proposal, true); err == nil {
		t.Fatal("审批绕过安装保护")
	}
}

func TestMoveRetirementApproval(t *testing.T) {
	b := hardware(t)
	p := b.kit("psu", 1)[0]
	b.submit(nil, "", install(p, oldHost, "PSU1"))
	p = b.read(p)
	op, err := b.OfflineHost(b.ctx, b.user, oldHost, p.HostRev, catalog.OfflineOptions{}, "停机检查")
	if err != nil {
		t.Fatal(err)
	}
	key := auth.Principal{Level: auth.Write, KeyID: "audit", KeyName: "inventory"}
	v, err := b.MoveParts(b.ctx, key, b.batch(oldHost, removePart(p, "idle", "柜子")), "设备退役", "rest", false)
	if err != nil || v.(map[string]string)["state"] != "待确认" {
		t.Fatal(v, err)
	}
	if _, err = b.Review(b.ctx, b.user, v.(map[string]string)["id"], true); err != nil {
		t.Fatal(err)
	}
	if _, err = b.RestoreHost(b.ctx, b.user, oldHost, op, "尝试恢复"); !errors.Is(err, catalog.ErrConflict) {
		t.Fatal(err)
	}
	if got := b.read(p); got.Data.State != "idle" || got.HostID != "" || len(got.History) != 2 {
		t.Fatal(got)
	}
}

func TestMovePendingHostReferences(t *testing.T) {
	for _, op := range []string{"移装", "空机退役"} {
		t.Run(op, func(t *testing.T) {
			b := hardware(t)
			p := b.kit("hdd", 1)[0]
			b.submit(nil, "", install(p, oldHost, "Bay1"))
			p = b.read(p)
			key := auth.Principal{Level: auth.Propose, KeyID: "inventory", KeyName: "inventory"}
			// 先产生删除申请，验证批准时也会重查此后新增的引用。
			deletion, err := b.ProposeDelete(b.ctx, key, newHost, 1, "撤销建档", "rest")
			if err != nil {
				t.Fatal(err)
			}
			raw := b.batch("", install(p, newHost, "Bay2"))
			if op == "空机退役" {
				raw = b.batch(newHost, []catalog.Move{}...)
			}
			pending, err := b.MoveParts(b.ctx, key, raw, op, "rest", false)
			if err != nil {
				t.Fatal(err)
			}
			change := pending.(map[string]string)["id"]
			check := func(err error) {
				t.Helper()
				var invalid *catalog.ValidationError
				if !errors.As(err, &invalid) || len(invalid.Fields) != 1 || !reflect.DeepEqual(invalid.Fields[0].References, []string{change}) {
					t.Fatal("应列出阻止删除的待审提议", err)
				}
			}
			check(b.DeleteAsset(b.ctx, b.user, newHost, 1, "直接删除"))
			_, err = b.ProposeDelete(b.ctx, key, newHost, 1, "再次申请删除", "rest")
			check(err)
			_, err = b.Review(b.ctx, b.user, deletion, true)
			check(err)
			h, err := b.Store.Get(b.ctx, newHost)
			if err != nil || h.Rev != 1 || h.RetiredAt != "" || !reflect.DeepEqual(b.read(p), p) {
				t.Fatal("待审期间设备或配件被修改", h, err)
			}
			// 驳回后解除引用，原删除申请可生效。旧提议不能再作用于同编号的新设备。
			if _, err = b.Review(b.ctx, b.user, change, false); err != nil {
				t.Fatal(err)
			}
			if _, err = b.Review(b.ctx, b.user, deletion, true); err != nil {
				t.Fatal(err)
			}
			b.asset(newHost, "host", map[string]any{"kind": "NAS", "location_id": "location:site"})
			if _, err = b.Review(b.ctx, b.user, change, true); !errors.Is(err, catalog.ErrConflict) {
				t.Fatal("已驳回提议被重复批准", err)
			}
			h, err = b.Store.Get(b.ctx, newHost)
			if err != nil || h.Rev != 1 || h.RetiredAt != "" || !reflect.DeepEqual(b.read(p), p) {
				t.Fatal("重建设备继承了旧提议", h, err)
			}
		})
	}
}
