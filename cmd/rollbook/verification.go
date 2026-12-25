package main

import (
	"encoding/json"
	"errors"
	"net/url"
	"strings"
	"time"

	"github.com/CosmoGao/rollbook/internal/catalog"
)

const verificationAttempts = 3

type verificationItem struct {
	ID       string `json:"id"`
	Rev      int64  `json:"rev"`
	Outcome  string `json:"outcome"`
	Attempts int    `json:"attempts"`
}

type verificationReport struct {
	Items          []verificationItem `json:"items"`
	Verified       int                `json:"verified"`
	ConnectionHelp []string           `json:"connection_help"`
}

func (r cliRunner) verificationCommand(cmd string, args []string, base, key, format string) error {
	client := *r.client
	client.CheckRedirect = noVerificationRedirect
	r.client = &client
	var source inventorySource
	var err error
	apply := cmd == "verify-evidence"
	if apply {
		source, err = inventoryOptions(args)
		if err != nil {
			return err
		}
	} else if len(args) != 0 {
		return errors.New("用法: rollbook unverified")
	}

	items, err := r.verificationTargets(base, key, apply)
	if err != nil {
		return err
	}
	var result any = items
	if apply {
		result, err = r.verifyTargets(base, key, items, source)
		if err != nil {
			return err
		}
	}
	data, err := json.Marshal(result)
	if err != nil {
		return err
	}
	return formatCLI(r.out, data, format)
}

// 写入前完整收集 ID 并检查服务端能力。旧版忽略 after 返回数组时直接终止。
func (r cliRunner) verificationTargets(base, key string, apply bool) ([]catalog.VerificationTarget, error) {
	items := []catalog.VerificationTarget{}
	after := ""
	for {
		var data []byte
		var err error
		for attempt := 0; attempt < verificationAttempts; attempt++ {
			if attempt > 0 {
				time.Sleep(time.Duration(attempt) * 100 * time.Millisecond)
			}
			data, err = r.request("GET", base+"/api/assets/unverified?after="+url.QueryEscape(after), key, nil, "")
			if err == nil {
				break
			}
			if verificationFailure(err) == "permission_denied" {
				return nil, errors.New("清册认证失败或权限不足，已停止")
			}
		}
		if err != nil {
			return nil, errors.New("无法读取待核实列表，已停止")
		}
		var page catalog.UnverifiedPage
		if json.Unmarshal(data, &page) != nil || page.Protocol != catalog.EvidenceProtocol || page.Items == nil {
			return nil, errors.New("服务端缺少证据核实能力或列表无效，已停止")
		}
		if apply && !page.CanVerify {
			return nil, errors.New("权限不足，证据核实仅限 write Key")
		}
		for _, item := range page.Items {
			if item.ID <= after || item.Rev < 1 || !strings.HasPrefix(item.ID, item.Type+":") {
				return nil, errors.New("待核实列表顺序或对象无效，已停止")
			}
			after = item.ID
		}
		items = append(items, page.Items...)
		if page.NextAfter == "" {
			return items, nil
		}
		if len(page.Items) == 0 || page.NextAfter != after {
			return nil, errors.New("待核实游标无效，已停止")
		}
	}
}

func (r cliRunner) verifyTargets(base, key string, targets []catalog.VerificationTarget, source inventorySource) (verificationReport, error) {
	report := verificationReport{Items: make([]verificationItem, len(targets)), ConnectionHelp: []string{}}
	pending := make([]int, len(targets))
	for i, t := range targets {
		report.Items[i] = verificationItem{ID: t.ID, Rev: t.Rev}
		pending[i] = i
	}
	for attempt := 1; attempt <= verificationAttempts && len(pending) > 0; attempt++ {
		if attempt > 1 {
			time.Sleep(time.Duration(attempt-1) * 100 * time.Millisecond)
		}
		if err := source.reload(); err != nil && source.endpoint == nil && attempt == 1 {
			return report, err
		}
		retry := []int{}
		for _, i := range pending {
			item := &report.Items[i]
			item.Attempts = attempt
			outcome := r.verifyTarget(base, key, item, source)
			// 中途能读到来源或收到拒绝，便不能把该项归为持续断连。
			if outcome != "unreachable" || item.Outcome == "" {
				item.Outcome = outcome
			}
			switch outcome {
			case "verified":
				report.Verified++
			case "already_verified", "permission_denied", "source_denied", "not_found", string(catalog.ErrPendingHostReview):
			default:
				if attempt < verificationAttempts {
					retry = append(retry, i)
				} else if item.Outcome == "unreachable" {
					report.ConnectionHelp = append(report.ConnectionHelp, item.ID)
				}
			}
		}
		pending = retry
	}
	return report, nil
}

// 每次尝试均先获取当前对象及其关联 ID，再取证、比对。冲突后绝不沿用上次证据。
func (r cliRunner) verifyTarget(base, key string, item *verificationItem, source inventorySource) string {
	path := base + "/api/assets/" + url.PathEscape(item.ID)
	data, err := r.request("GET", path, key, nil, "")
	if err != nil {
		return verificationFailure(err)
	}
	var current catalog.Object
	if json.Unmarshal(data, &current) != nil || current.ID != item.ID || current.Rev < 1 || current.UpdatedAt.IsZero() {
		return "invalid_asset"
	}
	item.Rev = current.Rev
	if !current.VerificationDue(time.Now()) {
		return "already_verified"
	}
	evidence, reason := source.observe(item.ID)
	if reason != "" {
		return reason
	}
	if _, err := evidence.Compare(current, time.Now()); err != nil {
		return err.Error()
	}
	body, err := json.Marshal(map[string]any{"rev": current.Rev, "evidence": evidence})
	if err != nil {
		return "invalid_evidence"
	}
	data, err = r.request("POST", path+"/verify-evidence", key, body, "")
	if err != nil {
		return verificationFailure(err)
	}
	var updated catalog.Object
	if json.Unmarshal(data, &updated) != nil || updated.ID != item.ID || updated.Rev != current.Rev+1 || updated.VerifiedAt == nil {
		return "invalid_response"
	}
	item.Rev = updated.Rev
	return "verified"
}

func verificationFailure(err error) string {
	var res *cliResponseError
	if errors.As(err, &res) {
		switch res.status {
		case 401, 403:
			return "permission_denied"
		case 404:
			return "not_found"
		case 409:
			if res.code == string(catalog.ErrPendingHostReview) {
				return res.code
			}
			return "revision_conflict"
		case 422:
			return "evidence_rejected"
		}
	}
	return "catalog_error"
}
