package httpapi

import (
	"encoding/json"
	"net/http"
	"sort"
	"strings"
	"unicode"

	"github.com/CosmoGao/rollbook/internal/auth"
	"github.com/CosmoGao/rollbook/internal/catalog"
)

// 英文别名仅在协议入口转换，清册内仍使用中文规范值。
var enumAliases = map[string]map[string]string{
	"status":        {"active": "在用", "inactive": "停用", "planned": "计划中"},
	"source":        {"manual": "人工", "auto_discovery": "自动发现"},
	"confidence":    {"low": "低", "medium": "中", "high": "高"},
	"kind:location": {"site": "站点", "room": "房间", "rack": "机柜", "desk": "桌面"},
	"kind:host":     {"physical": "物理机", "nas": "NAS", "virtual": "虚拟机", "vm": "虚拟机", "lxc": "LXC", "container": "容器", "network_device": "网络设备", "smart_tv": "智能电视", "game_console": "游戏机", "media_player": "机顶盒与播放器", "audio_device": "音箱与音频设备", "camera_doorbell": "摄像头与门铃", "printer_scanner": "打印与扫描设备", "smart_home_hub": "智能家居中枢与网关", "appliance": "家电", "sensor_controller": "传感器与控制器", "other_device": "其他设备", "monitor": "显示器"},
	"kind:endpoint": {"direct": "内网直连", "reverse_proxy": "反向代理", "cloudflare_tunnel": "Cloudflare Tunnel", "navigation_card": "导航页卡片"},
	"kind:note":     {"operations": "运维笔记", "incident": "故障", "decision": "决策", "todo": "待办"},
	"assign":        {"static": "静态", "dhcp_reservation": "DHCP保留", "dynamic": "动态"},
	"net_role":      {"modem": "光猫", "main_router": "主路由", "secondary_router": "旁路由", "switch": "交换机", "ap": "AP"},
	"public_ipv4":   {"none_or_cgnat": "无或CGNAT", "dynamic_public": "动态公网", "static_public": "固定公网", "unverified": "待核实"},
}

func canonical(field, typ string, value any) any {
	s, ok := value.(string)
	if !ok {
		return value
	}
	key := field
	if field == "kind" {
		key = "kind:" + typ
	}
	if v, ok := enumAliases[key][strings.ToLower(s)]; ok {
		return v
	}
	return value
}
func canonicalObject(o map[string]any) {
	typ, _ := o["type"].(string)
	for _, key := range []string{"status", "source", "confidence"} {
		if value, ok := o[key]; ok {
			o[key] = canonical(key, typ, value)
		}
	}
	if fields, ok := o["fields"].(map[string]any); ok {
		canonicalFields(fields, typ)
	}
}
func canonicalFields(fields map[string]any, typ string) {
	for _, key := range []string{"kind", "assign", "net_role", "public_ipv4"} {
		if v, ok := fields[key]; ok {
			fields[key] = canonical(key, typ, v)
		}
	}
}
func canonicalPatch(p map[string]any, typ string) {
	for _, key := range []string{"status", "source", "confidence"} {
		if v, ok := p[key]; ok {
			p[key] = canonical(key, typ, v)
		}
	}
	if fields, ok := p["fields"].(map[string]any); ok {
		canonicalFields(fields, typ)
	}
}

type localizedWriter struct {
	http.ResponseWriter
	language string
}

func requestLanguage(r *http.Request) string {
	value := r.Header.Get("X-Rollbook-Language")
	if value == "" {
		value = r.Header.Get("Accept-Language")
	}
	if strings.HasPrefix(strings.ToLower(value), "en") {
		return "en"
	}
	return "zh-CN"
}

