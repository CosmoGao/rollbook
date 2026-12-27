package catalog

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"fmt"

	"github.com/CosmoGao/rollbook/internal/audit"
	"github.com/CosmoGao/rollbook/internal/auth"
)

// DeleteItem deliberately omits note bodies, URLs and other business fields.
type DeleteItem struct {
	ID        string `json:"id"`
	Type      string `json:"type"`
	Name      string `json:"name"`
	ParentID  string `json:"parent_id,omitempty"`
	Status    string `json:"status"`
	Rev       int64  `json:"rev"`
	CreatedAt string `json:"created_at"`
	UpdatedAt string `json:"updated_at"`
}

type DeletePreview struct {
	Items     []DeleteItem `json:"items"`
	Blockers  []DeleteItem `json:"blockers"`
	Snapshot  string       `json:"snapshot,omitempty"`
	generated []DeleteItem
}

// Only follow ownership, never the general dependency graph. A note has exactly
// one target, so a walk starting at a non-note cannot reach a note cycle.
// Keep derived edges separate from user records, but protect their references
// too. via_json includes proxy hops that have no generated dependency row.
const deleteScopeSQL = `
WITH RECURSIVE
base(id,parent,depth) AS (
  SELECT ?1,coalesce((SELECT service_id FROM endpoints WHERE id=?1),''),0
  UNION ALL SELECT id,service_id,1 FROM endpoints WHERE service_id=?1
  UNION ALL SELECT id,service_id,1 FROM ports WHERE service_id=?1
  UNION ALL SELECT id,service_id,1 FROM versions WHERE service_id=?1
),
owned(id,parent,depth) AS (
  SELECT * FROM base
  UNION ALL SELECT n.id,n.target_id,o.depth+1 FROM notes n JOIN owned o ON n.target_id=o.id
),
generated(id) AS (
  SELECT d.id FROM dependencies d WHERE d.generated=1 AND
    (d.from_id=?1 OR (d.id='dependency:auto:'||?1||':0' AND
       d.from_id=(SELECT service_id FROM endpoints WHERE id=?1)))
),
targets(id) AS (SELECT id FROM owned UNION SELECT id FROM generated),
refs(id) AS (
  SELECT id FROM credentials WHERE target_id IN targets
  UNION SELECT id FROM dependencies WHERE from_id IN targets OR to_id IN targets
  UNION SELECT id FROM notes WHERE target_id IN generated
  UNION SELECT e.id FROM endpoints e,json_each(e.via_json) j WHERE j.value IN targets
  UNION SELECT c.id FROM contexts c,json_each(c.related_ids_json) j WHERE j.value IN targets
  UNION SELECT id FROM changes WHERE state='待确认' AND object_id IN targets
),
scope(kind,id,parent,depth) AS (
  SELECT 'item',id,parent,depth FROM owned
  UNION ALL SELECT 'generated',id,'',0 FROM generated
  UNION ALL SELECT 'blocker',id,'',0 FROM refs WHERE id NOT IN targets
)
SELECT s.kind,o.id,o.type,o.name,s.parent,o.status,o.rev,o.created_at,o.updated_at
FROM scope s JOIN objects o ON o.id=s.id
ORDER BY s.kind,s.depth,s.parent,o.id`

