package catalog_test

import (
	"errors"
	"reflect"
	"strings"
	"testing"

	"github.com/CosmoGao/rollbook/internal/auth"
	"github.com/CosmoGao/rollbook/internal/backup"
	"github.com/CosmoGao/rollbook/internal/catalog"
)

func monitorDesk(t *testing.T) bench {
	t.Helper()
	b := hardware(t)
	b.asset("location:room", "location", map[string]any{"kind": "房间", "parent_id": "location:site"})
	b.asset("location:desk", "location", map[string]any{"kind": "桌面", "parent_id": "location:room"})
	b.asset("location:other", "location", map[string]any{"kind": "站点"})
	b.asset("network:wide", "network", map[string]any{"location_id": "location:site", "cidr": "192.0.2.0/24"})
	b.asset("network:other", "network", map[string]any{"location_id": "location:room", "cidr": "198.51.100.0/24"})
	fields := monitorFields(65, 144)
	fields["location_id"] = "location:desk"
	b.asset("host:panel", "host", fields)
	return b
}

func TestMonitorNetworkConflicts(t *testing.T) {
	agent := auth.Principal{Level: auth.Propose, KeyID: "inventory", KeyName: "inventory"}
	const reason = "核对显示器的站点和网段"
	for _, tc := range []struct {
		name, id, field string
		fields          map[string]any
	}{
		{"detach", "location:desk", "parent_id", map[string]any{"parent_id": nil}},
		{"move_ancestor", "location:room", "parent_id", map[string]any{"parent_id": "location:other"}},
		{"new_site", "location:room", "kind", map[string]any{"kind": "站点"}},
		{"move_network", "network:wide", "location_id", map[string]any{"location_id": "location:other"}},
		{"exclude_ip", "network:wide", "cidr", map[string]any{"cidr": "192.0.2.128/25"}},
		{"longer_prefix", "network:other", "cidr", map[string]any{"cidr": "192.0.2.0/25"}},
		{"tie", "network:other", "cidr", map[string]any{"cidr": "192.0.2.0/24"}},
		{"create", "", "cidr", map[string]any{"location_id": "location:site", "cidr": "192.0.2.0/25"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			b := monitorDesk(t)
			network := catalog.Object{ID: "network:new", Type: "network", Name: "书房子网", Fields: tc.fields}
			patch := catalog.Patch{Fields: tc.fields}
			propose := func() (string, error) {
				if tc.id == "" {
					return b.ProposeCreate(b.ctx, agent, network, 0, reason, "mcp")
				}
				return b.Propose(b.ctx, agent, tc.id, 1, patch, reason, "mcp")
			}
			// 试跑后给两台显示器登记 IP，不改变提议目标的版本。批准时只应列出受影响的绑定。
			change, err := propose()
			if err != nil {
				t.Fatal(err)
			}
			b.asset("host:second", "host", monitorFields(90, 60))
			b.asset("ip:panel", "ip", map[string]any{"host_id": "host:panel", "address": "192.0.2.5"})
			b.asset("ip:second", "ip", map[string]any{"host_id": "host:second", "address": "192.0.2.6"})
			before := monitorBackup(t, b, "catalog").Tables
			check := func(action string, err error) {
				t.Helper()
				var invalid *catalog.ValidationError
				if !errors.As(err, &invalid) || len(invalid.Fields) != 1 || invalid.Fields[0].Field != "fields."+tc.field {
					t.Fatalf("%s 未指出冲突字段 %s，实际 %v", action, tc.field, err)
				}
				refs := invalid.Fields[0].References
				want := 2
				if strings.HasPrefix(tc.id, "location:") {
					want = 1
				}
				if len(refs) != want || !strings.Contains(refs[0], "host:panel") || !strings.Contains(refs[0], "192.0.2.5") ||
					want == 2 && (!strings.Contains(refs[1], "host:second") || !strings.Contains(refs[1], "192.0.2.6")) {
					t.Fatalf("%s 受影响的显示器或 IP 不符 %v", action, refs)
				}
				after := monitorBackup(t, b, "catalog").Tables
				for table, rows := range before {
					if !reflect.DeepEqual(rows, after[table]) {
						t.Fatalf("%s 失败后 %s 表发生变化", action, table)
					}
				}
			}
			if tc.id == "" {
				_, err = b.CreateAsset(b.ctx, b.user, network, 0, reason, "web")
			} else {
				_, err = b.Update(b.ctx, b.user, tc.id, 1, patch, reason, "web")
			}
			check("直接保存", err)
			_, err = propose()
			check("提议试跑", err)
			_, err = b.Review(b.ctx, b.user, change, true)
			check("批准旧提议", err)
			if _, err := b.Review(b.ctx, b.user, change, false); err != nil {
				t.Fatal("被拦截的提议应保留待确认状态", err)
			}
		})
	}
}

