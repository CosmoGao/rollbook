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

func monitorBackup(t *testing.T, b bench, kind string) backup.File {
	t.Helper()
	raw, err := (backup.Service{DB: b.Store.DB}).Export(b.ctx, kind)
	if err != nil {
		t.Fatal(err)
	}
	file, _, err := backup.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	return file
}

func approveMerge(t *testing.T, b bench, objects string) error {
	t.Helper()
	s := backup.Service{DB: b.Store.DB}
	data := []byte("schema_version: 1\nkind: merge\nobjects:\n" + objects)
	agent := auth.Principal{Level: auth.Propose, KeyID: "inventory", KeyName: "inventory"}
	pending, err := s.Submit(b.ctx, data, agent)
	if err != nil {
		t.Fatal(err)
	}
	return s.Review(b.ctx, pending.ID, true, "owner")
}

func TestMonitorImportLocation(t *testing.T) {
	for _, tc := range []struct {
		name, target, field   string
		withIP, changeNetwork bool
	}{
		{"no_ip", "location:desk", "", false, false},
		{"same_site", "location:room", "", true, false},
		{"unassigned", "location:desk", "fields.location_id", true, false},
		{"other_subnet", "location:other", "fields.location_id", true, false},
		{"same_cidr_wrong_site", "location:second", "fields.network_id", true, false},
		{"move_with_network", "location:second", "", true, true},
	} {
		for _, kind := range []string{"merge", "catalog", "full"} {
			t.Run(tc.name+"/"+kind, func(t *testing.T) {
				b := hardware(t)
				b.asset("location:desk", "location", map[string]any{"kind": "桌面"})
				b.asset("location:room", "location", map[string]any{"kind": "房间", "parent_id": "location:site"})
				b.asset("location:other", "location", map[string]any{"kind": "站点"})
				b.asset("location:second", "location", map[string]any{"kind": "站点"})
				b.asset("host:panel", "host", monitorFields(65, 144))
				if tc.withIP {
					for site, cidr := range map[string]string{"site": "192.0.2.0/24", "other": "198.51.100.0/24", "second": "192.0.2.0/24"} {
						b.asset("network:"+site, "network", map[string]any{"location_id": "location:" + site, "cidr": cidr})
					}
					b.asset("ip:panel", "ip", map[string]any{"host_id": "host:panel", "address": "192.0.2.5"})
				}
				// 同批修改另一台设备，确认导入失败时没有部分写入。
				before := monitorBackup(t, b, "catalog").Tables
				var err error
				if kind == "merge" {
					objects := fmt.Sprintf(`- {id: 'host:old', type: host, rev: 1, fields: {model: NAS2}}
- {id: 'host:panel', type: host, rev: 1, fields: {location_id: '%s'}}
`, tc.target)
					if tc.changeNetwork {
						objects += "- {id: 'ip:panel', type: ip, rev: 1, fields: {network_id: 'network:second'}}\n"
					}
					err = approveMerge(t, b, objects)
				} else {
					file := monitorBackup(t, b, kind)
					for _, h := range file.Tables["hosts"] {
						switch h["id"] {
						case oldHost:
							h["model"] = "NAS2"
						case "host:panel":
							h["location_id"] = tc.target
						}
					}
					if tc.changeNetwork {
						file.Tables["ips"][0]["network_id"] = "network:second"
					}
					err = (backup.Service{DB: b.Store.DB}).Restore(b.ctx, file)
				}
				if tc.field != "" {
					var invalid *catalog.ValidationError
					if !errors.As(err, &invalid) || len(invalid.Fields) != 1 || invalid.Fields[0].Field != tc.field {
						t.Fatalf("预期拒绝 %s，实际 %v", tc.field, err)
					}
					after := monitorBackup(t, b, "catalog").Tables
					for name, rows := range before {
						if !reflect.DeepEqual(rows, after[name]) {
							t.Fatalf("拒绝后 %s 表发生变化", name)
						}
					}
					return
				}
				if err != nil {
					t.Fatal(err)
				}
				network := "network:site"
				if tc.changeNetwork {
					network = "network:second"
				}
				panel, err := b.Store.Get(b.ctx, "host:panel")
				if err != nil || panel.Fields["location_id"] != tc.target {
					t.Fatal(panel, err)
				}
				other, err := b.Store.Get(b.ctx, oldHost)
				if err != nil || other.Fields["model"] != "NAS2" {
					t.Fatal(other, err)
				}
				if tc.withIP {
					ip, err := b.Store.Get(b.ctx, "ip:panel")
					if err != nil || ip.Fields["network_id"] != network {
						t.Fatal(ip, err)
					}
				}
			})
		}
	}
}

