# Rollbook 第一版技术方案

## 范围与部署

单容器、Go 单二进制，静态网页通过 `embed` 打包；SQLite 使用 WAL、外键和 FTS5，优先采用无 CGO 的 `modernc.org/sqlite`。仅监听可配置的内网地址，经 Zoraxy 反代；应用校验可信反代头，默认不信任任意 `X-Forwarded-*`。GitHub Actions 运行测试并构建、推送 GHCR 镜像，不部署。自动发现、监控、远程执行、GHCR 版本源均不在第一版。

建议目录：`cmd/rollbook`（`serve/search/get/update/export/import`）、`internal/config`、`internal/db/migrations`、`internal/catalog`（实体、关系、校验）、`internal/search`、`internal/auth`、`internal/audit`、`internal/httpapi`、`internal/mcp`、`internal/versioncheck`、`internal/backup`、`web/`（构建产物由 Go embed）、`testdata/`、`docs/`。HTTP、MCP、CLI 共用应用服务与权限检查，不各自改数据库。

## 数据库与一致性

通用清册对象统一存 `objects(id TEXT PRIMARY KEY, type TEXT, name TEXT, aliases_json TEXT, tags_json TEXT, status TEXT, source TEXT, confidence TEXT, verified_at, verified_by, rev INTEGER, created_at, created_by, updated_at, updated_by)`，再以 `id` 为主外键存以下类型表。时间统一 UTC RFC3339，JSON 字段校验为数组/对象，枚举按 issue 固定。`rev` 从 1 开始；修改时事务内执行 `UPDATE ... WHERE id=? AND rev=?`，影响 0 行返回 409，成功后加 1 并同事务写变更。创建需要唯一 ID，不接受客户端伪造审计字段。删除由网页用户明确确认，Agent 提交的删除提议须经网页审批。外键采用 RESTRICT，先显式处理关联对象，避免级联误删。

### 服务及附属记录的整批删除

网页用户在详情中发起删除，先以 `POST /api/changes/delete-preview` 提交 `id, rev`。服务包含其端口、访问入口和版本，直接选择这三类对象时不向上查找服务。两种情况都递归纳入所有附属笔记。返回有序清单 `items`（不含笔记正文）、范围外的引用方 `blockers`，仅无阻塞时提供 `snapshot`。手工依赖、凭据引用、其他入口的反代链、上下文引用或清单中对象的待确认变更都会阻止删除。

用户明确确认整份清单后，以 `POST /api/changes/delete-confirm` 提交 `id, rev, snapshot, reason`。两个接口都仅接受网页登录会话，沿用同源和 CSRF 校验。清单摘要用于检查并发变化，授权由会话决定。服务端在同一事务内重算范围、版本、创建和修改时间及自动依赖，发生冲突返回 409。按从叶到根的顺序删除，逐条清理搜索索引、记录原因和根对象 ID。自动依赖随所属记录清理，不计入用户记录数。任一步失败整批回滚。单条删除与 Agent 提议仍遵守原有引用检查。

### 清册数据表

| 表 | 主要字段及约束 |
| --- | --- |
| `locations` | `id, kind, parent_id, city, region, address, timezone, description`；父级不得成环 |
| `uplinks` | `id, location_id, isp, type, bandwidth, public_ipv4, public_ipv4_addr, public_ipv6, ddns, inbound_ports_json, edge_device_id, account_ref` |
| `hosts` | `id, kind, net_role, uplink_id, parent_host_id, location_id, model, os, os_version, resources_json, mgmt_url`；宿主不得成环 |
| `networks` | `id, cidr, location_id, router_id, uplink_id, vlan_id, gateway, dhcp_range, purpose`；CIDR 规范化、唯一 |
| `ips` | `id, address, network_id, host_id, interface, mac, assign`；地址唯一，`network_id` 由同站点最长前缀匹配自动推导，匹配不唯一则拒绝 |
| `services` | `id, host_id, kind, deploy_method, upstream_json, owner, config_path, docs_url` |
| `ports` | `id, service_id, bind, port, protocol, purpose`；端口 1–65535 |
| `endpoints` | `id, service_id, kind, url, via_json, auth, exposure, nav_card_json`；`via` 为有序对象 ID 数组 |
| `dependencies` | `id, from_id, to_id, kind, note, generated`；唯一 `(from_id,to_id,kind)`；宿主与入口反代链生成边，重建时仅替换 generated 边 |
| `versions` | `id, service_id UNIQUE, current_version, current_source, latest_version, latest_source, latest_url, eol_date, pinned, pinned_reason, checked_at` |
| `credentials` | `id, target_id, vault, item_ref, purpose`；只存引用，不存值 |
| `notes` | `id, target_id, kind, body_md, author`；只允许 INSERT |
| `contexts` | `id, scope, project, key, body_md, owner_key_id, related_ids_json, expires_at, archived_at`；过期归档，不删除 |
| `changes` | `id, object_type, object_id, action, diff_json, actor_type, actor_key_id, actor_key_name, actor_issuer_id, actor_issuer_name, via, reason, state, base_rev, reviewed_by, reviewed_at, created_at`；保留原始提议者快照 |
| `users` | `id, login UNIQUE, password_hash, enabled, created_at`；初始仅一人，结构支持多人 |
| `api_keys` | `id, name, token_hash UNIQUE, level, issuer_user_id, created_at, expires_at, note, last_used_at, revoked_at`；不存明文 |
| `sessions` | `id_hash, user_id, expires_at, csrf_hash`；网页专用 |

