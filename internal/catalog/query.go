package catalog

import (
	"context"
	"database/sql"
	"encoding/json"
	"time"

	"github.com/CosmoGao/rollbook/internal/auth"
	"github.com/CosmoGao/rollbook/internal/search"
	"github.com/CosmoGao/rollbook/internal/versioncheck"
)

// Query 将所有传输入口的读取请求收敛到同一个授权边界。
type Query struct{ Service Service }

func (q Query) Search(ctx context.Context, p auth.Principal, term string) ([]search.Result, error) {
	if err := auth.Authorize(p, auth.View, ""); err != nil {
		return nil, err
	}
	s := search.Store{DB: q.Service.Store.DB}
	results, err := s.Search(ctx, term)
	if err != nil {
		return nil, err
	}
	ids := make([]string, len(results))
	for i := range results {
		ids[i] = results[i].ID
	}
	contexts, err := s.Contexts(ctx, ids)
	if err != nil {
		return nil, err
	}
	for i := range results {
		results[i].Summary = contexts[results[i].ID]
		if results[i].Type == "part" {
			results[i].HostID = results[i].Summary.HostID
			results[i].SiteID = results[i].Summary.SiteID
		}
	}
	return results, nil
}
func (q Query) Site(ctx context.Context, p auth.Principal, id string) (search.Site, error) {
	if err := auth.Authorize(p, auth.View, ""); err != nil {
		return search.Site{}, err
	}
	return (search.Store{DB: q.Service.Store.DB}).GetSite(ctx, id)
}
func (q Query) Inventory(ctx context.Context, p auth.Principal, typ, id string) (search.Inventory, error) {
	if err := auth.Authorize(p, auth.View, ""); err != nil {
		return search.Inventory{}, err
	}
	s := search.Store{DB: q.Service.Store.DB}
	if typ == "host" {
		return s.ByHost(ctx, id)
	}
	return s.ByNetwork(ctx, id)
}
func (q Query) Topology(ctx context.Context, p auth.Principal, id string, depth int) (search.Topology, error) {
	return q.TopologyView(ctx, p, id, depth, "graph")
}
func (q Query) TopologyView(ctx context.Context, p auth.Principal, id string, depth int, view string) (search.Topology, error) {
	if err := auth.Authorize(p, auth.View, ""); err != nil {
		return search.Topology{}, err
	}
	return (search.Store{DB: q.Service.Store.DB}).TopologyView(ctx, id, depth, view)
}

// TopologyLayers 一次读取画布需要的资产和关系，避免按服务逐个请求拓扑。
func (q Query) TopologyLayers(ctx context.Context, p auth.Principal) (search.Layers, error) {
	if err := auth.Authorize(p, auth.View, ""); err != nil {
		return search.Layers{}, err
	}
	return (search.Store{DB: q.Service.Store.DB}).TopologyLayers(ctx)
}

type ServiceDetail struct {
	Object       Object   `json:"service"`
	Host         Object   `json:"host"`
	IPs          []Object `json:"ips"`
	Ports        []Object `json:"ports"`
	Endpoints    []Object `json:"endpoints"`
	Versions     []Object `json:"versions"`
	Dependencies []Object `json:"dependencies"`
	Credentials  []Object `json:"credentials"`
	Notes        []Object `json:"notes"`
	Changes      []Object `json:"changes"`
}

// AssetDetail 汇总详情页需要的关联数据；凭据仅含管理器引用。
type AssetDetail struct {
	Parts        []Part   `json:"parts,omitempty"`
	Object       Object   `json:"object"`
	Notes        []Object `json:"notes"`
	Credentials  []Object `json:"credentials"`
	Changes      []Object `json:"changes"`
	ReferencedBy []Object `json:"referenced_by"`
}

