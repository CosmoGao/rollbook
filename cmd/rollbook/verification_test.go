package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/CosmoGao/rollbook/internal/auth"
	"github.com/CosmoGao/rollbook/internal/catalog"
	"github.com/CosmoGao/rollbook/internal/db"
	"github.com/CosmoGao/rollbook/internal/httpapi"
)

func evidenceFixture(t *testing.T) (httpapi.Engine, auth.Principal, map[auth.Level]string) {
	t.Helper()
	ctx := t.Context()
	d, err := db.Open(ctx, filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.Close() })
	a := auth.Service{DB: d, Pepper: make([]byte, 32)}
	uid, err := a.BootstrapUser(ctx, "owner", "strong password 12345")
	if err != nil {
		t.Fatal(err)
	}
	user := auth.Principal{UserID: uid, Login: "owner"}
	keys := map[auth.Level]string{}
	for _, level := range []auth.Level{auth.Read, auth.Propose, auth.Write} {
		_, raw, err := a.IssueKey(ctx, user, "fixture-"+string(level), level, nil, "")
		if err != nil {
			t.Fatal(err)
		}
		keys[level] = raw
	}
	s := catalog.Service{Store: catalog.Store{DB: d}}
	return httpapi.Engine{Catalog: s, Auth: a}, user, keys
}