在迁移中建立外键、常用关系索引、`objects(type,status,verified_at)` 和 `changes(object_id,created_at)`。FTS5 索引 `name/aliases/tags/description/URL/域名`，另建 IP、端口精确索引；对象与关系变更同事务刷新搜索文档。检索结果由服务层补齐站点、网段路由器、宿主服务和入口。FTS 无法处理的 IP 片段（如 `126`）走规范化地址索引与受控前缀/片段查询；测试数据规模下目标 p95 <1 秒。关系查询和写入都验证引用存在，`get_site` 聚合位置树、网段、接入、路由器。待核实为 `verified_at IS NULL OR verified_at < now-30d`。

## 硬件配件

迁移 `019_parts.sql` 追加两张 STRICT 表。配件单独使用 `parts(id, purchase_id, rev, data_json)`，通过限制删除的外键引用 `purchases(id, quantity, data_json)`。既有 `objects` 类型与状态约束保持原样。配件不加入宿主、拓扑、版本检查或通用对象写入。全局搜索额外匹配配件编号、品牌、型号和序列号。配件页 `/assets?tab=parts` 按类别及状态精确过滤，查询词还匹配规格、存放位置和采购编号，列表在浏览器内分页。

- 查询时，数值规格的完整键值和带单位的整数按对应字段精确匹配。`4 GB` 等同于 `capacity_gb=4`，只计容量为 4 GB 的采购。`W` 和 `MT/s` 分别对应 `watts` 和 `speed_mts`。普通关键词仍按片段匹配。
- **建档**。一次采购 1–99 件，服务端生成随机采购编号和对应的 `part:<12 位十六进制码>-01` 等实物编号，主键防重。多件套装建档后逐件补录序列号。采购、全部实物与审计在同一事务中生效。提议只写一条 `save_part` 待确认记录，审批复核原因、秘密、字段、编号与版本。按任一成员查审计可追溯整套建档和共享采购修改。
- **编辑**。提交完整 `change.part` 替换单件资料。省略 `change.purchase` 保持采购不变，显式传入则替换共享采购。只改实物时仅递增该件 `rev`，修改共享采购时全套各递增一次，旧提议或旧版本写入返回冲突。件数、采购关联和实物编号不可改。闲置、送修、退役只影响该实物。
- **实付**。`Purchase` 将 `amount` 作为非负十进制字符串保存，最多 15 位整数、2 位小数，填金额须同时提供三位大写币种。空值表示未知，`"0"` 计为已知。用精确有理数累加，每个匹配的采购编号计整笔总价一次，跨币种分列，不折算或分摊。
- **保修**。`Warranty.Expiry` 单独接收起算日，日期使用 `YYYY-MM-DD`。有明确截止日则直接采用，否则采购日加 1–1200 个自然月，目标月没有同日时取月末（2024-02-29 加 12 个月得到 2025-02-28）。缺采购日或期限为零、缺省时，推算结果未知。过保不改变状态。采购与保修类型可复用。
- **备份**。两张表同时进入清册和完整 YAML v1。两表都缺省时按旧备份处理，恢复预览列出将被删除的配件和采购。恢复按同一校验检查规格、日期、金额、编号和成员数量，再检查外键。通用 merge 导入不接受这两类数据。

### 装拆与整机退役

迁移 `020_part_moves.sql` 增加两张 STRICT 表。每次流转在 `part_moves` 追加一行，记录实物修订号、UTC 时间、原因、流转前状态及存放位置、流转后的状态和去向。装机时另存设备 ID、当时的名称和槽位。按实物修订号排序，上一行的装机信息即本次的来源，当前设备名按 ID 实时查。改名不改历史。旧件首次流转前没有装机记录。