func (q Query) AssetDetail(ctx context.Context, p auth.Principal, id string) (AssetDetail, error) {
	var d AssetDetail
	var err error
	d.Object, err = q.Service.Get(ctx, p, id)
	if err != nil {
		return d, err
	}
	if d.Object.Type == "host" {
		parts, readErr := q.PartsAt(ctx, p, "", "", "", "", id)
		if readErr != nil {
			return d, readErr
		}
		d.Parts = parts.Items
	}
	for _, part := range []struct {
		dst *[]Object
		sql string
	}{
		{&d.Notes, `SELECT id FROM notes WHERE target_id=? ORDER BY id DESC LIMIT 100`},
		{&d.Credentials, `SELECT id FROM credentials WHERE target_id=? ORDER BY id LIMIT 100`},
		{&d.Changes, `SELECT id FROM changes WHERE object_id=?1 OR
    (action='change_plan' AND diff_json->>'host_id'=?1) OR
    (action='move_parts' AND EXISTS(SELECT 1 FROM json_each(diff_json,'$.host_revs') WHERE key=?1))
    ORDER BY id DESC LIMIT 100`},
		{&d.ReferencedBy, `SELECT id FROM (
            SELECT id FROM hosts WHERE parent_host_id=? OR location_id=? OR uplink_id=?
            UNION SELECT id FROM networks WHERE location_id=? OR router_id=? OR uplink_id=?
            UNION SELECT id FROM ips WHERE network_id=? OR host_id=?
            UNION SELECT id FROM services WHERE host_id=?
            UNION SELECT id FROM ports WHERE service_id=?
            UNION SELECT id FROM endpoints WHERE service_id=? OR EXISTS (SELECT 1 FROM json_each(endpoints.via_json) WHERE value=?)
            UNION SELECT id FROM versions WHERE service_id=?
            UNION SELECT id FROM uplinks WHERE location_id=? OR edge_device_id=? OR account_ref=?
            UNION SELECT id FROM dependencies WHERE from_id=? OR to_id=?
            UNION SELECT id FROM contexts WHERE EXISTS (SELECT 1 FROM json_each(contexts.related_ids_json) WHERE value=?)
            UNION SELECT id FROM locations WHERE parent_id=?
        ) ORDER BY id LIMIT 200`},
	} {
		args := []any{id}
		if part.dst == &d.ReferencedBy {
			args = make([]any, 20)
			for i := range args {
				args[i] = id
			}
		}
		if err = q.collect(ctx, p, part.sql, args, part.dst); err != nil {
			return d, err
		}
	}
	return d, nil
}

func (q Query) ServiceDetail(ctx context.Context, p auth.Principal, idOrName string) (ServiceDetail, error) {
	var d ServiceDetail
	if err := auth.Authorize(p, auth.View, ""); err != nil {
		return d, err
	}
	db := q.Service.Store.DB
	var id string
	err := db.QueryRowContext(ctx, `SELECT s.id FROM services s JOIN objects o ON o.id=s.id WHERE s.id=? OR o.name=? OR EXISTS (SELECT 1 FROM json_each(o.aliases_json) WHERE value=?) ORDER BY CASE WHEN s.id=? THEN 0 WHEN o.name=? THEN 1 ELSE 2 END,s.id LIMIT 1`, idOrName, idOrName, idOrName, idOrName, idOrName).Scan(&id)
	if err != nil {
		return d, err
	}
	d.Object, err = q.Service.Get(ctx, p, id)
	if err != nil {
		return d, err
	}
	hostID, _ := d.Object.Fields["host_id"].(string)
	d.Host, err = q.Service.Get(ctx, p, hostID)
	if err != nil {
		return d, err
	}
	for _, x := range []struct {
		dst  *[]Object
		sql  string
		args []any
	}{
		{&d.IPs, `SELECT id FROM ips WHERE host_id=? ORDER BY id`, []any{hostID}},
		{&d.Ports, `SELECT id FROM ports WHERE service_id=? ORDER BY id`, []any{id}},
		{&d.Endpoints, `SELECT id FROM endpoints WHERE service_id=? ORDER BY id`, []any{id}},
		{&d.Versions, `SELECT id FROM versions WHERE service_id=? ORDER BY id`, []any{id}},
		{&d.Dependencies, `SELECT id FROM dependencies WHERE from_id=? OR to_id=? ORDER BY id`, []any{id, id}},
		{&d.Credentials, `SELECT id FROM credentials WHERE target_id=? ORDER BY id`, []any{id}},
		{&d.Notes, `SELECT id FROM notes WHERE target_id=? ORDER BY id`, []any{id}},
		{&d.Changes, `SELECT id FROM changes WHERE object_id=? ORDER BY id DESC LIMIT 50`, []any{id}},
	} {
		if err = q.collect(ctx, p, x.sql, x.args, x.dst); err != nil {
			return d, err
		}
	}
	for i := range d.Versions {
		if err = q.versionState(ctx, &d.Versions[i]); err != nil {
			return d, err
		}
	}
	return d, nil
}

