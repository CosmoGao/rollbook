package backup

import (
	"bytes"
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/CosmoGao/rollbook/internal/auth"
	"github.com/CosmoGao/rollbook/internal/catalog"
	"github.com/CosmoGao/rollbook/internal/db"
	"gopkg.in/yaml.v3"
)

func TestRoundTripAndRollback(t *testing.T) {
	ctx := context.Background()
	d, err := db.Open(ctx, filepath.Join(t.TempDir(), "db.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	for _, q := range []string{
		`INSERT INTO users(id,login,password_hash,created_at) VALUES('u','admin','bcrypt-hash','now')`,
		`INSERT INTO api_keys(id,name,token_hash,level,issuer_user_id,created_at) VALUES('k','agent',x'001122','read','u','now')`,
		`INSERT INTO identity_bindings(provider,instance,subject,user_id,allowed) VALUES('oidc','https://issuer.example','sub','u',1)`,
		`INSERT INTO sessions(id_hash,user_id,expires_at,csrf_hash) VALUES(x'01','u','later',x'02')`,
		`INSERT INTO objects(id,type,name,created_at,created_by,updated_at,updated_by) VALUES('location:a','location','北京','now','u','now','u')`,
		`INSERT INTO locations(id,kind) VALUES('location:a','站点')`,
		`INSERT INTO objects(id,type,name,created_at,created_by,updated_at,updated_by) VALUES('host:a','host','机器','now','u','now','u')`,
		`INSERT INTO hosts(id,kind,location_id) VALUES('host:a','物理机','location:a')`,
		`INSERT INTO search_documents(object_id,name) VALUES('host:a','机器')`,
	} {
		if _, err = d.ExecContext(ctx, q); err != nil {
			t.Fatal(err)
		}
	}
	s := Service{DB: d}
	data, err := s.Export(ctx, "full")
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(data, []byte("sessions")) || bytes.Contains(data, []byte("001122")) {
		t.Fatal("session or raw hash leaked")
	}
	f, p, err := Parse(data)
	if err != nil {
		t.Fatal(err)
	}
	if p.Counts["objects"] != 2 || p.Counts["api_keys"] != 1 {
		t.Fatal(p)
	}
	if err = s.Restore(ctx, f); err != nil {
		t.Fatal(err)
	}
	var n int
	for _, tc := range []struct {
		q    string
		want int
	}{{"SELECT count(*) FROM objects", 2}, {"SELECT count(*) FROM hosts", 1}, {"SELECT count(*) FROM sessions", 0}, {"SELECT count(*) FROM identity_bindings", 1}, {"SELECT count(*) FROM search_documents WHERE search_documents MATCH '机器'", 1}} {
		if err = d.QueryRowContext(ctx, tc.q).Scan(&n); err != nil || n != tc.want {
			t.Fatalf("%s: %d %v", tc.q, n, err)
		}
	}
	broken := f
	broken.Tables = map[string][]map[string]any{}
	for k, v := range f.Tables {
		broken.Tables[k] = v
	}
	broken.Tables["hosts"] = []map[string]any{{"id": "host:a", "kind": "物理机", "location_id": "location:missing"}}
	if err = s.Restore(ctx, broken); err == nil {
		t.Fatal("broken reference accepted")
	}
	if err = d.QueryRowContext(ctx, "SELECT count(*) FROM hosts").Scan(&n); err != nil || n != 1 {
		t.Fatal("old database changed", n, err)
	}
	for _, q := range []string{
		`INSERT INTO objects(id,type,name,created_at,created_by,updated_at,updated_by) VALUES('change:old','change','旧提议','now','u','now','u')`,
		`INSERT INTO changes(id,object_type,object_id,action,diff_json,actor,via,reason,state,base_rev,base_object_json) VALUES('change:old','host','host:a','update','{}','u','rest','旧提议','待确认',1,'{"id":"host:a"}')`,
	} {
		if _, err = d.ExecContext(ctx, q); err != nil {
			t.Fatal(err)
		}
	}
	oldData, err := s.Export(ctx, "full")
	if err != nil {
		t.Fatal(err)
	}
	oldFile, _, err := Parse(oldData)
	if err != nil {
		t.Fatal(err)
	}
	delete(oldFile.Tables["changes"][0], "base_object_json")
	if err = s.Restore(ctx, oldFile); err != nil {
		t.Fatal("旧备份应可恢复", err)
	}
	f.SchemaVersion = 99
	if _, _, err := Parse(mustYAML(t, f)); err == nil {
		t.Fatal("future version accepted")
	}
}

func TestLegacyFullBackupRestoresUsersAndKeys(t *testing.T) {
	ctx := context.Background()
	d, err := db.Open(ctx, filepath.Join(t.TempDir(), "legacy.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	for _, q := range []string{
		`INSERT INTO users(id,login,password_hash,created_at) VALUES('u','owner','old-hash','now')`,
		`INSERT INTO api_keys(id,name,token_hash,level,issuer_user_id,created_at) VALUES('k','agent',x'001122','read','u','now')`,
	} {
		if _, err = d.ExecContext(ctx, q); err != nil {
			t.Fatal(err)
		}
	}
	s := Service{DB: d}
	data, err := s.Export(ctx, "full")
	if err != nil {
		t.Fatal(err)
	}
	var f File
	if err = yaml.Unmarshal(data, &f); err != nil {
		t.Fatal(err)
	}
	delete(f.Tables, "identity_bindings")
	delete(f.Tables, "auth_settings")
	legacy, err := yaml.Marshal(f)
	if err != nil {
		t.Fatal(err)
	}
	f, _, err = Parse(legacy)
	if err != nil {
		t.Fatal("legacy parse", err)
	}
	if err = s.Restore(ctx, f); err != nil {
		t.Fatal("legacy restore", err)
	}
	var hash string
	var level string
	if err = d.QueryRowContext(ctx, "SELECT password_hash FROM users WHERE id='u'").Scan(&hash); err != nil || hash != "old-hash" {
		t.Fatal(hash, err)
	}
	if err = d.QueryRowContext(ctx, "SELECT level FROM api_keys WHERE id='k' AND issuer_user_id='u'").Scan(&level); err != nil || level != "read" {
		t.Fatal(level, err)
	}
	var enabled string
	if err = d.QueryRowContext(ctx, "SELECT value FROM auth_settings WHERE name='local_login_enabled'").Scan(&enabled); err != nil || enabled != "1" {
		t.Fatal(enabled, err)
	}
}
func TestDeviceBackupRoundTrip(t *testing.T) {
	ctx := context.Background()
	d, err := db.Open(ctx, filepath.Join(t.TempDir(), "devices.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	store := catalog.Store{DB: d}
	for _, item := range []catalog.Object{
		{ID: "location:home", Type: "location", Name: "家", Fields: map[string]any{"kind": "站点"}},
		{ID: "host:hub", Type: "host", Name: "网关", Fields: map[string]any{"kind": "智能家居中枢与网关", "location_id": "location:home"}},
		{ID: "host:sensor", Type: "host", Name: "门磁", Aliases: []string{"入口传感器"}, Tags: []string{"Zigbee"}, Fields: map[string]any{"kind": "传感器与控制器", "location_id": "location:home", "model": "Example Sensor"}},
		{ID: "service:hub", Type: "service", Name: "网关服务", Fields: map[string]any{"host_id": "host:hub"}},
		{ID: "dependency:sensor", Type: "dependency", Name: "依赖网关", Fields: map[string]any{"from_id": "host:sensor", "to_id": "host:hub", "kind": "依赖", "note": "Zigbee"}},
	} {
		if _, err = store.Create(ctx, item, "tester"); err != nil {
			t.Fatal(err)
		}
	}
	s := Service{DB: d}
	data, err := s.Export(ctx, "catalog")
	if err != nil {
		t.Fatal(err)
	}
	f, _, err := Parse(data)
	if err != nil {
		t.Fatal(err)
	}
	if f.SchemaVersion != 1 {
		t.Fatal(f.SchemaVersion)
	}
	if err = s.Restore(ctx, f); err != nil {
		t.Fatal(err)
	}
	obj, err := store.Get(ctx, "host:sensor")
	if err != nil {
		t.Fatal(err)
	}
	if obj.Fields["kind"] != "传感器与控制器" || len(obj.Aliases) != 1 || obj.Aliases[0] != "入口传感器" || len(obj.Tags) != 1 || obj.Tags[0] != "Zigbee" {
		t.Fatal(obj)
	}
	var count int
	if err = d.QueryRow("SELECT count(*) FROM services WHERE host_id='host:hub'").Scan(&count); err != nil || count != 1 {
		t.Fatal(count, err)
	}
	if err = d.QueryRow("SELECT count(*) FROM dependencies WHERE from_id='host:sensor' AND to_id='host:hub'").Scan(&count); err != nil || count != 1 {
		t.Fatal(count, err)
	}
	if err = d.QueryRow("SELECT count(*) FROM ips WHERE host_id='host:sensor'").Scan(&count); err != nil || count != 0 {
		t.Fatal(count, err)
	}
}
func mustYAML(t *testing.T, f File) []byte {
	t.Helper()
	b, e := yaml.Marshal(f)
	if e != nil {
		t.Fatal(e)
	}
	return b
}
func TestAtomicFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "data", "backup.yaml")
	if err := WriteAtomic(path, []byte("schema_version: 1\n")); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != 0600 {
		t.Fatalf("mode: %v", info.Mode())
	}
}

func TestFullImportClearsPageProvidersAndRejectsClosedLocal(t *testing.T) {
	ctx := context.Background()
	d, err := db.Open(ctx, filepath.Join(t.TempDir(), "auth-backup.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if _, err = d.ExecContext(ctx, "INSERT INTO auth_provider_settings(kind,enabled,config,secret) VALUES('feishu',1,'{}','v1:fake-ciphertext')"); err != nil {
		t.Fatal(err)
	}
	s := Service{DB: d}
	data, err := s.Export(ctx, "full")
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(data, []byte("auth_provider_settings")) || bytes.Contains(data, []byte("fake-ciphertext")) {
		t.Fatal("page credential exported")
	}
	f, _, err := Parse(data)
	if err != nil {
		t.Fatal(err)
	}
	if err = s.Restore(ctx, f); err != nil {
		t.Fatal(err)
	}
	var count int
	if err = d.QueryRowContext(ctx, "SELECT count(*) FROM auth_provider_settings").Scan(&count); err != nil || count != 0 {
		t.Fatal(count, err)
	}
	f.Tables["auth_settings"] = []map[string]any{{"name": "local_login_enabled", "value": "0"}}
	if err = s.Restore(ctx, f); err == nil {
		t.Fatal("unsafe full import accepted")
	}
}

func TestPartKitBackupAndLegacy(t *testing.T) {
	ctx := context.Background()
	for _, kind := range []string{"catalog", "full"} {
		t.Run(kind, func(t *testing.T) {
			d, err := db.Open(ctx, ":memory:")
			if err != nil {
				t.Fatal(err)
			}
			defer d.Close()
			s := Service{DB: d}
			svc := catalog.Service{Store: catalog.Store{DB: d}}
			user := auth.Principal{UserID: "u", Login: "owner"}
			if _, err = svc.SavePart(ctx, user, "", 0, []byte(`{"quantity":2,"part":{"category":"memory","specs":{"capacity_gb":"32"},"state":"idle"},"purchase":{"amount":"520.10","currency":"CNY"}}`), "盘点", "rest", false); err != nil {
				t.Fatal(err)
			}
			data, err := s.Export(ctx, kind)
			if err != nil {
				t.Fatal(err)
			}
			f, _, err := Parse(data)
			if err != nil {
				t.Fatal(err)
			}
			if _, err = d.Exec("DELETE FROM parts; DELETE FROM purchases"); err != nil {
				t.Fatal(err)
			}
			if err = s.Restore(ctx, f); err != nil {
				t.Fatal(err)
			}
			items, err := (catalog.Query{Service: svc}).Parts(ctx, user, "", "", "", "")
			if err != nil || len(items.Items) != 2 || items.Items[0].PurchaseID != items.Items[1].PurchaseID || items.Totals["CNY"] != "520.10" {
				t.Fatal(items, err)
			}
			f.Tables["parts"][0]["data_json"] = `{"category":"memory","state":"idle","specs":{"watts":"50"}}`
			if err = s.Restore(ctx, f); err == nil {
				t.Fatal("invalid specs")
			}
			f.Tables["parts"] = f.Tables["parts"][1:]
			if err = s.Restore(ctx, f); err == nil {
				t.Fatal("partial kit")
			}
			delete(f.Tables, "parts")
			delete(f.Tables, "purchases")
			f.Tables["changes"] = nil
			f.Tables["objects"] = nil
			data, err = yaml.Marshal(f)
			if err != nil {
				t.Fatal(err)
			}
			legacy, _, err := Parse(data)
			if err != nil {
				t.Fatal(err)
			}
			preview, _, err := s.RestorePreview(ctx, legacy)
			if err != nil || preview.ObjectDifferences["part"].Deleted != 2 || preview.ObjectDifferences["purchase"].Deleted != 1 {
				t.Fatal(preview, err)
			}
			if err = s.Restore(ctx, legacy); err != nil {
				t.Fatal(err)
			}
			if items, err = (catalog.Query{Service: svc}).Parts(ctx, user, "", "", "", ""); err != nil || len(items.Items) != 0 {
				t.Fatal(items, err)
			}
		})
	}
}
