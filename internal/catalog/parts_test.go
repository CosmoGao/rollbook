package catalog_test

import (
	"encoding/json"
	"errors"
	"testing"

	"github.com/CosmoGao/rollbook/internal/auth"
	"github.com/CosmoGao/rollbook/internal/catalog"
)

func TestWarrantyCalendar(t *testing.T) {
	for _, c := range []struct {
		start       string
		months      int
		until, want string
		invalid     bool
	}{
		{"2024-01-31", 1, "", "2024-02-29", false},
		{"2024-02-29", 12, "", "2025-02-28", false},
		{"2025-12-31", 2, "", "2026-02-28", false},
		{"2026-04-30", 1, "", "2026-05-30", false},
		{"2026-04-30", 12, "2027-05-02", "2027-05-02", false},
		{"", 36, "", "", false}, {"", 0, "2026-12-01", "2026-12-01", false},
		{"2026-01-01", 0, "", "", false}, {"", 0, "2025-02-29", "", true},
		{"9999-12-01", 1, "", "", true}, {"", -1, "", "", true},
	} {
		got, err := (catalog.Warranty{Months: c.months, Until: c.until}).Expiry(c.start)
		if got != c.want || (err != nil) != c.invalid {
			t.Errorf("%+v: %s %v", c, got, err)
		}
	}
}

const memoryKit = `{"quantity":2,"purchase":{"date":"2024-02-29","amount":"999999999999999.99","currency":"CNY"},"part":{"category":"memory","state":"idle","brand":"示例","model":"Kit-32","storage":"B2","warranty_months":12,"specs":{"capacity_gb":"32","generation":"DDR5","speed_mts":"5600","form":"DIMM","ecc":"yes","buffer":"RDIMM"}}}`