func (q Query) versionState(ctx context.Context, o *Object) error {
	var checkError, attempted sql.NullString
	err := q.Service.Store.DB.QueryRowContext(ctx, `SELECT last_error,last_attempt_at FROM version_checks WHERE service_id=?`, o.Fields["service_id"]).Scan(&checkError, &attempted)
	if err != nil && err != sql.ErrNoRows {
		return err
	}
	if checkError.Valid {
		o.Fields["check_error"] = checkError.String
	}
	if attempted.Valid {
		o.Fields["last_attempt_at"] = attempted.String
	}
	current, _ := o.Fields["current_version"].(string)
	latest, _ := o.Fields["latest_version"].(string)
	state := versioncheck.State(current, latest, o.Fields["pinned"], o.Fields["eol_date"], time.Now().UTC())
	o.Fields["version_state"] = state
	var raw sql.NullString
	if err := q.Service.Store.DB.QueryRowContext(ctx, `SELECT raw_tag FROM versions WHERE id=?`, o.ID).Scan(&raw); err != nil {
		return err
	}
	if raw.Valid {
		o.Fields["upstream_tag"] = raw.String
	} else if latest != "" {
		o.Fields["upstream_tag"] = latest
	}
	if source, ok := o.Fields["latest_source"].(string); ok && source != "" {
		o.Fields["upstream_source"] = source
	}
	return nil
}

func (q Query) collect(ctx context.Context, p auth.Principal, statement string, args []any, dst *[]Object) error {
	rows, err := q.Service.Store.DB.QueryContext(ctx, statement, args...)
	if err != nil {
		return err
	}
	ids := []string{}
	for rows.Next() {
		var id string
		if err = rows.Scan(&id); err != nil {
			break
		}
		ids = append(ids, id)
	}
	if err == nil {
		err = rows.Err()
	}
	rows.Close()
	if err != nil {
		return err
	}
	*dst = []Object{}
	for _, id := range ids {
		o, e := q.Service.Get(ctx, p, id)
		if e != nil {
			return e
		}
		*dst = append(*dst, o)
	}
	return nil
}

func (q Query) Outdated(ctx context.Context, p auth.Principal) ([]Object, error) {
	if err := auth.Authorize(p, auth.View, ""); err != nil {
		return nil, err
	}
	out := []Object{}
	all := []Object{}
	err := q.collect(ctx, p, `SELECT v.id FROM versions v JOIN services s ON s.id=v.service_id WHERE s.upstream_json IS NOT NULL AND s.upstream_json<>'' ORDER BY v.id`, nil, &all)
	if err != nil {
		return nil, err
	}
	for i := range all {
		if err = q.versionState(ctx, &all[i]); err != nil {
			return nil, err
		}
		if all[i].Fields["version_state"] != "已锁定" && (all[i].Fields["version_state"] != "已是最新" || all[i].Fields["check_error"] != nil) {
			out = append(out, all[i])
		}
	}
	return out, nil
}

const verificationInterval = 30 * 24 * time.Hour

const unverifiedFrom = ` FROM objects o LEFT JOIN locations l ON l.id=o.id AND o.type='location'
 WHERE (o.type IN ('host','service') OR (o.type='location' AND l.kind='站点'))
 AND (o.verified_at IS NULL OR o.verified_at < ?)`

func verificationCutoff(now time.Time) time.Time {
	return now.UTC().Add(-verificationInterval)
}

// 网页仍按最近更新顺序读取完整对象数组。
func (q Query) Unverified(ctx context.Context, p auth.Principal) ([]Object, error) {
	if err := auth.Authorize(p, auth.View, ""); err != nil {
		return nil, err
	}
	out := []Object{}
	cutoff := verificationCutoff(time.Now()).Format(time.RFC3339Nano)
	err := q.collect(ctx, p, "SELECT o.id"+unverifiedFrom+" ORDER BY o.updated_at DESC, o.id", []any{cutoff}, &out)
	return out, err
}

type VerificationTarget struct {
	ID   string `json:"id"`
	Type string `json:"type"`
	Rev  int64  `json:"rev"`
}

type UnverifiedPage struct {
	Items     []VerificationTarget `json:"items"`
	NextAfter string               `json:"next_after"`
	Protocol  string               `json:"protocol"`
	CanVerify bool                 `json:"can_verify"`
}

const EvidenceProtocol = "evidence-v1"