// 只连接两个回环测试服务。清单返回独立的观测记录，故意包含与清册不同的值。
func TestEvidenceMixedRun(t *testing.T) {
	ctx, dir := t.Context(), t.TempDir()
	engine, user, keys := evidenceFixture(t)
	s := engine.Catalog
	seed := func(id, name string, fields map[string]any) {
		t.Helper()
		if _, err := s.Store.Create(ctx, catalog.Object{ID: id, Type: strings.Split(id, ":")[0], Name: name, Fields: fields}, "seed"); err != nil {
			t.Fatal(err)
		}
	}
	seed("location:site", "站点甲", map[string]any{"kind": "站点", "city": "示例市"})
	seed("location:rack", "机柜", map[string]any{"kind": "机柜", "parent_id": "location:site"})
	seed("host:one", "一号", map[string]any{"kind": "物理机", "location_id": "location:rack"})
	seed("host:two", "二号", map[string]any{"kind": "NAS", "location_id": "location:site"})
	for _, id := range []string{"ok", "temporary", "offline", "stale", "missing", "conflict", "other", "denied", "race", "snapshot", "incomplete", "recheck"} {
		seed("service:"+id, "演示服务", map[string]any{"host_id": "host:one"})
	}
	seed("port:demo", "服务端口", map[string]any{"service_id": "service:ok", "port": 8080, "protocol": "tcp"})
	if _, err := s.Store.DB.Exec("UPDATE objects SET verified_at=? WHERE id='host:one'", time.Now().UTC().Add(-31*24*time.Hour).Format(time.RFC3339Nano)); err != nil {
		t.Fatal(err)
	}
	newName := "候选名称"
	proposal, err := s.Propose(ctx, user, "service:ok", 1, catalog.Patch{Name: &newName}, "更名提议", "rest")
	if err != nil {
		t.Fatal(err)
	}
	handler := engine.Handler()
	var races atomic.Int32
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" && !strings.HasSuffix(r.URL.Path, "/verify-evidence") {
			t.Errorf("意外写入口 %s", r.URL.Path)
		}
		if r.URL.Path == "/api/assets/service:race/verify-evidence" && races.Add(1) == 1 {
			// 在第一次提交前迁移服务。原观测不再成立，须获取新宿主的独立证据。
			if _, err := s.Update(ctx, user, "service:race", 1, catalog.Patch{Fields: map[string]any{"host_id": "host:two"}}, "迁移", "rest"); err != nil {
				t.Error(err)
			}
		}
		handler.ServeHTTP(w, r)
	}))
	defer api.Close()

	var temporary, changed, rechecked atomic.Int32
	t.Setenv("ROLLBOOK_INVENTORY_TOKEN", "fixture-only")
	inventory := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" || r.Header.Get("Authorization") != "Bearer fixture-only" || r.URL.Path != "/records" {
			t.Error("独立清单请求不符合只读约定")
		}
		w.Header().Set("Connection", "close")
		id := r.URL.Query().Get("asset_id")
		row := map[string]any{"inventory_id": 7, "record_id": 42, "collected_at": time.Now().UTC(), "name": "演示服务", "asset_id": id, "type": "service", "host_id": "host:one", "status": "在用", "private_note": "原始响应禁止回显"}
		switch id {
		case "location:site":
			delete(row, "host_id")
			row["name"], row["type"], row["kind"], row["city"] = "站点甲", "location", "站点", "示例市"
		case "host:one":
			delete(row, "host_id")
			row["name"], row["type"], row["kind"], row["location_id"] = "一号", "host", "物理机", "location:rack"
		case "host:two", "service:missing":
			w.WriteHeader(404)
			return
		case "service:stale":
			row["collected_at"] = time.Now().Add(-25 * time.Hour)
		case "service:incomplete":
			delete(row, "host_id")
		case "service:other":
			row["asset_id"] = "service:ok"
		case "service:conflict":
			row["host_id"] = "host:two"
		case "service:denied":
			http.Error(w, "原始响应禁止回显", 403)
			return
		case "service:race":
			if changed.Add(1) > 1 {
				row["host_id"] = "host:two"
			}
		case "service:recheck":
			if rechecked.Add(1) == 1 {
				row["host_id"] = "host:two"
			}
		case "service:temporary", "service:offline", "service:snapshot":
			if id != "service:temporary" || temporary.Add(1) == 1 {
				conn, _, err := w.(http.Hijacker).Hijack()
				if err != nil {
					t.Error(err)
					return
				}
				conn.Close()
				return
			}
		}
		json.NewEncoder(w).Encode(row)
	}))
	defer inventory.Close()
	snapshot := filepath.Join(dir, "inventory.jsonl")
	line := fmt.Sprintf(`{"inventory_id":7,"record_id":12,"collected_at":"%s","type":"service","name":"演示服务","asset_id":"service:snapshot","status":"在用","host_id":"host:one"}`, time.Now().UTC().Format(time.RFC3339Nano))
	if err := os.WriteFile(snapshot, []byte(line), 0600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("ROLLBOOK_URL", api.URL)
	var output bytes.Buffer
	runner := cliRunner{out: &output, configPath: filepath.Join(dir, "missing.toml")}
	args := []string{"verify-evidence", "--inventory", inventory.URL + "/records", "--snapshot", snapshot}
	for _, level := range []auth.Level{auth.Read, auth.Propose} {
		t.Setenv("ROLLBOOK_KEY", keys[level])
		if err := runner.run(args); err == nil || !strings.Contains(err.Error(), "权限不足") {
			t.Fatal(err)
		}
	}
	t.Setenv("ROLLBOOK_KEY", keys[auth.Write])
	run := func() verificationReport {
		t.Helper()
		output.Reset()
		if err := runner.run(args); err != nil {
			t.Fatal(err)
		}
		var report verificationReport
		if json.Unmarshal(output.Bytes(), &report) != nil || strings.Contains(output.String(), "原始响应") || strings.Contains(output.String(), "fixture-only") {
			t.Fatal("汇总格式或脱敏错误")
		}
		return report
	}
	report := run()
	want := map[string]string{
		"location:site": "verified", "host:one": "verified", "host:two": "missing_evidence",
		"service:ok": "verified", "service:temporary": "verified", "service:race": "verified", "service:snapshot": "verified", "service:recheck": "verified",
		"service:missing": "missing_evidence", "service:conflict": "fact_mismatch", "service:stale": "stale_evidence", "service:offline": "unreachable",
		"service:other": "identity_mismatch", "service:denied": "source_denied", "service:incomplete": "missing_facts",
	}
	if len(report.Items) != len(want) || report.Verified != 7 || !reflect.DeepEqual(report.ConnectionHelp, []string{"service:offline"}) {
		t.Fatal(report)
	}
	if races.Load() != 2 || changed.Load() != 2 || temporary.Load() != 2 || rechecked.Load() != 2 {
		t.Fatal("重试未重新取证")
	}
	for _, item := range report.Items {
		if item.Outcome != want[item.ID] || item.Outcome == "unreachable" && item.Attempts != 3 {
			t.Fatal(item)
		}
		t.Logf("%s %s rev=%d attempts=%d", item.ID, item.Outcome, item.Rev, item.Attempts)
	}
	t.Log("connection_help", report.ConnectionHelp)
	again := run()
	if again.Verified != 0 || len(again.Items) != 8 {
		t.Fatal(again)
	}
	output.Reset()
	if err := runner.run([]string{"unverified"}); err != nil {
		t.Fatal(err)
	}
	var left []catalog.VerificationTarget
	if json.Unmarshal(output.Bytes(), &left) != nil || len(left) != 8 {
		t.Fatal(left)
	}
	for _, item := range left {
		if want[item.ID] == "verified" || want[item.ID] == "" {
			t.Fatal(item)
		}
	}
	query := catalog.Query{Service: s}
	for id, outcome := range want {
		current, err := s.Store.Get(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		var verified int
		changes, err := query.Changes(ctx, user, id, "已生效")
		if err != nil {
			t.Fatal(err)
		}
		for _, change := range changes {
			f := change.Fields
			if f["action"] != "verify_evidence" {
				continue
			}
			verified++
			diff := f["diff_json"].(string)
			source := "inventory:7:42"
			if id == "service:snapshot" {
				source = "snapshot:7:12"
			}
			if f["actor_key_name"] != "fixture-write" || f["actor_type"] != "key" || f["base_rev"] != current.Rev-1 || f["via"] != "rest" || !strings.Contains(diff, source) || !strings.Contains(diff, "observed_at") || !strings.Contains(diff, "matched_fields") || strings.Contains(diff, "演示服务") || strings.Contains(diff, "原始响应") || strings.Contains(diff, "host:one") {
				t.Fatal(id, f)
			}
		}
		if outcome == "verified" {
			rev := int64(2)
			if id == "service:race" {
				rev = 3
			}
			if current.Rev != rev || current.VerifiedAt == nil || current.VerifiedBy != "fixture-write (owner)" || verified != 1 {
				t.Fatal(id, current, verified)
			}
		} else if current.Rev != 1 || current.VerifiedAt != nil || verified != 0 {
			t.Fatal(id, current, verified)
		}
		if current.Type == "service" {
			host := "host:one"
			if id == "service:race" {
				host = "host:two"
			}
			if current.Fields["host_id"] != host || current.Name != "演示服务" {
				t.Fatal(current)
			}
		}
	}
	for _, id := range []string{"location:rack", "port:demo"} {
		if obj, err := s.Store.Get(ctx, id); err != nil || obj.Rev != 1 || obj.VerifiedAt != nil {
			t.Fatal(obj, err)
		}
	}
	if pending, err := query.Changes(ctx, user, "service:ok", "待确认"); err != nil || len(pending) != 1 || pending[0].ID != proposal || pending[0].Fields["base_rev"] != int64(1) {
		t.Fatal(pending, err)
	}
}

func TestEvidencePendingHostBatch(t *testing.T) {
	ctx, dir := t.Context(), t.TempDir()
	engine, user, keys := evidenceFixture(t)
	s := engine.Catalog
	for _, o := range []catalog.Object{
		{ID: "location:site", Type: "location", Name: "站点", Fields: map[string]any{"kind": "站点", "city": "示例市"}},
		{ID: "host:a", Type: "host", Name: "甲", Fields: map[string]any{"kind": "NAS", "location_id": "location:site"}},
		{ID: "host:b", Type: "host", Name: "乙", Fields: map[string]any{"kind": "NAS", "location_id": "location:site"}},
		{ID: "service:demo", Type: "service", Name: "演示", Fields: map[string]any{"host_id": "host:a"}},
	} {
		if _, err := s.Store.Create(ctx, o, "seed"); err != nil {
			t.Fatal(err)
		}
	}
	// 超过 30 天仍需核实，暂缓期间也应保留上次核实信息。
	previous := time.Now().UTC().Add(-31 * 24 * time.Hour)
	if _, err := s.Store.DB.ExecContext(ctx, "UPDATE objects SET verified_at=?,verified_by='owner' WHERE id='host:a'", previous.Format(time.RFC3339Nano)); err != nil {
		t.Fatal(err)
	}
	plan := []byte(`{"action":"save","rev":0,"host_id":"host:a","host_rev":1,"plan":{"category":"memory","planned_on":"2027-01-01","target_qty":2}}`)
	proposal, err := s.ChangePlan(ctx, user, plan, "扩容", "web", true)
	if err != nil {
		t.Fatal(err)
	}
	api := httptest.NewServer(handler(engine))
	defer api.Close()
	t.Setenv("ROLLBOOK_URL", api.URL)
	snapshot := filepath.Join(dir, "observations.jsonl")
	args := []string{"verify-evidence", "--snapshot", snapshot}
	var out bytes.Buffer
	runner := cliRunner{out: &out, configPath: filepath.Join(dir, "missing.toml")}
	for _, level := range []auth.Level{auth.Read, auth.Propose} {
		t.Setenv("ROLLBOOK_KEY", keys[level])
		if err := runner.run(args); err == nil || !strings.Contains(err.Error(), "权限不足") {
			t.Fatal(level, err)
		}
	}
	t.Setenv("ROLLBOOK_KEY", keys[auth.Write])
	run := func() verificationReport {
		t.Helper()
		rows := fmt.Sprintf(`{"inventory_id":1,"record_id":1,"collected_at":"%[1]s","asset_id":"host:a","type":"host","name":"甲","status":"在用","kind":"NAS","location_id":"location:site"}
{"inventory_id":1,"record_id":2,"collected_at":"%[1]s","asset_id":"host:b","type":"host","name":"乙","status":"在用","kind":"NAS","location_id":"location:site"}
{"inventory_id":1,"record_id":3,"collected_at":"%[1]s","asset_id":"location:site","type":"location","name":"站点","status":"在用","kind":"站点","city":"示例市"}
{"inventory_id":1,"record_id":4,"collected_at":"%[1]s","asset_id":"service:demo","type":"service","name":"演示","status":"在用","host_id":"host:a"}`, time.Now().UTC().Format(time.RFC3339Nano))
		if err := os.WriteFile(snapshot, []byte(rows), 0600); err != nil {
			t.Fatal(err)
		}
		out.Reset()
		if err := runner.run(args); err != nil {
			t.Fatal(err)
		}
		var report verificationReport
		if json.Unmarshal(out.Bytes(), &report) != nil || len(report.ConnectionHelp) != 0 {
			t.Fatal(out.String())
		}
		return report
	}
	report := run()
	if len(report.Items) != 4 || report.Verified != 3 || report.Items[0] != (verificationItem{ID: "host:a", Rev: 1, Outcome: "pending_host_review", Attempts: 1}) {
		t.Fatal(report)
	}
	q := catalog.Query{Service: s}
	left, err := q.Unverified(ctx, user)
	if err != nil || len(left) != 1 || left[0].ID != "host:a" || left[0].Rev != 1 ||
		left[0].VerifiedAt == nil || !left[0].VerifiedAt.Equal(previous) || left[0].VerifiedBy != "owner" {
		t.Fatal(left, err)
	}
	if _, err := s.Review(ctx, user, proposal.(map[string]string)["id"], false); err != nil {
		t.Fatal(err)
	}
	if report := run(); len(report.Items) != 1 || report.Verified != 1 || report.Items[0] != (verificationItem{ID: "host:a", Rev: 2, Outcome: "verified", Attempts: 1}) {
		t.Fatal(report)
	}
	if report := run(); len(report.Items) != 0 || report.Verified != 0 {
		t.Fatal(report)
	}
	for _, item := range report.Items {
		changes, err := q.Changes(ctx, user, item.ID, "已生效")
		if err != nil || len(changes) != 1 || changes[0].Fields["action"] != "verify_evidence" || changes[0].Fields["base_rev"] != int64(1) {
			t.Fatal(item.ID, changes, err)
		}
	}
}

func TestEvidenceInterruptedBodyAndAmbiguousSnapshot(t *testing.T) {
	ctx, dir := t.Context(), t.TempDir()
	engine, user, keys := evidenceFixture(t)
	api := httptest.NewServer(handler(engine))
	defer api.Close()
	want := map[string]struct {
		outcome  string
		attempts int
		source   string
	}{
		"location:cut":                {"unreachable", 3, ""},
		"location:backup":             {"verified", 1, "snapshot:7:1"},
		"location:invalid":            {"invalid_evidence", 3, ""},
		"location:duplicate":          {"invalid_snapshot", 3, ""},
		"location:duplicate-id-first": {"invalid_snapshot", 3, ""},
		"location:region/hq":          {"verified", 2, "inventory:7:4"},
		"location:region%2Fhq":        {"verified", 1, "inventory:7:5"},
	}
	for id := range want {
		site := catalog.Object{ID: id, Type: "location", Name: "总部", Fields: map[string]any{"kind": "站点", "city": "甲市"}}
		if _, err := engine.Catalog.Store.Create(ctx, site, "seed"); err != nil {
			t.Fatal(err)
		}
	}
	stamp := time.Now().UTC().Format(time.RFC3339Nano)
	record := func(id string, number int) string {
		return fmt.Sprintf(`{"inventory_id":7,"record_id":%d,"asset_id":%q,"collected_at":%q,"type":"location","name":"总部","status":"在用","kind":"站点","city":"甲市"}`, number, id, stamp)
	}
	// 两种字段顺序和两种行序都必须阻止另一条匹配记录生效。
	lines := []string{
		record("location:backup", 1), record("location:invalid", 2),
		record("location:duplicate", 3),
		`{"collected_at":"unknown","asset_id":"location:duplicate","city":"乙市"}`,
		`{"asset_id":"location:duplicate-id-first","collected_at":"unknown","city":"乙市"}`,
		record("location:duplicate-id-first", 6),
	}
	snapshot := filepath.Join(dir, "rows.jsonl")
	if err := os.WriteFile(snapshot, []byte(strings.Join(lines, "\n")), 0600); err != nil {
		t.Fatal(err)
	}

	var attempts atomic.Int32
	online := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := r.URL.Query().Get("asset_id")
		switch id {
		case "location:region%2Fhq":
			fmt.Fprint(w, record(id, 5))
		case "location:region/hq":
			if attempts.Add(1) > 1 {
				fmt.Fprint(w, record(id, 4))
				return
			}
			fallthrough
		case "location:cut", "location:backup":
			w.Header().Set("Content-Length", "512")
			fmt.Fprint(w, "{")
		case "location:invalid":
			// 完整收到坏 JSON，不能用快照覆盖，也不能请求连接协助。
			fmt.Fprint(w, "{")
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer online.Close()
	t.Setenv("ROLLBOOK_URL", api.URL)
	t.Setenv("ROLLBOOK_KEY", keys[auth.Write])
	t.Setenv("ROLLBOOK_INVENTORY_TOKEN", "")
	var out bytes.Buffer
	runner := cliRunner{client: api.Client(), out: &out, configPath: filepath.Join(dir, "missing")}
	if err := runner.run([]string{"verify-evidence", "--inventory", online.URL, "--snapshot", snapshot}); err != nil {
		t.Fatal(err)
	}
	var report verificationReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatal(err)
	}
	if report.Verified != 3 || !reflect.DeepEqual(report.ConnectionHelp, []string{"location:cut"}) {
		t.Fatal(report)
	}
	q := catalog.Query{Service: engine.Catalog}
	pending, err := q.UnverifiedPage(ctx, user, "")
	if err != nil {
		t.Fatal(err)
	}
	inList := make(map[string]bool)
	for _, item := range pending.Items {
		inList[item.ID] = true
	}
	for _, item := range report.Items {
		expected, ok := want[item.ID]
		if !ok || item.Outcome != expected.outcome || item.Attempts != expected.attempts || inList[item.ID] != (expected.source == "") {
			t.Fatal(item)
		}
		delete(want, item.ID)
		// 通过 REST 回读，斜杠和字面量 %2F 必须命中各自的对象。
		body, err := runner.request("GET", api.URL+"/api/assets/"+url.PathEscape(item.ID), keys[auth.Read], nil, "")
		var obj catalog.Object
		if err != nil || json.Unmarshal(body, &obj) != nil || obj.ID != item.ID || obj.Rev != item.Rev {
			t.Fatal(item, err)
		}
		changes, err := q.Changes(ctx, user, item.ID, "已生效")
		if err != nil {
			t.Fatal(err)
		}
		if expected.source == "" {
			if obj.Rev != 1 || obj.VerifiedAt != nil || len(changes) != 0 {
				t.Fatal(item, changes)
			}
			continue
		}
		if obj.Rev != 2 || obj.VerifiedAt == nil || len(changes) != 1 || changes[0].Fields["action"] != "verify_evidence" {
			t.Fatal(item, changes)
		}
		var diff struct {
			SourceRef string `json:"source_ref"`
		}
		if json.Unmarshal([]byte(changes[0].Fields["diff_json"].(string)), &diff) != nil || diff.SourceRef != expected.source {
			t.Fatal(item, changes)
		}
	}
	if len(want) != 0 {
		t.Fatal("遗漏目标", want)
	}
}

func TestEvidenceOldServerStops(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" || r.URL.Path != "/api/assets/unverified" {
			t.Error(r.Method, r.URL.Path)
		}
		fmt.Fprint(w, `[{"id":"host:demo","rev":1}]`)
	}))
	defer server.Close()
	t.Setenv("ROLLBOOK_URL", server.URL)
	t.Setenv("ROLLBOOK_KEY", "fixture")
	r := cliRunner{configPath: filepath.Join(t.TempDir(), "missing")}
	if err := r.run([]string{"verify-evidence", "--inventory", server.URL}); err == nil || !strings.Contains(err.Error(), "缺少证据核实能力") {
		t.Fatal(err)
	}
}

