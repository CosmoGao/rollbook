package catalog

import (
	"context"
	"database/sql"
	"fmt"
	"net/netip"
)

type siteNetworks struct {
	id       string
	prefixes map[string]netip.Prefix
}

// 位置和网段都归属最近的上级站点。导入数据可能有环，用 UNION 去重。
func networksAt(ctx context.Context, tx *sql.Tx, locationID string) (siteNetworks, error) {
	var site siteNetworks
	err := tx.QueryRowContext(ctx, `WITH RECURSIVE parents(id,parent_id,kind) AS (
 SELECT id,parent_id,kind FROM locations WHERE id=?
 UNION SELECT l.id,l.parent_id,l.kind FROM locations l JOIN parents p ON p.parent_id=l.id WHERE p.kind<>'站点'
 ) SELECT id FROM parents WHERE kind='站点'`, locationID).Scan(&site.id)
	if err != nil {
		return site, err
	}
	rows, err := tx.QueryContext(ctx, `WITH RECURSIVE places(id) AS (
 SELECT ? UNION SELECT l.id FROM locations l JOIN places p ON l.parent_id=p.id WHERE l.kind<>'站点'
 ) SELECT n.id,n.cidr FROM networks n JOIN places p ON n.location_id=p.id`, site.id)
	if err != nil {
		return site, err
	}
	defer rows.Close()
	site.prefixes = make(map[string]netip.Prefix)
	for rows.Next() {
		var id, cidr string
		if err = rows.Scan(&id, &cidr); err != nil {
			return site, err
		}
		prefix, err := netip.ParsePrefix(cidr)
		if err != nil {
			return site, err
		}
		site.prefixes[id] = prefix
	}
	return site, rows.Err()
}

// 没有匹配或最长前缀并列时返回空 ID。
func (s siteNetworks) match(addr netip.Addr) string {
	best, match := -1, ""
	for id, prefix := range s.prefixes {
		if !prefix.Contains(addr) {
			continue
		}
		if prefix.Bits() > best {
			best, match = prefix.Bits(), id
		} else if prefix.Bits() == best {
			match = ""
		}
	}
	return match
}

type hostIP struct {
	id, address, networkID string
}

func (s siteNetworks) networkFor(ip hostIP) (string, error) {
	addr, err := netip.ParseAddr(ip.address)
	if err != nil {
		return "", err
	}
	network := s.match(addr)
	if network == "" {
		return "", invalidField("fields.location_id", fmt.Sprintf("IP %s (%s) 不属于新站点 %s 的唯一最长前缀网段", ip.address, ip.id, s.id), "新站点下唯一匹配的网段")
	}
	return network, nil
}

// 直接移位时按目标位置推导网段。无 IP 的设备不要求位置有上级站点。
func validateHostIPs(ctx context.Context, tx *sql.Tx, hostID, locationID string) error {
	rows, err := tx.QueryContext(ctx, "SELECT id,address,network_id FROM ips WHERE host_id=?", hostID)
	if err != nil {
		return err
	}
	defer rows.Close()
	var ips []hostIP
	for rows.Next() {
		var ip hostIP
		if err = rows.Scan(&ip.id, &ip.address, &ip.networkID); err != nil {
			return err
		}
		ips = append(ips, ip)
	}
	if err = rows.Err(); err != nil || len(ips) == 0 {
		return err
	}
	site, err := networksAt(ctx, tx, locationID)
	if err == sql.ErrNoRows {
		return invalidField("fields.location_id", "有 IP 的设备必须选择站点内的位置", "")
	}
	if err != nil {
		return err
	}
	for _, ip := range ips {
		network, err := site.networkFor(ip)
		if err != nil {
			return err
		}
		if network != ip.networkID {
			if _, err = tx.ExecContext(ctx, "UPDATE ips SET network_id=? WHERE id=?", network, ip.id); err != nil {
				return err
			}
		}
	}
	return nil
}

// 导入只核对最终引用，不代改未获批准的 IP。网段或位置树单独变动也会影响显示器。
func validateMonitorIPs(ctx context.Context, tx *sql.Tx, released map[string]string) error {
	rows, err := tx.QueryContext(ctx, `SELECT h.location_id,i.id,i.address,i.network_id
 FROM monitors m JOIN hosts h ON h.id=m.id JOIN ips i ON i.host_id=h.id`)
	if err != nil {
		return err
	}
	defer rows.Close()
	byLocation := make(map[string][]hostIP)
	for rows.Next() {
		var location string
		var ip hostIP
		if err = rows.Scan(&location, &ip.id, &ip.address, &ip.networkID); err != nil {
			return err
		}
		if ip.address == "released:"+ip.id {
			ip.address = released[ip.id]
		}
		byLocation[location] = append(byLocation[location], ip)
	}
	if err = rows.Err(); err != nil {
		return err
	}
	for location, ips := range byLocation {
		site, err := networksAt(ctx, tx, location)
		if err == sql.ErrNoRows {
			return invalidField("fields.location_id", "有 IP 的设备必须选择站点内的位置", "")
		}
		if err != nil {
			return err
		}
		for _, ip := range ips {
			network, err := site.networkFor(ip)
			if err != nil {
				return err
			}
			if network != ip.networkID {
				return invalidField("fields.network_id", fmt.Sprintf("IP %s (%s) 的网段与显示器所在站点的唯一最长前缀网段不符", ip.address, ip.id), network)
			}
		}
	}
	return nil
}
