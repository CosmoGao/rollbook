package catalog_test

import (
	"errors"
	"fmt"
	"reflect"
	"testing"

	"github.com/CosmoGao/rollbook/internal/auth"
	"github.com/CosmoGao/rollbook/internal/backup"
	"github.com/CosmoGao/rollbook/internal/catalog"
	"gopkg.in/yaml.v3"
)

func monitorFields(watts any, hz int) map[string]any {
	m := map[string]any{
		"brand": "Demo", "state": "idle", "size_inches": 27.5, "resolution": "3840x2160",
		"refresh_hz": hz, "interfaces": []string{"USB-C", "DisplayPort"},
		"purchase":        map[string]any{"date": "2024-01-31", "amount": "0", "currency": "CNY"},
		"warranty_months": 1, "replace_on": "2027-03-31", "replace_reason": "提高刷新率",
	}
	if watts != nil {
		m["usb_c_watts"] = watts
	}
	return map[string]any{"kind": "显示器", "monitor": m, "location_id": "location:site", "model": "U27"}
}

func TestMonitorFilter(t *testing.T) {
	b := hardware(t)
	b.asset("location:desk", "location", map[string]any{"kind": "桌面", "parent_id": "location:site"})
	for i, w := range []any{65, 45, nil, 0, 90, 100, 100, 100, 100} {
		fields := monitorFields(w, 60+i)
		m := fields["monitor"].(map[string]any)
		switch i {
		case 4:
			m["state"] = "in_use"
		case 5:
			fields["location_id"] = "location:desk"
		case 6:
			m["resolution"] = "2560x1440"
		case 7:
			m["interfaces"] = []string{"USB-C", "HDMI"}
		}
		id := fmt.Sprintf("host:m%d", i)
		b.asset(id, "host", fields)
		if i == 8 {
			off := "停用"
			if _, err := b.Update(b.ctx, b.user, id, 1, catalog.Patch{Status: &off}, "暂停", "rest"); err != nil {
				t.Fatal(err)
			}
		}
	}
	min := 65
	f := catalog.MonitorFilter{LocationID: "location:site", State: "idle", Resolution: "4K", Interface: "displayport", MinWatts: &min}
	for _, test := range []struct {
		min int
		n   int
	}{{65, 1}, {66, 0}, {45, 2}, {0, 3}} {
		min = test.min
		items, err := b.q.Monitors(b.ctx, b.user, f)
		if err != nil || len(items) != test.n {
			t.Fatal(test, items, err)
		}
		if test.min == 65 && (items[0].ID != "host:m0" || items[0].WarrantyExpires != "2024-02-29" || items[0].Kind != "显示器") {
			t.Fatal(items)
		}
	}
	f.MinWatts = nil
	items, err := b.q.Monitors(b.ctx, b.user, f)
	if err != nil || len(items) != 4 {
		t.Fatal(items, err)
	}
	if _, ok := items[2].Fields["monitor"].(map[string]any)["usb_c_watts"]; ok {
		t.Fatal("未知功率被改写")
	}
	if items[3].Fields["monitor"].(map[string]any)["usb_c_watts"] != float64(0) {
		t.Fatal("0 W 丢失")
	}
	hits, err := b.q.Search(b.ctx, b.user, "Demo DisplayPort 3840x2160 65")
	if err != nil || len(hits) == 0 {
		t.Fatal(hits, err)
	}
}