- 每件只有一条 `removed_at IS NULL` 的最新记录，未发生过流转的库存件可无记录。仅 `installed` 有设备引用。两个局部唯一索引分别保护单件当前位置及同设备非空槽位。写入去除槽位首尾空白，SQLite 以 `lower(trim(slot))` 比较，空槽位允许并存。安装关系不生成依赖边。搜索从当前设备解析站点，存放位置为位置 ID 时沿位置树解析。
- `move_parts` 接受一批逐件目标状态。每件只出现一次，同时核对所有涉及设备的 `host_revs`。先关闭本批旧记录，再写新记录，允许原子交换槽位。成功后每件及每台涉及设备的 `rev` 各加一，任一冲突整批回滚。一个批次一条审计，按其中任一配件或设备可查。提议在保存点内试跑并回滚，网页批准时重验。单件普通编辑不能进入或退出装机状态，变更库存状态或位置也留历史。送修件先返库，退役件不可复用。
- 只允许装入在用实体设备。移走主板时必须提交原设备所有已装配件的去向，向已有主板的设备加装新板也要逐件核对。沿用件显式填回该主机 ID，并重新确认可选槽位。保留主机编号、IP、服务和依赖。
- 临时停用沿用预览、快照和按版本恢复。永久退役用 `retire_host`，逐件移出后将主机置为停用，写入 `host_retirements`。退役不会自动释放 IP、停用服务或报废配件。需要联动时先做停用预览并执行停用。退役设备无法恢复或重新装机。API Key 提交的整机退役必须由网页批准。
- 设备与实物外键限制删除。待审流转尚无历史行，直接删除、提议删除及批准删除时均检查待审 `move_parts` 的 `host_revs`，防止同编号重建设备承接旧提议。驳回后解除该提议的引用。普通更新、审批与合并导入均不得把有装拆历史的设备改成实例或恢复已退役设备。
- 两张新表随清册与完整 YAML v1 导出，旧备份同时缺省两表时补空。恢复预览单列退役记录的增删。两份清册均有同一设备时，退役标记变化计为修改设备一次。恢复重验设备类别、退役状态、历史连续性、实物状态与当前位置，再校验外键。

## 显示器

迁移 `021_monitors.sql` 按原列重建 `hosts`，扩展类别 CHECK，保留自引用、位置和索引。专用连接在事务外暂时关闭外键，提交前检查全部外键。旧设备不会根据名字、型号或标签自动改类。用户在「设备与主机」中创建显示器或显式补录「其他设备」，原设备、位置、笔记、引用与历史沿用同一个 `host:` 编号。

- `monitors(id, data_json)` 是引用 `hosts(id)` 的一对一 STRICT 表。设备拥有型号、位置、版本和审计。单屏档案包含厂商、尺寸（英寸）、分辨率（宽x高像素）、刷新率（Hz）、接口数组、USB-C 输出功率（整数 W）、使用状态和更换计划。单屏独立保存一份 `Purchase`，复用配件金额校验和 `Warranty.Expiry`，不增加套装件数。读取的 `warranty_expires` 由服务端计算，未知时省略。
- 使用状态 `state` 取 `unknown/in_use/idle/repair/retired`。通用清册状态 `status` 仍支持在用、停用、计划中。`state=idle` 查询只返回清册在用且已明确闲置的实物。具体位置精确匹配，4K UHD 对应 `3840x2160`。按完整接口名匹配。供电为正须列出 USB-C 接口，单有接口不推断功率。设置最低功率时，未知值不参与比较，已知 0 W 可匹配下限 0。
- 普通资产接口、提议试跑和批准共用同一事务校验。省略 `fields.monitor` 保持原档案，提供时完整替换并按该字段核对冲突。补录前须先处理已有宿主关系，保留其他引用。有装拆历史或整机退役记录的设备不能改成显示器。显示器不能装件、作为部件、承载服务或互设宿主。扩展表限制删除和改类，退役时保留档案。
- 若待确认的 `move_parts` 在 `host_revs` 中引用设备，直接补录、新提议和批准原提议均返回阻止操作的提议 ID，原类别和版本不变。驳回流转后解除该引用。恢复和合并也会核对待审流转与显示器档案。
- 设备必须引用现有位置。无 IP 时，位置可以没有上级站点，仍可补录、编辑和移位。已有 IP 时，目标位置须归属站点，每个 IP 必须在该站点下匹配唯一的最长前缀网段。批准提议时按当时的 IP 重新校验。直接移位会重新推导网段。
- 修改位置的上级或类别、新增网段、修改网段的 CIDR 或位置时，在同一事务内按变更后的站点与网段核对显示器 IP。直接写入、提议试跑和批准共用此校验。冲突时返回 `422`，在变更字段的 `references` 中列出受影响的显示器及 IP，回滚本次操作，保留原绑定与版本。若批准时发现冲突，提议仍待确认。
- 合并审批、清册恢复与完整恢复在事务提交前按整批变更后的数据检查所有显示器，逐一核对 IP 的 `network_id` 是否等于目标站点内唯一的最长前缀匹配结果。已释放地址取停用快照中的原值。位置和网段归属沿父链遇到的首个站点。引用不符或匹配不唯一时整批回滚。
- 新表随清册和完整 YAML v1 备份，旧版缺表按空表恢复。设备和档案必须一一对应。恢复校验规格、金额、保修、秘密和关系，预览按原 ID 计一次设备变更。合并导入不接收扩展表，也不能改类绕过校验。设备写入、合并和恢复复用相同的 FTS 索引，包含型号及屏幕规格。