func TestEvidenceSnapshotAndSourceLimits(t *testing.T) {
	const id = "service:demo"
	for _, endpoint := range []string{"http://example.invalid", "https://user@example.invalid", "https://example.invalid/?key=x", "https://example.invalid/#fragment"} {
		if _, err := inventoryOptions([]string{"--inventory", endpoint}); err == nil {
			t.Fatal("不接受带凭据或非安全清单地址")
		}
	}
	snapshot := filepath.Join(t.TempDir(), "records.jsonl")
	line := `{"inventory_id":1,"record_id":2,"asset_id":"service:demo","type":"service","collected_at":"2026-01-01T00:00:00Z","name":"演示","status":"在用","host_id":"host:one"}`
	if err := os.WriteFile(snapshot, []byte(line+"\n"+line), 0600); err != nil {
		t.Fatal(err)
	}
	s, err := inventoryOptions([]string{"--snapshot", snapshot})
	if err != nil || s.reload() != nil {
		t.Fatal(err)
	}
	if _, outcome := s.observe(id); outcome != "invalid_snapshot" {
		t.Fatal(outcome)
	}
	if err := os.WriteFile(snapshot, []byte("无效行\n"+strings.Repeat("x", 1<<20)+"\n"+line), 0600); err != nil {
		t.Fatal(err)
	}
	if err = s.reload(); err != nil {
		t.Fatal(err)
	}
	if ev, outcome := s.observe(id); outcome != "" || ev.SourceRef != "snapshot:1:2" || ev.Facts["host_id"] != "host:one" {
		t.Fatal(ev, outcome)
	}
	var calls atomic.Int32
	t.Setenv("ROLLBOOK_INVENTORY_TOKEN", "")
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/records" || r.Header.Get("Authorization") != "" {
			t.Error("发生重定向或多余授权")
		}
		if calls.Add(1) == 1 {
			fmt.Fprint(w, strings.Replace(line, "host:one", "host:two", 1))
			return
		}
		http.Redirect(w, r, "/elsewhere", http.StatusTemporaryRedirect)
	}))
	defer server.Close()
	combined, err := inventoryOptions([]string{"--inventory", server.URL + "/records", "--snapshot", snapshot})
	if err != nil || combined.reload() != nil {
		t.Fatal(err)
	}
	if ev, outcome := combined.observe(id); outcome != "" || ev.Facts["host_id"] != "host:two" {
		t.Fatal(ev, outcome)
	}
	if _, outcome := combined.observe(id); outcome != "source_error" || calls.Load() != 2 {
		t.Fatal(outcome, calls.Load())
	}
}