var errorMessages = map[string][2]string{
	"email_invalid": {"邮箱格式无效", "Invalid email address"}, "email_taken": {"邮箱已被使用", "Email already in use"}, "binding_conflict": {"飞书绑定冲突", "Feishu binding conflict"}, "binding_disabled": {"此飞书绑定已禁用", "This Feishu binding is disabled"}, "email_unmatched": {"邮箱未匹配，请先用本地账号登录并绑定飞书", "No matching email. Sign in locally and bind Feishu"},
	"validation": {"校验失败", "Validation failed"}, "unauthorized": {"请先登录", "Authentication required"},
	"forbidden": {"权限不足", "Permission denied"}, "conflict": {"数据冲突，请刷新后重试", "Conflict; refresh and retry"},
	"invalid": {"输入无效", "Invalid input"}, "not_found": {"未找到", "Not found"},
	"public_origin_mismatch": {"公开地址与请求来源不符；请检查可信代理转发的 Host、Proto 和 Port", "Public origin differs from the request origin; check trusted proxy Host, Proto, and Port headers"},
	"internal":               {"服务器内部错误", "Internal error"}, "method_not_allowed": {"不支持此请求方法", "Method not allowed"},
	string(catalog.ErrPendingHostReview): {
		"待审配件流转或硬件计划依赖当前主机版本，审批结束后再读取主机并重新取证",
		"A pending part move or hardware plan depends on this host revision. Read the host and collect fresh evidence after review.",
	},
}
var reasonMessages = map[string]string{
	"槽位已被占用，请核对设备和槽位":         "Slot occupied. Check the device and slot",
	"请检查显示器字段和使用状态":           "Check monitor fields and usage state",
	"尺寸必须大于零":                 "Size must be positive",
	"刷新率必须大于零":                "Refresh rate must be positive",
	"请按宽x高填写像素":               "Enter resolution as width x height in pixels",
	"请选择有效且不重复的接口":            "Choose valid, distinct interfaces",
	"供电功率须为非负整数，正值需选择 USB-C":  "Enter whole watts, zero or higher. Select USB-C for positive power",
	"显示器不能建立宿主关系":             "A monitor cannot have or be a host",
	"有 IP 的设备必须选择站点内的位置":      "Choose a location within a site for a device with an IP address",
	"仅显示器可填写屏幕参数":             "Only monitors can have display specifications",
	"仅可将其他设备补录为显示器":           "Only Other devices can be converted to monitors",
	"请先处理该设备待确认的配件流转提议":       "Resolve the pending part move for this device first",
	"显示器类别与档案不一致":             "Monitor kind and details do not match",
	"换板或退役前须逐件确认去向和槽位":        "Review all parts and slots before replacing a board or retiring a device",
	"请提供所有原设备和目标设备的当前版本":      "Provide current revisions for all source and target devices",
	"请使用实体设备":                 "Choose a physical device",
	"请选择对应类别且未退役的设备":          "Choose a non-retired device of the correct kind",
	"请先释放多余预留或调整沿用数量":         "Release excess reservations or adjust the retained units first",
	"请核对采购缺口、类别及可用库存":         "Check the shortage, category and available stock",
	"变更设备类别前请先取消季度计划":         "Cancel quarterly plans before changing the device kind",
	"修改预留件规格前请先取消预留":          "Release the reservation before changing specifications",
	"配件已为其他设备预留，请先取消预留":       "Reserved for another device. Release the reservation first",
	"设备已退役":                   "Device already retired",
	"已退役设备不可恢复":               "A retired device cannot be restored",
	"退役件不可再次流转，请核对实物状态":       "A retired part cannot be moved",
	"有装拆记录的设备必须保留实体身份":        "Devices with part history must remain physical",
	"请先返库，再选择在用实体设备安装":        "Return the part to stock and choose an active physical device",
	"未装机的配件不能指定设备或槽位":         "Only installed parts can have a device or slot",
	"不能装入停用、计划中或退役设备":         "Only active devices can receive parts",
	"请通过装拆操作变更已装配件，变更类别前需先拆下": "Use Move parts to remove a part before changing its category",
	"金额须为非负数，最多两位小数":          "Use a non-negative amount with up to two decimal places",
	"日期无效": "Invalid date", "请填写三位大写币种代码": "Enter a three-letter uppercase currency code",
	"规格与类别不符": "Spec does not match category", "请输入有效的规格整数": "Enter a valid integer specification",
	"线程数不能小于核心数":    "Threads cannot be fewer than cores",
	"套装建档后请逐件填写序列号": "Enter individual serial numbers after creating a kit",
	"邮箱格式无效":        "Invalid email address", "邮箱已被使用": "Email already in use",
	"IP 地址已被主机占用": "IP address is already assigned to a host",
	"名称必填":        "Name is required", "未知对象类型": "Unknown object type", "ID 缺失或类型前缀不符": "ID is missing or has the wrong type prefix",
	"必填字段缺失": "Required field is missing", "关联对象不存在": "Referenced object does not exist",
	"关联对象不存在或仍被引用": "Referenced object does not exist or is still in use",
	"字段值不符合模型约束":   "Value is outside the allowed range", "仅接受绝对 HTTP 或 HTTPS 地址": "Only absolute HTTP or HTTPS URLs are accepted",
	"设备类别无效": "Invalid device kind",
	"疑似包含秘密": "Content appears to contain a secret", "创建时必须提供整数版本": "An integer base revision is required for creation",
	"对象必填且必须是有效 JSON": "Object is required and must be valid JSON", "当前密码不正确": "Current password is incorrect",
	"密码至少 8 个字符": "Password must have at least 8 characters", "密码不能超过 72 字节": "Password must not exceed 72 bytes",
	"密码须包含大写、小写、数字、符号中的至少三类": "Password must use at least three of uppercase, lowercase, digits and symbols",
	"密码不能包含用户名":              "Password must not contain the username", "密码过于常见": "Password is too common",
	"凭据动作无效": "Invalid credential action", "配置字段无效": "Invalid configuration field", "覆盖凭据时须填写新凭据": "A replacement credential is required", "App ID 必填": "App ID is required", "启用前须覆盖凭据": "Replace the credential before enabling", "回调地址无效": "Invalid callback URL", "回调地址与公开入口不符；检查可信代理 Host、Proto 和 Port": "Callback URL differs from the public origin; check trusted proxy Host, Proto, and Port headers",

	"此变更会使显示器 IP 与所在站点的网段不匹配，请先处理相关绑定": "This change would break monitor IP assignments at their sites. Resolve the listed bindings first",
	"显示器 IP 未引用所在站点的唯一最长前缀网段":          "The monitor IP must reference the unique longest-prefix network at its site",
	"显示器 IP 在目标站点没有唯一的最长前缀网段":          "The monitor IP has no unique longest-prefix network at the destination site",
}

