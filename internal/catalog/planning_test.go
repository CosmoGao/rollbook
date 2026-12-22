package catalog_test

import (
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

func (b bench) quarter() catalog.QuarterlyList {
	b.t.Helper()
	l, err := b.q.Quarterly(b.ctx, b.user, "2027-01-01", "", "")
	if err != nil {
		b.t.Fatal(err)
	}
	return l
}

func (b bench) plan(c catalog.PlanChange) string {
	b.t.Helper()
	raw, _ := json.Marshal(c)
	result, err := b.ChangePlan(b.ctx, b.user, raw, "设备更新", "web", false)
	if err != nil {
		b.t.Fatal(c, err)
	}
	return result.(map[string]string)["object_id"]
}
func demand(host, category string, qty int) catalog.PlanChange {
	return catalog.PlanChange{Action: "save", HostID: host, HostRev: 1, Plan: &catalog.PlanFields{Category: category, TargetQty: qty, PlannedOn: "2027-03-31", Currency: "CNY", UnitPrice: "350"}}
}
func reserve(id, host string, p catalog.Part) catalog.PlanChange {
	return catalog.PlanChange{Action: "reserve", ID: id, Rev: 1, HostID: host, HostRev: 1, PartID: p.ID, PartRev: p.Rev}
}

func TestQuarterReview(t *testing.T) {
	b := hardware(t)
	for i, until := range []string{"", "2026-12-30", "2026-12-31", "2027-03-31", "2027-04-01"} {
		raw := fmt.Sprintf(`{"quantity":1,"part":{"category":"memory","state":"idle","model":"%d","warranty_until":"%s","replace_on":"%s","specs":{"capacity_gb":"32"}}}`, i, until, until)
		if _, err := b.SavePart(b.ctx, b.user, "", 0, []byte(raw), "盘点", "web", false); err != nil {
			t.Fatal(err)
		}
	}
	l, err := b.q.Quarterly(b.ctx, b.user, "2026-12-31", "memory", "32GB")
	if err != nil || l.Start != "2026-10-01" || l.End != "2026-12-31" || l.Through != "2027-03-31" || len(l.Spares) != 5 || len(l.Reviews) != 5 || len(l.Totals) != 0 || len(l.Plans) != 0 {
		t.Fatal(l, err)
	}
	for _, r := range l.Reviews {
		want := map[string]string{"0": "unknown", "1": "expired", "2": "expiring_soon", "3": "expiring_soon", "4": "in_warranty"}
		if r.Warranty != want[r.Name] || r.ThisQuarter != (r.Name == "1" || r.Name == "2") {
			t.Error(r)
		}
	}
	if _, err = b.q.Quarterly(b.ctx, b.user, "2027-02-29", "", ""); !errors.Is(err, catalog.ErrInvalid) {
		t.Fatal(err)
	}
	b.asset("host:screen", "host", monitorFields(65, 144))
	screen := demand("host:screen", "monitor", 1)
	screen.Plan.Currency = "USD"
	screen.Plan.UnitPrice = "199.99"
	b.plan(screen)
	raw, _ := json.Marshal(screen)
	if _, err = b.ChangePlan(b.ctx, b.user, raw, "重复", "web", false); !errors.Is(err, catalog.ErrConflict) {
		t.Fatal(err)
	}
	b.plan(demand(newHost, "memory", 2))
	p := demand(oldHost, "psu", 1)
	p.Plan.UnitPrice = ""
	b.plan(p)
	p = demand(newHost, "ssd", 1)
	p.Plan.UnitPrice = "0"
	p.Plan.Currency = "EUR"
	b.plan(p)
	b.plan(demand(oldHost, "device", 0))
	l = b.quarter()
	if !reflect.DeepEqual(l.Totals, map[string]string{"CNY": "700.00", "USD": "199.99", "EUR": "0.00"}) || l.Unpriced != 1 || !l.Reviews[0].ThisQuarter || l.Reviews[0].ReplaceReason != "提高刷新率" {
		t.Fatal(l)
	}
}

func TestPlanRaceAndApproval(t *testing.T) {
	b := hardware(t)
	a := b.plan(demand(oldHost, "memory", 2))
	z := b.plan(demand(newHost, "memory", 2))
	p := b.kit("memory", 1)[0]
	c := reserve(a, oldHost, p)
	change, _ := json.Marshal(c)
	agent := auth.Principal{KeyID: "demo", KeyName: "demo", Level: auth.Write}
	pending, err := b.ChangePlan(b.ctx, agent, change, "人工核对", "mcp", false)
	if err != nil || pending.(map[string]string)["state"] != "待确认" || len(b.quarter().Spares) != 1 {
		t.Fatal(pending, err)
	}
	proposal := pending.(map[string]string)["id"]
	getPending := func(conflict bool) {
		t.Helper()
		rows, e := b.q.FilterChanges(b.ctx, b.user, p.ID, "待确认", "", "plan", "", "")
		if e != nil || len(rows) != 1 || (rows[0].Fields["conflicts"] != nil) != conflict {
			t.Fatal(rows, e)
		}
	}
	getPending(false)
	if _, err = b.Review(b.ctx, agent, proposal, true); !errors.Is(err, auth.ErrForbidden) {
		t.Fatal(err)
	}
	ch := make(chan error, 2)
	for _, req := range []catalog.PlanChange{c, reserve(z, newHost, p)} {
		go func() {
			raw, _ := json.Marshal(req)
			_, e := b.ChangePlan(b.ctx, b.user, raw, "占用", "web", false)
			ch <- e
		}()
	}
	x, y := <-ch, <-ch
	if !((x == nil && errors.Is(y, catalog.ErrConflict)) || (y == nil && errors.Is(x, catalog.ErrConflict))) {
		t.Fatal(x, y)
	}
	getPending(true)
	if _, err = b.Review(b.ctx, b.user, proposal, true); !errors.Is(err, catalog.ErrConflict) {
		t.Fatal(err)
	}
	other := oldHost
	if b.read(p).ReservedHost == oldHost {
		other = newHost
	}
	b.submit(catalog.ErrConflict, "", install(b.read(p), other, "A1"))
	l := b.quarter()
	if len(l.Spares) != 0 || l.Totals["CNY"] != "1050.00" {
		t.Fatal(l)
	}
	if _, err = b.Update(b.ctx, b.user, oldHost, 1, catalog.Patch{Fields: map[string]any{"kind": "虚拟机"}}, "改类", "web"); err == nil {
		t.Fatal("设备类型绕过")
	}
	if err = b.DeleteAsset(b.ctx, b.user, oldHost, 1, "删除"); err == nil {
		t.Fatal("删除计划引用")
	}
	if _, err = b.ChangePlan(b.ctx, b.user, change, "password=demo", "rest", false); err == nil {
		t.Fatal("操作原因含秘密")
	}
}

func TestPlanAcrossQuarters(t *testing.T) {
	b := hardware(t)
	a := b.plan(demand(oldHost, "memory", 1))
	next := demand(oldHost, "memory", 1)
	next.Plan.PlannedOn = "2027-04-01"
	z := b.plan(next)
	p := b.kit("memory", 1)[0]
	b.plan(reserve(a, oldHost, p))
	// 使用最新版本也不能跨季占用。
	raw, _ := json.Marshal(reserve(z, oldHost, b.read(p)))
	if _, err := b.ChangePlan(b.ctx, b.user, raw, "二季度", "web", false); !errors.Is(err, catalog.ErrConflict) {
		t.Fatal(err)
	}
	l, err := b.q.Quarterly(b.ctx, b.user, next.Plan.PlannedOn, "", "")
	if err != nil || len(l.Spares) != 0 || len(l.Plans) != 1 || l.Totals["CNY"] != "350.00" || b.read(p).ReservedFor != a {
		t.Fatal(l, err)
	}
}

func TestPlanLifecycle(t *testing.T) {
	b := hardware(t)
	ram := b.kit("memory", 4)
	b.submit(nil, "", install(ram[0], newHost, "A1"), install(ram[1], newHost, "B1"))
	c := demand(newHost, "memory", 4)
	c.HostRev = 2
	c.Keep = map[string]int64{ram[0].ID: 2, ram[1].ID: 2}
	c.ID = b.plan(c)
	s := backup.Service{DB: b.Store.DB}
	check := func(total string, keep, reuse int) {
		t.Helper()
		l := b.quarter()
		if l.Totals["CNY"] != total || l.Plans[0].KeepQty != keep || l.Plans[0].ReuseQty != reuse {
			t.Fatal(l)
		}
	}
	check("700.00", 2, 0)
	op := reserve(c.ID, newHost, ram[2])
	op.HostRev = 2
	b.plan(op)
	check("350.00", 2, 1)
	for _, kind := range []string{"catalog", "full"} {
		data, err := s.Export(b.ctx, kind)
		if err != nil {
			t.Fatal(err)
		}
		f, _, err := backup.Parse(data)
		if err != nil {
			t.Fatal(err)
		}
		b.submit(nil, "", removePart(b.read(ram[2]), "retired", "回收"))
		check("700.00", 2, 0)
		if prev, _, err := s.RestorePreview(b.ctx, f); err != nil || prev.Differences["part_reservations"].Modified != 1 {
			t.Fatal(err, prev)
		}
		if err = s.Restore(b.ctx, f); err != nil {
			t.Fatal(err)
		}
		check("350.00", 2, 1)
		for _, r := range f.Tables["part_reservations"] {
			if r["state"] == "active" {
				r["part_id"] = ram[0].ID
			}
		}
		if err = s.Restore(b.ctx, f); err == nil {
			t.Fatal("预留已装实物")
		}
	}
	op.Action = "release"
	op.Rev = 2
	op.PartRev = 2
	b.plan(op)
	check("700.00", 2, 0)
	op.Action = "reserve"
	op.Rev = 3
	op.PartRev = 3
	b.plan(op)
	b.submit(nil, "", install(b.read(ram[2]), newHost, "A2"))
	check("350.00", 2, 1)
	c.Rev = 5
	c.HostRev = 3
	c.Keep[ram[2].ID] = b.read(ram[2]).Rev
	raw, _ := json.Marshal(c)
	if _, err := b.ChangePlan(b.ctx, b.user, raw, "重复抵扣", "web", false); !errors.Is(err, catalog.ErrConflict) {
		t.Fatal(err)
	}
	b.submit(nil, "", install(b.read(ram[2]), newHost, "B2"))
	check("350.00", 2, 1)
	for _, kind := range []string{"catalog", "full"} {
		f := monitorBackup(t, b, kind)
		before := b.quarter()
		if err := s.Restore(b.ctx, f); err != nil || !reflect.DeepEqual(b.quarter(), before) {
			t.Fatal(kind, err)
		}
		for _, r := range f.Tables["part_reservations"] {
			if r["state"] == "fulfilled" {
				r["move_id"] = nil
			}
		}
		if err := s.Restore(b.ctx, f); err == nil || !reflect.DeepEqual(b.quarter(), before) {
			t.Fatal("缺少兑现记录或恢复未回滚", kind, err)
		}
	}
	b.submit(nil, "", removePart(b.read(ram[0]), "repair", "返厂"), removePart(b.read(ram[2]), "idle", "库存"))
	check("1050.00", 1, 0)
	op = reserve(c.ID, newHost, b.read(ram[3]))
	op.HostRev = 5
	op.Rev = b.quarter().Plans[0].Rev
	b.plan(op)
	p := b.read(ram[3])
	p.Data.State = "repair"
	raw, _ = json.Marshal(catalog.PartChange{Part: p.Data})
	if _, err := b.SavePart(b.ctx, b.user, p.ID, p.Rev, raw, "返厂", "web", false); err != nil {
		t.Fatal(err)
	}
	check("1050.00", 1, 0)
	b.submit(nil, newHost, removePart(b.read(ram[1]), "retired", "回收"))
	if !b.quarter().Plans[0].Cancelled {
		t.Fatal("退役未关闭计划")
	}
}

func TestPlanRestoreChecksHumanChoice(t *testing.T) {
	b := hardware(t)
	id := b.plan(demand(oldHost, "memory", 1))
	ram := b.kit("memory", 2)
	raw, _ := json.Marshal(reserve(id, oldHost, ram[0]))
	agent := auth.Principal{KeyID: "planner", KeyName: "demo", Level: auth.Write}
	result, err := b.ChangePlan(b.ctx, agent, raw, "待核对", "mcp", false)
	if err != nil {
		t.Fatal(err)
	}
	proposal := result.(map[string]string)["id"]
	if _, err = b.Review(b.ctx, b.user, proposal, true); err != nil {
		t.Fatal(err)
	}
	s := backup.Service{DB: b.Store.DB}
	f := monitorBackup(t, b, "catalog")
	if err = s.Restore(b.ctx, f); err != nil {
		t.Fatal(err)
	}
	row := f.Tables["part_reservations"][0]
	row["part_id"] = ram[1].ID
	if err = s.Restore(b.ctx, f); err == nil {
		t.Fatal("换成另一条同规格内存")
	}
	row["part_id"] = ram[0].ID
	for _, c := range f.Tables["changes"] {
		if c["id"] == proposal {
			c["reviewed_by"] = nil
		}
	}
	if err = s.Restore(b.ctx, f); err == nil || b.read(ram[0]).ReservedFor != id || b.read(ram[1]).ReservedFor != "" {
		t.Fatal("缺少人工批准或原预留被覆盖", err)
	}
}

func TestOldPlanBackups(t *testing.T) {
	b := hardware(t)
	b.kit("hdd", 1)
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
		delete(f.Tables, "part_reservations")
		raw, _ := yaml.Marshal(f)
		if _, _, err = backup.Parse(raw); err == nil {
			t.Fatal("部分缺表")
		}
		delete(f.Tables, "hardware_plans")
		raw, _ = yaml.Marshal(f)
		f, _, err = backup.Parse(raw)
		if err != nil {
			t.Fatal(err)
		}
		if _, _, err = s.RestorePreview(b.ctx, f); err != nil {
			t.Fatal(err)
		}
		if err = s.Restore(b.ctx, f); err != nil || len(b.quarter().Spares) != 1 {
			t.Fatal(err)
		}
	}
}