## 季度更新清单

网页入口为 `/assets?tab=plans`。清单只读事务同时读取设备、显示器、配件、当前安装、计划和预留。默认基准日取服务端当地日历日，可用 `as_of=YYYY-MM-DD` 指定。基准日选定自然季度和保修窗口，库存始终取当前快照。沿用配件及显示器的保修推算规则。截止日缺失、早于基准日、从当日至第 90 日（含）、晚于第 90 日分别为 `unknown`、`expired`、`expiring_soon`、`in_warranty`。更换提醒取档案的 `replace_on` 和 `replace_reason`。两类提醒均不触发状态变更、预算或服务版本检查。

迁移 `022_hardware_plans.sql` 新建两张独立 STRICT 表，不产生拓扑节点。每条 `hardware_plans` 引用一台设备，用日期、目标数、类别、预计新购单价和币种表达需求。每台设备同一自然季度每类别只有一条未取消计划。整机、显示器各自最多一件，显示器只允许 `monitor`。目标为零表示只淘汰。选择目标或取消计划不会触发实际装拆。整机永久退役同时关闭该机计划并释放预留，临时停用保留计划。单项和批量审批都提示退役影响。用户批准一次即执行，按批准时的计划及预留处理，包含提议之后新增的记录。设备与参与装拆的配件仍须通过版本校验。

| `part_reservations.state` | 计入 | 条件和后续变化 |
| --- | --- | --- |
| `kept` | 沿用 | 勾选目标机上已装同类实物，保存时核对编号和版本 |
| `active` | 确认复用 | 同类闲置件，局部唯一索引跨季度和设备独占。保留闲置物理状态，排除出可复用库存，装到其他设备前须先释放 |
| `fulfilled` | 确认复用 | 装入目标设备，与沿用件一样引用有效安装记录。原机换槽更新安装引用，移走、拆下、送修或退役后释放 |
| `released` | 无 | 保存时间、原因及已有的安装引用。闲置件可再次预留，送修和退役件不可选 |

同一计划每件最多一行未释放记录。预留及释放递增实物与计划版本，装拆和普通库存编辑在同一事务更新关联计划，失败回滚。预留期间修改型号或规格需先释放。计划新增、编辑、预留、释放和取消通过 `change_plan` 记录审计。查询提议会对照当前版本，审批时重新校验全部引用、版本、状态与数量。待审和已存计划均保护设备引用。直接写入级 API Key 发起的预留也需网页批准。

服务端按 `max(0, target_qty - keep_qty - reuse_qty)` 计算缺口。预计单价沿用采购十进制文本校验，乘法、分币种加法均用精确有理数，输出两位小数。无缺口预算为零。有缺口且单价空时省略 `budget` 并累计待估项数 `unpriced`。显示器档案中的历史采购和更换提醒不会再计价。已购新件装机不自动改变原采购预算，可按季度计划和实物记录复查。

清册及完整 YAML v1 都包含新表。旧备份缺两表按空表恢复，仅缺一表拒绝。恢复校验日期、金额、设备身份、预留实物的状态和类别、安装归属、待审引用及数量。沿用与预留需与生效审计中的实物编号一致，API Key 发起的预留还需保留网页批准记录。合并导入不能写入新表，变更设备时也检查最终关系。通用资产接口不能直接写计划或预留。

预留生效时，服务端将实际预留编号和当时的实物档案写入同一事务中的 `changes.base_object_json`。恢复预检按计划版本找到每件最后生效的预留或释放，再核对该实物确认版本之后的流转。闲置移库、原机换槽保留抵扣，送修、退役、拆离或移装终止本次抵扣，返库后必须另行确认。预期与实际有效预留、兑现记录须双向匹配。仍在预留的闲置件须与确认时的类别、品牌、型号、序列号和规格相符。早期记录缺少快照时按确认前的配件编辑或套装建档审计核验。校验失败即在临时库中拒绝恢复，原库保持不变。

## 身份、权限与审计

网页用用户登录、HttpOnly/Secure/SameSite Cookie 与 CSRF token；首次启动通过本机一次性初始化流程设置管理员密码，不接受网络默认密码。REST、MCP 和 CLI 使用 `Authorization: Bearer <key>`。key 用系统安全随机数生成，生成时仅显示一次，数据库只保存带服务端 pepper 的 HMAC-SHA256 摘要；固定时间比较，按摘要索引查询，每次请求重新读取级别、到期和吊销状态，吊销立即生效。pepper 是运行环境配置，不能提交；备份恢复到新环境时需保留该配置，否则旧 key 失效。日志不记录 Bearer 值。

