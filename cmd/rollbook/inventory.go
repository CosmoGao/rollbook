package main

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"time"

	"github.com/CosmoGao/rollbook/internal/catalog"
)

// 外部清单独立维护登记 ID、观测时间和事实。只取白名单字段，不转发原始记录。
type inventoryRow struct {
	InventoryID int64     `json:"inventory_id"`
	RecordID    int64     `json:"record_id"`
	AssetID     string    `json:"asset_id"`
	Type        string    `json:"type"`
	CollectedAt time.Time `json:"collected_at"`
	Name        string    `json:"name"`
	Status      string    `json:"status"`
	Kind        string    `json:"kind"`
	City        string    `json:"city"`
	Region      string    `json:"region"`
	Timezone    string    `json:"timezone"`
	LocationID  string    `json:"location_id"`
	ParentHost  string    `json:"parent_host_id"`
	Model       string    `json:"model"`
	HostID      string    `json:"host_id"`
	Deployment  string    `json:"deploy_method"`
}

func (row inventoryRow) evidence(source string) catalog.Evidence {
	facts := map[string]string{"name": row.Name, "status": row.Status}
	for field, value := range map[string]string{
		"kind": row.Kind, "city": row.City, "region": row.Region, "timezone": row.Timezone,
		"location_id": row.LocationID, "parent_host_id": row.ParentHost, "model": row.Model,
		"host_id": row.HostID, "deploy_method": row.Deployment,
	} {
		if value != "" {
			facts[field] = value
		}
	}
	return catalog.Evidence{
		AssetID: row.AssetID, AssetType: row.Type, ObservedAt: row.CollectedAt,
		SourceRef: fmt.Sprintf("%s:%d:%d", source, row.InventoryID, row.RecordID), Facts: facts,
	}
}

type inventorySource struct {
	endpoint   *url.URL
	client     *http.Client
	file       string
	snapshot   map[string]*inventoryRow
	onlineSeen map[string]bool
}

func inventoryOptions(args []string) (inventorySource, error) {
	var s inventorySource
	flags := flag.NewFlagSet("verify-evidence", flag.ContinueOnError)
	flags.SetOutput(io.Discard)
	address := flags.String("inventory", "", "")
	flags.StringVar(&s.file, "snapshot", "", "")
	if flags.Parse(args) != nil || flags.NArg() != 0 || (*address == "" && s.file == "") {
		return s, errors.New("用法: rollbook verify-evidence [--inventory HTTPS地址] [--snapshot JSONL文件]，至少指定一个授权来源")
	}
	if *address != "" {
		u, err := url.Parse(*address)
		if err != nil || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" ||
			(u.Scheme != "https" && !(u.Scheme == "http" && net.ParseIP(u.Hostname()).IsLoopback())) {
			return s, errors.New("清单地址须为 HTTPS 或回环 HTTP，禁止内嵌账号、查询参数及片段")
		}
		s.endpoint = u
		s.onlineSeen = make(map[string]bool)
		s.client = &http.Client{Timeout: 5 * time.Second, CheckRedirect: noVerificationRedirect}
	}
	return s, nil
}

func noVerificationRedirect(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }

// 每轮重新读取替代来源。重复 ID 视为歧义，不选取碰巧一致的一行。
func (s *inventorySource) reload() error {
	if s.file == "" {
		return nil
	}
	s.snapshot = nil
	file, err := os.Open(s.file)
	if err != nil {
		return errors.New("无法读取清单快照")
	}
	defer file.Close()
	rows := map[string]*inventoryRow{}
	reader := bufio.NewReaderSize(file, 1<<20)
	for {
		line, more, err := reader.ReadLine()
		if err == io.EOF {
			break
		}
		if err != nil {
			return errors.New("清单快照读取失败")
		}
		if more {
			// 丢弃过长记录的其余分片，下一行仍然独立取证。
			for more {
				_, more, err = reader.ReadLine()
				if err != nil && err != io.EOF {
					return errors.New("清单快照读取失败")
				}
			}
			continue
		}
		// 先独立识别 ID。时间等字段解码失败也要计入查重，不依赖字段顺序。
		var identity struct {
			AssetID string `json:"asset_id"`
		}
		if json.Unmarshal(line, &identity) != nil || identity.AssetID == "" {
			continue
		}
		var row inventoryRow
		if _, duplicate := rows[identity.AssetID]; duplicate || json.Unmarshal(line, &row) != nil {
			rows[identity.AssetID] = nil
		} else {
			rows[identity.AssetID] = &row
		}
	}
	s.snapshot = rows
	return nil
}

func (s inventorySource) observe(id string) (catalog.Evidence, string) {
	reason := "missing_evidence"
	if s.endpoint != nil {
		row, status := s.fetch(id)
		switch status {
		case "":
			s.onlineSeen[id] = true
			return row.evidence("inventory"), ""
		case "unreachable", "missing_evidence", "source_error":
			// 一旦在线来源已有观测，复查时不能改用快照掩盖冲突。
			if s.onlineSeen[id] {
				return catalog.Evidence{}, status
			}
			reason = status
		default:
			return catalog.Evidence{}, status
		}
	}
	if s.file != "" && s.snapshot == nil {
		return catalog.Evidence{}, "snapshot_error"
	}
	if row, ok := s.snapshot[id]; ok {
		if row == nil {
			return catalog.Evidence{}, "invalid_snapshot"
		}
		return row.evidence("snapshot"), ""
	}
	return catalog.Evidence{}, reason
}

// 收到响应头后仍可能断流。只按传输错误判断断连，完整正文的解码错误另行处理。
func inventoryTransportFailure(err error) string {
	var op *net.OpError
	if errors.As(err, &op) || errors.Is(err, context.DeadlineExceeded) ||
		errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
		return "unreachable"
	}
	return "source_error"
}

func (s inventorySource) fetch(id string) (inventoryRow, string) {
	var row inventoryRow
	target := *s.endpoint
	target.RawQuery = url.Values{"asset_id": {id}}.Encode()
	req, err := http.NewRequest(http.MethodGet, target.String(), nil)
	if err != nil {
		return row, "invalid_source"
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Cache-Control", "no-cache")
	if token := os.Getenv("ROLLBOOK_INVENTORY_TOKEN"); token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	res, err := s.client.Do(req)
	if err != nil {
		return row, inventoryTransportFailure(err)
	}
	defer res.Body.Close()
	switch res.StatusCode {
	case 401, 403:
		return row, "source_denied"
	case 404:
		return row, "missing_evidence"
	case 200:
		data, err := io.ReadAll(io.LimitReader(res.Body, (1<<20)+1))
		if err != nil {
			return row, inventoryTransportFailure(err)
		}
		if len(data) > 1<<20 || json.Unmarshal(data, &row) != nil {
			return row, "invalid_evidence"
		}
		return row, ""
	default:
		return row, "source_error"
	}
}