func TestMonitorConversionAndGuards(t *testing.T) {
	b := hardware(t)
	const id = "host:desk"
	old, err := b.CreateAsset(b.ctx, b.user, catalog.Object{ID: id, Name: "书房屏幕", Type: "host", Tags: []string{"共享"}, Aliases: []string{"旧屏"}, Fields: map[string]any{"kind": "其他设备", "model": "U27", "location_id": "location:site"}}, 0, "盘点", "web")
	if err != nil {
		t.Fatal(err)
	}
	b.asset("note:old", "note", map[string]any{"kind": "运维笔记", "author": "owner", "target_id": id, "body_md": "旧屏记录"})
	b.asset("dependency:old", "dependency", map[string]any{"kind": "依赖", "from_id": oldHost, "to_id": id})
	m := monitorFields(65, 144)["monitor"].(map[string]any)
	patch := catalog.Patch{Fields: map[string]any{"kind": "显示器", "monitor": m}}
	key := auth.Principal{Level: auth.Propose, KeyID: "desk", KeyName: "inventory"}
	change, err := b.Propose(b.ctx, key, id, old.Rev, patch, "核实参数", "mcp")
	if err != nil {
		t.Fatal(err)
	}
	current, err := b.Store.Get(b.ctx, id)
	if err != nil || current.Fields["kind"] != "其他设备" || current.Fields["monitor"] != nil || current.Rev != 1 {
		t.Fatal(current, err)
	}
	if _, err = b.Review(b.ctx, b.user, change, true); err != nil {
		t.Fatal(err)
	}
	d, err := b.q.AssetDetail(b.ctx, b.user, id)
	if err != nil || d.Object.Rev != 2 || d.Object.Fields["location_id"] != "location:site" || d.Object.Fields["model"] != "U27" ||
		!reflect.DeepEqual(d.Object.Tags, old.Tags) || !reflect.DeepEqual(d.Object.Aliases, old.Aliases) ||
		len(d.Notes) != 1 || len(d.Changes) != 2 || len(d.ReferencedBy) != 1 || d.ReferencedBy[0].ID != "dependency:old" {
		t.Fatal(d, err)
	}
	change, err = b.Propose(b.ctx, key, id, 2, patch, "复核", "mcp")
	if err != nil {
		t.Fatal(err)
	}
	b.asset("location:desk", "location", map[string]any{"kind": "桌面", "parent_id": "location:site"})
	m["state"] = "in_use"
	m["warranty_until"] = "2027-01-01"
	updated, err := b.Update(b.ctx, b.user, id, 2, catalog.Patch{Fields: map[string]any{"monitor": m, "location_id": "location:desk"}}, "换用", "web")
	if err != nil || updated.WarrantyExpires != "2027-01-01" {
		t.Fatal(updated, err)
	}
	if _, err = b.Review(b.ctx, b.user, change, true); !errors.Is(err, catalog.ErrConflict) {
		t.Fatal(err)
	}
	if _, err = b.Update(b.ctx, b.user, id, 2, patch, "旧版本", "rest"); !errors.Is(err, catalog.ErrConflict) {
		t.Fatal(err)
	}
	for _, fields := range []map[string]any{{"kind": "其他设备"}, {"monitor": nil}, {"parent_host_id": newHost}, {"monitor": map[string]any{"state": "idle", "replace_reason": "password=test"}}} {
		if _, err = b.Propose(b.ctx, key, id, 3, catalog.Patch{Fields: fields}, "不合法", "mcp"); !errors.Is(err, catalog.ErrInvalid) {
			t.Fatal(fields, err)
		}
	}
	for typ, fields := range map[string]map[string]any{
		"host":       {"parent_host_id": id, "kind": "虚拟机", "location_id": "location:site"},
		"service":    {"host_id": id},
		"dependency": {"kind": "宿主", "from_id": newHost, "to_id": id},
	} {
		if _, err = b.Store.Create(b.ctx, catalog.Object{ID: typ + ":bad", Type: typ, Name: "错误归属", Fields: fields}, "owner"); !errors.Is(err, catalog.ErrInvalid) {
			t.Fatal(typ, err)
		}
	}
	b.submit(catalog.ErrInvalid, "", install(b.kit("hdd", 1)[0], id, "A"))
	var n int
	if err = b.Store.DB.QueryRow("SELECT count(*) FROM dependencies WHERE kind='宿主' AND (from_id=? OR to_id=?)", id, id).Scan(&n); err != nil || n != 0 {
		t.Fatal(n, err)
	}
}