// 游标使用不可变的 ID，前一页核实后从待办中消失也不会跳项。
func (q Query) UnverifiedPage(ctx context.Context, p auth.Principal, after string) (UnverifiedPage, error) {
	if err := auth.Authorize(p, auth.View, ""); err != nil {
		return UnverifiedPage{}, err
	}
	const size = 100
	page := UnverifiedPage{Items: []VerificationTarget{}, Protocol: EvidenceProtocol, CanVerify: auth.Authorize(p, auth.VerifyEvidence, "") == nil}
	rows, err := q.Service.Store.DB.QueryContext(ctx, "SELECT o.id, o.type, o.rev"+unverifiedFrom+" AND o.id > ? ORDER BY o.id LIMIT ?", verificationCutoff(time.Now()).Format(time.RFC3339Nano), after, size+1)
	if err != nil {
		return page, err
	}
	defer rows.Close()
	for rows.Next() {
		if len(page.Items) == size {
			page.NextAfter = page.Items[size-1].ID
			break
		}
		var item VerificationTarget
		if err := rows.Scan(&item.ID, &item.Type, &item.Rev); err != nil {
			return page, err
		}
		page.Items = append(page.Items, item)
	}
	return page, rows.Err()
}

func (q Query) Browse(ctx context.Context, p auth.Principal, typ string) ([]Object, error) {
	if err := auth.Authorize(p, auth.View, ""); err != nil {
		return nil, err
	}
	if _, ok := tables[typ]; !ok || typ == "change" || typ == "context" {
		return nil, ErrInvalid
	}
	out := []Object{}
	err := q.collect(ctx, p, `SELECT id FROM objects WHERE type=? ORDER BY name LIMIT 500`, []any{typ}, &out)
	if err != nil {
		return nil, err
	}
	return q.withContexts(ctx, out)
}

func (q Query) withContexts(ctx context.Context, out []Object) ([]Object, error) {
	ids := make([]string, len(out))
	for i := range out {
		ids[i] = out[i].ID
	}
	contexts, err := (search.Store{DB: q.Service.Store.DB}).Contexts(ctx, ids)
	if err != nil {
		return nil, err
	}
	for i := range out {
		out[i].Summary = contexts[out[i].ID]
	}
	return out, err
}

func (q Query) Changes(ctx context.Context, p auth.Principal, objectID, state string) ([]Object, error) {
	return q.FilterChanges(ctx, p, objectID, state, "", "", "", "")
}

