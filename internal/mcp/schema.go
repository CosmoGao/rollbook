package mcp

import (
	"sort"
	"strings"

	"github.com/CosmoGao/rollbook/internal/buildinfo"
	"github.com/CosmoGao/rollbook/internal/catalog"
	"github.com/CosmoGao/rollbook/internal/httpapi"
)

// version comes from the same Go build metadata as the running program.
func programVersion() string {
	v, _ := buildinfo.Info()
	return v
}

var descriptions = map[string]string{
	"list_monitors":   "按具体位置、使用状态、分辨率（3840x2160 或 4K）、接口、最低 USB-C 供电瓦数筛选独立显示器，未知功率不匹配。补录用 propose_change，提交 kind=monitor 和完整 fields.monitor。",
	"list_plans":      "按 as_of 所在季度查更换计划、保修、缺口与分币种预算。category 与 q（如 32GB）只筛闲置未预留件，不代表兼容。",
	"change_plan":     "提交季度计划。新建 save 用 rev=0，编辑完整替换 plan 与 keep（沿用件 ID 到 rev）。reserve/release 给出 part_id 和 part_rev。所有操作带 host_id 和 host_rev。预留须网页人工确认。",
	"list_parts":      "按编号、型号、规格或采购编号 q 查硬件配件，返回单件 rev、保修和按采购去重的金额。用 id 查单件及装拆历史，host_id 查设备装机明细。",
	"move_parts":      "按件提交去向，change.moves 填 id、rev、state，安装用 host_id 和可选 slot，其他去向用 storage。host_revs 给出所有原和目标设备版本。换板和退役必须逐件确认。整机退役或提议需网页审批。",
	"save_part":       "硬件建档用 rev=0、change.quantity 和 change.part，修改用 id、最新 rev 和完整 change.part。可省略 change.purchase 保持采购不变。提议级或 propose=true 需网页审批。",
	"search":          "按名称、ID、别名、标签、型号、设备类别、IP 或域名查找资产；先搜索，再用 ID 获取详情。仅返回可见的清册数据。",
	"get_asset":       "已知资产 ID 时读取完整对象及 rev；修改前必须先调用。",
	"get_service":     "查看服务、宿主、入口、依赖及版本；排查服务时使用。",
	"list_by_host":    "查看设备或实例下的 IP 和服务；已知 host: ID 时使用。",
	"list_by_network": "查看网段内的 IP、主机、占用冲突、空闲范围及 next_available；已知网段 ID 时使用。",
	"get_site":        "查看站点、网段、主机和上游；已知站点 ID 时使用。",
	"topology":        "查看服务或设备/实例拓扑；id 为 service: 或 host:，view=access 查看入口到承载设备的访问链，depth 可指定依赖层数。",
	"list_unverified": "按 ID 列出未核实或超过 30 天的站点、主机、服务。将非空 next_after 传给 after 继续。核实前用 get_asset 重读对象和关联 ID。",
	"verify_evidence": "仅 write Key。按取证前读到的 rev 提交独立来源的实际事实。观测须在最近 24 小时且不早于本次更新。遇到 pending_host_review 暂缓该主机，待提议处理后再取证。版本冲突时重读并重新取证，不准只替换 rev 或退回 mark_verified。",
	"list_outdated":   "列出落后或待人工确认的版本；结果不是自动升级建议。",
	"get_changes":     "查看审计和待审批变更；用 state 筛选待确认提议。",
	"get_context":     "读取补充上下文；archived=true 才包含归档记录。",
	"put_context":     "新增或更新上下文；更新时先读取 rev，并提供 reason。不要写秘密。",
	"record_note":     "为资产记录笔记；先读取目标 rev，写清 reason，不写口令或密钥。",
	"propose_change":  "提交待网页用户审批的变更；提议级 key 使用，创建时 action=create、base_rev=0。",
	"create":          "新建资产；直接写 key 立即生效，提议级 key 产生待确认提议，只读 key 被拒绝。",
	"update":          "直接修改资产；先读取最新 rev，冲突时重读后再决定，禁止盲目覆盖。",
	"mark_verified":   "标记已人工核实；先读取最新 rev，reason 应写核实依据。",
	"check_versions":  "手动检查配置了公开上游的服务版本；仅直接写 key 或网页用户可调用。",
}