func TestPlanImportAndPendingReferences(t *testing.T) {
	b := hardware(t)
	agent := auth.Principal{KeyID: "planner", KeyName: "demo", Level: auth.Propose}
	c := demand(oldHost, "memory", 2)
	raw, _ := json.Marshal(c)
	pending, err := b.ChangePlan(b.ctx, agent, raw, "设备更新", "mcp", false)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = b.ProposeDelete(b.ctx, b.user, oldHost, 1, "删除", "web"); !errors.Is(err, catalog.ErrInvalid) {
		t.Fatal(err)
	}
	s := backup.Service{DB: b.Store.DB}
	f := monitorBackup(t, b, "catalog")
	if err = s.Restore(b.ctx, f); err != nil {
		t.Fatal(err)
	}
	if _, err = b.Review(b.ctx, b.user, pending.(map[string]string)["id"], true); err != nil {
		t.Fatal(err)
	}
	p := b.kit("memory", 1)[0]
	op := reserve(b.quarter().Plans[0].ID, oldHost, p)
	b.plan(op)
	hits, err := b.q.Search(b.ctx, b.user, p.ID)
	if err != nil || len(hits) != 1 || hits[0].ReservedFor != op.ID {
		t.Fatal(hits, err)
	}
	merge, err := s.Submit(b.ctx, []byte("schema_version: 1\nkind: merge\nobjects:\n - id: host:old\n   type: host\n   rev: 1\n   fields: {kind: 虚拟机}\n"), agent)
	if err != nil {
		t.Fatal(err)
	}
	if err = s.Review(b.ctx, merge.ID, true, "owner"); err == nil {
		t.Fatal("合并绕过在用计划")
	}
	if _, _, err = backup.Parse([]byte("schema_version: 1\nkind: merge\ntables:\n  hardware_plans: []\n")); err == nil {
		t.Fatal("合并计划表")
	}
	f = monitorBackup(t, b, "catalog")
	f.Tables["parts"][0]["data_json"] = `{"state":"repair","category":"memory"}`
	if err = s.Restore(b.ctx, f); err == nil {
		t.Fatal("恢复预留送修件")
	}
	f = monitorBackup(t, b, "catalog")
	f.Tables["parts"][0]["data_json"] = `{"state":"idle","category":"memory","state":"repair"}`
	if err = s.Restore(b.ctx, f); err == nil {
		t.Fatal("重复字段绕过库存核对")
	}
	f = monitorBackup(t, b, "catalog")
	f.Tables["hardware_plans"][0]["unit_price"] = "0.001"
	if err = s.Restore(b.ctx, f); err == nil {
		t.Fatal("无效单价")
	}
	f = monitorBackup(t, b, "catalog")
	delete(f.Tables, "hardware_plans")
	delete(f.Tables, "part_reservations")
	if err = s.Restore(b.ctx, f); err == nil {
		t.Fatal("有生效记录却缺少计划")
	}
	op.Action = "cancel"
	op.Rev = 2
	op.PartID = ""
	op.PartRev = 0
	b.plan(op)
	if l := b.quarter(); len(l.Spares) != 1 || len(l.Totals) > 0 || !l.Plans[0].Cancelled {
		t.Fatal(l)
	}
}

