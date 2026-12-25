package catalog_test

import (
	"encoding/json"
	"errors"
	"reflect"
	"testing"
	"time"

	"github.com/CosmoGao/rollbook/internal/auth"
	"github.com/CosmoGao/rollbook/internal/catalog"
)

func hostObservation(id, kind string) catalog.Evidence {
	return catalog.Evidence{
		AssetID: id, AssetType: "host", SourceRef: "inventory:5:19", ObservedAt: time.Now().UTC(),
		Facts: map[string]string{"name": id, "status": "在用", "kind": kind, "location_id": "location:site"},
	}
}

func (b bench) proposeHostChange(op string) string {
	b.t.Helper()
	key := auth.Principal{KeyID: "planner", Level: auth.Propose}
	var result any
	var err error
	switch op {
	case "move_parts":
		raw := b.batch("", install(b.kit("hdd", 1)[0], oldHost, "Bay1"))
		result, err = b.MoveParts(b.ctx, key, raw, "安装硬盘", "rest", false)
	case "change_plan", "reserve":
		c := demand(oldHost, "memory", 2)
		if op == "reserve" {
			c = reserve(b.plan(c), oldHost, b.kit("memory", 1)[0])
		}
		raw, marshalErr := json.Marshal(c)
		if marshalErr != nil {
			b.t.Fatal(marshalErr)
		}
		result, err = b.ChangePlan(b.ctx, key, raw, "扩容", "rest", false)
	case "rename":
		name := "新名称"
		id, err := b.Propose(b.ctx, key, oldHost, 1, catalog.Patch{Name: &name}, "更名", "rest")
		if err != nil {
			b.t.Fatal(err)
		}
		return id
	}
	if err != nil {
		b.t.Fatal(err)
	}
	return result.(map[string]string)["id"]
}

func TestEvidenceHostPending(t *testing.T) {
	writer := auth.Principal{KeyID: "inventory", Level: auth.Write}
	for _, op := range []string{"move_parts", "change_plan", "reserve", "rename"} {
		for _, mode := range []string{"control", "evidence"} {
			t.Run(op+"/"+mode, func(t *testing.T) {
				b := hardware(t)
				id := b.proposeHostChange(op)
				pending := func() catalog.Object {
					t.Helper()
					rows, err := b.q.Changes(b.ctx, b.user, oldHost, "待确认")
					if err != nil || len(rows) != 1 || rows[0].ID != id {
						t.Fatal(rows, err)
					}
					if conflicts, _ := rows[0].Fields["conflicts"].([]string); len(conflicts) != 0 {
						t.Fatal("意外冲突", conflicts)
					}
					return rows[0]
				}
				before := pending()
				wantAudits := 0
				if mode == "evidence" {
					_, err := b.VerifyEvidence(b.ctx, writer, oldHost, 1, hostObservation(oldHost, "NAS"), "rest")
					if op == "rename" {
						if err != nil {
							t.Fatal(err)
						}
						wantAudits = 1
					} else if err != catalog.ErrPendingHostReview {
						t.Fatal("应暂缓核实", err)
					}
				}
				after := pending()
				if before.Fields["diff_json"] != after.Fields["diff_json"] || before.Fields["base_rev"] != after.Fields["base_rev"] {
					t.Fatal("提议被改写")
				}
				h, err := b.Store.Get(b.ctx, oldHost)
				if err != nil || h.Rev != 1+int64(wantAudits) || (h.VerifiedAt != nil) != (wantAudits == 1) {
					t.Fatal(h, err)
				}
				var audits int
				err = b.Store.DB.QueryRowContext(b.ctx, "SELECT count(*) FROM changes WHERE object_id=? AND action='verify_evidence'", oldHost).Scan(&audits)
				if err != nil || audits != wantAudits {
					t.Fatal(audits, err)
				}
				if _, err := b.Review(b.ctx, b.user, id, true); err != nil {
					t.Fatal("原提议无法批准", err)
				}
				if mode == "evidence" && op != "rename" {
					// 装机更新主机版本，计划和预留只改各自的对象。
					rev := int64(1)
					if op == "move_parts" {
						rev++
					}
					got, err := b.VerifyEvidence(b.ctx, writer, oldHost, rev, hostObservation(oldHost, "NAS"), "rest")
					if err != nil || got.Rev != rev+1 || got.VerifiedAt == nil {
						t.Fatal("批准后重新核实", got, err)
					}
				}
			})
		}
	}
}

func TestEvidenceHostMoveConflict(t *testing.T) {
	b := hardware(t)
	key := auth.Principal{KeyID: "inventory", Level: auth.Write}
	part := b.kit("hdd", 1)[0]
	b.submit(nil, "", install(part, oldHost, "Bay1"))
	raw := b.batch("", install(b.read(part), newHost, "Bay2"))
	result, err := b.MoveParts(b.ctx, key, raw, "移装", "rest", true)
	if err != nil {
		t.Fatal(err)
	}
	change := result.(map[string]string)["id"]
	verify := func(ev catalog.Evidence, rev int64, want error) {
		t.Helper()
		if _, err := b.VerifyEvidence(b.ctx, key, ev.AssetID, rev, ev, "rest"); !errors.Is(err, want) {
			t.Fatalf("%s rev=%d 得到 %v，预期 %v", ev.AssetID, rev, err, want)
		}
	}
	verify(hostObservation(oldHost, "NAS"), 1, catalog.ErrConflict)
	verify(hostObservation(oldHost, "NAS"), 2, catalog.ErrPendingHostReview)
	verify(hostObservation(newHost, "物理机"), 1, catalog.ErrPendingHostReview)

	// 真实编辑使提议过期。旧版本的依赖不阻止核实新版本，核实也不能消除冲突。
	name := "更名后的 NAS"
	if _, err := b.Update(b.ctx, b.user, oldHost, 2, catalog.Patch{Name: &name}, "更名", "web"); err != nil {
		t.Fatal(err)
	}
	ev := hostObservation(oldHost, "NAS")
	verify(ev, 3, catalog.EvidenceError("fact_mismatch"))
	ev.Facts["name"] = name
	verify(ev, 3, nil)
	if _, err := b.Review(b.ctx, b.user, change, true); !errors.Is(err, catalog.ErrConflict) {
		t.Fatal("应保留版本冲突", err)
	}
	rows, err := b.q.Changes(b.ctx, b.user, oldHost, "待确认")
	if err != nil || len(rows) != 1 || !reflect.DeepEqual(rows[0].Fields["conflicts"], []string{"rev"}) {
		t.Fatal(rows, err)
	}
	if got, err := b.MarkVerified(b.ctx, b.user, newHost, 1, "现场核实", "web"); err != nil || got.Rev != 2 {
		t.Fatal("人工核实", got, err)
	}
}