func TestMonitorInvalid(t *testing.T) {
	b := hardware(t)
	for k, v := range map[string]any{"size_inches": 0, "refresh_hz": -1, "interfaces": []string{"HDMI"}, "resolution": "3840", "state": "free", "usb_c_watts": -1, "replace_on": "2026-02-29", "warranty_months": 1201, "purchase": map[string]any{"amount": "0.001", "currency": "CNY"}, "unrecognized": true} {
		fields := monitorFields(65, 60)
		fields["monitor"].(map[string]any)[k] = v
		if _, err := b.Store.Create(b.ctx, catalog.Object{ID: "host:test", Type: "host", Name: "错误参数", Fields: fields}, "owner"); !errors.Is(err, catalog.ErrInvalid) {
			t.Fatal(k, err)
		}
	}
}

func TestMonitorBackupsAndMerge(t *testing.T) {
	for _, kind := range []string{"catalog", "full"} {
		t.Run(kind, func(t *testing.T) {
			b := hardware(t)
			s := backup.Service{DB: b.Store.DB}
			export := func() backup.File {
				t.Helper()
				data, err := s.Export(b.ctx, kind)
				if err != nil {
					t.Fatal(err)
				}
				f, _, err := backup.Parse(data)
				if err != nil {
					t.Fatal(err)
				}
				return f
			}
			legacy := export()
			delete(legacy.Tables, "monitors")
			raw, err := yaml.Marshal(legacy)
			if err != nil {
				t.Fatal(err)
			}
			legacy, _, err = backup.Parse(raw)
			if err != nil {
				t.Fatal(err)
			}
			const id = "host:panel"
			b.asset(id, "host", monitorFields(65, 60))
			before, err := b.Store.Get(b.ctx, id)
			if err != nil {
				t.Fatal(err)
			}
			if err = b.DeleteAsset(b.ctx, b.user, id, 1, "移除"); !errors.Is(err, catalog.ErrInvalid) {
				t.Fatal(err)
			}
			pending, err := s.Submit(b.ctx, []byte("schema_version: 1\nkind: merge\nobjects:\n - id: host:panel\n   type: host\n   rev: 1\n   fields: {kind: 其他设备}\n"), auth.Principal{Level: auth.Propose, KeyID: "k", KeyName: "audit"})
			if err != nil {
				t.Fatal(err)
			}
			if err = s.Review(b.ctx, pending.ID, true, "owner"); err == nil {
				t.Fatal("合并绕过显示器身份")
			}
			f := export()
			if preview, _, err := s.RestorePreview(b.ctx, legacy); err != nil || preview.Differences["monitors"].Deleted != 1 || preview.ObjectDifferences["host"].Deleted != 1 {
				t.Fatal(preview, err)
			}
			if err = s.Restore(b.ctx, legacy); err != nil {
				t.Fatal(err)
			}
			if _, err = b.Store.Get(b.ctx, id); err == nil {
				t.Fatal("旧备份残留")
			}
			if _, _, err = s.RestorePreview(b.ctx, f); err != nil {
				t.Fatal(err)
			}
			if err = s.Restore(b.ctx, f); err != nil {
				t.Fatal(err)
			}
			after, err := b.Store.Get(b.ctx, id)
			if err != nil || !reflect.DeepEqual(before, after) {
				t.Fatal(after, err)
			}
			hits, err := b.q.Search(b.ctx, b.user, "Demo 4K")
			if err != nil || len(hits) != 1 || hits[0].ID != id {
				t.Fatal(hits, err)
			}
			for _, data := range []string{
				`{"state":"idle","usb_c_watts":-1}`,
				`{"state":"idle","purchase":{},"interfaces":["USB-C"],"usb_c_watts":90,"usb_c_watts":0}`,
				`{"state":"idle","purchase":{},"interfaces":["USB-C"],"USB_C_WATTS":90}`,
				`{"state":"idle","purchase":{},"replace_reason":"password=test"}`,
			} {
				f.Tables["monitors"][0]["data_json"] = data
				if err = s.Restore(b.ctx, f); err == nil {
					t.Fatal("恢复绕过档案校验")
				}
			}
			// JSON 键顺序不影响备份语义。
			f.Tables["monitors"][0]["data_json"] = `{"purchase":{}, "state":"idle"}`
			if err = s.Restore(b.ctx, f); err != nil {
				t.Fatal(err)
			}
			delete(f.Tables, "monitors")
			if err = s.Restore(b.ctx, f); err == nil {
				t.Fatal("缺失扩展表")
			}
		})
	}
}