func TestPlanRejectsInvalidChanges(t *testing.T) {
	b := hardware(t)
	for _, raw := range []string{
		`{"action":"save","host_id":"host:old","host_rev":1,"plan":{"category":"ssd","planned_on":"2027-01-01","target_qty":1}}`,
		`{"action":"save","host_id":"host:old","host_rev":1,"rev":0,"plan":{"category":"ssd","planned_on":"2027-01-01"}}`,
		`{"action":"save","host_id":"host:old","host_rev":1,"rev":0,"plan":{"category":"monitor","planned_on":"2027-01-01","target_qty":1}}`,
		`{"action":"save","host_id":"host:old","host_rev":1,"rev":0,"plan":{"category":"psu","planned_on":"2027-01-01","target_qty":1,"unit_price":"100"}}`,
		`{"action":"save","host_id":"host:old","host_rev":1,"rev":0,"plan":{"category":"psu","planned_on":"2027-01-01","target_qty":1,"unit_price":"password=demo"}}`,
		`{"action":"save","host_id":"host:old","host_rev":1,"rev":0,"plan":{"category":"psu","planned_on":"2027-01-01","target_qty":1,"reuse_qty":1}}`,
	} {
		if _, err := b.ChangePlan(b.ctx, b.user, []byte(raw), "填报", "web", true); err == nil {
			t.Fatal(raw)
		}
	}
}