var fieldsByType = map[string][]string{
	"location": {}, "uplink": {}, "host": {}, "network": {}, "ip": {}, "service": {}, "port": {}, "endpoint": {}, "dependency": {}, "version": {}, "credential": {}, "note": {}, "context": {},
}
var requiredByType = map[string][]string{
	"location": {"kind"}, "uplink": {"location_id"}, "host": {"kind", "location_id"}, "network": {"cidr", "location_id"}, "ip": {"address", "host_id"}, "service": {"host_id"}, "port": {"service_id", "port", "protocol"}, "endpoint": {"service_id", "kind", "url"}, "dependency": {"from_id", "to_id", "kind"}, "version": {"service_id"}, "credential": {"target_id", "vault", "item_ref"}, "note": {"target_id", "kind", "body_md"},
}
var enums = map[string][]string{
	"status": {"在用", "停用", "计划中"}, "source": {"人工", "agent", "自动发现"}, "confidence": {"低", "中", "高"}, "protocol": {"tcp", "udp"}, "assign": {"静态", "DHCP保留", "动态"}, "net_role": {"光猫", "主路由", "旁路由", "交换机", "AP"}, "public_ipv4": {"无或CGNAT", "动态公网", "固定公网", "待核实"},
}
var kindEnums = map[string][]string{
	"location": {"站点", "房间", "机柜", "桌面"}, "host": {"物理机", "NAS", "虚拟机", "LXC", "容器", "网络设备", "智能电视", "游戏机", "机顶盒与播放器", "音箱与音频设备", "摄像头与门铃", "打印与扫描设备", "智能家居中枢与网关", "家电", "传感器与控制器", "其他设备", "显示器"}, "endpoint": {"内网直连", "反向代理", "Cloudflare Tunnel", "导航页卡片"}, "note": {"运维笔记", "故障", "决策", "待办"},
}
var numberFields = map[string]bool{"port": true, "vlan_id": true, "bandwidth": true, "pinned": true, "generated": true}
var arrayFields = map[string]bool{"via_json": true, "related_ids_json": true, "inbound_ports_json": true}

func fieldSchema(name, typ string) map[string]any {
	if name == "monitor" {
		return monitorSchema()
	}
	p := map[string]any{"type": "string", "description": "清册业务字段；不存储秘密"}
	if strings.HasSuffix(name, "_json") {
		p = map[string]any{"type": "object", "description": "JSON 结构，按该对象类型提供内容"}
	}
	if arrayFields[name] {
		p = map[string]any{"type": "array", "items": map[string]any{"type": "string"}}
	}
	if numberFields[name] {
		p = map[string]any{"type": "integer"}
	}
	if strings.HasSuffix(name, "_id") || name == "from_id" || name == "to_id" || name == "target_id" {
		p["description"] = "已存在对象的 ID；先搜索确认关联对象"
		p["examples"] = []string{"location:example"}
	}
	if name == "kind" {
		if values := kindEnums[typ]; len(values) > 0 {
			p["enum"] = withAliases(name, typ, values)
		} else if typ == "" {
			p["description"] = "按对象类型填写中文值或英文别名：location site/room/rack/desk；host physical/nas/virtual/vm/lxc/container/network_device/other_device/monitor；endpoint direct/reverse_proxy/cloudflare_tunnel/navigation_card；note operations/incident/decision/todo"
		}
	}
	if values := enums[name]; len(values) > 0 {
		p["enum"] = withAliases(name, typ, values)
	}
	if name == "cidr" {
		p["examples"] = []string{"192.0.2.0/24"}
	}
	if name == "address" {
		p["examples"] = []string{"192.0.2.10"}
	}
	if name == "url" {
		p["examples"] = []string{"https://example.invalid"}
	}
	return p
}
func objectSchema() map[string]any {
	branches := make([]any, 0, len(fieldsByType))
	for typ := range fieldsByType {
		fields := map[string]any{}
		for _, name := range catalog.EditableFields(typ) {
			if name == "generated" {
				continue
			}
			fields[name] = fieldSchema(name, typ)
		}
		required := requiredByType[typ]
		if required == nil {
			required = []string{}
		}
		branches = append(branches, map[string]any{"type": "object", "properties": map[string]any{
			"id":   map[string]any{"type": "string", "description": "唯一 ID，前缀必须与 type 一致", "examples": []string{typ + ":example"}},
			"type": map[string]any{"const": typ}, "name": map[string]any{"type": "string", "examples": []string{"示例资产"}},
			"aliases": map[string]any{"type": "array", "items": map[string]any{"type": "string"}}, "tags": map[string]any{"type": "array", "items": map[string]any{"type": "string"}},
			"status": fieldSchema("status", typ), "source": fieldSchema("source", typ), "confidence": fieldSchema("confidence", typ),
			"fields": map[string]any{"type": "object", "properties": fields, "required": required, "additionalProperties": false},
		}, "required": []string{"id", "type", "name", "fields"}, "additionalProperties": false})
	}
	return map[string]any{"oneOf": branches, "description": "仅提交业务字段；rev 与审计字段由服务端生成"}
}
func patchSchema() map[string]any {
	fields := map[string]any{}
	for typ := range fieldsByType {
		for _, name := range catalog.EditableFields(typ) {
			if name != "generated" {
				if name == "kind" {
					fields[name] = fieldSchema(name, "")
				} else {
					fields[name] = fieldSchema(name, typ)
				}
			}
		}
	}
	return map[string]any{"type": "object", "description": "只写要修改的字段；fields 中字段按对象类型约束", "properties": map[string]any{
		"name": map[string]any{"type": "string"}, "aliases": map[string]any{"type": "array", "items": map[string]any{"type": "string"}}, "tags": map[string]any{"type": "array", "items": map[string]any{"type": "string"}},
		"status": fieldSchema("status", ""), "source": fieldSchema("source", ""), "confidence": fieldSchema("confidence", ""),
		"fields": map[string]any{"type": "object", "properties": fields, "additionalProperties": false},
	}, "additionalProperties": false, "examples": []any{map[string]any{"name": "新名称", "fields": map[string]any{"location_id": "location:example"}}}}
}

