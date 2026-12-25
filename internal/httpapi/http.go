package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"

	"github.com/CosmoGao/rollbook/internal/auth"
	"github.com/CosmoGao/rollbook/internal/buildinfo"
	"github.com/CosmoGao/rollbook/internal/catalog"
)

func WriteJSON(w http.ResponseWriter, status int, v any) {
	if lw, ok := w.(*localizedWriter); ok && status >= 400 {
		v = localizeError(v, lw.language)
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
func WriteError(w http.ResponseWriter, err error) { status, v := Error(err); WriteJSON(w, status, v) }

func (e Engine) Principal(r *http.Request) (auth.Principal, error) {
	e = e.withProviders()
	h := r.Header.Get("Authorization")
	if h != "" {
		parts := strings.Fields(h)
		if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
			return auth.Principal{}, auth.ErrUnauthorized
		}
		return e.Auth.Authenticate(r.Context(), parts[1])
	}
	cookie, err := r.Cookie("rollbook_session")
	if err != nil {
		return auth.Principal{}, auth.ErrUnauthorized
	}
	p, err := e.Auth.Session(r.Context(), cookie.Value, r.Header.Get("X-CSRF-Token"), r.Method != "GET" && r.Method != "HEAD")
	if err != nil {
		return p, err
	}
	active := p.Provider == "local" || (e.Providers.Enabled(p.Provider) && ((p.Provider == "oidc" && p.Instance == e.Providers.OIDC.Issuer) || (p.Provider == "feishu" && p.Instance == e.Providers.Feishu.ClientID) || (p.Provider == "ldap" && p.Instance == e.Providers.LDAP.Instance)))
	if !active {
		_ = e.Auth.Logout(r.Context(), cookie.Value)
		return auth.Principal{}, auth.ErrUnauthorized
	}
	return p, nil
}

func (e Engine) Handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w = &localizedWriter{ResponseWriter: w, language: requestLanguage(r)}
		if r.URL.Path == "/api/version" && r.Method == http.MethodGet {
			version, commit := buildinfo.Info()
			WriteJSON(w, 200, map[string]string{"version": version, "commit": commit})
			return
		}
		if r.URL.Path == "/api/config" && r.Method == http.MethodGet {
			active := e.withProviders()
			local, _ := e.Auth.LocalEnabled(r.Context())
			WriteJSON(w, 200, map[string]any{"allow_insecure_http": e.AllowInsecureHTTP, "http_risk": !e.secureRequest(r), "login_methods": map[string]bool{"local": local, "ldap": active.Providers.Enabled("ldap"), "oidc": active.Providers.Enabled("oidc"), "feishu": active.Providers.Enabled("feishu")}})
			return
		}
		if r.URL.Path == "/api/auth/ldap/login" {
			e.withProviders().ldapLogin(w, r)
			return
		}
		for _, kind := range []string{"oidc", "feishu"} {
			if r.URL.Path == "/api/auth/"+kind+"/start" || (kind == "feishu" && r.URL.Path == "/api/auth/feishu/bind/start") {
				e.withProviders().providerStart(w, r, kind)
				return
			}
			if r.URL.Path == "/api/auth/"+kind+"/callback" {
				e.withProviders().providerCallback(w, r, kind)
				return
			}
		}
		if r.URL.Path == "/api/auth/login" {
			e.login(w, r)
			return
		}
		if r.URL.Path == "/api/auth/settings" || strings.HasPrefix(r.URL.Path, "/api/auth/settings/") {
			e.providerSettings(w, r)
			return
		}
		p, err := e.Principal(r)
		if err != nil {
			WriteError(w, err)
			return
		}
		if r.URL.Path == "/api/agent/skill.zip" {
			if !p.IsUser() {
				WriteError(w, auth.ErrForbidden)
				return
			}
			skillZip(w, r)
			return
		}
		if r.URL.Path == "/api/versions/alerts" {
			e.versionAlerts(w, r, p)
			return
		}
		if strings.HasPrefix(r.URL.Path, "/api/backup/") {
			e.backup(w, r, p)
			return
		}
		if adminPath(r.URL.Path) || (r.Method == http.MethodDelete && strings.HasPrefix(r.URL.Path, "/api/assets/")) || strings.HasPrefix(r.URL.Path, "/api/hosts/") && (strings.HasSuffix(r.URL.Path, "/offline") || strings.HasSuffix(r.URL.Path, "/restore")) {
			if !p.IsUser() {
				WriteError(w, auth.ErrForbidden)
				return
			}
			e.admin(w, r, p)
			return
		}
		op, a, ok := route(r)
		if !ok {
			WriteJSON(w, 404, APIError{Code: "not_found", Message: "Not found"})
			return
		}
		if r.Method != "GET" {
			body := http.MaxBytesReader(w, r.Body, 1<<20)
			defer body.Close()
			dec := json.NewDecoder(body)
			dec.DisallowUnknownFields()
			var bodyArgs Args
			if err = dec.Decode(&bodyArgs); err != nil {
				WriteError(w, catalog.ErrInvalid)
				return
			}
			if op == "verify_evidence" && bodyArgs["id"] != nil && bodyArgs.String("id") != a.String("id") {
				WriteError(w, catalog.ErrInvalid)
				return
			}
			for k, v := range bodyArgs {
				if k != "id" || len(a["id"]) == 0 {
					a[k] = v
				}
			}
			var extra any
			if err = dec.Decode(&extra); !errors.Is(err, io.EOF) {
				WriteError(w, catalog.ErrInvalid)
				return
			}
		}
		result, err := e.Call(r.Context(), p, op, a, "rest")
		if err != nil {
			WriteError(w, err)
			return
		}
		WriteJSON(w, 200, result)
	})
}