func TestPlanRestoreReservationHistory(t *testing.T) {
	for _, kind := range []string{"catalog", "full"} {
		t.Run(kind, func(t *testing.T) {
			b := hardware(t)
			s := backup.Service{DB: b.Store.DB}
			id := b.plan(demand(oldHost, "memory", 2))
			p := b.kit("memory", 2)[1]
			p.Data.Specs = map[string]string{"capacity_gb": "32"}
			raw, _ := json.Marshal(catalog.PartChange{Part: p.Data})
			if _, err := b.SavePart(b.ctx, b.user, p.ID, p.Rev, raw, "核对容量", "web", false); err != nil {
				t.Fatal(err)
			}
			roundTrip := func(want string) backup.File {
				t.Helper()
				before := b.quarter()
				f := monitorBackup(t, b, kind)
				if err := s.Restore(b.ctx, f); err != nil || !reflect.DeepEqual(before, b.quarter()) || before.Totals["CNY"] != want {
					t.Fatal("正常恢复", err, b.quarter())
				}
				return f
			}
			reject := func(f backup.File) {
				t.Helper()
				before := monitorBackup(t, b, kind)
				if err := s.Restore(b.ctx, f); err == nil {
					t.Fatal("异常预留应拒绝恢复")
				}
				if !reflect.DeepEqual(before.Tables, monitorBackup(t, b, kind).Tables) {
					t.Fatal("拒绝恢复后原库有变化")
				}
			}
			b.plan(reserve(id, oldHost, b.read(p)))
			// 闲置移库不释放，也不应因实物版本递增误报冲突。
			b.submit(nil, "", removePart(b.read(p), "idle", "柜二"))
			f := roundTrip("350.00")
			f.Tables["part_reservations"] = nil
			reject(f)
			f = monitorBackup(t, b, kind)
			for _, row := range f.Tables["parts"] {
				if row["id"] == p.ID {
					d := b.read(p).Data
					d.Specs["capacity_gb"] = "8"
					data, _ := json.Marshal(d)
					row["data_json"] = string(data)
				}
			}
			reject(f)
			// 早期审计没有确认快照，须按套装成员自己的修改版本读取当时规格。
			f = monitorBackup(t, b, kind)
			for _, row := range f.Tables["changes"] {
				if row["action"] == "change_plan" {
					row["base_object_json"] = nil
				}
			}
			if err := s.Restore(b.ctx, f); err != nil {
				t.Fatal(err)
			}
			b.submit(nil, "", removePart(b.read(p), "repair", "返厂"))
			b.submit(nil, "", removePart(b.read(p), "idle", "柜二"))
			f = roundTrip("700.00")
			f.Tables["part_reservations"][0]["state"] = "active"
			reject(f)
			req := reserve(id, oldHost, b.read(p))
			req.Rev = b.quarter().Plans[0].Rev
			b.plan(req)
			f = roundTrip("350.00")
			// 新预留生效后也不能对调新旧两行。
			for _, row := range f.Tables["part_reservations"] {
				if row["state"] == "released" {
					row["state"] = "active"
				} else {
					row["state"] = "released"
				}
			}
			reject(f)
			b.submit(nil, "", install(b.read(p), oldHost, "A1"))
			f = roundTrip("350.00")
			for _, row := range f.Tables["part_reservations"] {
				if row["state"] == "fulfilled" {
					row["state"] = "released"
				}
			}
			reject(f)
			b.submit(nil, "", removePart(b.read(p), "idle", "柜二"))
			roundTrip("700.00")
		})
	}
}

