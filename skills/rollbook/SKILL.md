---
name: rollbook
description: 查询和维护 Rollbook 清册中的季度更新计划、备件预留、显示器、硬件配件、站点、主机、IP、服务、入口、依赖与运维笔记。当用户问资产位置、服务依赖、版本、凭据引用或要求登记/修改资产时使用。
---

# Rollbook 清册

使用已配置的 Rollbook MCP 工具。清册是资产事实的记录，外部探测结果仍需核实。用户问“在哪台主机”“某 IP 属于谁”“服务入口/依赖是什么”时，先查清册；用户要求登记或纠正时，先搜索避免重复。

## 查询

1. `search` 搜名称、地址、域名或别名；配件用下文的 `list_parts`，其余对象根据结果 ID 调 `get_asset`。服务用 `get_service` 查看宿主、入口、依赖、版本；站点用 `get_site`；主机或网段用 `list_by_host`、`list_by_network`。
   `list_by_network` 的 `occupancy.used` 保留每条 IP 登记及冲突标记，`free` 是空闲范围，`next_available` 是排除网关、DHCP、已登记地址和 IPv4 常规边界地址后的第一个可分配 IP；无空闲时字段缺省。CLI 可用 `rollbook network <id>` 查询相同结果。
   要看服务或主机的分层拓扑，调用 `topology` 并传 `id`；`view: "access"` 返回入口经反代、服务、宿主到父主机的访问链。`nodes` 保留 ID 数组，`details` 提供名称、类型、状态。
2. 结果为空就明确说明清册未记录；不要凭空补造资产。注明数据的来源、核实时间与不确定性。
3. `get_changes` 可查历史和待确认提议；`list_outdated` 的“待人工确认”不是已知升级版本。

## 季度更新清单

用 `list_plans`、`GET /api/plans?as_of=2027-01-01&category=memory&q=32GB` 或以下命令查询。先读 `quarter_start`、`quarter_end` 和 `as_of` 至 `through`。基准日用于选季度和过保窗口，库存是当前状态。类别与规格只筛选 `spares`。

```sh
rollbook plans --as-of 2027-01-01 --category memory --q 32GB
rollbook change-plan @request.json
```

`reviews` 中 `warranty=expiring_soon` 表示当日至第 90 天过保，`this_quarter` 表示本季计划更换提醒。两者都只供复核。预算读 `plans` 内的 `shortage`、`budget` 以及分币种 `totals`、待估项数 `unpriced`。未知单价不可报零，也不要用实付价代填。已预留件仍为闲置，`list_parts` 会标出 `reserved_for`、`reserved_host` 和 `reserved_on`。

用 `change_plan`、`POST /api/plans` 或 CLI 提交同一请求。下例编号和版本需替换成查询结果。新建时省略计划 ID，`rev` 填 0。按 `hosts` 取设备版本，按 `installed` 列出用户确认沿用的实物及版本。编辑须给计划 `id` 和最新 `rev`，完整替换 `plan` 和 `keep`，省略 `keep` 表示清空沿用。设备和类别固定，整机填 `device`，显示器填 `monitor`，配件用原类别。目标填 0 表示只淘汰。

```json
{"reason":"工作站扩容至 128 GB","propose":true,"change":{"action":"save","rev":0,"host_id":"host:workstation","host_rev":2,"plan":{"category":"memory","planned_on":"2027-02-01","target_qty":4,"unit_price":"350","currency":"CNY"},"keep":{"part:012345abcdef-01":2,"part:012345abcdef-02":2}}}
```

批准后重读计划。按规格列出可用件，请人核对适配性，不自动判断兼容。预留用下例，API Key 无论写入级别都不能直接确认预留。提议在网页批准前不锁库存。释放用 `release` 并重新获取实物和计划版本。取消整项用 `cancel`，省略 `part_id`、`part_rev`。冲突时重查，勿盲目重试。

