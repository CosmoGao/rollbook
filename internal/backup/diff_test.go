package backup

import (
	"context"
	"path/filepath"
	"testing"

	"github.com/CosmoGao/rollbook/internal/db"
)

func TestRestorePreviewShowsDeletedObjectsAndChanges(t *testing.T) {
	ctx := context.Background()
	d, err := db.Open(ctx, filepath.Join(t.TempDir(), "catalog.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	s := Service{DB: d}
	data, err := s.Export(ctx, "catalog")
	if err != nil {
		t.Fatal(err)
	}
	target, _, err := Parse(data)
	if err != nil {
		t.Fatal(err)
	}
	for _, sql := range []string{
		`INSERT INTO objects(id,type,name,created_at,created_by,updated_at,updated_by) VALUES('location:new','location','新站点','now','owner','now','owner')`,
		`INSERT INTO locations(id,kind) VALUES('location:new','站点')`,
		`INSERT INTO objects(id,type,name,created_at,created_by,updated_at,updated_by) VALUES('change:new','change','新变更','now','owner','now','owner')`,
		`INSERT INTO changes(id,object_type,object_id,action,diff_json,actor,via,reason,state) VALUES('change:new','location','location:new','create','{}','owner','rest','新增站点','已生效')`,
	} {
		if _, err = d.ExecContext(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	p, hash, err := s.RestorePreview(ctx, target)
	if err != nil {
		t.Fatal(err)
	}
	if hash == "" || p.Differences["objects"].Deleted != 2 || p.ObjectDifferences["location"].Deleted != 1 || len(p.LostChanges) != 1 || p.LostChanges[0].Reason != "新增站点" {
		t.Fatal(p)
	}
	if _, err = d.ExecContext(ctx, `UPDATE objects SET name='已修改' WHERE id='location:new'`); err != nil {
		t.Fatal(err)
	}
	_, changedHash, err := s.RestorePreview(ctx, target)
	if err != nil {
		t.Fatal(err)
	}
	if changedHash == hash {
		t.Fatal("changed data retained preview fingerprint")
	}
}

func TestRestorePreviewHostRetirement(t *testing.T) {
	for _, kind := range []string{"catalog", "full"} {
		t.Run(kind, func(t *testing.T) {
			ctx := context.Background()
			d, err := db.Open(ctx, ":memory:")
			if err != nil {
				t.Fatal(err)
			}
			defer d.Close()
			s := Service{DB: d}
			snapshot := func() File {
				t.Helper()
				data, err := s.Export(ctx, kind)
				if err != nil {
					t.Fatal(err)
				}
				f, _, err := Parse(data)
				if err != nil {
					t.Fatal(err)
				}
				return f
			}
			if _, err = d.Exec(`INSERT INTO objects(id,type,name,created_at,created_by,updated_at,updated_by)
 VALUES('location:test','location','实验室','now','owner','now','owner');
 INSERT INTO locations(id,kind) VALUES('location:test','站点')`); err != nil {
				t.Fatal(err)
			}
			empty := snapshot()
			_, err = d.Exec(`INSERT INTO objects(id,type,name,status,created_at,created_by,updated_at,updated_by)
 VALUES('host:test','host','工作站','停用','now','owner','now','owner');
 INSERT INTO hosts(id,kind,location_id) VALUES('host:test','物理机','location:test')`)
			if err != nil {
				t.Fatal(err)
			}
			offline := snapshot()
			if _, err = d.Exec(`INSERT INTO host_retirements VALUES('host:test','2026-01-01T00:00:00Z','更换设备')`); err != nil {
				t.Fatal(err)
			}
			retired := snapshot()
			// 先只变动退役标记，再增删整台设备。每一步都按预览实际恢复。
			add, del, mod := DifferenceCount{Added: 1}, DifferenceCount{Deleted: 1}, DifferenceCount{Modified: 1}
			for _, tc := range []struct {
				target       File
				action       string
				host, marker DifferenceCount
			}{
				{offline, "modify", mod, del},
				{retired, "modify", mod, add},
				{empty, "delete", del, del},
				{retired, "add", add, add},
			} {
				p, _, err := s.RestorePreview(ctx, tc.target)
				if err != nil || p.ObjectDifferences["host"] != tc.host || p.Differences["host_retirements"] != tc.marker ||
					len(p.Objects) != 1 || p.Objects[0].ID != "host:test" || p.Objects[0].Action != tc.action {
					t.Fatalf("%s 预览不符 %+v，%v", tc.action, p, err)
				}
				if err = s.Restore(ctx, tc.target); err != nil {
					t.Fatal(err)
				}
			}
		})
	}
}
