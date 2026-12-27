package catalog_test

import (
	"database/sql"
	"errors"
	"slices"
	"testing"

	"github.com/CosmoGao/rollbook/internal/auth"
	"github.com/CosmoGao/rollbook/internal/catalog"
)

func deleteFixture(t *testing.T) (catalog.Service, auth.Principal) {
	t.Helper()
	ctx, _, s, _, p := serviceSetup(t)
	for _, o := range []catalog.Object{
		{ID: "location:test", Type: "location", Name: "站点", Fields: map[string]any{"kind": "站点"}},
		{ID: "host:test", Type: "host", Name: "主机", Fields: map[string]any{"kind": "物理机", "location_id": "location:test"}},
		{ID: "service:app", Type: "service", Name: "应用", Status: "停用", Fields: map[string]any{"host_id": "host:test"}},
		{ID: "service:proxy", Type: "service", Name: "反代", Fields: map[string]any{"host_id": "host:test"}},
		{ID: "port:ssh", Type: "port", Name: "远程连接", Status: "停用", Fields: map[string]any{"service_id": "service:app", "port": 2222, "protocol": "tcp"}},
		{ID: "endpoint:web", Type: "endpoint", Name: "网页", Status: "停用", Fields: map[string]any{"service_id": "service:app", "kind": "反向代理", "url": "https://web.invalid", "via_json": []string{"service:proxy"}}},
	} {
		if _, err := s.CreateAsset(ctx, p, o, 0, "初始化", "web"); err != nil {
			t.Fatal(o.ID, err)
		}
	}
	for _, id := range []string{"service:app", "port:ssh", "endpoint:web"} {
		for rev := int64(1); rev <= 2; rev++ {
			if _, err := s.RecordNote(ctx, p, id, rev, "运维笔记", "内部信息", "记录", "web"); err != nil {
				t.Fatal(err)
			}
		}
	}
	return s, p
}

func TestDeleteGroupPreviewRollbackAndAudit(t *testing.T) {
	ctx := t.Context()
	s, p := deleteFixture(t)
	d := s.Store.DB
	preview := func() catalog.DeletePreview {
		plan, err := s.PreviewDelete(ctx, p, "service:app", 3)
		if err != nil || len(plan.Items) != 9 || plan.Snapshot == "" || len(plan.Blockers) != 0 {
			t.Fatal(plan, err)
		}
		return plan
	}
	plan := preview()
	if err := s.DeleteAsset(ctx, p, "service:app", 3, "单条删除"); !errors.Is(err, catalog.ErrInvalid) {
		t.Fatal(err)
	}
	if _, err := s.ProposeDelete(ctx, p, "service:app", 3, "提议", "web"); !errors.Is(err, catalog.ErrInvalid) {
		t.Fatal(err)
	}
	count := func(query string, want int) {
		t.Helper()
		var n int
		if err := d.QueryRow(query).Scan(&n); err != nil || n != want {
			t.Fatal(query, n, want, err)
		}
	}
	// Fail on the last item, after notes, search entries and generated edges.
	if _, err := d.Exec(`CREATE TRIGGER fail_service BEFORE DELETE ON services BEGIN SELECT RAISE(ABORT,'stop'); END`); err != nil {
		t.Fatal(err)
	}
	if _, err := s.DeleteGroup(ctx, p, "service:app", 3, plan.Snapshot, "已下线"); err == nil {
		t.Fatal("expected rollback")
	}
	if preview().Snapshot != plan.Snapshot {
		t.Fatal("rollback changed preview")
	}
	count("SELECT count(*) FROM changes WHERE action='delete'", 0)
	count("SELECT count(*) FROM search_documents WHERE object_id='port:ssh'", 1)
	if _, err := d.Exec("DROP TRIGGER fail_service"); err != nil {
		t.Fatal(err)
	}
	n, err := s.DeleteGroup(ctx, p, "service:app", 3, plan.Snapshot, "已下线")
	if err != nil || n != 9 {
		t.Fatal(n, err)
	}
	for _, item := range plan.Items {
		if _, err := s.Store.Get(ctx, item.ID); !errors.Is(err, sql.ErrNoRows) {
			t.Fatal(item.ID, err)
		}
	}
	count("SELECT count(DISTINCT object_id) FROM changes WHERE action='delete' AND reason='已下线' AND actor='owner' AND via='web' AND diff_json->>'root_id'='service:app'", 9)
	count("SELECT count(*) FROM search_documents WHERE object_id IN ('port:ssh','endpoint:web','service:app')", 0)
	count("SELECT count(*) FROM dependencies WHERE from_id='service:app'", 0)
	count("SELECT count(*) FROM dependencies WHERE from_id='service:proxy' AND to_id='host:test'", 1)
	count("SELECT count(*) FROM objects WHERE id IN ('host:test','service:proxy','location:test')", 3)
}