```json
{"reason":"核对备用内存后调入","propose":true,"change":{"action":"reserve","id":"plan:0123456789abcdef0123456789abcdef","rev":1,"host_id":"host:workstation","host_rev":2,"part_id":"part:abcdef012345-01","part_rev":1}}
```

用 `move_parts` 装入目标设备后预留自动兑现，勿在沿用中重复填入。送修、退役或拆离目标机时自动释放。按计划编号查 `get_changes`，按实物编号查装拆历史和共享采购。

## 显示器

按单台设备筛选。MCP 用 `list_monitors`，REST 用 `GET /api/monitors?state=idle&resolution=4K&interface=USB-C&min_usb_c_watts=65`，还可传 `location_id` 精确匹配位置。CLI 示例：

```sh
rollbook monitors --location-id location:desk --state idle --resolution 4K --interface USB-C --min-usb-c-watts 65
```

返回 `items` 中的 `fields.monitor` 保存单屏参数，`warranty_expires` 是只读推算结果。4K 指 3840 × 2160，功率下限包含等值。无功率记录时不命中任何下限。不要按同型号或接口名称推测功率。闲置查询排除停用和计划中的设备。

无 IP 的设备可在未归属站点的现有位置补录、编辑和移位，保留有效的 `location_id` 即可。每条显示器 IP 的 `network_id` 都须指向目标站点内唯一的最长前缀匹配网段。变更位置层级、新增或修改网段时，保存、提议试跑和批准都会重查绑定。若收到 `422`，根据 `fields[].references` 核对受影响的显示器和 IP，重新读取位置和网段，修正提议。如需同时调整网段和引用，可在同一份 `merge` 中列明变更，等待网页批准。

新建走 `create`，对象类型为 `host`，提供名称、编号、位置、类别、`monitor`、`base_rev=0` 和原因。显示器不填 `parent_host_id`，不作为装机目标或服务宿主。补录先用 `get_asset` 确认原类别为「其他设备」、核对具体实物并得到最新 `rev`，再调用 `propose_change` 或 `POST /api/changes/proposals`。若有待确认的配件流转，向用户说明返回的提议 ID，等网页处理后重新核对设备和版本。以下示例仅补录参数，原位置、型号和标签保持不变。

```json
{
  "action": "update", "id": "host:screen", "rev": 3, "reason": "核对铭牌和供电规格",
  "patch": {"fields": {
    "kind": "monitor",
    "monitor": {
      "state": "idle", "brand": "Demo", "size_inches": 27.5,
      "resolution": "3840x2160", "refresh_hz": 144,
      "interfaces": ["HDMI", "USB-C"], "usb_c_watts": 65,
      "purchase": {"date": "2024-02-29", "amount": "1099.50", "currency": "CNY"},
      "warranty_months": 36, "replace_on": "2027-03-01", "replace_reason": "更新面板"
    }
  }}
}
```

CLI 可用 `rollbook propose host:screen --rev 3 --set kind=monitor --set 'monitor={"state":"unknown"}' --reason "核对显示器类别"` 给旧设备补录类别。等待网页批准后再报告生效。修改已有档案时，`monitor` 整体替换，先读取并保留未改字段。单独移位只提交 `fields.location_id`。使用状态为 `unknown`、`in_use`、`idle`、`repair` 或 `retired`。未知规格省略，供电为正需列出 USB-C。实付用十进制字符串，已知免费填 `"0"` 与币种。保修可用 `warranty_until` 指定截止日，优先级高于按月推算。

## 硬件配件

`list_parts` 可按 `id` 精确查单件，按 `category`、`state` 筛选，或在 `q` 中输入编号、型号、序列号、存放位置、采购编号、`32 GB`、`capacity_gb=32` 或 `DDR5`。同型号可能有多件，先确认实物编号。每条结果带 `rev`、`part`、`purchase_id`、`purchase`、`quantity` 和可选的 `expires`。汇总直接读 `totals` 和 `unknown_purchases`，套装总价只计一次。配件使用专用接口，不能挂在主机依赖下。