func adminPath(path string) bool {
	for _, prefix := range []string{"/api/keys", "/api/auth/", "/api/backup/"} {
		if strings.HasPrefix(path, prefix) {
			return true
		}
	}
	if strings.HasPrefix(path, "/api/changes/") && path != "/api/changes/proposals" {
		return true
	}
	return false
}
func route(r *http.Request) (string, Args, bool) {
	path := strings.Trim(r.URL.Path, "/")
	// 先按原始分隔符切段，再逐段解码一次，保留对象 ID 中的斜杠和字面量 %2F。
	s := strings.Split(strings.Trim(r.URL.EscapedPath(), "/"), "/")
	for i, segment := range s {
		decoded, err := url.PathUnescape(segment)
		if err != nil {
			return "", nil, false
		}
		s[i] = decoded
		if strings.Contains(decoded, "/") {
			// 段内的斜杠不能拼成固定路由。
			path = ""
		}
	}
	a := Args{}
	if len(s) < 2 || s[0] != "api" {
		return "", nil, false
	}
	q := r.URL.Query()
	for _, key := range []string{"q", "object_id", "state", "type", "key", "object_type", "since", "until"} {
		if v := q.Get(key); v != "" {
			a[key] = StringArg(v)
		}
	}
	if v := q.Get("archived"); v == "true" {
		a["archived"] = json.RawMessage("true")
	}
	if v := q.Get("recursive"); v == "1" || v == "true" {
		a["recursive"] = json.RawMessage("true")
	}
	if v := q.Get("depth"); v != "" {
		a["depth"] = IntArg(v)
	}
	if v := q.Get("view"); v != "" {
		a["view"] = StringArg(v)
	}
	if r.Method == "GET" {
		switch {
		case path == "api/monitors":
			for key, values := range q {
				if len(values) != 1 {
					return "list_monitors", Args{"invalid": nil}, true
				}
				if key == "min_usb_c_watts" {
					a[key] = IntArg(values[0])
				} else {
					a[key] = StringArg(values[0])
				}
			}
			return "list_monitors", a, true
		case path == "api/plans":
			for k, v := range q {
				if len(v) != 1 {
					return "list_plans", Args{"invalid": nil}, true
				}
				a[k] = StringArg(v[0])
			}
			return "list_plans", a, true
		case path == "api/parts":
			for _, key := range []string{"category", "id", "host_id"} {
				a[key] = StringArg(q.Get(key))
			}
			return "list_parts", a, true
		case path == "api/search":
			return "search", a, true
		case path == "api/browse":
			return "browse", a, true
		case path == "api/topology/layers":
			return "topology_layers", a, true
		case path == "api/versions/outdated":
			return "list_outdated", a, true
		case path == "api/assets/unverified":
			if !q.Has("after") {
				return "unverified_assets", a, true
			}
			if len(q) != 1 || len(q["after"]) != 1 {
				return "list_unverified", Args{"invalid": nil}, true
			}
			return "list_unverified", Args{"after": StringArg(q.Get("after"))}, true
		case path == "api/changes":
			return "get_changes", a, true
		case path == "api/contexts":
			return "get_context", a, true
		case len(s) == 4 && s[1] == "assets" && s[3] == "detail":
			a["id"] = StringArg(s[2])
			return "get_asset_detail", a, true
		case len(s) == 3 && s[1] == "assets":
			a["id"] = StringArg(s[2])
			return "get_asset", a, true
		case len(s) == 3 && s[1] == "services":
			a["id"] = StringArg(s[2])
			return "get_service", a, true
		case len(s) == 4 && (s[1] == "services" || s[1] == "hosts") && s[3] == "impact":
			a["id"] = StringArg(s[2])
			a["kind"] = StringArg(strings.TrimSuffix(s[1], "s"))
			return "impact", a, true
		case len(s) == 4 && s[1] == "services" && s[3] == "topology":
			a["id"] = StringArg(s[2])
			return "topology", a, true
		case len(s) == 4 && s[1] == "hosts" && s[3] == "topology":
			a["id"] = StringArg(s[2])
			return "topology", a, true
		case len(s) == 4 && s[1] == "hosts" && s[3] == "inventory":
			a["id"] = StringArg(s[2])
			return "list_by_host", a, true
		case len(s) == 4 && s[1] == "networks" && s[3] == "inventory":
			a["id"] = StringArg(s[2])
			return "list_by_network", a, true
		case len(s) == 3 && s[1] == "sites":
			a["id"] = StringArg(s[2])
			return "get_site", a, true
		}
	}
	switch {
	case r.Method == "POST" && path == "api/plans":
		return "change_plan", a, true
	case r.Method == "POST" && path == "api/parts/moves":
		return "move_parts", a, true
	case r.Method == "POST" && path == "api/parts":
		return "save_part", a, true
	case r.Method == "POST" && path == "api/assets":
		return "create", a, true
	case r.Method == "POST" && path == "api/assets/verify-batch":
		return "verify_batch", a, true
	case r.Method == "PUT" && len(s) == 3 && s[1] == "contexts":
		a["id"] = StringArg(s[2])
		return "put_context", a, true
	case r.Method == "POST" && path == "api/notes":
		return "record_note", a, true
	case r.Method == "POST" && path == "api/changes/proposals":
		return "propose_change", a, true
	case r.Method == "PATCH" && len(s) == 3 && s[1] == "assets":
		a["id"] = StringArg(s[2])
		return "update", a, true
	case r.Method == "POST" && len(s) == 4 && s[1] == "assets" && s[3] == "verify-evidence":
		a["id"] = StringArg(s[2])
		return "verify_evidence", a, true
	case r.Method == "POST" && len(s) == 4 && s[1] == "assets" && s[3] == "verify":
		a["id"] = StringArg(s[2])
		return "mark_verified", a, true
	case r.Method == "POST" && path == "api/versions/check":
		return "check_versions", a, true
	}
	return "", nil, false
}
