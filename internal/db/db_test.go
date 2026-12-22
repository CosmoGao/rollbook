package db

import (
	"context"
	"database/sql"
	"fmt"
	"path/filepath"
	"testing"
)

func TestMigrationAndSQLiteFeatures(t *testing.T) {
	path := filepath.Join(t.TempDir(), "rollbook.db")
	ctx := context.Background()
	for attempt := 0; attempt < 2; attempt++ {
		database, err := Open(ctx, path)
		if err != nil {
			t.Fatal(err)
		}
		var count int
		if err := database.QueryRow("SELECT COUNT(*) FROM schema_migrations").Scan(&count); err != nil {
			t.Fatal(err)
		}
		if count != 22 {
			t.Fatalf("migration count = %d", count)
		}
		var mode string
		if err := database.QueryRow("PRAGMA journal_mode").Scan(&mode); err != nil {
			t.Fatal(err)
		}
		if mode != "wal" {
			t.Fatalf("journal mode = %q", mode)
		}
		var foreignKeys int
		if err := database.QueryRow("PRAGMA foreign_keys").Scan(&foreignKeys); err != nil {
			t.Fatal(err)
		}
		if foreignKeys != 1 {
			t.Fatal("foreign keys disabled")
		}
		if _, err := database.Exec("INSERT INTO search_documents(object_id,name) VALUES ('host:a','测试主机')"); err != nil {
			t.Fatal(err)
		}
		var name string
		err = database.QueryRow("SELECT name FROM search_documents WHERE search_documents MATCH '测试主机'").Scan(&name)
		if err != nil && err != sql.ErrNoRows {
			t.Fatal(err)
		}
		if err == sql.ErrNoRows {
			t.Fatal("FTS5 failed to index document")
		}
		if err := database.Close(); err != nil {
			t.Fatal(err)
		}
	}
}

func TestUpgradePreservesReferencedHostsAndSearch(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "old.db")
	d, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	d.SetMaxOpenConns(1)
	if _, err = d.Exec("PRAGMA foreign_keys=ON"); err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= 14; i++ {
		files, err := migrations.ReadDir("migrations")
		if err != nil {
			t.Fatal(err)
		}
		for _, file := range files {
			if len(file.Name()) < 3 || file.Name()[:3] != fmt.Sprintf("%03d", i) {
				continue
			}
			source, err := migrations.ReadFile("migrations/" + file.Name())
			if err != nil {
				t.Fatal(err)
			}
			if _, err = d.Exec(string(source)); err != nil {
				t.Fatalf("%s: %v", file.Name(), err)
			}
			if _, err = d.Exec("INSERT INTO schema_migrations(version,applied_at) VALUES (?,?)", i, "2026-01-01"); err != nil {
				t.Fatal(err)
			}
		}
	}
	for _, item := range []struct{ id, typ, name string }{{"location:site", "location", "站点"}, {"host:router", "host", "路由器"}, {"host:vm", "host", "云实例"}, {"service:dns", "service", "DNS"}, {"network:lan", "network", "局域网"}, {"ip:router", "ip", "地址"}, {"uplink:wan", "uplink", "外网"}} {
		if _, err = d.Exec("INSERT INTO objects(id,type,name,created_at,created_by,updated_at,updated_by) VALUES (?,?,?,'2026-01-01','test','2026-01-01','test')", item.id, item.typ, item.name); err != nil {
			t.Fatal(err)
		}
	}
	for _, statement := range []string{
		"INSERT INTO locations(id,kind) VALUES ('location:site','站点')",
		"INSERT INTO hosts(id,kind,location_id,model) VALUES ('host:router','网络设备','location:site','Router X')",
		"INSERT INTO hosts(id,kind,location_id,parent_host_id) VALUES ('host:vm','虚拟机','location:site','host:router')",
		"INSERT INTO uplinks(id,location_id,edge_device_id) VALUES ('uplink:wan','location:site','host:router')",
		"INSERT INTO services(id,host_id) VALUES ('service:dns','host:router')",
		"INSERT INTO networks(id,cidr,location_id,router_id,uplink_id) VALUES ('network:lan','192.0.2.0/24','location:site','host:router','uplink:wan')",
		"INSERT INTO ips(id,address,network_id,host_id) VALUES ('ip:router','192.0.2.1','network:lan','host:router')",
	} {
		if _, err = d.Exec(statement); err != nil {
			t.Fatal(err)
		}
	}
	if err = d.Close(); err != nil {
		t.Fatal(err)
	}
	upgraded, err := Open(ctx, path)
	if err != nil {
		t.Fatal(err)
	}
	defer upgraded.Close()
	for _, table := range []string{"hosts", "services", "networks", "ips", "uplinks"} {
		var count int
		if err = upgraded.QueryRow("SELECT count(*) FROM " + table).Scan(&count); err != nil || count == 0 {
			t.Fatalf("%s count=%d: %v", table, count, err)
		}
	}
	var id string
	if err = upgraded.QueryRow("SELECT object_id FROM search_documents WHERE search_documents MATCH 'Router'").Scan(&id); err != nil || id != "host:router" {
		t.Fatalf("old model search: %q %v", id, err)
	}
	for _, kind := range []string{"智能电视", "游戏机", "传感器与控制器"} {
		if _, err = upgraded.Exec("INSERT INTO objects(id,type,name,created_at,created_by,updated_at,updated_by) VALUES (?,'host',?,'2026-01-01','test','2026-01-01','test')", "host:"+kind, kind); err != nil {
			t.Fatal(err)
		}
		if _, err = upgraded.Exec("INSERT INTO hosts(id,kind,location_id) VALUES (?,?,?)", "host:"+kind, kind, "location:site"); err != nil {
			t.Fatal(err)
		}
	}
	rows, err := upgraded.Query("PRAGMA foreign_key_check")
	if err != nil {
		t.Fatal(err)
	}
	if rows.Next() {
		t.Fatal("foreign key check failed")
	}
	rows.Close()
}