func passwordReason(reason auth.PasswordFailure) string {
	switch reason {
	case auth.PasswordTooShort:
		return "密码至少 8 个字符"
	case auth.PasswordTooLong:
		return "密码不能超过 72 字节"
	case auth.PasswordTooSimple:
		return "密码须包含大写、小写、数字、符号中的至少三类"
	case auth.PasswordContainsLogin:
		return "密码不能包含用户名"
	case auth.PasswordCommon:
		return "密码过于常见"
	default:
		return "密码无效"
	}
}

func hasHan(s string) bool {
	for _, r := range s {
		if unicode.Is(unicode.Han, r) {
			return true
		}
	}
	return false
}
func localizeError(v any, language string) any {
	e, ok := v.(APIError)
	if !ok {
		return v
	}
	index := 0
	if language == "en" {
		index = 1
	}
	if pair, ok := errorMessages[e.Code]; ok {
		e.Message = pair[index]
	} else if language == "en" && hasHan(e.Message) {
		e.Message = "Request failed"
	}
	if language == "en" {
		fields := append([]catalog.FieldError(nil), e.Fields...)
		for i := range fields {
			deviceKind := fields[i].Reason == "设备类别无效"
			if translated, ok := reasonMessages[fields[i].Reason]; ok {
				fields[i].Reason = translated
			} else if hasHan(fields[i].Reason) {
				fields[i].Reason = "Invalid value"
			}
			if deviceKind {
				values := make([]string, 0, len(enumAliases["kind:host"]))
				for alias := range enumAliases["kind:host"] {
					values = append(values, alias)
				}
				sort.Strings(values)
				fields[i].Expected = strings.Join(values, ", ")
			} else if hasHan(fields[i].Expected) {
				fields[i].Expected = "Valid value"
			}
		}
		e.Fields = fields
	}
	return e
}

// REST 和 MCP 在调用清册前转换别名；CLI 使用 REST。
func canonicalArgs(op string, args Args) {
	key := ""
	if op == "create" {
		key = "object"
	} else if op == "update" || op == "propose_change" {
		if op == "propose_change" && args.String("action") == "create" {
			key = "object"
		} else {
			key = "patch"
		}
	}
	if op == "record_note" {
		if kind := args.String("kind"); kind != "" {
			args["kind"] = StringArg(canonical("kind", "note", kind).(string))
		}
	}
	if key == "" {
		return
	}
	var value map[string]any
	if json.Unmarshal(args[key], &value) != nil || value == nil {
		return
	}
	if key == "object" {
		canonicalObject(value)
	} else {
		id := args.String("id")
		typ := strings.SplitN(id, ":", 2)[0]
		canonicalPatch(value, typ)
	}
	if encoded, err := json.Marshal(value); err == nil {
		args[key] = encoded
	}
}

// EnumAliases 返回 MCP Schema 所需的协议入参别名。
func EnumAliases(field string) map[string]string { return enumAliases[field] }