// Schema 列出可接受的入参；响应仍为中文规范值。
func withAliases(name, typ string, values []string) []string {
	out := append([]string(nil), values...)
	key := name
	if name == "kind" {
		key = "kind:" + typ
	}
	for alias := range httpapi.EnumAliases(key) {
		out = append(out, alias)
	}
	sort.Strings(out)
	return out
}

func partChangeSchema() map[string]any {
	text := map[string]string{"type": "string"}
	specs := map[string]any{}
	categories := []string{}
	for category, keys := range catalog.PartSpecs {
		categories = append(categories, category)
		for _, k := range keys {
			specs[k] = text
		}
	}
	sort.Strings(categories)
	for _, k := range []string{"ecc", "redundant"} {
		specs[k] = map[string]any{"type": "string", "enum": []string{"yes", "no"}}
	}
	fields := map[string]any{
		"category":        map[string]any{"type": "string", "enum": categories},
		"state":           map[string]any{"type": "string", "enum": []string{"idle", "repair", "retired", "installed"}},
		"specs":           map[string]any{"type": "object", "properties": specs, "additionalProperties": false, "description": "按类别填写，数值也用字符串"},
		"warranty_months": map[string]any{"type": "integer", "minimum": 0, "maximum": 1200},
	}
	for _, k := range []string{"brand", "model", "serial", "storage", "replace_on", "replace_reason", "warranty_until"} {
		fields[k] = text
	}
	return map[string]any{"type": "object", "required": []string{"part"}, "additionalProperties": false, "properties": map[string]any{
		"part":     map[string]any{"type": "object", "properties": fields, "required": []string{"category", "state"}, "additionalProperties": false},
		"quantity": map[string]any{"type": "integer", "minimum": 1, "maximum": 99, "description": "仅创建时必填"},
		"purchase": map[string]any{"type": "object", "description": "整套共享，日期 YYYY-MM-DD，实付总额用十进制字符串并提供三位大写币种", "properties": map[string]any{"date": text, "amount": text, "currency": text}, "additionalProperties": false},
	}}
}

func moveSchema() map[string]any {
	text := map[string]string{"type": "string"}
	rev := map[string]any{"type": "integer", "minimum": 1}
	move := map[string]any{"type": "object", "additionalProperties": false, "required": []string{"id", "rev", "state"}, "properties": map[string]any{
		"id": text, "rev": rev, "state": map[string]any{"type": "string", "enum": []string{"installed", "idle", "repair", "retired"}},
		"slot": text, "storage": text, "host_id": text,
	}}
	return map[string]any{"type": "object", "additionalProperties": false, "required": []string{"moves"}, "properties": map[string]any{
		"moves":       map[string]any{"type": "array", "items": move},
		"host_revs":   map[string]any{"type": "object", "additionalProperties": rev},
		"retire_host": text,
	}}
}