func TestUpgradeV15PreservesUserKeyAndSession(t *testing.T) {
	ctx := context.Background()
	d, err := sql.Open("sqlite", filepath.Join(t.TempDir(), "old.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	d.SetMaxOpenConns(1)
	for _, q := range []string{
		"PRAGMA foreign_keys=ON",
		"CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,applied_at TEXT)",
		"CREATE TABLE hosts(id,kind,net_role,uplink_id,parent_host_id,location_id,model,os,os_version,resources_json,mgmt_url)",
		"CREATE TABLE users(id TEXT PRIMARY KEY,login TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,password_reset_at TEXT)",
		"CREATE TABLE api_keys(id TEXT PRIMARY KEY,name TEXT,token_hash BLOB,level TEXT,issuer_user_id TEXT REFERENCES users(id),created_at TEXT)",
		"CREATE TABLE sessions(id_hash BLOB PRIMARY KEY,user_id TEXT REFERENCES users(id),expires_at TEXT,csrf_hash BLOB)",
		"INSERT INTO users(id,login,password_hash,created_at) VALUES('u','owner','old-hash','now')",
		"INSERT INTO api_keys(id,name,token_hash,level,issuer_user_id,created_at) VALUES('k','agent',x'01','read','u','now')",
		"INSERT INTO sessions(id_hash,user_id,expires_at,csrf_hash) VALUES(x'02','u','later',x'03')",
	} {
		if _, err = d.ExecContext(ctx, q); err != nil {
			t.Fatal(q, err)
		}
	}
	for version := 1; version <= 15; version++ {
		if _, err = d.ExecContext(ctx, "INSERT INTO schema_migrations(version,applied_at) VALUES(?,?)", version, "now"); err != nil {
			t.Fatal(err)
		}
	}
	if err = Migrate(ctx, d); err != nil {
		t.Fatal(err)
	}
	var count int
	for _, q := range []string{"SELECT count(*) FROM users WHERE id='u' AND password_hash='old-hash'", "SELECT count(*) FROM api_keys WHERE id='k' AND issuer_user_id='u'", "SELECT count(*) FROM sessions WHERE user_id='u' AND provider='local'"} {
		if err = d.QueryRowContext(ctx, q).Scan(&count); err != nil || count != 1 {
			t.Fatal(q, count, err)
		}
	}
	rows, err := d.QueryContext(ctx, "PRAGMA foreign_key_check")
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	if rows.Next() {
		t.Fatal("foreign key broken")
	}
}

// 用当时版本的迁移建库并写入旧数据，重新打开时走正式升级路径。
func upgradeFixture(t *testing.T, version int, seed string) *sql.DB {
	t.Helper()
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), fmt.Sprintf("v%d.db", version))
	d, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	entries, err := migrations.ReadDir("migrations")
	if err != nil {
		t.Fatal(err)
	}
	for i, file := range entries {
		if i >= version {
			break
		}
		source, err := migrations.ReadFile("migrations/" + file.Name())
		if err != nil {
			t.Fatal(err)
		}
		if _, err = d.Exec(string(source)); err != nil {
			t.Fatal(file.Name(), err)
		}
		if _, err = d.Exec("INSERT INTO schema_migrations VALUES(?,?)", i+1, "2026-01-01"); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = d.Exec(seed); err != nil {
		t.Fatal(err)
	}
	if err = d.Close(); err != nil {
		t.Fatal(err)
	}
	d, err = Open(ctx, path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.Close() })
	return d
}