func TestMonitorProposalRevalidatesHost(t *testing.T) {
	b := hardware(t)
	const id = "host:legacy"
	b.asset(id, "host", map[string]any{"kind": "其他设备", "location_id": "location:site"})
	p := auth.Principal{Level: auth.Propose, KeyID: "devices", KeyName: "devices"}
	change, err := b.Propose(b.ctx, p, id, 1, catalog.Patch{Fields: monitorFields(65, 60)}, "确认实物", "mcp")
	if err != nil {
		t.Fatal(err)
	}
	if err = b.DeleteAsset(b.ctx, b.user, id, 1, "移除"); !errors.Is(err, catalog.ErrInvalid) {
		t.Fatal(err)
	}
	// 新服务不会改变设备版本，审批时仍须检查新增的引用。
	b.asset("service:late", "service", map[string]any{"host_id": id})
	if _, err = b.Review(b.ctx, b.user, change, true); !errors.Is(err, catalog.ErrInvalid) {
		t.Fatal(err)
	}
	current, err := b.Store.Get(b.ctx, id)
	if err != nil || current.Fields["kind"] != "其他设备" || current.Rev != 1 {
		t.Fatal(current, err)
	}
	items, err := b.q.Monitors(b.ctx, b.user, catalog.MonitorFilter{})
	if err != nil || len(items) != 0 {
		t.Fatal(items, err)
	}
}

func TestMonitorConversionPendingMove(t *testing.T) {
	b := hardware(t)
	const id = "host:screen"
	b.asset(id, "host", map[string]any{"kind": "其他设备", "location_id": "location:site"})
	p := auth.Principal{Level: auth.Propose, KeyID: "devices", KeyName: "devices"}
	patch := catalog.Patch{Fields: map[string]any{"kind": "显示器", "monitor": map[string]any{"state": "idle"}}}
	conversion, err := b.Propose(b.ctx, p, id, 1, patch, "补录屏幕", "mcp")
	if err != nil {
		t.Fatal(err)
	}
	// 装机提议的主对象是硬盘，设备编号只出现在流转内容中。
	disk := b.kit("hdd", 1)[0]
	move, err := b.MoveParts(b.ctx, p, b.batch("", install(disk, id, "A")), "装入硬盘", "mcp", true)
	if err != nil {
		t.Fatal(err)
	}
	change := move.(map[string]string)["id"]
	blocked := func(err error) {
		t.Helper()
		var invalid *catalog.ValidationError
		if !errors.As(err, &invalid) || len(invalid.Fields) != 1 || invalid.Fields[0].Field != "fields.kind" ||
			!reflect.DeepEqual(invalid.Fields[0].References, []string{change}) {
			t.Fatal("应提示阻止补录的流转提议", err)
		}
		h, err := b.Store.Get(b.ctx, id)
		if err != nil || h.Rev != 1 || h.Fields["kind"] != "其他设备" || !reflect.DeepEqual(b.read(disk), disk) {
			t.Fatal("拒绝补录时修改了设备或配件", h, err)
		}
	}
	_, err = b.Update(b.ctx, b.user, id, 1, patch, "直接补录", "web")
	blocked(err)
	_, err = b.Propose(b.ctx, p, id, 1, patch, "新提议", "rest")
	blocked(err)
	_, err = b.Review(b.ctx, b.user, conversion, true)
	blocked(err)

	// 只阻止被引用的设备，驳回流转后原补录提议仍可批准。
	b.asset(id+"2", "host", map[string]any{"kind": "其他设备", "location_id": "location:site"})
	if _, err = b.Update(b.ctx, b.user, id+"2", 1, patch, "另一台屏幕", "web"); err != nil {
		t.Fatal(err)
	}
	if _, err = b.Review(b.ctx, b.user, change, false); err != nil {
		t.Fatal(err)
	}
	h, err := b.Review(b.ctx, b.user, conversion, true)
	if err != nil || h.Rev != 2 || h.Fields["kind"] != "显示器" {
		t.Fatal(h, err)
	}
}