func TestPlanRetireApprovalUsesCurrentPlans(t *testing.T) {
	b := hardware(t)
	agent := auth.Principal{Level: auth.Propose, KeyID: "planner", KeyName: "demo"}
	result, err := b.MoveParts(b.ctx, agent, b.batch(oldHost), "退役", "mcp", false)
	if err != nil {
		t.Fatal(err)
	}
	id := b.plan(demand(oldHost, "memory", 2))
	p := b.kit("memory", 1)[0]
	b.plan(reserve(id, oldHost, p))
	if b.quarter().Totals["CNY"] != "350.00" {
		t.Fatal("未形成预留")
	}
	if _, err = b.Review(b.ctx, b.user, result.(map[string]string)["id"], true); err != nil {
		t.Fatal(err)
	}
	l := b.quarter()
	h, err := b.Store.Get(b.ctx, oldHost)
	if err != nil || h.RetiredAt == "" || !l.Plans[0].Cancelled || len(l.Totals) != 0 || len(l.Spares) != 1 || l.Spares[0].ID != p.ID {
		t.Fatal(err, h, l)
	}
	if err = backup.Validate(b.ctx, monitorBackup(t, b, "catalog")); err != nil {
		t.Fatal(err)
	}
}

// 仅计划变化不要求重提，但退役申请中明确核对过的设备和装机件必须仍是提交时的版本。
func TestPlanRetireApprovalRejectsStaleHardware(t *testing.T) {
	for _, changed := range []string{"设备", "装机件"} {
		t.Run(changed, func(t *testing.T) {
			b := hardware(t)
			p := b.kit("ssd", 1)[0]
			b.submit(nil, "", install(p, oldHost, "M.2"))
			p = b.read(p)
			agent := auth.Principal{Level: auth.Propose, KeyID: "planner", KeyName: "demo"}
			batch := b.batch(oldHost, removePart(p, "idle", "柜一"))
			result, err := b.MoveParts(b.ctx, agent, batch, "工作站退役", "mcp", false)
			if err != nil {
				t.Fatal(err)
			}
			plan := demand(oldHost, "memory", 2)
			plan.HostRev = p.HostRev
			req := reserve(b.plan(plan), oldHost, b.kit("memory", 1)[0])
			req.HostRev = p.HostRev
			b.plan(req)
			if changed == "设备" {
				name := "工作站改名"
				_, err = b.Update(b.ctx, b.user, oldHost, p.HostRev, catalog.Patch{Name: &name}, "盘点", "web")
			} else {
				p.Data.Serial = "DEMO-001"
				raw, _ := json.Marshal(catalog.PartChange{Part: p.Data})
				_, err = b.SavePart(b.ctx, b.user, p.ID, p.Rev, raw, "补录序号", "web", false)
			}
			if err != nil {
				t.Fatal(err)
			}
			before := b.quarter()
			_, err = b.Review(b.ctx, b.user, result.(map[string]string)["id"], true)
			if !errors.Is(err, catalog.ErrConflict) || !reflect.DeepEqual(before, b.quarter()) {
				t.Fatal("过期退役申请应保留计划和库存", err)
			}
		})
	}
}