要按数值精确筛选，使用 `规格键=整数`（如 `cores=4`），或在整数后加 `GB`、`W`、`MT/s`。例如 `capacity_gb=4` 和 `4 GB` 都只匹配 4 GB，48 GB 和 64 GB 不会计入汇总。普通关键词仍支持片段匹配。

`save_part`、`POST /api/parts` 和 `rollbook save-part @request.json` 使用同一请求。建档省略 ID，`rev` 为 0，`quantity` 为 1–99。以下示例只提议登记两条内存，待网页批准后逐件补录序列号。

```json
{
  "rev": 0,
  "reason": "盘点备件柜，按套装发票登记两条内存",
  "propose": true,
  "change": {
    "quantity": 2,
    "part": {
      "category": "memory", "state": "idle", "model": "Example-32", "storage": "B2",
      "specs": {"capacity_gb": "32", "generation": "DDR5", "form": "DIMM", "ecc": "no"},
      "warranty_months": 36
    },
    "purchase": {"date": "2024-02-29", "amount": "489.90", "currency": "CNY"}
  }
}
```

修改先调用 `list_parts` 获取当前 `id` 和 `rev`，放入请求顶层。移除 `quantity`，以最新的完整 `part` 为基础修改，省略的单件字段会被清空。仅在要修改整笔采购时传完整 `change.purchase`，这会影响同套所有成员。遇到冲突先重读。提议级 Key 始终待审批，直接写 Key 可显式传 `propose: true` 请求审批。只读 Key 不能写。

`part.category` 和 `part.state` 必填，建档状态使用 `idle`、`repair`、`retired`。可选 `brand`、`model`、`serial`、`storage`、`warranty_months`、`warranty_until`、`replace_on`、`replace_reason`。日期用 `YYYY-MM-DD`，明确截止日优先，否则按采购日加月并取目标月同日或月末，缺依据时保留未知。实付用至多两位小数的非负字符串并附三位大写币种，未知留空，免费填 `"0"`。

| 类别 | 可选 `part.specs` 键，值均为字符串 |
| --- | --- |
| `hdd`、`ssd` | `capacity_gb`、`size`、`interface`、`protocol` |
| `memory` | `capacity_gb`、`generation`、`speed_mts`、`form`、`ecc`、`buffer` |
| `psu` | `watts`、`form`、`connectors`、`redundant` |
| `motherboard` | `form`、`chipset`、`socket`、`memory_type`、`memory_slots`、`m2`、`sata` |
| `cpu` | `socket`、`cores`、`threads`、`power` |
| `other` | `description`，可登记显卡、网卡、阵列卡等 |

容量、速率、额定功率、核心和线程数填正整数。主板槽数和接口数允许零。`ecc` 和 `redundant` 填 `yes` 或 `no`。

### 装拆与移装

1. 用 `list_parts(host_id)` 或 `rollbook parts --host host:old` 查装机明细。单件历史用 `list_parts(id)` 或 `rollbook parts --id part:012345abcdef-01`，返回的 `history` 按新到旧排列。已装件顶层的 `host_id`、`host_name`、`host_rev` 和可选 `slot` 表示当前位置。
2. 用 `get_asset` 核实原设备和目标设备的最新版本。只可装入在用实体设备。不要给显示器、虚拟机、LXC 或容器装配件，不创建宿主依赖。已装件用 `save_part` 编辑资料时须保留 `installed` 和原类别。
3. `move_parts`、`POST /api/parts/moves` 和 `rollbook move-parts @request.json` 使用相同请求。以下虚构示例把硬盘移到新 NAS，并将另一件拆下入库。实际提交前从清册读取编号和修订号。