func monitorSchema() map[string]any {
	text := map[string]string{"type": "string"}
	positive := map[string]any{"type": "number", "exclusiveMinimum": 0}
	return map[string]any{"type": "object", "additionalProperties": false, "required": []string{"state"},
		"description": "仅 host 类别显示器使用。型号和位置仍填 model 和 location_id。修改时完整替换 monitor，未知规格省略。日期用 YYYY-MM-DD，金额用十进制文本。",
		"properties": map[string]any{
			"state": map[string]any{"type": "string", "enum": catalog.MonitorStates},
			"brand": text, "size_inches": positive, "refresh_hz": positive,
			"resolution":      map[string]any{"type": "string", "examples": []string{"3840x2160"}},
			"interfaces":      map[string]any{"type": "array", "uniqueItems": true, "items": map[string]any{"type": "string", "enum": catalog.MonitorInterfaces}},
			"usb_c_watts":     map[string]any{"type": "integer", "minimum": 0},
			"purchase":        map[string]any{"type": "object", "properties": map[string]any{"date": text, "amount": text, "currency": text}, "additionalProperties": false},
			"warranty_months": map[string]any{"type": "integer", "minimum": 0, "maximum": 1200},
			"warranty_until":  text, "replace_on": text, "replace_reason": text,
		}}
}

func planSchema() map[string]any {
	text := map[string]string{"type": "string"}
	rev := map[string]any{"type": "integer", "minimum": 1}
	return map[string]any{"type": "object", "additionalProperties": false, "required": []string{"action", "rev", "host_id", "host_rev"}, "properties": map[string]any{
		"action": map[string]any{"type": "string", "enum": []string{"save", "reserve", "release", "cancel"}}, "id": text, "rev": map[string]any{"type": "integer", "minimum": 0}, "host_id": text, "host_rev": rev,
		"part_id": text, "part_rev": rev, "keep": map[string]any{"type": "object", "additionalProperties": rev},
		"plan": map[string]any{"type": "object", "additionalProperties": false, "required": []string{"category", "planned_on", "target_qty"}, "properties": map[string]any{
			"category":   map[string]any{"type": "string", "enum": []string{"device", "monitor", "memory", "ssd", "hdd", "motherboard", "cpu", "psu", "other"}},
			"planned_on": map[string]string{"type": "string", "format": "date"}, "target_qty": map[string]any{"type": "integer", "minimum": 0, "maximum": 9999, "description": "0 表示淘汰，整机或显示器最多 1"},
			"unit_price": map[string]string{"type": "string", "description": "预计新购单价，最多两位小数，未知省略"}, "currency": text,
		}},
	}}
}

func evidenceSchema() map[string]any {
	facts := map[string]any{}
	for _, key := range []string{"name", "status", "kind", "city", "region", "timezone", "location_id", "parent_host_id", "model", "host_id", "deploy_method"} {
		facts[key] = map[string]string{"type": "string"}
	}
	return map[string]any{
		"type": "object", "additionalProperties": false,
		"required": []string{"asset_id", "asset_type", "source_ref", "observed_at", "facts"},
		"properties": map[string]any{
			"asset_id":    map[string]string{"type": "string", "description": "独立来源记录的清册 ID"},
			"asset_type":  map[string]any{"type": "string", "enum": []string{"location", "host", "service"}},
			"source_ref":  map[string]string{"type": "string", "pattern": catalog.EvidenceRefPattern, "description": "inventory 或 snapshot:清单编号:记录编号，两项均为 1 至 18 位正整数"},
			"observed_at": map[string]string{"type": "string", "format": "date-time"},
			"facts": map[string]any{
				"type": "object", "additionalProperties": false, "required": []string{"name", "status"}, "properties": facts,
				"description": "精确比对规范值。站点需 kind 和已登记的 city/region/timezone（至少一项）。主机需 kind、location_id 和已登记的 parent_host_id/model。服务需 host_id 和已登记的 kind/deploy_method。",
			},
		},
	}
}
