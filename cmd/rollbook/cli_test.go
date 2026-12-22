package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCLIUsesBearerAndREST(t *testing.T) {
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.Header.Get("Authorization") != "Bearer test-key" {
			t.Errorf("missing Bearer: %q", r.Header.Get("Authorization"))
		}
		switch calls {
		case 1:
			if r.Method != "GET" || r.URL.Query().Get("q") != "Overleaf" {
				t.Errorf("search: %s %s", r.Method, r.URL)
			}
		case 2:
			if r.Method != "GET" || r.URL.Path != "/api/assets/service:overleaf" {
				t.Errorf("get: %s %s", r.Method, r.URL)
			}
		case 3:
			if r.Method != "PATCH" || r.URL.Path != "/api/assets/service:overleaf" {
				t.Errorf("update: %s %s", r.Method, r.URL)
			}
			var v map[string]any
			if err := json.NewDecoder(r.Body).Decode(&v); err != nil {
				t.Error(err)
			}
			if v["rev"] != float64(2) || v["reason"] != "修正" {
				t.Error(v)
			}
		case 4:
			if r.Method != "POST" || r.URL.Path != "/api/assets" {
				t.Errorf("create: %s %s", r.Method, r.URL)
			}
			var v map[string]any
			if err := json.NewDecoder(r.Body).Decode(&v); err != nil {
				t.Error(err)
			}
			if v["base_rev"] != float64(0) || v["reason"] != "新建" {
				t.Error(v)
			}
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte("{}\n"))
	}))
	defer server.Close()
	t.Setenv("ROLLBOOK_URL", server.URL)
	t.Setenv("ROLLBOOK_KEY", "test-key")
	for _, args := range [][]string{{"search", "Overleaf"}, {"get", "service:overleaf"}, {"update", "service:overleaf", "2", `{"name":"新名称"}`, "修正"}, {"create", `{"id":"location:test","type":"location","name":"站点","fields":{"kind":"站点"}}`, "新建"}} {
		if err := runCLI(args); err != nil {
			t.Fatal(err)
		}
	}
	if calls != 4 {
		t.Fatal(calls)
	}
}

func TestPartsCommands(t *testing.T) {
	r := cliRunner{}
	method, path, _, _, err := r.command("parts", []string{"32 GB"}, "", "")
	if err != nil || method != "GET" || path != "/api/parts?q=32+GB" {
		t.Fatal(method, path, err)
	}
	raw := `{"rev":0,"reason":"盘点","change":{"quantity":1,"part":{"category":"psu","state":"idle"}}}`
	method, path, b, _, err := r.command("save-part", []string{raw}, "", "")
	if err != nil || method != "POST" || path != "/api/parts" || string(b) != raw {
		t.Fatal(method, path, string(b), err)
	}
}

func TestPartMovesCommands(t *testing.T) {
	for _, tc := range []struct {
		cmd          string
		args         []string
		method, path string
	}{
		{"parts", []string{"--id", "part:demo"}, "GET", "/api/parts?id=part%3Ademo"},
		{"parts", []string{"--host", "host:demo"}, "GET", "/api/parts?host_id=host%3Ademo"},
		{"plans", []string{"--as-of", "2027-01-01", "--q", "32 GB"}, "GET", "/api/plans?as_of=2027-01-01&q=32+GB"},
		{"change-plan", []string{`{"reason":"预算","propose":true}`}, "POST", "/api/plans"},
		{"move-parts", []string{`{"reason":"移装","propose":true}`}, "POST", "/api/parts/moves"},
	} {
		method, path, body, _, err := (cliRunner{}).command(tc.cmd, tc.args, "", "")
		if err != nil || method != tc.method || path != tc.path || method == "POST" && string(body) != tc.args[0] {
			t.Fatal(method, path, string(body), err)
		}
	}
}

func TestMonitorCommands(t *testing.T) {
	r := cliRunner{}
	method, path, _, _, err := r.command("monitors", []string{"--location-id", "location:desk", "--state", "idle", "--resolution", "4K", "--interface", "USB-C", "--min-usb-c-watts", "65"}, "", "")
	if err != nil || method != "GET" || path != "/api/monitors?interface=USB-C&location_id=location%3Adesk&min_usb_c_watts=65&resolution=4K&state=idle" {
		t.Fatal(method, path, err)
	}
	_, path, body, _, err := r.command("propose", []string{"host:screen", "--rev", "2", "--reason", "核对", "--set", "kind=monitor", "--set", `monitor={"state":"idle","usb_c_watts":0}`}, "", "")
	var result struct {
		Patch struct {
			Fields struct {
				Monitor struct {
					Watts *int `json:"usb_c_watts"`
				}
			}
		}
	}
	if err != nil || path != "/api/changes/proposals" || json.Unmarshal(body, &result) != nil || result.Patch.Fields.Monitor.Watts == nil || *result.Patch.Fields.Monitor.Watts != 0 {
		t.Fatal(path, string(body), err)
	}
}