func TestMonitorImportLongestPrefix(t *testing.T) {
	b := hardware(t)
	b.asset("location:room", "location", map[string]any{"kind": "房间", "parent_id": "location:site"})
	b.asset("location:inner", "location", map[string]any{"kind": "站点", "parent_id": "location:site"})
	b.asset("host:panel", "host", monitorFields(65, 60))
	b.asset("network:wide", "network", map[string]any{"location_id": "location:site", "cidr": "192.0.2.0/24"})
	b.asset("network:inner", "network", map[string]any{"location_id": "location:inner", "cidr": "192.0.2.0/26"})
	b.asset("ip:panel", "ip", map[string]any{"host_id": "host:panel", "address": "192.0.2.5"})
	b.asset("ip:second", "ip", map[string]any{"host_id": "host:panel", "address": "192.0.2.200"})

	// 单独导入网段也要重查已有 IP，不能静默重绑到更长前缀或接受并列匹配。
	const add = "- {id: 'network:room', type: network, name: 房间网段, fields: {location_id: 'location:room', cidr: '192.0.2.0/%d'}}\n"
	for _, bits := range []int{24, 25} {
		if err := approveMerge(t, b, fmt.Sprintf(add, bits)); !errors.Is(err, catalog.ErrInvalid) {
			t.Fatalf("不应接受 /%d 网段变动，实际 %v", bits, err)
		}
		if _, err := b.Store.Get(b.ctx, "network:room"); err == nil {
			t.Fatal("拒绝后仍新增了网段")
		}
	}
	// 同批指定新引用，校验最终结果。另一条地址仍应落在原网段。
	if err := approveMerge(t, b, fmt.Sprintf(add, 25)+"- {id: 'ip:panel', type: ip, rev: 1, fields: {network_id: 'network:room'}}\n"); err != nil {
		t.Fatal(err)
	}
	for id, network := range map[string]string{"ip:panel": "network:room", "ip:second": "network:wide"} {
		ip, err := b.Store.Get(b.ctx, id)
		if err != nil || ip.Fields["network_id"] != network {
			t.Fatal(ip, err)
		}
	}
}

func TestMonitorImportReleasedIP(t *testing.T) {
	b := hardware(t)
	b.asset("host:panel", "host", monitorFields(65, 60))
	b.asset("network:site", "network", map[string]any{"location_id": "location:site", "cidr": "2001:db8::/64"})
	b.asset("ip:panel", "ip", map[string]any{"host_id": "host:panel", "address": "2001:db8::5"})
	op, err := b.OfflineHost(b.ctx, b.user, "host:panel", 1, catalog.OfflineOptions{IPs: true}, "临时停用")
	if err != nil {
		t.Fatal(err)
	}
	s := backup.Service{DB: b.Store.DB}
	for _, kind := range []string{"catalog", "full"} {
		if err := s.Restore(b.ctx, monitorBackup(t, b, kind)); err != nil {
			t.Fatal(kind, err)
		}
	}
	if _, err := b.RestoreHost(b.ctx, b.user, "host:panel", op, "重新启用"); err != nil {
		t.Fatal(err)
	}
	ip, err := b.Store.Get(b.ctx, "ip:panel")
	if err != nil || ip.Fields["address"] != "2001:db8::5" || ip.Fields["network_id"] != "network:site" {
		t.Fatal(ip, err)
	}
}

func TestMonitorImportLegacy(t *testing.T) {
	for _, kind := range []string{"catalog", "full"} {
		for version := 18; version <= 20; version++ {
			t.Run(fmt.Sprintf("%s/v%d", kind, version), func(t *testing.T) {
				b := hardware(t)
				b.asset("network:site", "network", map[string]any{"location_id": "location:site", "cidr": "192.0.2.0/24"})
				b.asset("ip:old", "ip", map[string]any{"host_id": oldHost, "address": "192.0.2.5"})
				legacy := monitorBackup(t, b, kind)
				delete(legacy.Tables, "monitors")
				if version < 20 {
					delete(legacy.Tables, "part_moves")
					delete(legacy.Tables, "host_retirements")
				}
				if version < 19 {
					delete(legacy.Tables, "parts")
					delete(legacy.Tables, "purchases")
				}
				raw, err := yaml.Marshal(legacy)
				if err != nil {
					t.Fatal(err)
				}
				file, _, err := backup.Parse(raw)
				if err != nil {
					t.Fatal(err)
				}
				b.asset("host:panel", "host", monitorFields(65, 60))
				s := backup.Service{DB: b.Store.DB}
				if err = s.Restore(b.ctx, file); err != nil {
					t.Fatal(err)
				}
				ip, err := b.Store.Get(b.ctx, "ip:old")
				if err != nil || ip.Fields["network_id"] != "network:site" || ip.Fields["host_id"] != oldHost {
					t.Fatal(ip, err)
				}
			})
		}
	}
}