| 操作 | 只读 | 提议 | 直接写 | 网页用户 |
| --- | --- | --- | --- | --- |
| 查询、导出清册 | 是 | 是 | 是 | 是 |
| 写/续期自己创建的 context | 是 | 是 | 是 | 是 |
| 追加 note、提交变更提议 | 否 | 是 | 是 | 是 |
| update、mark_verified、check_versions | 否 | 否 | 是 | 是 |
| verify_evidence | 否 | 否 | 是 | 否 |
| 批准/驳回提议、删除、管理 key、执行整库恢复 | 否 | 否 | 否 | 是 |

所有写操作含 `rev`（新增对象用 `base_rev: 0`），包括笔记和上下文写入时对目标/原记录的版本前提。证据核实由服务端生成 reason，其余变更拒绝缺少 reason 的请求，审计记录保留 key 名称和下发人快照；批准提议时保存批准者与时间，应用时重查 `base_rev`，冲突则 409，不覆盖新值。秘密拦截在所有自由文本、JSON、Markdown、导入数据进入持久层之前统一执行：至少识别私钥 PEM 头、`password=`、常见 token/key 赋值和高置信度令牌；返回 422，不把命中值写入日志或错误正文。仅引用字段允许 `vault/item_ref`，不允许凭据值。对误报可改写内容为引用，不能绕过校验。

CLI `import` 使用 Bearer key 提交整库导入提议并校验文件，真正的覆盖恢复仍由网页用户批准；这样不会让 key 获得删除或批准权。CLI `export` 仅导出清册数据；含账号与 key 哈希的完整备份只供网页登录或本机定时任务。此处的导入语义及备份范围如需改动权限模型，必须先由产品负责人确认。

## REST 与 MCP

统一 JSON 错误 `{code,message,details}`，401 无效/吊销/到期，403 权限不足，409 版本冲突或待审提议依赖当前主机版本，422 内容校验。读请求可以用 key 或网页会话；管理类接口只接受网页会话，即使同时带 Bearer 也返回 403。待核实资产用 `after` 按 ID 翻页，其他分页用 `limit/cursor`，默认 50、上限 200。写请求含 `rev` 和 `reason`（证据核实以 `evidence` 代替客户端原因），PATCH 使用结构化字段，禁止任意 SQL/JSON Patch 路径。MCP `/mcp` 为 Streamable HTTP，工具调用与 REST 调用同一服务方法和授权表；错误映射为工具错误，不暴露内部堆栈。会话状态仅在必要时使用，跨进程不依赖 MCP 会话保存授权。