func TestEvidenceCLIReadsAllPages(t *testing.T) {
	ids := []string{"host:a+b", "location:站点", "service:demo"}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cursor := r.URL.Query().Get("after")
		if r.Method != "GET" || !r.URL.Query().Has("after") {
			t.Error("预期只读游标请求")
		}
		index := 0
		if cursor != "" {
			for index < len(ids) && ids[index] != cursor {
				index++
			}
			index++
		}
		if index >= len(ids) {
			t.Error("多余分页请求")
			w.WriteHeader(400)
			return
		}
		id := ids[index]
		page := catalog.UnverifiedPage{Protocol: catalog.EvidenceProtocol, Items: []catalog.VerificationTarget{{ID: id, Type: strings.Split(id, ":")[0], Rev: 1}}}
		if index+1 < len(ids) {
			page.NextAfter = id
		}
		json.NewEncoder(w).Encode(page)
	}))
	defer server.Close()
	t.Setenv("ROLLBOOK_URL", server.URL)
	t.Setenv("ROLLBOOK_KEY", "fixture")
	var out bytes.Buffer
	r := cliRunner{out: &out, configPath: filepath.Join(t.TempDir(), "missing")}
	if err := r.run([]string{"unverified"}); err != nil {
		t.Fatal(err)
	}
	var targets []catalog.VerificationTarget
	if err := json.Unmarshal(out.Bytes(), &targets); err != nil || len(targets) != len(ids) {
		t.Fatal(err, targets)
	}
	for i, id := range ids {
		if targets[i].ID != id {
			t.Fatal(targets)
		}
	}
}