func (q Query) FilterChanges(ctx context.Context, p auth.Principal, objectID, state, key, objectType, since, until string) ([]Object, error) {
	if err := auth.Authorize(p, auth.View, ""); err != nil {
		return nil, err
	}
	if objectType != "" && objectType != "part" && objectType != "plan" {
		if _, ok := tables[objectType]; !ok {
			return nil, ErrInvalid
		}
	}
	for _, stamp := range []string{since, until} {
		if stamp != "" {
			if _, err := time.Parse(time.RFC3339, stamp); err != nil {
				return nil, ErrInvalid
			}
		}
	}
	out := []Object{}
	err := q.collect(ctx, p, `SELECT c.id FROM changes c JOIN objects o ON o.id=c.id WHERE (?='' OR c.object_id=? OR
 (c.action='move_parts' AND (EXISTS(SELECT 1 FROM json_each(c.diff_json,'$.moves') WHERE value->>'id'=?) OR EXISTS(SELECT 1 FROM json_each(c.diff_json,'$.host_revs') WHERE key=?))) OR
 (c.action='change_plan' AND (c.diff_json->>'host_id'=?1 OR c.diff_json->>'part_id'=?1 OR EXISTS(SELECT 1 FROM json_each(c.diff_json,'$.keep') WHERE key=?1))) OR
 (c.action='save_part' AND (c.base_rev=0 OR json_type(c.diff_json,'$.purchase')='object')
 AND c.object_id IN (SELECT id FROM parts WHERE purchase_id=(SELECT purchase_id FROM parts WHERE id=?))))
 AND (?='' OR c.state=?) AND (?='' OR c.actor_key_id=? OR c.actor_key_name=?) AND (?='' OR c.object_type=?) AND (?='' OR julianday(o.created_at)>=julianday(?)) AND (?='' OR julianday(o.created_at)<=julianday(?)) ORDER BY o.created_at DESC,c.id DESC LIMIT 200`, []any{objectID, objectID, objectID, objectID, objectID, state, state, key, key, key, objectType, objectType, since, since, until, until}, &out)
	if err != nil {
		return nil, err
	}
	for i := range out {
		if out[i].Fields["state"] != "待确认" {
			continue
		}
		if out[i].Fields["action"] == "change_plan" {
			if err = q.describePlan(ctx, out[i].Fields); err != nil {
				return nil, err
			}
			continue
		}
		if out[i].Fields["action"] == "move_parts" {
			f := out[i].Fields
			var b MoveBatch
			if err = decodePartJSON([]byte(str(f["diff_json"])), &b); err != nil {
				return nil, err
			}
			current := map[string]Part{}
			for _, m := range b.Moves {
				item, e := scanPart(q.Service.Store.DB.QueryRowContext(ctx, partSelect+" WHERE p.id=?", m.ID))
				if e != nil && e != sql.ErrNoRows {
					return nil, e
				}
				current[m.ID] = item
				if item.Rev != m.Rev || e == sql.ErrNoRows {
					f["conflicts"] = []string{"rev"}
				}
			}
			for id, rev := range b.HostRevs {
				var got int64
				e := q.Service.Store.DB.QueryRowContext(ctx, "SELECT rev FROM objects WHERE id=?", id).Scan(&got)
				if e != nil && e != sql.ErrNoRows {
					return nil, e
				}
				if got != rev || e == sql.ErrNoRows {
					f["conflicts"] = []string{"rev"}
				}
			}
			f["base_object"] = current
			continue
		}
		if out[i].Fields["action"] == "save_part" {
			f := out[i].Fields
			item, readErr := scanPart(q.Service.Store.DB.QueryRowContext(ctx, partSelect+" WHERE p.id=?", f["object_id"]))
			if readErr != nil && readErr != sql.ErrNoRows {
				return nil, readErr
			}
			f["current_rev"] = item.Rev
			if item.Rev != f["base_rev"] {
				f["conflicts"] = []string{"rev"}
			}
			if readErr == nil {
				f["base_object"] = item
			}
			continue
		}
		var baseJSON sql.NullString
		if err = q.Service.Store.DB.QueryRowContext(ctx, "SELECT base_object_json FROM changes WHERE id=?", out[i].ID).Scan(&baseJSON); err != nil {
			return nil, err
		}
		id, _ := out[i].Fields["object_id"].(string)
		current, getErr := q.Service.Store.Get(ctx, id)
		if out[i].Fields["action"] == "create" {
			if getErr == nil {
				out[i].Fields["conflicts"] = []string{"id"}
			} else if getErr != sql.ErrNoRows {
				return nil, getErr
			}
			continue
		}
		if getErr == nil {
			out[i].Fields["current_rev"] = current.Rev
		}
		if getErr != nil && getErr != sql.ErrNoRows {
			return nil, getErr
		}
		if !baseJSON.Valid || getErr != nil {
			if getErr != nil {
				out[i].Fields["conflicts"] = []string{"对象已不存在"}
			} else if baseRev, ok := out[i].Fields["base_rev"].(int64); ok && current.Rev != baseRev {
				var patch Patch
				if out[i].Fields["action"] == "update" {
					_ = json.Unmarshal([]byte(str(out[i].Fields["diff_json"])), &patch)
				}
				tx, txErr := q.Service.Store.DB.BeginTx(ctx, nil)
				if txErr != nil {
					return nil, txErr
				}
				fields, checkErr := legacyConflicts(ctx, tx, id, baseRev, patch, out[i].Fields["action"] == "delete")
				_ = tx.Rollback()
				if checkErr != nil {
					return nil, checkErr
				}
				out[i].Fields["conflicts"] = fields
			}
			continue
		}
		var base Object
		if err = json.Unmarshal([]byte(baseJSON.String), &base); err != nil {
			return nil, err
		}
		out[i].Fields["base_object"] = base
		var patch Patch
		if out[i].Fields["action"] == "update" {
			_ = json.Unmarshal([]byte(str(out[i].Fields["diff_json"])), &patch)
		}
		out[i].Fields["conflicts"] = changedFields(base, current, patch, out[i].Fields["action"] == "delete")
	}
	return out, err
}
func (q Query) Contexts(ctx context.Context, p auth.Principal, archived bool) ([]Object, error) {
	if err := auth.Authorize(p, auth.View, ""); err != nil {
		return nil, err
	}
	return q.Service.Store.Contexts(ctx, archived, time.Now().UTC())
}
func (q Query) CheckVersions(ctx context.Context, p auth.Principal) (versioncheck.Summary, error) {
	if err := q.Service.CheckVersionsAllowed(p); err != nil {
		return versioncheck.Summary{}, err
	}
	return (versioncheck.Checker{DB: q.Service.Store.DB}).Run(ctx, false)
}
