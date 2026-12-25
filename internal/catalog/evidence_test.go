package catalog_test

import (
	"errors"
	"fmt"
	"maps"
	"testing"
	"time"

	"github.com/CosmoGao/rollbook/internal/auth"
	"github.com/CosmoGao/rollbook/internal/catalog"
)

func TestEvidenceRequiredFacts(t *testing.T) {
	now := time.Now().UTC()
	for _, tc := range []struct {
		typ    string
		fields map[string]string
	}{
		{"location", map[string]string{"kind": "站点", "city": "示例市", "timezone": "UTC"}},
		{"host", map[string]string{"kind": "虚拟机", "location_id": "location:a", "parent_host_id": "host:b", "model": "demo"}},
		{"service", map[string]string{"host_id": "host:b", "kind": "应用", "deploy_method": "docker"}},
	} {
		t.Run(tc.typ, func(t *testing.T) {
			obj := catalog.Object{ID: tc.typ + ":a", Type: tc.typ, Name: "样例", Status: "在用", Fields: map[string]any{}, UpdatedAt: now.Add(-48 * time.Hour)}
			for k, v := range tc.fields {
				obj.Fields[k] = v
			}
			ev := catalog.Evidence{AssetID: obj.ID, AssetType: tc.typ, ObservedAt: now, SourceRef: "inventory:1:22", Facts: maps.Clone(tc.fields)}
			ev.Facts["name"], ev.Facts["status"] = "样例", "在用"
			matched, err := ev.Compare(obj, now)
			if err != nil || len(matched) != len(ev.Facts) {
				t.Fatal(matched, err)
			}
			for k := range ev.Facts {
				changed := ev
				changed.Facts = maps.Clone(ev.Facts)
				delete(changed.Facts, k)
				if _, err := changed.Compare(obj, now); err != catalog.EvidenceError("missing_facts") {
					t.Fatal(k, err)
				}
				changed.Facts[k] = "不一致"
				if _, err := changed.Compare(obj, now); err != catalog.EvidenceError("fact_mismatch") {
					t.Fatal(k, err)
				}
			}
			for _, stamp := range []time.Time{{}, now.Add(time.Second), now.Add(-25 * time.Hour)} {
				ev.ObservedAt = stamp
				if _, err := ev.Compare(obj, now); err != catalog.EvidenceError("stale_evidence") {
					t.Fatal(stamp, err)
				}
			}
			obj.UpdatedAt = now
			ev.ObservedAt = now.Add(-time.Second)
			if _, err := ev.Compare(obj, now); err != catalog.EvidenceError("stale_evidence") {
				t.Fatal(err)
			}
			ev.ObservedAt = now
			ev.AssetID += "other"
			if _, err := ev.Compare(obj, now); err != catalog.EvidenceError("identity_mismatch") {
				t.Fatal(err)
			}
		})
	}
}

func TestEvidenceAtomicityAndScope(t *testing.T) {
	ctx, d, s, a, user := serviceSetup(t)
	_, raw, err := a.IssueKey(ctx, user, "inventory", auth.Write, nil, "")
	if err != nil {
		t.Fatal(err)
	}
	key, err := a.Authenticate(ctx, raw)
	if err != nil {
		t.Fatal(err)
	}
	for _, kind := range []string{"站点", "房间"} {
		if _, err := s.Store.Create(ctx, catalog.Object{Type: "location", ID: "location:" + kind, Name: "样例", Fields: map[string]any{"kind": kind, "city": "示例市"}}, "seed"); err != nil {
			t.Fatal(err)
		}
	}
	ev := catalog.Evidence{AssetID: "location:房间", AssetType: "location", ObservedAt: time.Now(), SourceRef: "snapshot:1:100", Facts: map[string]string{"name": "样例", "status": "在用", "kind": "站点", "city": "示例市"}}
	if _, err := s.VerifyEvidence(ctx, key, ev.AssetID, 1, ev, "rest"); err != catalog.EvidenceError("unsupported_asset") {
		t.Fatal(err)
	}
	ev.AssetID = "location:站点"
	if _, err := s.VerifyEvidence(ctx, user, ev.AssetID, 1, ev, "rest"); !errors.Is(err, auth.ErrForbidden) {
		t.Fatal(err)
	}
	if _, err = d.Exec(`CREATE TRIGGER fail_audit BEFORE INSERT ON changes BEGIN SELECT RAISE(ABORT,'audit unavailable'); END`); err != nil {
		t.Fatal(err)
	}
	if _, err = s.VerifyEvidence(ctx, key, ev.AssetID, 1, ev, "rest"); err == nil {
		t.Fatal("无审计提交")
	}
	current, err := s.Store.Get(ctx, ev.AssetID)
	if err != nil || current.Rev != 1 || current.VerifiedAt != nil || current.VerifiedBy != "" {
		t.Fatal(current, err)
	}
	if _, err = d.Exec("DROP TRIGGER fail_audit"); err != nil {
		t.Fatal(err)
	}
	if _, err = s.VerifyEvidence(ctx, key, ev.AssetID, 1, ev, "rest"); err != nil {
		t.Fatal(err)
	}
	if _, err = s.VerifyEvidence(ctx, key, ev.AssetID, 1, ev, "rest"); !errors.Is(err, catalog.ErrConflict) {
		t.Fatal(err)
	}
	ev.ObservedAt = time.Now()
	if _, err = s.VerifyEvidence(ctx, key, ev.AssetID, 2, ev, "rest"); err != catalog.EvidenceError("already_verified") {
		t.Fatal(err)
	}
}

func TestEvidenceCursorWhileVerifying(t *testing.T) {
	ctx, _, s, _, owner := serviceSetup(t)
	for i := 0; i < 507; i++ {
		o := catalog.Object{ID: fmt.Sprintf("location:%03d", i), Type: "location", Name: "样例", Fields: map[string]any{"kind": "站点"}}
		if _, err := s.Store.Create(ctx, o, "seed"); err != nil {
			t.Fatal(err)
		}
	}
	q := catalog.Query{Service: s}
	if web, err := q.Unverified(ctx, owner); err != nil || len(web) != 507 {
		t.Fatal(len(web), err)
	}
	n, after := 0, ""
	for {
		page, err := q.UnverifiedPage(ctx, owner, after)
		if err != nil || len(page.Items) > 100 || page.CanVerify {
			t.Fatal(page, err)
		}
		for _, item := range page.Items {
			if item.ID != fmt.Sprintf("location:%03d", n) {
				t.Fatal(n, item)
			}
			n++
			if _, err := s.MarkVerified(ctx, owner, item.ID, item.Rev, "人工核实", "rest"); err != nil {
				t.Fatal(err)
			}
		}
		if page.NextAfter == "" {
			break
		}
		after = page.NextAfter
	}
	if n != 507 {
		t.Fatal(n)
	}
}