func TestMonitorConversionPreservesInstallation(t *testing.T) {
	b := hardware(t)
	const id = "host:device"
	b.asset(id, "host", map[string]any{"kind": "其他设备", "location_id": "location:site"})
	p := auth.Principal{Level: auth.Propose, KeyID: "devices", KeyName: "devices"}
	disk := b.kit("hdd", 1)[0]
	move, err := b.MoveParts(b.ctx, p, b.batch("", install(disk, id, "A")), "装入硬盘", "mcp", true)
	if err != nil {
		t.Fatal(err)
	}
	s := backup.Service{DB: b.Store.DB}
	data, err := s.Export(b.ctx, "catalog")
	if err != nil {
		t.Fatal(err)
	}
	file, _, err := backup.Parse(data)
	if err != nil {
		t.Fatal(err)
	}
	for _, host := range file.Tables["hosts"] {
		if host["id"] == id {
			host["kind"] = "显示器"
		}
	}
	file.Tables["monitors"] = []map[string]any{{"id": id, "data_json": `{"state":"idle","purchase":{}}`}}
	if err = s.Restore(b.ctx, file); !errors.Is(err, catalog.ErrInvalid) {
		t.Fatal("恢复不应允许待审装机指向显示器", err)
	}
	if _, err = b.Review(b.ctx, b.user, move.(map[string]string)["id"], true); err != nil {
		t.Fatal(err)
	}
	patch := catalog.Patch{Fields: monitorFields(65, 60)}
	if _, err = b.Update(b.ctx, b.user, id, 2, patch, "补录屏幕", "web"); !errors.Is(err, catalog.ErrInvalid) {
		t.Fatal("已装机设备仍应受历史记录保护", err)
	}
	h, err := b.Store.Get(b.ctx, id)
	if err != nil || h.Rev != 2 || h.Fields["kind"] != "其他设备" || b.read(disk).HostID != id {
		t.Fatal(h, err)
	}
}

func TestMonitorEditAndPartialMove(t *testing.T) {
	b := hardware(t)
	const id = "host:standalone"
	b.asset(id, "host", monitorFields(65, 60))
	b.asset("location:room", "location", map[string]any{"kind": "房间", "parent_id": "location:site"})
	p := auth.Principal{Level: auth.Propose, KeyID: "devices", KeyName: "devices"}
	change, err := b.Propose(b.ctx, p, id, 1, catalog.Patch{Fields: map[string]any{"monitor": monitorFields(90, 144)["monitor"]}}, "修正规格", "mcp")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = b.Update(b.ctx, b.user, id, 1, catalog.Patch{Fields: map[string]any{"location_id": "location:room"}}, "移位", "rest"); err != nil {
		t.Fatal(err)
	}
	// 按既有提议契约，位置与屏幕参数互不覆盖。
	if _, err = b.Review(b.ctx, b.user, change, true); err != nil {
		t.Fatal(err)
	}
	watts := 90
	items, err := b.q.Monitors(b.ctx, b.user, catalog.MonitorFilter{LocationID: "location:room", MinWatts: &watts})
	if err != nil || len(items) != 1 || items[0].Rev != 3 || items[0].WarrantyExpires != "2024-02-29" {
		t.Fatal(items, err)
	}
}