func TestPartApprovalAndKit(t *testing.T) {
	ctx, d, s, _, user := serviceSetup(t)
	key := auth.Principal{KeyID: "key", KeyName: "test", Level: auth.Propose}
	q := catalog.Query{Service: s}
	save := func(p auth.Principal, id string, rev int64, raw string) any {
		t.Helper()
		v, err := s.SavePart(ctx, p, id, rev, []byte(raw), "盘点", "mcp", false)
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
	id := save(key, "", 0, memoryKit).(map[string]string)["id"]
	pending, err := q.FilterChanges(ctx, user, "", "待确认", "", "part", "", "")
	if err != nil || len(pending) != 1 || pending[0].Fields["conflicts"] != nil {
		t.Fatal(pending, err)
	}
	if _, err := s.Review(ctx, key, id, true); !errors.Is(err, auth.ErrForbidden) {
		t.Fatal(err)
	}
	if l, err := q.Parts(ctx, user, "", "", "", ""); err != nil || len(l.Items) != 0 {
		t.Fatal(l, err)
	}
	if _, err := s.Review(ctx, user, id, true); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Review(ctx, user, id, true); !errors.Is(err, catalog.ErrConflict) {
		t.Fatal(err)
	}
	l, err := q.Parts(ctx, key, "", "memory", "idle", "capacity_gb=32")
	if err != nil || len(l.Items) != 2 || l.Totals["CNY"] != "999999999999999.99" {
		t.Fatal(l, err)
	}
	a, b := l.Items[0], l.Items[1]
	if a.ID == b.ID || a.PurchaseID != b.PurchaseID || b.Expires != "2025-02-28" {
		t.Fatal(l)
	}
	if rows, err := q.Changes(ctx, user, b.ID, ""); err != nil || len(rows) != 1 {
		t.Fatal("missing kit audit", rows, err)
	}
	if hits, err := q.Parts(ctx, user, "", "", "", "32 GB"); err != nil || len(hits.Items) != 2 {
		t.Fatal(hits, err)
	}
	a.Data.State = "repair"
	a.Data.Serial = "SN-02"
	edit, _ := json.Marshal(catalog.PartChange{Part: a.Data})
	stale := save(key, a.ID, a.Rev, string(edit)).(map[string]string)["id"]
	save(user, a.ID, a.Rev, string(edit))
	if _, err := s.Review(ctx, user, stale, true); !errors.Is(err, catalog.ErrConflict) {
		t.Fatal(err)
	}
	if _, err := s.SavePart(ctx, user, a.ID, a.Rev, edit, "盘点", "rest", false); !errors.Is(err, catalog.ErrConflict) {
		t.Fatal(err)
	}
	l, err = q.Parts(ctx, key, b.ID, "", "idle", "kit-32")
	if err != nil || len(l.Items) != 1 || l.Items[0].Rev != 1 {
		t.Fatal(l, err)
	}
	buy, _ := json.Marshal(catalog.PartChange{Part: b.Data, Purchase: &catalog.Purchase{Amount: "0", Currency: "USD"}})
	save(user, b.ID, b.Rev, string(buy))
	l, err = q.Parts(ctx, user, a.ID, "", "repair", "SN-02")
	if err != nil || len(l.Items) != 1 || l.Items[0].Rev != 3 || l.Items[0].Expires != "" || l.Totals["USD"] != "0.00" {
		t.Fatal(l, err)
	}
	if _, err := s.Update(ctx, user, b.ID, 2, catalog.Patch{}, "编辑", "rest"); err == nil {
		t.Fatal("generic update")
	}
	if _, err := s.CreateAsset(ctx, user, catalog.Object{ID: "part:x", Type: "part", Name: "x"}, 0, "建档", "rest"); err == nil {
		t.Fatal("generic create")
	}
	var n int
	if err := d.QueryRow("SELECT (SELECT count(*) FROM hosts)+(SELECT count(*) FROM dependencies)").Scan(&n); err != nil || n != 0 {
		t.Fatal(n, err)
	}
}

func TestPartAtomicFailureAndValidation(t *testing.T) {
	ctx, d, s, _, user := serviceSetup(t)
	if _, err := d.Exec(`CREATE TRIGGER fail_second BEFORE INSERT ON parts WHEN NEW.id LIKE '%-02' BEGIN SELECT RAISE(ABORT,'second'); END;`); err != nil {
		t.Fatal(err)
	}
	if _, err := s.SavePart(ctx, user, "", 0, []byte(memoryKit), "建档", "rest", false); err == nil {
		t.Fatal("expected rollback")
	}
	var n int
	if err := d.QueryRow("SELECT (SELECT count(*) FROM parts)+(SELECT count(*) FROM purchases)+(SELECT count(*) FROM changes)").Scan(&n); err != nil || n != 0 {
		t.Fatal(n, err)
	}
	for _, raw := range []string{
		`{"quantity":2,"part":{"category":"psu","state":"idle","serial":"one"}}`,
		`{"quantity":1,"part":{"category":"psu","state":"idle","specs":{"watts":"-1"}}}`,
		`{"quantity":1,"part":{"category":"hdd","state":"idle","specs":{"watts":"1"}}}`,
		`{"quantity":1,"part":{"category":"memory","state":"idle","specs":{"ecc":"sometimes"}}}`,
		`{"quantity":1,"part":{"category":"cpu","state":"idle","specs":{"cores":"8","threads":"4"}}}`,
		`{"quantity":1,"part":{"category":"psu","state":"idle","host_id":"host:x"}}`,
		`{"quantity":1,"part":{"category":"psu","state":"installed"}}`,
		`{"quantity":1,"part":{"category":"other","state":"idle","specs":{"description":"password=hidden"}}}`,
		`{"quantity":1,"part":{"category":"psu","state":"idle"},"purchase":{"date":"2025-02-29"}}`,
		`{"quantity":1,"part":{"category":"psu","state":"idle"},"purchase":{"amount":"1.001","currency":"USD"}}`,
		`{"quantity":1,"part":{"category":"psu","state":"idle"},"purchase":{"amount":"0"}}`,
	} {
		for _, propose := range []bool{true, false} {
			if _, err := s.SavePart(ctx, user, "", 0, []byte(raw), "盘点", "rest", propose); !errors.Is(err, catalog.ErrInvalid) {
				t.Fatalf("%s: %v", raw, err)
			}
		}
	}
	v, err := s.SavePart(ctx, user, "", 0, []byte(memoryKit), "建档", "rest", true)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = d.Exec(`UPDATE changes SET diff_json=json_set(diff_json,'$.part.category','psu')`); err != nil {
		t.Fatal(err)
	}
	if _, err = s.Review(ctx, user, v.(map[string]string)["id"], true); !errors.Is(err, catalog.ErrInvalid) {
		t.Fatal(err)
	}
}

func TestPartsSearchAndTotals(t *testing.T) {
	ctx, _, s, _, user := serviceSetup(t)
	for _, raw := range []string{
		`{"quantity":1,"part":{"category":"psu","state":"idle"}}`,
		`{"quantity":1,"part":{"category":"hdd","model":"Disk-X","state":"idle"},"purchase":{"amount":"0.10","currency":"USD"}}`,
		`{"quantity":1,"part":{"category":"hdd","model":"Disk-X","state":"idle"},"purchase":{"amount":"0.20","currency":"USD"}}`,
		`{"quantity":1,"part":{"category":"motherboard","state":"retired","specs":{"m2":"0"}},"purchase":{"amount":"0","currency":"CNY"}}`,
	} {
		if _, err := s.SavePart(ctx, user, "", 0, []byte(raw), "盘点", "rest", false); err != nil {
			t.Fatal(err)
		}
	}
	q := catalog.Query{Service: s}
	l, err := q.Parts(ctx, user, "", "", "", "")
	if err != nil || l.Unknown != 1 || l.Totals["USD"] != "0.30" || l.Totals["CNY"] != "0.00" {
		t.Fatal(l, err)
	}
	hits, err := q.Search(ctx, user, "Disk-X")
	if err != nil || len(hits) != 2 || hits[0].ID == hits[1].ID {
		t.Fatal(hits, err)
	}
	if exact, err := q.Search(ctx, user, hits[1].ID); err != nil || len(exact) != 1 || exact[0].Type != "part" {
		t.Fatal(exact, err)
	}
	zero, err := q.Parts(ctx, user, "", "", "", "m2=0")
	if err != nil || len(zero.Items) != 1 || zero.Totals["CNY"] != "0.00" || zero.Unknown != 0 {
		t.Fatal(zero, err)
	}
}

func TestPartNumericSpecFilters(t *testing.T) {
	for _, tc := range []struct {
		category, key, unit string
	}{
		{"memory", "capacity_gb", "GB"}, {"memory", "speed_mts", "MT/s"}, {"psu", "watts", "W"},
		{"motherboard", "memory_slots", ""}, {"motherboard", "m2", ""}, {"motherboard", "sata", ""},
		{"cpu", "cores", ""}, {"cpu", "threads", ""},
	} {
		t.Run(tc.key, func(t *testing.T) {
			ctx, _, s, _, user := serviceSetup(t)
			q := catalog.Query{Service: s}
			var wantID string
			for _, n := range []string{"4", "48", "64"} {
				change := catalog.PartChange{
					Part: catalog.PartData{
						Category: tc.category, State: "idle", Model: "Example-" + n,
						Specs: map[string]string{tc.key: n},
					},
					Quantity: 1,
					Purchase: &catalog.Purchase{Amount: n, Currency: "CNY"},
				}
				if n == "48" {
					change.Part.Storage = "旧标签 " + tc.key + "=4 / 4 " + tc.unit
				}
				raw, err := json.Marshal(change)
				if err != nil {
					t.Fatal(err)
				}
				saved, err := s.SavePart(ctx, user, "", 0, raw, "盘点", "rest", false)
				if err != nil {
					t.Fatal(err)
				}
				if n == "4" {
					wantID = saved.(catalog.Part).ID
				}
			}
			terms := []string{tc.key + "=4", tc.key + " = 04"}
			if tc.unit != "" {
				terms = append(terms, "4 "+tc.unit, "4"+tc.unit)
			}
			for _, term := range terms {
				got, err := q.Parts(ctx, user, "", tc.category, "", term)
				if err != nil || len(got.Items) != 1 || got.Items[0].ID != wantID || got.Totals["CNY"] != "4.00" || got.Unknown != 0 {
					t.Fatalf("%q: %+v %v", term, got, err)
				}
			}
			// 普通关键词仍能按型号片段同时匹配 4 和 48。
			hits, err := q.Parts(ctx, user, "", tc.category, "", "ample-4")
			if err != nil || len(hits.Items) != 2 || hits.Totals["CNY"] != "52.00" {
				t.Fatal(hits, err)
			}
		})
	}
}