func TestV18ToPartsPreservesAuditAndIndexes(t *testing.T) {
	d := upgradeFixture(t, 18, `INSERT INTO objects(id,type,name,created_at,created_by,updated_at,updated_by) VALUES
 ('location:old','location','旧站点','now','owner','now','owner'),('host:old','host','旧设备','now','owner','now','owner'),('change:old','change','建档','now','owner','now','owner');
 INSERT INTO locations(id,kind) VALUES('location:old','站点');
 INSERT INTO hosts(id,kind,location_id) VALUES('host:old','NAS','location:old');
 INSERT INTO changes(id,object_type,object_id,action,diff_json,actor,via,reason,state) VALUES('change:old','host','host:old','create','{}','owner','rest','旧库建档','已生效');`)
	for query, want := range map[string]int{
		"SELECT count(*) FROM parts":     0,
		"SELECT count(*) FROM purchases": 0,
		"SELECT count(*) FROM hosts h JOIN changes c ON h.id=c.object_id WHERE c.reason='旧库建档' AND h.location_id='location:old'":                                1,
		"SELECT count(*) FROM sqlite_master WHERE type='index' AND name IN ('objects_type_status_verified','changes_object','hosts_location','parts_purchase')": 4,
		"SELECT count(*) FROM pragma_foreign_key_check": 0,
		"PRAGMA foreign_keys":                           1,
	} {
		var got int
		if err := d.QueryRow(query).Scan(&got); err != nil || got != want {
			t.Fatal(query, got, err)
		}
	}
}

func TestV19ToMovesPreservesStock(t *testing.T) {
	d := upgradeFixture(t, 19, `
 INSERT INTO purchases VALUES('purchase:012345abcdef',1,'{}');
 INSERT INTO parts VALUES ('part:012345abcdef-01','purchase:012345abcdef',7,'{"state":"idle","category":"hdd"}');`)
	var count int
	if err := d.QueryRow(`SELECT count(*) FROM parts p JOIN purchases b ON p.purchase_id=b.id WHERE p.rev=7 AND p.data_json->>'state'='idle'
 AND NOT EXISTS(SELECT 1 FROM part_moves) AND NOT EXISTS(SELECT 1 FROM pragma_foreign_key_check)`).Scan(&count); err != nil || count != 1 {
		t.Fatal(count, err)
	}
}

func TestV20MonitorUpgrade(t *testing.T) {
	d := upgradeFixture(t, 20, `INSERT INTO objects(id,type,name,created_at,created_by,updated_at,updated_by) VALUES
 ('location:desk','location','书桌','now','owner','now','owner'),('host:screen','host','4K 显示器','now','owner','now','owner'),
 ('host:pc','host','PC','now','owner','now','owner'), ('host:vm','host','VM','now','owner','now','owner');
 INSERT INTO locations(id,kind) VALUES('location:desk','桌面');
 INSERT INTO hosts(id,kind,location_id,model) VALUES('host:screen','其他设备','location:desk','Sample'),('host:pc','物理机','location:desk',NULL);
 INSERT INTO hosts(id,kind,location_id,parent_host_id) VALUES('host:vm','虚拟机','location:desk','host:pc');
 INSERT INTO purchases VALUES('purchase:012345abcdef',1,'{}');
 INSERT INTO parts VALUES ('part:012345abcdef-01','purchase:012345abcdef',2,'{"state":"installed","category":"hdd"}');
 INSERT INTO part_moves(id,part_id,part_rev,moved_at,reason,from_state,from_storage,state,storage,host_id,host_name,slot)
 VALUES('move:1','part:012345abcdef-01',2,'2026-01-01','首次安装','idle','','installed','','host:pc','PC','A');`)
	for query, want := range map[string]int{
		"SELECT count(*) FROM monitors": 0,
		"SELECT count(*) FROM hosts WHERE id='host:screen' AND kind='其他设备' AND model='Sample' AND location_id='location:desk'":  1,
		"SELECT count(*) FROM hosts h JOIN part_moves m ON h.parent_host_id=m.host_id WHERE h.id='host:vm' AND m.slot='A'":      1,
		"SELECT count(*) FROM sqlite_master WHERE type='index' AND name IN ('hosts_parent','hosts_location','part_moves_host')": 3,
		"SELECT count(*) FROM pragma_foreign_key_check": 0,
		"PRAGMA foreign_keys":                           1,
	} {
		var got int
		if err := d.QueryRow(query).Scan(&got); err != nil || got != want {
			t.Fatal(query, got, err)
		}
	}
}

func TestV21ToPlans(t *testing.T) {
	d := upgradeFixture(t, 21, `
 INSERT INTO objects(id,type,name,created_at,created_by,updated_at,updated_by) VALUES
 ('location:a','location','站点','now','owner','now','owner'),('host:a','host','旧屏','now','owner','now','owner');
 INSERT INTO locations(id,kind) VALUES('location:a','站点');
 INSERT INTO hosts(id,kind,location_id) VALUES('host:a','显示器','location:a');
 INSERT INTO monitors VALUES('host:a','{"state":"idle"}');
 INSERT INTO purchases VALUES('purchase:012345abcdef',1,'{}');
 INSERT INTO parts VALUES('part:012345abcdef-01','purchase:012345abcdef',7,'{"category":"memory","state":"idle"}');`)
	var ok bool
	if err := d.QueryRow(`SELECT EXISTS(SELECT 1 FROM monitors WHERE id='host:a') AND EXISTS(SELECT 1 FROM parts WHERE rev=7)
 AND NOT EXISTS(SELECT 1 FROM hardware_plans) AND NOT EXISTS(SELECT 1 FROM part_reservations)
 AND NOT EXISTS(SELECT 1 FROM pragma_foreign_key_check)`).Scan(&ok); err != nil || !ok {
		t.Fatal(ok, err)
	}
}