func deleteScope(ctx context.Context, tx *sql.Tx, id string, rev int64) (DeletePreview, error) {
	plan := DeletePreview{Blockers: []DeleteItem{}}
	if id == "" || rev < 1 {
		return plan, ErrInvalid
	}
	root, err := get(ctx, tx, id)
	if err != nil {
		return plan, err
	}
	switch root.Type {
	case "service", "endpoint", "port", "version":
	default:
		return plan, ErrInvalid
	}
	if rev != root.Rev {
		return plan, ErrConflict
	}
	rows, err := tx.QueryContext(ctx, deleteScopeSQL, id)
	if err != nil {
		return plan, err
	}
	defer rows.Close()
	for rows.Next() {
		var kind string
		var item DeleteItem
		if err = rows.Scan(&kind, &item.ID, &item.Type, &item.Name, &item.ParentID, &item.Status, &item.Rev, &item.CreatedAt, &item.UpdatedAt); err != nil {
			return plan, err
		}
		switch kind {
		case "item":
			plan.Items = append(plan.Items, item)
		case "generated":
			plan.generated = append(plan.generated, item)
		case "blocker":
			plan.Blockers = append(plan.Blockers, item)
		}
	}
	if err = rows.Err(); err != nil {
		return plan, err
	}
	if len(plan.Items) == 0 || plan.Items[0].ID != id {
		return plan, ErrConflict
	}
	if len(plan.Blockers) == 0 {
		// Include creation times as well as revisions to catch ID reuse.
		data, err := json.Marshal([][]DeleteItem{plan.Items, plan.generated})
		if err != nil {
			return plan, err
		}
		plan.Snapshot = fmt.Sprintf("%x", sha256.Sum256(data))
	}
	return plan, nil
}

func (s Service) PreviewDelete(ctx context.Context, p auth.Principal, id string, rev int64) (DeletePreview, error) {
	if !p.IsUser() {
		return DeletePreview{}, auth.ErrForbidden
	}
	tx, err := s.Store.DB.BeginTx(ctx, nil)
	if err != nil {
		return DeletePreview{}, err
	}
	defer tx.Rollback()
	return deleteScope(ctx, tx, id, rev)
}

// DeleteGroup re-derives the complete list inside the write transaction.
// The caller only confirms a snapshot, never supplies IDs to be deleted.
func (s Service) DeleteGroup(ctx context.Context, p auth.Principal, id string, rev int64, snapshot, reason string) (int, error) {
	if !p.IsUser() {
		return 0, auth.ErrForbidden
	}
	if snapshot == "" || !reasonOK(reason) {
		return 0, ErrInvalid
	}
	tx, err := s.Store.DB.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	plan, err := deleteScope(ctx, tx, id, rev)
	if err != nil {
		return 0, err
	}
	if len(plan.Blockers) > 0 || plan.Snapshot != snapshot {
		return 0, ErrConflict
	}
	for _, edge := range plan.generated {
		if err = removeObject(ctx, tx, edge); err != nil {
			return 0, err
		}
	}
	// Reversing the depth order satisfies RESTRICT, including notes on notes.
	for i := len(plan.Items) - 1; i >= 0; i-- {
		item := plan.Items[i]
		if err = deleteWebObject(ctx, tx, p, item, reason, id); err != nil {
			return 0, err
		}
	}
	if plan.Items[0].Type == "endpoint" && len(plan.generated) > 0 {
		// Another endpoint may still use the same first proxy hop.
		// Its own generated edge was suppressed while this one existed.
		// Rebuild it before committing.
		if err = regenerateProxyEdges(ctx, tx, plan.Items[0].ParentID, p.Login); err != nil {
			return 0, err
		}
	}
	if err = tx.Commit(); err != nil {
		return 0, err
	}
	return len(plan.Items), nil
}

func removeObject(ctx context.Context, tx *sql.Tx, item DeleteItem) error {
	if _, err := tx.ExecContext(ctx, "DELETE FROM search_documents WHERE object_id=?", item.ID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM "+tables[item.Type]+" WHERE id=?", item.ID); err != nil {
		return err
	}
	result, err := tx.ExecContext(ctx, "DELETE FROM objects WHERE id=? AND rev=?", item.ID, item.Rev)
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if n != 1 {
		return ErrConflict
	}
	return nil
}

func deleteWebObject(ctx context.Context, tx *sql.Tx, p auth.Principal, item DeleteItem, reason, root string) error {
	if err := removeObject(ctx, tx, item); err != nil {
		return err
	}
	diff := map[string]any{"name": item.Name}
	if root != "" {
		diff["root_id"] = root
	}
	_, err := audit.AppendTx(ctx, tx, audit.Entry{ObjectID: item.ID, ObjectType: item.Type, Action: "delete", Diff: diff, Actor: p, Via: "web", Reason: reason, State: "已生效", BaseRev: item.Rev})
	return err
}