```json
{
  "reason": "NAS 换机，迁移一块盘并保留一块备件",
  "propose": true,
  "change": {
    "host_revs": {"host:old": 7, "host:new": 2},
    "moves": [
      {"id": "part:012345abcdef-01", "rev": 3, "state": "installed", "host_id": "host:new", "slot": "Bay1"},
      {"id": "part:012345abcdef-02", "rev": 2, "state": "idle", "storage": "备件柜 B2"}
    ]
  }
}
```

`installed` 表示装入、移装或原机沿用，须给出目标 `host_id`，槽位未知时省略。空槽位可并存。同设备已填写槽位不能重复。其他去向用 `idle`（拆下或返库）、`repair`（送修）、`retired`（永久退役），可在 `storage` 中写存放地点或去向。送修后先返库才可装机。退役不可恢复。每件只提交一次，版本或槽位冲突时整批不生效，重读后重新核对。

更换主板时提交旧板、新板和所有已装件的去向，逐件与用户确认沿用件槽位。临时停用使用网页预览和恢复。整机永久退役须先核对服务及 IP，另在 `change` 内填写 `retire_host` 和对应版本，把所有已装件明确移出，空机传 `moves: []`。整机退役不会自动释放 IP 或停用关联服务，所有 Key 发起的整机退役都需网页审批。提醒用户，批准一次即永久退役并取消批准时该机的所有季度计划、释放预留，包括提交提议后新增的计划和预留。

待审流转会阻止删除相关设备。若删除被拒绝，按返回的引用编号在网页核对待审提议。驳回会解除该提议的引用，已生效的装拆历史仍会阻止删除。

## MCP 资源与提示

- 使用 `resources/list` 获取固定资源 `rollbook://rules`（使用规则）；`resources/templates/list` 获取参数化 URI：`rollbook://sites/{id}`（站点概览）和 `rollbook://services/{id}`（服务全貌）。先用 `search` 确认对象 ID，再以实际 ID 调 `resources/read`。两个对象资源返回 `application/json` 文本，可解析为原有 `get_site`、`get_service` 结果；不要把 URI 模板中的 `{id}` 原样提交。
- `prompts/list` 列出 `register_service`、`retire_host`、`handoff_context`。调 `prompts/get` 时分别传 `arguments: {"name":"服务名称"}`、`{"host_id":"host:示例"}`、`{"topic":"交接主题"}`。提示只给操作步骤，不自动执行写入；仍须按 key 级别、最新 rev 和网页审批要求操作。
- 所有 MCP 方法都要用 `Authorization: Bearer <key>`；只读 key 可读取上述资源和提示。无效 URI、提示名称或参数会返回 JSON-RPC 错误。

## Agent 证据核实

1. 一次批量核实时，优先用已配置的客户端运行 `rollbook verify-evidence --inventory <已授权清单地址>` 或 `rollbook verify-evidence --snapshot <独立清单.jsonl>`。只使用已有的只读来源。在本地用 `rollbook unverified` 查看全部待办。旧端缺少证据能力就停止，禁止用人工 `verify`、`mark_verified`、`verify-batch` 兜底。
2. 使用 MCP 时先确认 `tools/list` 有 `list_unverified`、`get_asset`、`verify_evidence`。调用 `list_unverified({})`，把非空 `next_after` 作为下一次的 `after` 直到取完。限未核实或超过 30 天的站点、主机和服务。仅在 `protocol=evidence-v1` 且 `can_verify=true` 时写入。只读和提议 Key 不申请提权，不代批。
3. 对每项先 `get_asset` 读最新版本和关联 ID，再到独立来源按登记 ID 取证。保留来源的采集时间，要求最近 24 小时内、不晚于当前时间、不早于对象更新。清册原值、可达性、同名、口头判断均不足。提交来源的规范值，禁止从清册补齐。所有对象比对名称、状态。站点另比对类别和已登记的城市、区域、时区（至少一项），主机另比对类别、位置及已登记的上级主机和型号，服务另比对宿主及已登记的类别和部署方式。
4. 仅匹配时调 `verify_evidence`。以下为结构示例，引用采用来源类型、清单编号、记录编号，两个编号均为 1 至 18 位正整数。取证时间须来自实际记录。