func TestMonitorNetworkRoundTrip(t *testing.T) {
	b := monitorDesk(t)
	b.asset("ip:panel", "ip", map[string]any{"host_id": "host:panel", "address": "192.0.2.5"})
	// 同站点移位、更短前缀、另一站点的更长前缀都不会改变现有绑定。
	b.asset("network:outer", "network", map[string]any{"location_id": "location:site", "cidr": "192.0.0.0/16"})
	b.asset("network:remote", "network", map[string]any{"location_id": "location:other", "cidr": "192.0.2.0/25"})
	patch := catalog.Patch{Fields: map[string]any{"parent_id": "location:site"}}
	if _, err := b.Update(b.ctx, b.user, "location:desk", 1, patch, "同站点移动书桌", "web"); err != nil {
		t.Fatal(err)
	}
	agent := auth.Principal{Level: auth.Propose, KeyID: "inventory", KeyName: "inventory"}
	change, err := b.Propose(b.ctx, agent, "network:other", 1, catalog.Patch{Fields: map[string]any{"cidr": "192.0.2.128/25"}}, "新增独立子网", "mcp")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = b.Review(b.ctx, b.user, change, true); err != nil {
		t.Fatal(err)
	}
	op, err := b.OfflineHost(b.ctx, b.user, "host:panel", 1, catalog.OfflineOptions{IPs: true}, "暂时释放地址")
	if err != nil {
		t.Fatal(err)
	}
	patch.Fields["parent_id"] = nil
	_, err = b.Update(b.ctx, b.user, "location:desk", 2, patch, "移出站点", "web")
	var invalid *catalog.ValidationError
	if !errors.As(err, &invalid) || len(invalid.Fields) != 1 || !strings.Contains(strings.Join(invalid.Fields[0].References, " "), "192.0.2.5") {
		t.Fatal("应按停用快照核对原地址", err)
	}
	name := "新书桌"
	if _, err := b.Update(b.ctx, b.user, "location:desk", 2, catalog.Patch{Name: &name}, "更名", "web"); err != nil {
		t.Fatal(err)
	}
	for _, kind := range []string{"catalog", "full"} {
		t.Run(kind, func(t *testing.T) {
			ctx, d, svc, _, user := serviceSetup(t)
			if err := (backup.Service{DB: d}).Restore(ctx, monitorBackup(t, b, kind)); err != nil {
				t.Fatal(err)
			}
			if _, err := svc.RestoreHost(ctx, user, "host:panel", op, "重新启用"); err != nil {
				t.Fatal(err)
			}
			ip, err := svc.Store.Get(ctx, "ip:panel")
			if err != nil || ip.Fields["address"] != "192.0.2.5" || ip.Fields["network_id"] != "network:wide" {
				t.Fatal(ip, err)
			}
			desk, err := svc.Store.Get(ctx, "location:desk")
			if err != nil || desk.Name != name || desk.Rev != 3 || desk.Fields["parent_id"] != "location:site" {
				t.Fatal(desk, err)
			}
		})
	}
}