func TestDeleteGroupConflictAndBlockers(t *testing.T) {
	ctx := t.Context()
	s, p := deleteFixture(t)
	preview := func() catalog.DeletePreview {
		plan, err := s.PreviewDelete(ctx, p, "service:app", 3)
		if err != nil {
			t.Fatal(err)
		}
		return plan
	}
	conflict := func(snapshot string) {
		t.Helper()
		if _, err := s.DeleteGroup(ctx, p, "service:app", 3, snapshot, "清理"); !errors.Is(err, catalog.ErrConflict) {
			t.Fatal(err)
		}
	}
	initial := preview()
	conflict("invalid")
	if _, err := s.PreviewDelete(ctx, p, "host:test", 1); !errors.Is(err, catalog.ErrInvalid) {
		t.Fatal(err)
	}
	if _, err := s.PreviewDelete(ctx, p, "service:app", 1); !errors.Is(err, catalog.ErrConflict) {
		t.Fatal(err)
	}
	if _, err := s.DeleteGroup(ctx, p, "service:app", 3, initial.Snapshot, " "); !errors.Is(err, catalog.ErrInvalid) {
		t.Fatal(err)
	}
	name := "新端口"
	if _, err := s.Update(ctx, p, "port:ssh", 3, catalog.Patch{Name: &name}, "更名", "web"); err != nil {
		t.Fatal(err)
	}
	conflict(initial.Snapshot)
	old := preview()
	create := func(o catalog.Object) {
		t.Helper()
		if _, err := s.CreateAsset(ctx, p, o, 0, "测试", "web"); err != nil {
			t.Fatal(o.ID, err)
		}
	}
	create(catalog.Object{ID: "version:app", Type: "version", Name: "版本", Fields: map[string]any{"service_id": "service:app", "current_version": "1.0"}})
	conflict(old.Snapshot)
	if _, err := s.RecordNote(ctx, p, initial.Items[len(initial.Items)-1].ID, 1, "决策", "子笔记", "追加", "web"); err != nil {
		t.Fatal(err)
	}
	ready := preview()
	if len(ready.Items) != 11 || ready.Snapshot == "" {
		t.Fatal(ready)
	}
	create(catalog.Object{ID: "credential:app", Type: "credential", Name: "引用", Fields: map[string]any{"target_id": "port:ssh", "vault": "工作", "item_ref": "标识"}})
	create(catalog.Object{ID: "service:other", Type: "service", Name: "外部", Fields: map[string]any{"host_id": "host:test"}})
	create(catalog.Object{ID: "dependency:manual", Type: "dependency", Name: "手工依赖", Fields: map[string]any{"from_id": "service:other", "to_id": "service:app", "kind": "依赖"}})
	create(catalog.Object{ID: "endpoint:other", Type: "endpoint", Name: "外部入口", Fields: map[string]any{"service_id": "service:other", "kind": "反向代理", "url": "https://other.invalid", "via_json": []string{"service:proxy", "service:app"}}})
	proposal, err := s.Propose(ctx, p, "port:ssh", 4, catalog.Patch{Name: &name}, "提议", "web")
	if err != nil {
		t.Fatal(err)
	}
	conflict(ready.Snapshot)
	blocked := preview()
	ids := []string{}
	for _, item := range blocked.Blockers {
		ids = append(ids, item.ID)
	}
	if blocked.Snapshot != "" || len(blocked.Items) != 11 || !slices.Equal(ids, []string{proposal, "credential:app", "dependency:manual", "endpoint:other"}) {
		t.Fatal(ids, blocked)
	}
}

func TestDeleteEndpointPreservesSharedProxy(t *testing.T) {
	ctx := t.Context()
	s, p := deleteFixture(t)
	other, err := s.Store.Get(ctx, "endpoint:web")
	if err != nil {
		t.Fatal(err)
	}
	other.Fields["url"] = "https://second.invalid"
	_, err = s.CreateAsset(ctx, p, catalog.Object{ID: "endpoint:second", Type: "endpoint", Name: "备用", Fields: other.Fields}, 0, "新增", "web")
	if err != nil {
		t.Fatal(err)
	}
	plan, err := s.PreviewDelete(ctx, p, "endpoint:web", 3)
	if err != nil || len(plan.Items) != 3 {
		t.Fatal(err, plan)
	}
	if _, err := s.DeleteGroup(ctx, p, "endpoint:web", 3, plan.Snapshot, "调整入口"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Store.Get(ctx, "dependency:auto:endpoint:second:0"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Store.Get(ctx, "service:app"); err != nil {
		t.Fatal(err)
	}
}

func TestDeleteGroupExceedsDetailPageLimit(t *testing.T) {
	ctx := t.Context()
	s, p := deleteFixture(t)
	for rev := int64(3); rev < 104; rev++ {
		if _, err := s.RecordNote(ctx, p, "port:ssh", rev, "运维笔记", "巡检记录", "巡检", "web"); err != nil {
			t.Fatal(err)
		}
	}
	detail, err := (catalog.Query{Service: s}).AssetDetail(ctx, p, "port:ssh")
	if err != nil || len(detail.Notes) != 100 {
		t.Fatal(len(detail.Notes), err)
	}
	plan, err := s.PreviewDelete(ctx, p, "port:ssh", 104)
	if err != nil || len(plan.Items) != 104 {
		t.Fatal(len(plan.Items), err)
	}
	n, err := s.DeleteGroup(ctx, p, "port:ssh", 104, plan.Snapshot, "清理旧端口")
	if err != nil || n != 104 {
		t.Fatal(n, err)
	}
	service, err := s.PreviewDelete(ctx, p, "service:app", 3)
	if err != nil || len(service.Items) != 6 {
		t.Fatal(service, err)
	}
}