func TestMonitorUnassignedLocation(t *testing.T) {
	b := hardware(t)
	for _, desk := range []string{"location:a", "location:b"} {
		b.asset(desk, "location", map[string]any{"kind": "桌面"})
	}
	agent := auth.Principal{Level: auth.Propose, KeyID: "inventory", KeyName: "inventory"}
	for _, id := range []string{"host:direct", "host:proposed"} {
		b.asset(id, "host", map[string]any{"kind": "其他设备", "location_id": "location:a", "model": "U27"})
		convert := catalog.Patch{Fields: map[string]any{"kind": "显示器", "monitor": monitorFields(65, 60)["monitor"]}}
		if id == "host:proposed" {
			change, err := b.Propose(b.ctx, agent, id, 1, convert, "核对屏幕", "mcp")
			if err != nil {
				t.Fatal(err)
			}
			before, err := b.Store.Get(b.ctx, id)
			if err != nil || before.Rev != 1 || before.Fields["kind"] != "其他设备" {
				t.Fatal("补录提前生效", before, err)
			}
			if _, err = b.Review(b.ctx, b.user, change, true); err != nil {
				t.Fatal(err)
			}
		} else if _, err := b.Update(b.ctx, b.user, id, 1, convert, "补录", "web"); err != nil {
			t.Fatal(err)
		}
		edit := catalog.Patch{Fields: map[string]any{"monitor": monitorFields(90, 144)["monitor"]}}
		if _, err := b.Update(b.ctx, b.user, id, 2, edit, "核对参数", "web"); err != nil {
			t.Fatal(err)
		}
		move := catalog.Patch{Fields: map[string]any{"location_id": "location:b"}}
		if _, err := b.Update(b.ctx, b.user, id, 3, move, "换桌", "rest"); err != nil {
			t.Fatal(err)
		}
		h, err := b.Store.Get(b.ctx, id)
		if err != nil || h.Rev != 4 || h.Fields["location_id"] != "location:b" || h.Fields["model"] != "U27" ||
			h.Fields["monitor"].(map[string]any)["usb_c_watts"] != float64(90) {
			t.Fatal(h, err)
		}
	}
}

func TestMonitorLocationGuards(t *testing.T) {
	b := hardware(t)
	const id = "host:panel"
	b.asset(id, "host", monitorFields(65, 60))
	b.asset("location:desk", "location", map[string]any{"kind": "桌面"})
	move := func(location any) catalog.Patch {
		return catalog.Patch{Fields: map[string]any{"location_id": location}}
	}
	checkRejected := func(err error) {
		t.Helper()
		var invalid *catalog.ValidationError
		if !errors.As(err, &invalid) || len(invalid.Fields) != 1 || invalid.Fields[0].Field != "fields.location_id" {
			t.Fatal("应提示位置字段错误", err)
		}
		h, err := b.Store.Get(b.ctx, id)
		if err != nil || h.Rev != 1 || h.Fields["location_id"] != "location:site" {
			t.Fatal("拒绝移位后设备被修改", h, err)
		}
	}
	for _, bad := range []any{nil, "", "location:missing", oldHost} {
		_, err := b.Update(b.ctx, b.user, id, 1, move(bad), "无效位置", "rest")
		checkRejected(err)
	}
	// 提议后新增 IP 不改变设备版本，批准时必须按当时的 IP 重新检查站点。
	agent := auth.Principal{Level: auth.Propose, KeyID: "inventory", KeyName: "inventory"}
	change, err := b.Propose(b.ctx, agent, id, 1, move("location:desk"), "移位", "mcp")
	if err != nil {
		t.Fatal(err)
	}
	b.asset("network:demo", "network", map[string]any{"location_id": "location:site", "cidr": "192.0.2.0/24"})
	b.asset("ip:demo", "ip", map[string]any{"host_id": id, "address": "192.0.2.5"})
	_, err = b.Review(b.ctx, b.user, change, true)
	checkRejected(err)
	_, err = b.Update(b.ctx, b.user, id, 1, move("location:desk"), "直接移位", "web")
	checkRejected(err)
	ip, err := b.Store.Get(b.ctx, "ip:demo")
	if err != nil || ip.Fields["network_id"] != "network:demo" {
		t.Fatal(ip, err)
	}
}
