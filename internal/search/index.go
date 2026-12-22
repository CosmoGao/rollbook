package search

import (
	"context"
	"database/sql"
)

// IndexDocuments 供设备写入、合并和恢复共用。空 id 表示整库，调用方先移除旧索引。
// 只索引屏幕规格，不将采购金额、保修日期混入参数搜索。
func IndexDocuments(ctx context.Context, tx *sql.Tx, id string) error {
	statement := `INSERT INTO search_documents(object_id,name,aliases,tags,description,url)
 SELECT o.id,o.name,coalesce((SELECT group_concat(value,' ') FROM json_each(o.aliases_json)),''),
 coalesce((SELECT group_concat(value,' ') FROM json_each(o.tags_json)),''),
 trim(o.id||' '||coalesce(l.description,'')||' '||coalesce(h.model,'')||' '||coalesce(h.kind,'')||' '||
 coalesce(m.data_json->>'brand','')||' '||coalesce(m.data_json->>'resolution','')||' '||
 case when m.data_json->>'resolution'='3840x2160' then '4K ' else '' end||
 coalesce(m.data_json->>'size_inches','')||' '||coalesce(m.data_json->>'refresh_hz','')||' '||
 coalesce(m.data_json->>'interfaces','')||' '||coalesce(m.data_json->>'usb_c_watts','')),
 coalesce(e.url,'') FROM objects o LEFT JOIN locations l ON l.id=o.id LEFT JOIN hosts h ON h.id=o.id
 LEFT JOIN monitors m ON m.id=h.id LEFT JOIN endpoints e ON e.id=o.id`
	if id != "" {
		_, err := tx.ExecContext(ctx, statement+" WHERE o.id=?", id)
		return err
	}
	_, err := tx.ExecContext(ctx, statement)
	return err
}