| MCP 工具 | REST | 说明 |
| --- | --- | --- |
| `list_plans` | `GET /api/plans` | `as_of` 选择季度，`category` 与 `q` 只筛选可用备件。返回日期范围、`hosts`、`installed`、`reviews`、`spares`、`plans`、`totals` 及 `unpriced` |
| `change_plan` | `POST /api/plans` | 见[季度清单请求](../skills/rollbook/SKILL.md#季度更新清单)。返回审计 ID、计划 `object_id` 和状态 |
| `list_monitors` | `GET /api/monitors` | 组合 `location_id`、`state`、`resolution`、`interface`、`min_usb_c_watts`，返回 `items` 设备数组。写入复用资产和提议接口，见[示例](../skills/rollbook/SKILL.md#显示器) |
| `list_parts` | `GET /api/parts` | 用 `host_id` 查已装配件，指定 `id` 返回单件历史。可组合 `id`、`category`、`state` 和 `q`，返回 `items`、分币种 `totals` 和 `unknown_purchases` |
| `save_part` | `POST /api/parts` | 与 CLI `rollbook save-part @request.json` 共用[请求格式](../skills/rollbook/SKILL.md#硬件配件) |
| `move_parts` | `POST /api/parts/moves` | 与 CLI `rollbook move-parts @request.json` 共用[流转请求](../skills/rollbook/SKILL.md#装拆与移装) |
| `search` | `GET /api/search?q=` | IP、域名、端口、名称、别名 |
| `get_asset` | `GET /api/assets/{id}` | 通用对象及关系 |
| `get_service` | `GET /api/services/{id-or-name}` | 宿主 IP、端口、入口、版本 |
| `list_by_host` | `GET /api/hosts/{id}/inventory` | 主机、服务、IP 与已装配件编号 |
| `list_by_network` | `GET /api/networks/{id}/inventory` | 网段 IP、设备、路由器 |
| `get_site` | `GET /api/sites/{id-or-name}` | 站点树、接入、网段 |
| `topology` | `GET /api/services/{id}/topology?depth=2` | 服务中心最多两层 |
| `list_outdated` | `GET /api/versions/outdated` | 版本落后列表 |
| `get_changes` | `GET /api/changes` | 变更历史，支持过滤 |
| `get_context` | `GET /api/contexts` | 默认不含过期，`archived=true` 查看归档 |
| `put_context` | `PUT /api/contexts/{id}` | 自己创建项；scope 默认到期策略 |
| `record_note` | `POST /api/notes` | 只追加 |
| `propose_change` | `POST /api/changes/proposals` | 待确认，含目标、diff、base_rev、reason |
| `update` | `PATCH /api/assets/{id}` | 直接写现有对象 |
| `list_unverified` | `GET /api/assets/unverified?after=` | 每页至多 100 个待核实目标，传回 `next_after` 继续 |
| `verify_evidence` | `POST /api/assets/{id}/verify-evidence` | 按采集时读取的版本核实独立证据 |
| `mark_verified` | `POST /api/assets/{id}/verify` | 人工标记，更新时间和操作者 |
| `check_versions` | `POST /api/versions/check` | 触发检查，不改 current 字段 |

网页专用：`POST /api/auth/login`、`POST /api/auth/logout`、`GET/POST/PATCH/DELETE /api/keys`、`POST /api/changes/{id}/approve`、`POST /api/changes/{id}/reject`、`DELETE /api/assets/{id}`（仅通过已批准删除提议）、`GET /api/backup/export?kind=catalog|full`、`POST /api/backup/import`、`GET /api/backup/imports`、`POST /api/backup/imports/{id}/approve|reject`。清册新增可由网页直接创建，或由 key 通过提议创建；直接写 key 若需新增，也必须携带 `base_rev:0` 并走同一审计路径。MCP 工具名保持 issue 清单，不另加管理工具。CLI `search/get/update/export/import` 分别调用对应 REST；import 为待确认提议。

## Agent 证据核实

### 一次运行

`rollbook unverified` 收齐待办 ID、类型和版本。范围仅含站点（`location.kind=站点`）、主机、服务，且尚未核实或上次核实早于 30 天前。不带 `after` 的网页 GET 仍按更新时间返回对象数组。带 `after=` 的首屏和 MCP `list_unverified({})` 返回 `{items, next_after, protocol, can_verify}`，按不可变 ID 升序取下一页。把非空 `next_after` 原样作为 `after`，直至空串。已完成的对象离开列表不影响下一页。运行中新增到游标之前的待办留到下次。

`rollbook verify-evidence` 使用已配置的 Rollbook 连接，先检查所有页面的 `protocol=evidence-v1` 和 `can_verify=true`。不满足时在取证前停止。逐项读取 `GET /api/assets/{id}` 的最新 rev、名称、状态和关联字段，再取证并本地比对，符合才向专用接口提交 `{rev,evidence}`。读取和提交时都将 ID 编码为单个路径段。例如 `location:region/hq` 写成 `location:region%2Fhq`，字面量 `%2F` 则写成 `%252F`。

服务端在同一事务中复查版本、范围、时效和事实，条件更新核实与修改元数据、递增 rev，并追加一条 `verify_evidence` 生效审计。相关对象及待确认提议保持原状。再次运行跳过已核实对象。保留原人工核实请求，人工入口拒绝混入 `evidence` 的请求。

待审配件流转（`move_parts.host_revs`）或硬件计划（`change_plan` 的 `host_id` 和 `host_rev`，含配件预留）依赖主机当前版本时，服务端在写入前暂缓该主机。REST 返回 HTTP 409 和 `code=pending_host_review`，MCP 返回同名错误码，CLI 将其记为该项的 `outcome`。主机保留在待核实列表，版本与核实信息不变，不生成核实审计。普通更名提议不触发暂缓，人工核实入口沿用原规则。

遇到 `pending_host_review` 时继续同批其他对象，本轮不再重试该主机，也不列入 `connection_help`。相关提议获批或驳回后，下次运行重新读取主机版本并取证。已经过期的主机版本不会阻止核实当前版本，审批仍严格检查提议中保存的版本。

### 只读来源

- 选用 `--inventory https://inventory.example.invalid/records` 对接已授权、按登记 ID 提供单条记录的清单 API。客户端只向指定端点发送 `GET /records?asset_id=service%3Ademo`，超时 5 秒，不跟随重定向。仅回环 IP 可用 HTTP。需要授权时从客户端环境变量 `ROLLBOOK_INVENTORY_TOKEN` 读取独立的只读 Bearer，清册 Key 只发给清册。
- 用 `--snapshot observations.jsonl` 回放相同格式的独立清单导出，每行一个对象，登记 ID 唯一。每轮重读文件，先识别登记 ID 再校验其余字段。同一 ID 的多条记录即使只有一条时间有效，也按 `invalid_snapshot` 保留待办。单条 HTTP 响应或文件行须小于 1 MiB。
- 两个选项可同时使用。在线来源断连、未找到记录或服务异常时可用快照补足。收到 HTTP 200 后正文传输中断也算断连。完整收到的无效 JSON 记为 `invalid_evidence`，不使用快照、不请求连接协助。已有在线观测的对象不会改用快照覆盖比对结果。来源拒绝授权直接单列。
- 下列三行分别展示一次 HTTP 成功响应的格式，也可构成一个快照。时间仅供说明，回放仍检查原采集时间。上游需已有独立登记映射，按清册规范枚举提供实际观测。禁止把清册导出当作来源，禁止刷新历史记录的时间来通过校验。

```jsonl
{"inventory_id":7,"record_id":40,"collected_at":"2026-12-15T10:04:00Z","asset_id":"location:site","type":"location","name":"站点甲","status":"在用","kind":"站点","city":"示例市"}
{"inventory_id":7,"record_id":41,"collected_at":"2026-12-15T10:04:00Z","asset_id":"host:one","type":"host","name":"一号","status":"在用","kind":"物理机","location_id":"location:rack"}
{"inventory_id":7,"record_id":42,"collected_at":"2026-12-15T10:04:00Z","asset_id":"service:demo","type":"service","name":"演示服务","status":"在用","host_id":"host:one"}
```

### 比对与失败处理

`asset_id` 和 `asset_type` 必须分别等于目标 ID 和类型，`facts` 中名称 `name` 和状态 `status` 必填。下表所有必填值和清册已记录的选填值均须非空且逐字一致。证据多报未登记的比对字段也拒绝。表外业务信息不在核实范围内。

| 对象 | 另需的事实 | 已登记时一并比对 |
| --- | --- | --- |
| 站点 | `kind=站点`，右列至少一项 | `city`、`region`、`timezone` |
| 主机 | `kind`、`location_id` | `parent_host_id`、`model` |
| 服务 | `host_id` | `kind`、`deploy_method` |

`observed_at` 取自 `collected_at`，使用 RFC 3339。以服务端时钟为准，最近 24 小时内且不得晚于当前时间或早于目标最近一次更新。来源引用限 `inventory:<清单编号>:<记录编号>` 或 `snapshot:<清单编号>:<记录编号>`，两个编号均为 1 至 18 位正整数。来源需能按编号、对象和时间追溯。审计保留主体及签发人、渠道、对象、基准版本、固定原因，`diff_json` 只含来源引用、采集及核实时间、比对一致的字段名和新版本。原始响应、观测值、授权和端点不进入审计。服务端校验事实与一致性，来源真实性依赖受信任的 write Agent 和独立清单。服务端不访问清单，不扫描、不远程执行、不增加调度。

版本冲突（HTTP 409，`code=conflict`）、证据过期（`stale_evidence`）、缺失（`missing_evidence`、`missing_facts`）、身份不符（`identity_mismatch`）和事实不符（`fact_mismatch`、`unexpected_facts`）均重新取最新对象和来源，禁止只换 rev 重放。每项至多三轮，轮间等待 100、200 毫秒。失败不写核实审计，结果留在本次输出。认证或权限不足（`permission_denied`、`source_denied`）、来源 HTTP 错误、格式错误与缺证均不列为断连。仅连续三轮连接失败且无可用替代记录的 ID 进入 `connection_help`。命令成功退出表示已生成报告，批次内仍可含未核实项。仅对该清单集中请求连接协助。

### MCP 调用与隔离验证

先检查 `tools/list`，只在服务端支持两个新工具且具有写入权限时执行。以下为一页一项的示例，提交时使用刚读取的版本与独立来源的当次观测。核实后用 `get_asset`、`get_changes` 和 `list_unverified` 回读。任何情况下都不回退到 `mark_verified` 或 `verify-batch`。

```jsonl
{"jsonrpc":"2.0","id":1,"method":"tools/list"}
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"list_unverified","arguments":{}}}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_asset","arguments":{"id":"service:demo"}}}
{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"verify_evidence","arguments":{"id":"service:demo","rev":3,"evidence":{"asset_id":"service:demo","asset_type":"service","source_ref":"inventory:7:42","observed_at":"2026-12-15T10:04:00Z","facts":{"name":"演示服务","status":"在用","host_id":"host:one"}}}}}
{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"get_changes","arguments":{"object_id":"service:demo"}}}
```

无需真实资产或预置凭据。测试使用临时 SQLite、回环 HTTP 和临时 JSONL。混合批次覆盖 15 个目标，首次核实 7 个，保留 8 个，重复执行写入 0 个。游标测试边核实边翻页，检查 507 个目标没有遗漏。`TestEvidencePendingHostBatch` 单独验证 4 项中仅暂缓 1 台主机，提议处理后重跑只核实该主机。

```sh
go test -v -count=1 -run 'TestEvidence|TestToolsAndREST' ./cmd/rollbook ./internal/catalog ./internal/mcp
```

脱敏输出节选如下。

```json
{
  "items": [
    {"id":"service:conflict","rev":1,"outcome":"fact_mismatch","attempts":3},
    {"id":"service:denied","rev":1,"outcome":"source_denied","attempts":1},
    {"id":"service:offline","rev":1,"outcome":"unreachable","attempts":3},
    {"id":"service:race","rev":3,"outcome":"verified","attempts":2},
    {"id":"service:temporary","rev":2,"outcome":"verified","attempts":2}
  ],
  "verified": 7,
  "connection_help": ["service:offline"]
}
```

## 页面

全局搜索、按主机/站点/网段浏览、服务详情、以服务为中心的两层拓扑、有新版本/待确认/待核实列表、key 管理与导入导出。待确认逐条展示字段差异、原值、新值、提议者、依据和当前 rev；批准前再次校验冲突。所有网页操作走同一 REST 应用服务。仅渲染 Markdown 安全子集，URL 协议仅允许 http/https 等明确白名单，避免脚本注入。

## 版本检查

每个 service 的 `upstream_json` 明确 `provider`（`github_releases`、`docker_hub`、`endoflife_date`）与仓库/镜像/产品标识。每日定时一次，启动时对过期或未检查项补查；单实例 SQLite 租约避免重复任务。并发、超时、重试和速率限制有界；上游失败保留上次最新值，记录错误供页面显示。只更新 `latest_version/latest_source/latest_url/eol_date/checked_at`，不改 current、pinned 或其他清册字段。版本比较保留原始字符串，并针对各源按发布日期/规范版本排序；无法可靠比较时显示“需人工确认”，不误报落后。配置上游的服务在成功响应后 24 小时内有 `checked_at`，失败明确标示并可手动重试。GHCR 后续再做。

## YAML 备份与恢复

YAML v1 包含 `schema_version`、`kind`（`catalog` 或 `full`）、`exported_at` 与 `tables`。`tables` 按固定表名列出完整行，保留对象 ID、rev、审计字段、依赖和入口链。`catalog` 只含清册；`full` 增加 `users` 和 `api_keys` 的密码哈希、key 哈希与元数据。两种格式均不含明文 key、密码、session 或待导入文件。凭据只保存 vault 与 item_ref。示意：

```yaml
schema_version: 1
kind: catalog
exported_at: "2026-11-11T00:00:00Z"
tables:
  objects:
    - id: host:multica-server
      type: host
      name: Multica 服务端
      rev: 1
      # 其余公共字段照数据库列名保留
  hosts:
    - id: host:multica-server
      kind: 物理机
      location_id: location:beijing
  # 其余清册表逐一列出；空表为 []
```

本机启动时及每 24 小时将完整备份写到数据库同目录的 `rollbook-latest.yaml`：先写权限 0600 的临时文件，fsync 后原子重命名。只读 key 可通过 CLI/REST 导出清册；完整备份仅限网页用户。CLI 导入需提议或直接写 key，提交后仅生成待确认项；网页用户查看对象数和关系数并批准，key 无法批准或直接恢复。网页用户也可提交完整备份。恢复先在私有临时目录的数据库解析和校验版本、列、秘密、外键、CIDR、引用及依赖环，再在正式库的单一事务中替换数据并重建 FTS。失败回滚旧库；成功清除全部 session。未知 `schema_version` 拒绝，格式演进需显式迁移。

## 测试与交付

单元测试覆盖 CIDR 最长前缀、关系环、版本比较、秘密检测；SQLite 集成测试覆盖迁移、FTS 与 IP 搜索、rev 冲突、审计事务、context 过期归档、YAML 往返与失败回滚。HTTP/MCP/CLI 端到端测试使用 issue 示例数据逐条验证 16 条验收标准，尤其是 key 级别、即时吊销、管理员接口 403、`get_service("Overleaf")` 和搜索 `126`。CI 执行 `go test ./...`、前端构建与镜像构建/推送 GHCR；不含部署。每个实施 PR 交测试审查独立验收，CI 通过后由测试审查 squash 合并 main；失败退回工程师。任何人不得直接推 main。

## 浏览与搜索的派生站点字段

`/api/browse` 与 `/api/search` 返回只读展示摘要：`site_id`、`site_name`、`kind`、`primary_ip`、`host_id`、`host_name`、`services`、`endpoints`。`site_id` 总是沿对象所属位置的 `parent_id` 链向上找到的首个 `kind=站点` 的位置 ID；机柜和房间自身不能当作站点。主机、网段与网络接入取各自 `location_id`，IP 和服务先取宿主的 `location_id`，入口先取服务的宿主。找不到站点时省略该字段。位置父链有环时停止遍历。后续拓扑站点筛选应复用此约定。

主 IP 按地址排序取该主机登记的第一条 IP，服务沿用宿主主 IP。`services` 是宿主上的服务名称，`endpoints` 只含无用户信息的 HTTP(S) URL；凭据、密钥及其他私有字段不进入摘要。以上字段不落库，也不修改备份 YAML。
