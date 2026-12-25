package catalog

import (
	"context"
	"database/sql"
	"regexp"
	"strings"
	"time"
)

// Evidence 只传递独立来源观测到的事实，不接受客户端判断或原始响应。
type Evidence struct {
	AssetID    string            `json:"asset_id"`
	AssetType  string            `json:"asset_type"`
	SourceRef  string            `json:"source_ref"`
	ObservedAt time.Time         `json:"observed_at"`
	Facts      map[string]string `json:"facts"`
}

// 引用仅允许来源类型、清单编号和记录编号，避免 URL、自由文本或凭据入库。
const EvidenceRefPattern = `^(inventory|snapshot):[1-9][0-9]{0,17}:[1-9][0-9]{0,17}$`

var evidenceRef = regexp.MustCompile(EvidenceRefPattern)

type EvidenceError string

func (e EvidenceError) Error() string { return string(e) }

const ErrPendingHostReview EvidenceError = "pending_host_review"

// 流转和计划审批严格核对主机版本。只保护仍被待审提议引用的当前版本。
func checkHostReview(ctx context.Context, tx *sql.Tx, host Object) error {
	var pending bool
	err := tx.QueryRowContext(ctx, `SELECT EXISTS(
 SELECT 1 FROM (`+pendingMoveHosts+`) WHERE host_id=?1 AND host_rev=?2
 UNION ALL
 SELECT 1 FROM changes WHERE action='change_plan' AND state='待确认'
 AND diff_json->>'host_id'=?1 AND diff_json->>'host_rev'=?2
 )`, host.ID, host.Rev).Scan(&pending)
	if err != nil {
		return err
	}
	if pending {
		return ErrPendingHostReview
	}
	return nil
}

// VerificationDue 用于重读时排除已由其他操作者核实的对象。
func (o Object) VerificationDue(now time.Time) bool {
	return o.VerifiedAt == nil || o.VerifiedAt.Before(verificationCutoff(now))
}

// Compare 供客户端预检和服务端事务内复核共用，输出只含实际比对过的字段名。
func (e Evidence) Compare(o Object, now time.Time) ([]string, error) {
	if !o.VerificationDue(now) {
		return nil, EvidenceError("already_verified")
	}
	if e.AssetID != o.ID || e.AssetType != o.Type {
		return nil, EvidenceError("identity_mismatch")
	}
	if !evidenceRef.MatchString(e.SourceRef) {
		return nil, EvidenceError("invalid_source")
	}
	if e.ObservedAt.IsZero() || e.ObservedAt.After(now) || e.ObservedAt.Before(now.Add(-24*time.Hour)) || e.ObservedAt.Before(o.UpdatedAt) {
		return nil, EvidenceError("stale_evidence")
	}
	var required, optional []string
	switch o.Type {
	case "location":
		if o.Fields["kind"] != "站点" {
			return nil, EvidenceError("unsupported_asset")
		}
		required = []string{"kind"}
		optional = []string{"city", "region", "timezone"}
	case "host":
		required = []string{"kind", "location_id"}
		optional = []string{"parent_host_id", "model"}
	case "service":
		required = []string{"host_id"}
		optional = []string{"kind", "deploy_method"}
	default:
		return nil, EvidenceError("unsupported_asset")
	}

	expected := map[string]string{"name": o.Name, "status": o.Status}
	fields := []string{"name", "status"}
	for _, k := range required {
		expected[k], _ = o.Fields[k].(string)
		fields = append(fields, k)
	}
	beforeOptional := len(fields)
	for _, k := range optional {
		if v, _ := o.Fields[k].(string); v != "" {
			expected[k] = v
			fields = append(fields, k)
		}
	}
	// 站点还须至少一项地理或时区事实，只有名称和类别无法核实。
	if o.Type == "location" && len(fields) == beforeOptional {
		return nil, EvidenceError("missing_facts")
	}
	for _, k := range fields {
		if strings.TrimSpace(e.Facts[k]) == "" || strings.TrimSpace(expected[k]) == "" {
			return nil, EvidenceError("missing_facts")
		}
		if e.Facts[k] != expected[k] {
			return nil, EvidenceError("fact_mismatch")
		}
	}
	if len(e.Facts) != len(fields) {
		return nil, EvidenceError("unexpected_facts")
	}
	return fields, nil
}
