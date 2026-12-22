package catalog

import (
	"context"
	"database/sql"
	"encoding/json"
)

// 按计划版本取每件最后一次预留或释放，再从确认时的实物版本向后看。
// 同为闲置的移库和同机换槽保留抵扣。送修、退役、拆离或移装会结束这次
// 预留，即使后来返库，也只有新的人工确认才能重新占用。
const reservationHistory = `WITH decisions AS (
 SELECT object_id AS plan_id, diff_json->>'part_id' AS part_id,
  diff_json->>'part_rev' AS part_rev, diff_json->>'action' AS op,
  diff_json->>'host_id' AS host_id, base_rev, base_object_json,
  (actor_type='user' OR (reviewed_by<>'' AND reviewed_at<>'')) AS confirmed,
  row_number() OVER (PARTITION BY object_id,diff_json->>'part_id' ORDER BY base_rev DESC) AS seq
 FROM changes WHERE action='change_plan' AND state='已生效' AND diff_json->>'action' IN ('reserve','release')
), expected AS (
 SELECT d.*, p.rev AS plan_rev, p.host_id AS target
 FROM decisions d JOIN hardware_plans p ON p.id=d.plan_id
 WHERE d.seq=1 AND d.op='reserve' AND p.cancelled=0 AND NOT EXISTS (
  SELECT 1 FROM part_moves m WHERE m.part_id=d.part_id AND m.part_rev>d.part_rev
   AND (m.state IN ('repair','retired') OR (m.state='idle' AND m.from_state<>'idle')
        OR (m.state='installed' AND m.host_id<>p.host_id)))
), actual AS (
 SELECT * FROM part_reservations WHERE state IN ('active','fulfilled')
)
SELECT coalesce(e.part_id,''),coalesce(e.part_rev,0),e.base_object_json,
 coalesce(r.id,''),coalesce(r.state,''),a.data_json,
 coalesce(e.confirmed AND e.host_id=e.target AND e.base_rev<e.plan_rev AND e.part_rev BETWEEN 1 AND a.rev-1
  AND (r.state='active' OR m.part_rev>e.part_rev),0)
FROM expected e FULL OUTER JOIN actual r ON r.plan_id=e.plan_id AND r.part_id=e.part_id
LEFT JOIN parts a ON a.id=e.part_id LEFT JOIN part_moves m ON m.id=r.move_id`

func validateReservations(ctx context.Context, tx *sql.Tx) error {
	rows, err := tx.QueryContext(ctx, reservationHistory)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id, reservation, state string
		var data, snapshot []byte
		var rev int64
		var valid bool
		if err = rows.Scan(&id, &rev, &snapshot, &reservation, &state, &data, &valid); err != nil {
			return err
		}
		// 双向比对，缺行与多出的占用都必须拒绝。
		if !valid || reservation == "" || !partPattern.MatchString(id) {
			return ErrInvalid
		}
		var base struct {
			ReservationID string   `json:"reservation_id"`
			Part          PartData `json:"part"`
		}
		if snapshot != nil {
			if json.Unmarshal(snapshot, &base) != nil || base.ReservationID != reservation || base.Part.State != "idle" {
				return ErrInvalid
			}
		} else if state == "active" {
			// 无快照的早期记录从确认前最近一次编辑还原。套装首次建档只在首件上记录一次。
			var raw string
			err = tx.QueryRowContext(ctx, `SELECT diff_json FROM changes
 WHERE action='save_part' AND state='已生效' AND base_rev<? AND
 (object_id=? OR (object_id=? AND base_rev=0)) ORDER BY base_rev DESC LIMIT 1`,
				rev, id, id[:len(id)-2]+"01").Scan(&raw)
			var saved PartChange
			if err != nil || json.Unmarshal([]byte(raw), &saved) != nil {
				return ErrInvalid
			}
			base.Part = saved.Part
		}
		if state == "active" {
			var current PartData
			if json.Unmarshal(data, &current) != nil || !base.Part.sameHardware(current) {
				return ErrInvalid
			}
		}
	}
	return rows.Err()
}
