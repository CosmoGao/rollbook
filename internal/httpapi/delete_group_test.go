package httpapi_test

import (
	"crypto/tls"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/CosmoGao/rollbook/internal/auth"
	"github.com/CosmoGao/rollbook/internal/catalog"
	"github.com/CosmoGao/rollbook/internal/db"
	"github.com/CosmoGao/rollbook/internal/httpapi"
)

func TestGroupDeletionWebOnly(t *testing.T) {
	ctx := t.Context()
	d, err := db.Open(ctx, filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	a := auth.Service{DB: d, Pepper: []byte("0123456789abcdef0123456789abcdef")}
	if _, err = a.BootstrapUser(ctx, "owner", "strong password 12345"); err != nil {
		t.Fatal(err)
	}
	session, csrf, p, err := a.Login(ctx, "owner", "strong password 12345")
	if err != nil {
		t.Fatal(err)
	}
	s := catalog.Service{Store: catalog.Store{DB: d}}
	for _, o := range []catalog.Object{
		{ID: "location:test", Type: "location", Name: "站点", Fields: map[string]any{"kind": "站点"}},
		{ID: "host:test", Type: "host", Name: "主机", Fields: map[string]any{"kind": "物理机", "location_id": "location:test"}},
		{ID: "service:app", Type: "service", Name: "应用", Fields: map[string]any{"host_id": "host:test"}},
	} {
		if _, err := s.CreateAsset(ctx, p, o, 0, "测试", "web"); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.RecordNote(ctx, p, "service:app", 1, "故障", "private note body", "记录", "web"); err != nil {
		t.Fatal(err)
	}
	h := (httpapi.Engine{Auth: a, Catalog: s}).Handler()
	const preview = "/api/changes/delete-preview"
	const confirm = "/api/changes/delete-confirm"
	const input = `{"id":"service:app","rev":2}`
	call := func(path, body, origin, token, bearer string, want int) string {
		t.Helper()
		req := httptest.NewRequest("POST", path, strings.NewReader(body))
		req.Host = "rollbook.test"
		req.TLS = &tls.ConnectionState{}
		req.Header.Set("Origin", origin)
		req.Header.Set("X-CSRF-Token", token)
		req.AddCookie(&http.Cookie{Name: "rollbook_session", Value: session})
		if bearer != "" {
			req.Header.Set("Authorization", "Bearer "+bearer)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("%s: got %d want %d: %s", path, w.Code, want, w.Body)
		}
		return w.Body.String()
	}
	const origin = "https://rollbook.test"
	raw := call(preview, input, origin, csrf, "", 200)
	var plan catalog.DeletePreview
	if err := json.Unmarshal([]byte(raw), &plan); err != nil || len(plan.Items) != 2 || plan.Snapshot == "" || strings.Contains(raw, "private note body") {
		t.Fatal(raw, err)
	}
	body := fmt.Sprintf(`{"id":"service:app","rev":2,"reason":"下线","snapshot":%q}`, plan.Snapshot)
	for _, path := range []string{preview, confirm} {
		call(path, body, origin, "", "", 403)
		call(path, body, "https://other.invalid", csrf, "", 403)
	}
	for _, level := range []auth.Level{auth.Read, auth.Propose, auth.Write} {
		_, bearer, err := a.IssueKey(ctx, p, string(level), level, nil, "")
		if err != nil {
			t.Fatal(err)
		}
		call(preview, input, origin, csrf, bearer, 403)
		call(confirm, body, origin, csrf, bearer, 403)
	}
	call(confirm, input, origin, csrf, "", 422)
	call(confirm, strings.Replace(body, plan.Snapshot, "bad", 1), origin, csrf, "", 409)
	call(confirm, strings.Replace(body, "}", `,"ids":["host:test"]}`, 1), origin, csrf, "", 422)
	if result := call(confirm, body, origin, csrf, "", 200); !strings.Contains(result, `"deleted":2`) {
		t.Fatal(result)
	}
}