```json
{"id":"service:demo","rev":3,"evidence":{"asset_id":"service:demo","asset_type":"service","source_ref":"inventory:7:42","observed_at":"2026-12-15T10:04:00Z","facts":{"name":"演示服务","status":"在用","host_id":"host:one"}}}
```

5. 收到 `pending_host_review` 表示待审配件流转或硬件计划依赖当前主机版本。本轮跳过该主机，继续其他项，不请求连接协助，不代批。提议获批或驳回后，下次运行重读最新版本并重新取证。
6. 用 `get_changes` 按 `object_id` 回读。版本冲突、过期、错配和缺项均重读对象并重新取证，最多三轮，禁止只换 rev 重放。仍不确定则保留待办，汇总原因，继续其他项。权限不足单列。只有可用授权途径有限重试后仍断连的对象才集中请求连接协助。避免逐项催办、直接改事实、附带核实关联对象或向清册传递来源凭据、原始响应。

## 写入与提议

1. 先 `search`，再 `get_asset` 读取当前 `rev` 和关系 ID。新建时按 `location → network/host → ip/service → endpoint/dependency` 的顺序建立引用对象。对象 ID 用 `type:唯一名称`，创建传 `object`、`base_rev: 0`、`reason`。提议级 key 调 `create` 会生成待确认提议，用户须在网页「待确认」批准后才生效。
2. 更新时提交 `id`、刚读取的 `rev`、只含要改字段的 `patch` 和 `reason`。提议级 key 用 `propose_change`；直接写 key 用 `update`。`record_note` 和 `mark_verified` 也需要目标最新 rev 与 reason。
3. `reason` 写可供审核的事实依据，例如“根据现场核对，主机已迁至机房 B”；不要只写“更新”或“修复”。提议描述要说明影响，等待网页用户决定。
4. 遇到 rev 冲突，重新 `get_asset`，比较他人的变更，再请用户决定或基于新 rev 重做；绝不自动覆盖。权限不足时停止写入，不尝试换工具绕过。

## Key 与秘密

- `read` 只读；`propose` 可提交待确认的新建和修改；`write` 可直接写入。审批仍由网页用户完成。
- 不将密码、私钥、token、连接字符串等秘密写进清册、笔记、reason 或日志。凭据放在用户的密码管理器或密钥库，只在 `credential` 对象中记录 `vault` 与 `item_ref` 等引用，不记录明文。示例：`{"type":"credential","id":"credential:demo","name":"数据库凭据引用","fields":{"target_id":"service:demo","vault":"家庭密码库","item_ref":"数据库/演示","purpose":"管理员访问"}}`。
- MCP 使用 `Authorization: Bearer <key>`。Key 只显示一次；应放在本机受保护的客户端配置或环境变量中，不提交到仓库。

## 英文枚举别名

REST 和 MCP 的创建、提议与修改入口接受英文别名；响应、审计和存储仍使用中文规范值。常用别名：`status` 的 `active`/`inactive`/`planned` 对应在用/停用/计划中；`host.fields.kind` 的 `physical`/`vm`/`virtual`/`container`/`network_device` 对应物理机/虚拟机/虚拟机/容器/网络设备；`location.fields.kind` 的 `site`/`room`/`rack`/`desk` 对应站点/房间/机柜/桌面；`endpoint.fields.kind` 的 `direct`/`reverse_proxy`/`cloudflare_tunnel`/`navigation_card` 对应内网直连/反向代理/Cloudflare Tunnel/导航页卡片。`confidence` 可用 `low`/`medium`/`high`；`assign` 可用 `static`/`dhcp_reservation`/`dynamic`。完整可用值以 MCP `tools/list` Schema 为准。原有中文值继续有效。

REST 可通过 `Accept-Language: en` 或 `X-Rollbook-Language: en` 请求英文错误提示；后者优先。错误 `code` 和 HTTP 状态不变。
