# 更新记录

按 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 分类，依据各 Release、tag 区间和已合并 PR 编写。公开 Release 从 v0.3.0 开始；另有 `v0.0.1` tag，但无对应 Release。未发现 v0.1.0、v0.2.0 的发布证据，不为其编造条目。

## [v0.18.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.18.0)

附注标签（annotated tag）`v0.18.0` 的对象 SHA 为 `939964443e3c059fb447580d013c0d6a3c3c1e9f`，解引用至 [`8ba87cfb9859c086591e45c7393998d87ff2d24e`](https://github.com/CosmoGao/rollbook/commit/8ba87cfb9859c086591e45c7393998d87ff2d24e)。[Build #52097515594](https://github.com/CosmoGao/rollbook/actions/runs/52097515594) 的 `test` 与 `publish` 均通过。[正式产物核验记录](docs/release-notes-v0.18.0.md#正式产物核验)通过独立文档 PR 补入后续 `main`，原标签保持不变。推送 tag 仅发布镜像与 Release，不会自动升级现有实例。

- GHCR 双架构镜像的 [manifest、image config 摘要与 OCI 标签](docs/release-notes-v0.18.0.md#容器镜像)均已核验。部署请固定 `ghcr.io/cosmogao/rollbook:v0.18.0@sha256:b46d225391fbcb46ff56c6df7f1156acf5a0bfc83c2a43610218f34c9e503862`。
- 六个平台的 CLI 归档与 `install.sh` 均通过 [`SHA256SUMS` 校验](docs/release-notes-v0.18.0.md#cli-与安装脚本)。`linux/amd64` 实测输出 `rollbook v0.18.0 (8ba87cf)`，独立试装结果与归档内二进制一致。

[`v0.17.0..v0.18.0`](https://github.com/CosmoGao/rollbook/compare/v0.17.0...v0.18.0) 中，[#102](https://github.com/CosmoGao/rollbook/pull/102)（`76f82be`）仅回写 [v0.17.0 正式产物证据](docs/release-notes-v0.17.0.md#正式产物核验)。[#104](https://github.com/CosmoGao/rollbook/pull/104)（`8ba87cf`）仅归档本版发布文档。两者均不计入本版新增功能或修复。

### 新增

- [#103](https://github.com/CosmoGao/rollbook/pull/103)（`2159628`）**预览并一键永久删除服务所属记录与多层笔记**。在网页「资产 → 服务 → 详情 → 更多 → 删除」填写原因并点击「预览删除范围」。服务端列出服务本身、所属端口、访问入口、版本及各层附属笔记。从端口、访问入口或版本详情发起时，仅包含该记录及其各层笔记，不向上删除服务。清单按资产分组显示名称、编号和状态，展开「笔记明细」可核对笔记编号与创建时间。
- **防止误删**。预览与「永久删除 N 条」分列，忽略同一次连击的后续点击，提交期间防止重复操作。清单可独立滚动，右侧「取消」在显示预览时默认获得焦点。确认发生冲突时，弹窗清空过期清单、保留原因并聚焦错误提示，重新预览后焦点回到「取消」。
- **仅限网页登录会话**。`POST /api/changes/delete-preview` 和 `POST /api/changes/delete-confirm` 沿用同源与 CSRF 校验，拒绝所有 API Key。手工依赖、其他入口的反代链、凭据引用、上下文引用或清单对象的待审提议都会阻止整批删除。仅无阻塞时预览才返回摘要 `snapshot`。
- **整批提交与逐条审计**。明确确认「永久删除 N 条」后，服务端在同一事务内重算范围和摘要，并发变更导致冲突时返回 HTTP `409`。校验通过后清理自动依赖，从叶到根删除记录及搜索索引，逐条写入删除原因和根对象编号。任一步失败整批回滚。自动依赖不计入 N，宿主机、其他服务、共用网关和凭据均保留。功能 PR 同步更新了内嵌 `web/dist/`、[设计文档](docs/design.md#服务及附属记录的整批删除)和[中文](README.md#网页使用)、[英文](README.en.md#web-ui) README。

### 升级与回退

相对 `v0.17.0` **无新增数据库迁移**，最新迁移仍为 `022_hardware_plans.sql`。用户认证流程、pepper 与密钥方案、单条删除和 Agent 提议审批权限均未改变。从 `v0.15.0` 或更早版本跨版升级仍会执行 `018 → 022` 的四个不可逆前向迁移。**严禁用 `v0.15.0` 或更早镜像打开已迁移至 `022` 的数据库。**

- 升级前停服并确认写入已停止。对完整 `/data`（含 SQLite 主库及现存的 `-wal`、`-shm`）与独立 `/backups` 分别做文件级冷快照，成套保留原配置、`.env`、`ROLLBOOK_AUTH_PEPPER` 或 `ROLLBOOK_AUTH_PEPPER_FILE` 指向的文件及身份源密钥材料，在隔离环境验证恢复。`full` YAML 不含页面加密保存的身份源凭据，不能替代冷快照。
- [回退至 `v0.17.0`](docs/release-notes-v0.18.0.md#回退到-v0170) 时先停服并另存升级后数据，成套恢复升级前的冷快照、配置与密钥，再启动官方固定镜像 `ghcr.io/cosmogao/rollbook:v0.17.0@sha256:2750b7db16e514a597a8b970e8a09ed956d34e3c7dffec3ca62eca97ca16120b`。

## [v0.17.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.17.0)

附注标签（annotated tag）`v0.17.0` 的对象 SHA 为 `fd09a1f5b4e523d50f34823495d3a9224e485989`，解引用至 [`eabdc517b75b0b1214970935e1c321d777450865`](https://github.com/CosmoGao/rollbook/commit/eabdc517b75b0b1214970935e1c321d777450865)。[Build #51801573794](https://github.com/CosmoGao/rollbook/actions/runs/51801573794) 的 `test` 与 `publish` 均通过。[发布说明与核验记录](docs/release-notes-v0.17.0.md) 通过独立文档 PR 补入后续 `main`，原标签保持不变。推送 tag 仅发布镜像与 Release，不会自动升级现有实例。

- GHCR 双架构镜像的 [manifest、image config 摘要与 OCI 标签](docs/release-notes-v0.17.0.md#容器镜像)均已核验。部署请固定 `ghcr.io/cosmogao/rollbook:v0.17.0@sha256:2750b7db16e514a597a8b970e8a09ed956d34e3c7dffec3ca62eca97ca16120b`。
- 六个 CLI 归档与 `install.sh` 均通过 [`SHA256SUMS` 校验](docs/release-notes-v0.17.0.md#cli-与安装脚本)。`linux/amd64` 实测输出 `rollbook v0.17.0 (eabdc51)`，独立试装结果与归档内二进制一致。

[`v0.16.1..v0.17.0`](https://github.com/CosmoGao/rollbook/compare/v0.16.1...v0.17.0) 中，[#98](https://github.com/CosmoGao/rollbook/pull/98)（`f82d899`）仅回写 `v0.16.1` 正式产物证据。[#101](https://github.com/CosmoGao/rollbook/pull/101)（`eabdc51`）仅归档 `v0.17.0` 发布文档，两者均不计入本版功能或修复。

### 新增

- [#99](https://github.com/CosmoGao/rollbook/pull/99)（`90b5d77`）**分页查询待核实资产**。REST `GET /api/assets/unverified?after=...`、MCP `list_unverified` 和 CLI `rollbook unverified` 按 ID 游标读取全部未核实或上次核实已超过 30 天的站点、主机和服务。每页最多 100 项，避免 500 条截断和边核实边翻页时漏项。网页不带 `after` 仍能全量读取。REST 路径逐段解码，区分 ID 中的斜杠与字面量 `%2F`。
- **按独立证据批量核实**。REST `POST /api/assets/{id}/verify-evidence`、MCP `verify_evidence` 和 CLI `rollbook verify-evidence [--inventory HTTPS地址] [--snapshot JSONL文件]` 仅允许 `write` 级 Agent Key 执行证据核实。`read`、`propose` 不提权，任何 Key 均不能代批。`verify`、`mark_verified` 和 `verify-batch` 保留人工核实路径，拒绝夹带 `evidence`。
  - 服务端在同一事务内复核目标 ID、类型、`rev`、已登记的规范事实与来源引用（`^(inventory|snapshot):<id>:<id>$`，两个 `<id>` 分别代表清单编号和记录编号，均为 1 至 18 位正整数）。观测时间须在最近 24 小时内，不早于对象 `updated_at`，也不晚于服务端当前时间。
  - CLI 至少选用一个授权来源，可用独立只读清单（可选 `ROLLBOOK_INVENTORY_TOKEN`）和本地 JSONL 备用快照。每项最多尝试三轮，仅将持续断连且没有可用替代记录的对象汇总到 `connection_help`。
- [#100](https://github.com/CosmoGao/rollbook/pull/100)（`07a6fce`）**保护待审硬件提议**。待审配件流转 `move_parts` 或硬件计划 `change_plan`（含备件预留）依赖主机当前 `rev` 时，服务端在证据核实事务内暂缓该主机，返回 `409 pending_host_review`。主机不升 `rev`，不写成功审计，不列入 `connection_help`，其余对象继续处理。待人工批准或驳回后，下次运行重读版本并重新取证。
- **网页可回读核实依据**。`/changes` 将 `verify_evidence` 显示为「Agent 证据核实」或 “Agent evidence check”，列出脱敏来源引用、采集时间、`base_rev → rev` 和比对一致的字段名。凭据和原始响应不入库。功能 PR 同步更新了内嵌 `web/dist/`、[设计文档](docs/design.md#agent-证据核实)、[Agent Skill](skills/rollbook/SKILL.md#agent-证据核实) 和[中文](README.md#agent-批量核实资产)、[英文](README.en.md#batch-verification-by-agents) README。

### 升级与回退

相对 `v0.16.1` **无新增数据库迁移**，最新迁移仍为 `022_hardware_plans.sql`。用户认证流程、pepper 与密钥方案、审批权限均未改变。从 `v0.15.0` 或更早版本跨版升级仍会执行 `018 → 022` 的四个不可逆前向迁移。**禁止用 `v0.15.0` 或更早镜像打开已迁移至 `022` 的数据库。**

- Agent 证据核实需要配套的 `v0.17.0+` CLI 与服务端。旧版服务端缺少 `evidence-v1` 能力时，CLI 在取证和写入前停止。
- 升级前停服并确认写入已停止。对完整 `/data`（含 SQLite 主库及现存的 `-wal`、`-shm`）与独立 `/backups` 做文件级冷快照，成套保留原配置、`.env`、`ROLLBOOK_AUTH_PEPPER` 或 `ROLLBOOK_AUTH_PEPPER_FILE` 指向的文件及身份源密钥材料，在隔离环境验证恢复。`full` YAML 不含页面加密保存的身份源凭据，不能替代冷快照。
- [回退至 `v0.16.1`](docs/release-notes-v0.17.0.md#回退到-v0161) 时先停服并另存升级后数据，成套恢复升级前的冷快照、配置与密钥，再启动官方固定镜像 `ghcr.io/cosmogao/rollbook:v0.16.1@sha256:289651388355fa7f4d95d0d7a74b0d83f84cc7bceb7d476a4e10fb12aea4b192`。

## [v0.16.1](https://github.com/CosmoGao/rollbook/releases/tag/v0.16.1)

正式附注标签（annotated tag）`v0.16.1` 的对象 SHA 为 `09eff0550c7a38af625ba3aaa8158e1d77f51357`，解引用至 [`066b80a46c7829e840482324e415e0cb96e478e4`](https://github.com/CosmoGao/rollbook/commit/066b80a46c7829e840482324e415e0cb96e478e4)。[Build #51708496714](https://github.com/CosmoGao/rollbook/actions/runs/51708496714) 的 `test` 和 `publish` 均通过。[发布说明与核验记录](docs/release-notes-v0.16.1.md) 通过独立文档 PR 补入后续 `main`，原标签保持不变。推送标签仅发布镜像与 Release，不会自动升级现有实例。

- GHCR 双架构镜像已核对[各平台摘要与 OCI 标签](docs/release-notes-v0.16.1.md#容器镜像)。部署请固定 `ghcr.io/cosmogao/rollbook:v0.16.1@sha256:289651388355fa7f4d95d0d7a74b0d83f84cc7bceb7d476a4e10fb12aea4b192`。
- 六个 CLI 归档与 `install.sh` 均通过 [`SHA256SUMS` 校验](docs/release-notes-v0.16.1.md#cli-与安装脚本)。`linux/amd64` 实测输出 `rollbook v0.16.1 (066b80a)`，独立试装结果与归档内二进制一致。

[`v0.16.0..v0.16.1`](https://github.com/CosmoGao/rollbook/compare/v0.16.0...v0.16.1) 中仅 [#96](https://github.com/CosmoGao/rollbook/pull/96)（`a5a9bc3`）包含本版修复。[#95](https://github.com/CosmoGao/rollbook/pull/95)（`58ff8aa`）仅回写 `v0.16.0` 正式产物证据，[#97](https://github.com/CosmoGao/rollbook/pull/97)（`066b80a`）仅归档本版发布文档，两者均不计入本版功能或修复。

### 修复

- **宽屏下各页主栏统一居中**，共用 `#view-root.content-inner` 容器，按 `--content-max` 限宽。详情页的基本字段、变更记录不再偏左，各页左右边距一致。
- **窄屏下长名称可换行，页签和筛选栏随宽度重排**，避免横向溢出。隐藏表头与读屏提示留在主滚动区内，滚到底后顶栏与侧栏保持固定。将字段样式限定到 `.kv > span`，恢复字段值颜色并对齐标签与值的基线。页签通过 `scroll-margin` 为焦点框留出空间，矮视口下也能用 Tab 到达编辑弹窗的末项、取消和保存按钮。
- **直接打开或刷新资产页不再返回 404**。`/assets/sites`、`/assets/services`、`/assets/networks` 与原有的 `/assets/hosts` 均进入对应列表。未知静态资源仍返回 404。该修复同步更新了内嵌的 `web/dist/`，并补充了路由单测和浏览器回归测试。

### 升级与回退

相对 `v0.16.0` **无新增数据库迁移**，最新迁移仍为 `022_hardware_plans.sql`。REST、MCP、CLI 协议、权限模型、认证流程和密钥方案均未改变。从 `v0.15.0` 或更早版本跨版升级仍须执行 `018 → 022` 的四个不可逆前向迁移。**禁止用 `v0.15.0` 或更早镜像打开已迁移至 `022` 的数据库。**

- 升级前停服，确认写入已停止。对完整 `/data`（含 SQLite 主库及现存的 `-wal`、`-shm`）和独立 `/backups` 做文件级冷快照，成套保留原配置、`.env`、`ROLLBOOK_AUTH_PEPPER` 或 `ROLLBOOK_AUTH_PEPPER_FILE` 指向的文件及身份源密钥材料，在隔离环境验证恢复。`full` YAML 不含页面加密保存的身份源凭据，不能替代冷快照。
- [回退至 `v0.16.0`](README.md#升级和回退) 时先停服并另存升级后数据，成套恢复升级前的冷快照、配置与密钥，再启动官方固定镜像 `ghcr.io/cosmogao/rollbook:v0.16.0@sha256:55388cc902970f6cde1fac6d486d0ab588222b94787793a2edc6252e6de98156`。

## [v0.16.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.16.0)

本版覆盖 `v0.15.0..v0.16.0` 的六个 PR。[#89](https://github.com/CosmoGao/rollbook/pull/89) 仅回写上一版产物证据，[#94](https://github.com/CosmoGao/rollbook/pull/94) 归档本版发布文档。四项功能见下文。

正式 annotated tag `v0.16.0` 解引用至 [`dcbeefc0907e0a759bb3a3d9f0ba17ab2b1fe8ee`](https://github.com/CosmoGao/rollbook/commit/dcbeefc0907e0a759bb3a3d9f0ba17ab2b1fe8ee)。[发布说明与核验记录](docs/release-notes-v0.16.0.md) 在发布后补入，原 tag 保持不变。发布不会自动升级现有实例。

- GHCR 双架构镜像的版本与提交标签均已核对。部署请固定 `ghcr.io/cosmogao/rollbook:v0.16.0@sha256:55388cc902970f6cde1fac6d486d0ab588222b94787793a2edc6252e6de98156`。
- 六个平台的 CLI 归档与 `install.sh` 均通过 `sha256sum -c SHA256SUMS` 校验。`linux/amd64` 实测输出 `rollbook v0.16.0 (dcbeefc)`。

### 新增

- [#90](https://github.com/CosmoGao/rollbook/pull/90) **硬件配件与套装采购**（`019_parts.sql`）。按实物建档，按类别、型号、规格、状态和存放位置筛选库存。套装分件编号，按采购去重、分币种精确汇总十进制实付金额，区分未知与零。保修优先采用明确截止日，按月推算遇目标月无同日时取月末。
- [#91](https://github.com/CosmoGao/rollbook/pull/91) **装拆、换板与退役**（`020_part_moves.sql`）。从实体设备查已装件和槽位，从配件追溯装拆、移装、送修、返库与退役。单件只能装在一处，同设备非空槽位唯一。换主板逐件核对去向与沿用槽位，保留主机 ID、IP 和服务关系。临时停用保留装机关系，整机永久退役须逐件确认去向。
- [#92](https://github.com/CosmoGao/rollbook/pull/92) **独立显示器档案**（`021_monitors.sql`）。按位置、使用状态、分辨率、接口和最低 USB-C 供电功率筛选，记录采购、保修及更换计划。「其他设备」须显式补录，保留原编号与历史。待审流转会阻止补录。无 IP 时可移至未归属站点的位置。有 IP 时，位置或网段变更在保存、提议和批准时均检查绑定冲突，合并和恢复遇冲突整批回滚。
- [#93](https://github.com/CosmoGao/rollbook/pull/93) **季度更新清单**（`022_hardware_plans.sql`）。分开复核 90 天内过保、本季度计划更换和可用库存。人工确认沿用与备件预留，装入目标机即兑现，取消计划、送修或退役会释放预留。按实际缺口和预计新购单价分币种核算预算，未知单价单列待估。整机退役的单项和批量审批均提示影响，确认一次即取消批准时该机的全部计划并释放预留。

REST、MCP 和 CLI 均可查询和提交变更提议。即使使用 `write` 级 Key，预留备件和整机永久退役也须网页批准。清册与完整备份保留新增档案及历史，恢复前核对预留审计、确认时规格和后续流转。

### 升级与回退

从 `v0.15.0` 升级会执行上述四个不可逆的 SQLite 前向迁移（`018 → 022`）。其中 `021` 重建 `hosts` 并在提交前校验外键。**禁止用 `v0.15.0` 或更早镜像打开已迁移至 `022` 的数据库。**

- 升级前停服，完整冷备 `/data`（SQLite 主库及现存的 `-wal`、`-shm`）与独立 `/backups`，保存原 `.env`、`ROLLBOOK_AUTH_PEPPER` 或 `ROLLBOOK_AUTH_PEPPER_FILE` 指向的文件及身份源密钥材料，在隔离环境验证可恢复性。
- 旧版 `catalog` 和 `full` YAML 缺少硬件表，覆盖恢复会清空后来新增的硬件数据。`full` 也不含页面加密保存的身份源凭据，不能替代文件级冷快照。
- [回退](README.md#升级和回退)时先停服并另存升级后的数据，成套恢复升级前的冷快照、配置和密钥，再启动 `ghcr.io/cosmogao/rollbook:v0.15.0@sha256:799f491e33adf5dd00370ce89511ba619248c94e297f099fd887edf68eb3c6f6`。

## [v0.15.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.15.0)

本节归档 `v0.14.0..v0.15.0` 的已合并 [#80](https://github.com/CosmoGao/rollbook/pull/80)、[#81](https://github.com/CosmoGao/rollbook/pull/81)、[#82](https://github.com/CosmoGao/rollbook/pull/82)、[#83](https://github.com/CosmoGao/rollbook/pull/83)、[#84](https://github.com/CosmoGao/rollbook/pull/84)、[#85](https://github.com/CosmoGao/rollbook/pull/85)、[#86](https://github.com/CosmoGao/rollbook/pull/86)、[#87](https://github.com/CosmoGao/rollbook/pull/87) 与发布文档 [#88](https://github.com/CosmoGao/rollbook/pull/88)；其中 [#80](https://github.com/CosmoGao/rollbook/pull/80) 仅为 `v0.14.0` 正式发布产物证据回写，[#88](https://github.com/CosmoGao/rollbook/pull/88) 为本版发布文档归档，均不是本版功能变更。正式 annotated tag `v0.15.0` 解引用提交为 `46ccc86bcdfbbfc0e0272206a8e8c1b95dc67f1c`；[Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.15.0)、多架构镜像与六平台 CLI 产物均已核验。正式镜像针：`ghcr.io/cosmogao/rollbook:v0.15.0@sha256:799f491e33adf5dd00370ce89511ba619248c94e297f099fd887edf68eb3c6f6`。CI 推 tag 仅发布镜像与 Release，不自动触碰生产宿主机；正式发布不等于现网已部署。本段发版后证据回写位于后续 `main`，不在不可变的 `v0.15.0` tag 内。详见[发布说明](docs/release-notes-v0.15.0.md)。

### 新增

- 新增真正的 `⌘K` / `Ctrl+K` 悬浮 Command Palette 命令面板（基于 Radix Dialog 焦点管理）：在已登录工作台任意页通过快捷键或点击桌面/移动端顶栏搜索入口唤起，空输入态提供 12 项快捷导航与 2 项高频动作（登记资产、切换浅/深主题），输入关键词后防抖 160ms 实时检索资产，支持完整键盘 `↑/↓/Enter/Esc` 导航及携带查询词直达 `/search` 完整搜索页（[#86](https://github.com/CosmoGao/rollbook/pull/86)）。
- 拓扑页新增右侧检视抽屉（Inspector Drawer）：点击任意站点、主机、实例、服务或入口节点即可滑出检视面板，展示类型与类别徽标、所属站点/上级宿主、可一键复制的等宽 IP 或安全 HTTP/HTTPS 访问 URL、可点选切换的直接子资产列表，以及「打开资产详情」「查看访问链」「查看影响面」「在拓扑中聚焦」操作入口；窄屏 `<768px` 自适应为底部抽屉且支持 `Escape` 退出（[#86](https://github.com/CosmoGao/rollbook/pull/86)）。
- 按 `docs/frontend-standard` §14.7 新增 Rollbook 项目级视觉令牌覆盖 `web/src/styles/brand-overrides.css`、WCAG 2.x 对比度实算校验脚本 `scripts/validate-brand-tokens.py` 及[项目视觉覆盖记录](docs/brand-overrides.md)，并替换历史墨绿图标为全新石板蓝几何图形标（`web/public/icon.svg`、`icon-192.png`、`icon-512.png`、`BrandMark`）（[#85](https://github.com/CosmoGao/rollbook/pull/85)）。

### 改进

- 系统设置统一至 `/settings`，七个分组（本地登录、LDAP / LDAPS、通用 OIDC、飞书、账号与绑定、认证审计、备份与恢复）支持 `?section=` 深链与无弹窗草稿保留切换，并修正二级导航、表单和备份预览布局；个人设置（`/settings/personal`）重构为「账号信息」「界面偏好」「邮箱与飞书」「安全与会话」四个区块，保留 `/settings/personal` 飞书绑定回调（[#81](https://github.com/CosmoGao/rollbook/pull/81)、[#83](https://github.com/CosmoGao/rollbook/pull/83)）。
- 全面升级应用壳与登录页呈现：侧栏增补「变更与上下文」（页内切换最近变更 `/changes` 与共享上下文 `/contexts`），桌面顶栏收口为搜索入口（含 `<kbd>⌘K</kbd>`）、单键主题切换与右上角头像偏好菜单（三态主题、中英语言切换、个人设置、改密与退出），移动端压缩为 2 行紧凑顶栏并保证 44px 触控目标与零横向溢出；登录页升级本地/LDAP 分段控制器、第三方登录分隔线与图标及紧凑顶栏控件（[#83](https://github.com/CosmoGao/rollbook/pull/83)、[#84](https://github.com/CosmoGao/rollbook/pull/84)、[#85](https://github.com/CosmoGao/rollbook/pull/85)）。
- 全站核心业务视图等宽排版、去重与交互提档：IP、CIDR、端口、版本、对象 ID 与时间戳统一等宽 `tabular-nums` 排版与一键复制；总览移除重复搜索框与快捷卡片并改用轻文字链；资产维护补齐页签数量、1px 主机导轨树与 390px 响应式卡片行；详情页将破坏性操作收口至「更多操作」溢出菜单；搜索页去除首卡跨列拉伸并新增动态类型筛选芯片；Agent 接入页将配置瀑布收口为 5 客户端 Tab 切换与内置复制按钮（[#84](https://github.com/CosmoGao/rollbook/pull/84)）。
- 拓扑页去除站点卡片写死高度与每台主机下方的全宽粗框「查看」按钮，改为按内容自适应尺寸与紧凑节点卡片（名称、类别、等宽 IP、子实例/服务计数与轻量展开按钮），并打磨 ReactFlow 浅/深双主题边高亮、Controls、MiniMap 与边标签表现（[#86](https://github.com/CosmoGao/rollbook/pull/86)）。
- 资产新建/编辑表单重构为「基本信息」「位置与归属」「进阶设置」三段清晰分组，将技术 `ID` 字段降级至进阶设置折叠区（保留自动 slug 生成与手动修改），移除裸黑 `*` 改用语义「必填」标签，保持底栏不遮挡与字段级 JSON 校验（[#86](https://github.com/CosmoGao/rollbook/pull/86)）。
- 待处理提案差异列表升级为结构化新旧值视觉 Diff 对比（旧值柔和红底删除线 `→` 新值柔和绿底高亮，技术字段采用等宽排版），保留冲突字段警示、审批 `rev` 冲突校验与批量操作反馈（[#86](https://github.com/CosmoGao/rollbook/pull/86)）。

### 修复

- 彻底重构前端样式架构：废除单行压缩的 `web/src/base.css`，拆分 5 个分层样式模块并将全站 `!important` 清零，媒体查询断点收口至 `1199px` / `767px` 两档及标准能力查询；全站 14 处原生 `confirm`/`prompt` 弹窗替换为焦点可访问的 Radix Dialog（[#83](https://github.com/CosmoGao/rollbook/pull/83)）。
- 清零全站 UI 工艺与对比度缺陷：修复绑定表单「允许登录」复选框被全宽规则拉宽变形（[#82](https://github.com/CosmoGao/rollbook/pull/82)）、深色模式链接/面包屑对比度不足（统一走 `--color-link` 实算 ≥ 4.5:1）、Webhook 提醒表单破版、ReactFlow 暗色 Controls/水印/边标签漏白、危险按钮被 `.row button` 覆写及 `.status-badge` 语义色调缺失（[#83](https://github.com/CosmoGao/rollbook/pull/83)）。
- 修复搜索页 `.search-box` 聚焦态高度塌陷并在离开 `/search` 时清空顶栏搜索词恢复默认占位文案；补全 `mark_verified`、`record_note`、`put_context`、`host_offline`、`host_restore`、`revoke_key` 等后端审计操作名与待处理提案冲突字段（`fields.*`）的中英文映射，消除裸露原始键（[#87](https://github.com/CosmoGao/rollbook/pull/87)）。
- [#80](https://github.com/CosmoGao/rollbook/pull/80) 仅回写上一正式版 `v0.14.0` 的产物证据，不是本版功能变更。

### 升级注意事项

- 经源码复核确认，相对 `v0.14.0` 全部改动均位于前端、静态图标、校验脚本与文档，**无新增数据库迁移**（最新迁移仍为 `018_feishu_email.sql`）、**无 Go 后端 API、权限模型或密钥方案变更**；不修改现网登录策略或身份源开关。
- 升级前仍须停服，保存包含 SQLite 数据库及 `-wal`、`-shm` 的完整 `/data` 文件级快照，另存独立使用的 `/backups` 卷；保留原 `.env`、环境变量、`ROLLBOOK_AUTH_PEPPER` 或 `_FILE` 文件、身份源环境变量或 `_FILE` 文件以及认证配置加密所需密钥材料，并在隔离环境验证快照可恢复。完整 YAML 不含页面身份源凭据，不可替代文件级快照。
- 回退时先停服，恢复升级前完整 `/data` 与独立 `/backups` 快照及当时的配置与密钥，再启动上一正式镜像 `ghcr.io/cosmogao/rollbook:v0.14.0@sha256:5b116dabebd401bcda38197db329680f7ca05fc2c277fd9f4ecb6998f39a01bc`。原 pepper 丢失或更换会导致页面凭据无法解密，须先在本机运行 `rollbook auth local-login enable` 保留恢复入口，再重新填写页面凭据。
- 生产环境升级请固定已核验的正式多架构镜像针 `ghcr.io/cosmogao/rollbook:v0.15.0@sha256:799f491e33adf5dd00370ce89511ba619248c94e297f099fd887edf68eb3c6f6`，严禁使用 `main`、`latest` 或 `sha-*` 镜像；CI 推 tag 仅发布镜像与 Release，不自动触碰生产宿主机，正式发布不等于现网已部署。

## [v0.14.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.14.0)

本节归档 `v0.13.0..v0.14.0` 的 [#76](https://github.com/CosmoGao/rollbook/pull/76)、[#77](https://github.com/CosmoGao/rollbook/pull/77)、[#78](https://github.com/CosmoGao/rollbook/pull/78)。正式 tag 解引用提交为 `29a4ddb62d018a08efa161cbad67bf22d0eeb753`；[Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.14.0) 与镜像、CLI 产物均已核验。正式镜像针：`ghcr.io/cosmogao/rollbook:v0.14.0@sha256:5b116dabebd401bcda38197db329680f7ca05fc2c277fd9f4ecb6998f39a01bc`。发版不等于部署。详见[发布说明](docs/release-notes-v0.14.0.md)。

### 新增

- 个人设置可登记本地账号邮箱并发起飞书授权绑定；认证设置的账号列表可编辑邮箱。飞书登录在尚无主体绑定时，仅可用飞书返回的邮箱唯一匹配已启用的现有用户并原子绑定；缺失、无匹配或不唯一时不自动开户、不发会话，可先本地登录再绑定。已有允许的稳定主体绑定优先；邮箱指向其他用户、主体已归属他人、禁用绑定或停用用户均拒绝静默重绑或绕过（[#77](https://github.com/CosmoGao/rollbook/pull/77)）。

### 修复与验证

- HEADER 桌面和窄屏搜索、主题控件的强制颜色焦点验收稳定：保留 `forcedColors: active` 下外层 `outlineStyle=solid`、`outlineOffset=0px` 的断言（[#78](https://github.com/CosmoGao/rollbook/pull/78)）。
- [#76](https://github.com/CosmoGao/rollbook/pull/76) 仅补齐上一正式版 `v0.13.0` 的发版后文档与 Release 链接，不是本版新功能。

### 升级注意事项

- 相对 `v0.13.0`，前向迁移 `018_feishu_email.sql` 为 `users` 添加 `email`，建立非空邮箱的规范化唯一索引，并为 `auth_pending` 添加 `purpose`、`user_id`、`session_hash`。飞书绑定与登录用 `state` 和 `purpose` 隔离。邮箱自动匹配依赖飞书应用已启用并发布 `contact:user.email:readonly` 权限；缺权限或上游不返回 `data.email` 时无唯一匹配，不发会话，可本地登录后使用绑定按钮。这不是正式发版阻塞条件。未引入新的 pepper 或密钥方案；认证后端与页面绑定流程已有变化。
- 升级前停服，保存包含 SQLite 数据库及 `-wal`、`-shm` 的完整 `/data` 文件级快照，另存独立使用的 `/backups` 卷；保留原环境配置、`ROLLBOOK_AUTH_PEPPER` 或 `_FILE`、身份源环境变量或 `_FILE` 以及认证配置加密所需密钥材料，并在隔离环境验证恢复。完整 YAML 不能代替文件级快照，也不含页面身份源凭据。
- 回退时先停服，恢复升级前完整快照及当时的配置与密钥，再启动上一正式镜像 `ghcr.io/cosmogao/rollbook:v0.13.0@sha256:9946132f927915687972e257b27bca8e74505d526427e0aa5cc3003f5be18e5c`；不能只切换镜像读取迁移后的数据库。原 pepper 丢失或更换会导致页面凭据无法解密，须先在本机运行 `rollbook auth local-login enable` 保留恢复入口，再重新填写凭据。保持现网登录策略，不因本次发版开关身份源。

## [v0.13.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.13.0)

本版已正式发布：[v0.13.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.13.0)；tag 解引用提交为 `8b478b4c8ab4199baf68ffc33411e3cdac23c92f`。正式镜像 `ghcr.io/cosmogao/rollbook:v0.13.0` 的多架构 index 为 `sha256:9946132f927915687972e257b27bca8e74505d526427e0aa5cc3003f5be18e5c`；六平台 CLI、`install.sh` 和 `SHA256SUMS` 已核验。本节依据 `v0.12.0..v0.13.0` 的 [#73](https://github.com/CosmoGao/rollbook/pull/73)、[#74](https://github.com/CosmoGao/rollbook/pull/74) 与发布文档 [#75](https://github.com/CosmoGao/rollbook/pull/75) 归档；#73 仅补齐上一版文档与链接，#74 才是本版用户可见修复。本段发版后事实补正只进入后续 `main`，不在不可变的 `v0.13.0` tag 内。正式发布不等于现有实例已部署。

### 修复

- 飞书认证设置保存时，缺少 App ID、凭据动作无效或缺少新凭据、回调地址不符，返回中英文可定位的字段级 `422 validation`（`client_id`、`secret_action`、`redirect_url`）；凭据仍不回显。设置页展示的非 443 HTTPS 公开回调可保存（[#74](https://github.com/CosmoGao/rollbook/pull/74)）。
- HTTP API 公开 origin 使用直连 `Host`/TLS，或仅采信可信直接代理的单值转发头；伪造、冲突、多值或逗号链拒绝。LDAP/OIDC 同类安全约束保持。飞书未启用时登录页无飞书入口。详见[公开地址与校验](docs/public-auth-origin.md)。

### 升级注意事项

- 相对 `v0.12.0` 无新增数据库迁移、无密钥方案变更；本轮确有 HTTP API 公开 origin 与设置校验变化。真实 LDAP、OIDC、飞书 IdP 尚未联调，没有新增全站 RBAC 或群组映射。本地登录开关和生产身份源配置保持不变。
- 升级前停服，保存完整 `/data` 文件级快照（包括 SQLite 数据库、`-wal`、`-shm`）及独立使用的 `/backups` 卷，保留原环境变量、`ROLLBOOK_AUTH_PEPPER` 或其 `_FILE`、身份源环境变量或 `_FILE` 与认证配置加密密钥材料；在隔离环境验证恢复。完整 YAML 不能代替快照或恢复页面凭据。回退先停服，恢复升级前完整快照、原配置和密钥，再运行 `v0.12.0` 正式镜像；不能只换旧镜像读取升级后数据。丢失或更换 pepper 时，先在本机运行 `rollbook auth local-login enable` 保留恢复入口，再重新填写页面凭据。

## [v0.12.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.12.0)

本版已正式发布：[v0.12.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.12.0)；tag 指向 `47f96d343eb91c06c6ceb23122de7a1bd058a3af`。本节依据 `v0.11.0..v0.12.0` 的 [#70](https://github.com/CosmoGao/rollbook/pull/70)、[#71](https://github.com/CosmoGao/rollbook/pull/71)、[#72](https://github.com/CosmoGao/rollbook/pull/72) 与正式 Release 归档。#70 仅补齐上一版文档和截图证据，#72 为本版发布文档，均不是新功能；#71 是本版用户可见修复。已核验正式镜像 `ghcr.io/cosmogao/rollbook:v0.12.0`（index `sha256:ccb1ead248f7d00d365473a581eab8eeb4d01a6407ba11c25dca041415077f49`）及 Release 的六平台 CLI、`install.sh` 和校验清单。正式发布不会自动升级现有实例。本段发版后文档补正属于后续 `main`，不在不可变的 `v0.12.0` tag 内。

### 修复

- 全站独立文本 `input`、`textarea`、`select` 的焦点反馈与自身 `border-box` 外框重合；搜索框和 HEADER 组合控件由外层绘制唯一外框。保留错误态、可辨识的键盘焦点和 forced-colors 支持；原生 select 的系统展开层不属于页面 CSS 修复范围。路由矩阵及脱敏浏览器截图见 [文本控件证据](docs/control-geometry.md)（[#71](https://github.com/CosmoGao/rollbook/pull/71)）。

### 升级注意事项

- 相对 `v0.11.0` 无新增数据库迁移、无密钥方案变更。升级前停服并保存完整 `/data` 文件级快照（含 SQLite 数据库、`-wal`、`-shm`）；独立使用 `/backups` 时也保存该卷。保留原环境变量、`ROLLBOOK_AUTH_PEPPER` 或其 `_FILE` 文件、身份源环境变量或 `_FILE` 文件及认证配置加密所需密钥材料，在隔离环境验证快照可恢复。完整 YAML 不能代替快照，也不能恢复页面身份源凭据。
- 回退先停服，恢复升级前完整快照、原配置与密钥，再运行 `v0.11.0` 正式镜像；不能只换旧镜像读取升级后的数据。页面密文只能用原 pepper 解密；若丢失或更换，须先在本机运行 `rollbook auth local-login enable` 保留本地恢复入口，再重新填写页面凭据。真实 LDAP、OIDC、飞书 IdP 尚未联调，没有新增全站 RBAC 或群组映射；现有登录策略保持不变。

## [v0.11.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.11.0)

本版已正式发布：[v0.11.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.11.0)；tag 指向 `6600811f2468a31565ca6dc6886e8168ce163f11`。本节依据 `v0.10.0..v0.11.0` 的已合并 [#67](https://github.com/CosmoGao/rollbook/pull/67)、[#68](https://github.com/CosmoGao/rollbook/pull/68) 归档；[#66](https://github.com/CosmoGao/rollbook/pull/66) 仅补齐上一版 Release 链接。正式发布不等于现有实例已部署。

### 改进

- 系统认证设置改为本地登录、LDAP、OIDC、飞书、账号与绑定、认证审计六组导航，支持分组深链、独立保存反馈与未保存更改保护（[#68](https://github.com/CosmoGao/rollbook/pull/68)）。备份与个人设置仍在独立路径。

### 修复

- HEADER 的桌面 `form.top-search`、窄屏 `form.mobile-search` 和 `header.topbar label.theme-control` 由组合控件绘制单层边框与贴合边界的焦点反馈，内部输入、按钮和 select 不再绘制重复完整边框或偏移焦点环（[#67](https://github.com/CosmoGao/rollbook/pull/67)）。搜索快捷键、提交和主题持久化保持原有行为。

### 升级注意事项

- 相对 `v0.10.0` 无新增数据库迁移、无密钥方案变更。升级前仍须停服并保存完整 `/data` 文件级快照，包括 SQLite 数据库及 `-wal`、`-shm`；独立使用 `/backups` 时也保存该卷。保留原环境变量、`ROLLBOOK_AUTH_PEPPER` 或其 `_FILE` 文件、身份源环境变量或 `_FILE` 文件及认证配置加密所需密钥材料，并在隔离环境验证快照可恢复。完整 YAML 不能代替快照，也不含页面身份源凭据。
- 回退须先停服，恢复升级前完整快照、当时配置及密钥，再启动 `v0.10.0` 正式镜像；不能只换旧镜像读取升级后的数据。页面密文只能用原 pepper 解密；若丢失或更换，须先在本机运行 `rollbook auth local-login enable` 保留恢复通道，再重新填写页面凭据。真实 LDAP、OIDC、飞书 IdP 尚未联调；没有新增全站 RBAC 或群组映射。

## [v0.10.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.10.0)

本节依据 `v0.9.0..v0.10.0` 的已合并 [#62](https://github.com/CosmoGao/rollbook/pull/62)、[#63](https://github.com/CosmoGao/rollbook/pull/63)、[#64](https://github.com/CosmoGao/rollbook/pull/64)、[#65](https://github.com/CosmoGao/rollbook/pull/65) 归档；#62 只补齐上一版 CHANGELOG 的 Release 链接，#65 为本版发布文档。

### 新增

- 设置目录新增认证设置页，可管理 LDAP、OIDC、飞书身份源、用户与显式绑定、本地登录，以及分页查看认证审计；页面凭据用现有 pepper 派生的密钥加密保存，不进入 YAML 备份。

### 修复

- 全局搜索框选中高亮与真实框线重合：深浅主题的悬停、聚焦状态沿同一条 `border-box` 框线变化，不再出现偏离的外圈（[#63](https://github.com/CosmoGao/rollbook/pull/63)）。

### 安全与兼容

- 环境变量按身份源整体优先于页面配置；外部登录流程在配置切换后安全失败。关闭本地登录与修改身份源时核对已启用源和近一小时真实试登录，变更撤销相关会话。
- 完整 YAML 导入清除目标库页面身份源配置，并拒绝本地入口已关闭的文件。升级和回退须保留升级前完整数据卷快照、当时的 pepper 和环境配置，不能只切换旧镜像。

### 升级注意事项

- 从 `v0.9.0` 升级会执行前向迁移 `017_auth_providers.sql`：新增加密凭据表 `auth_provider_settings` 和 `auth_pending.config_version`。停服务后保存完整 `/data` 文件级快照（含 SQLite 数据库、`-wal`、`-shm`），独立使用 `/backups` 时也保存该卷；同时保存原 `ROLLBOOK_AUTH_PEPPER` 或 `_FILE` 文件、身份源环境变量或 `_FILE` 文件及所需密钥材料。完整 YAML 不含页面凭据，不能代替快照。
- 回退须停服务，恢复升级前完整快照及当时配置和密钥，然后启动 `v0.9.0` 正式镜像；不能让旧镜像直接读取迁移后的数据库。原 pepper 丢失会使页面密文无法解密，须先用本机 `rollbook auth local-login enable` 保留本地入口，再重新填写页面凭据。真实 LDAP、OIDC、飞书 IdP 尚未联调；没有新增全站 RBAC 或群组映射。

## [v0.9.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.9.0)

本节依据 `v0.8.0..main` 的已合并 [#55](https://github.com/CosmoGao/rollbook/pull/55)、[#56](https://github.com/CosmoGao/rollbook/pull/56)、[#57](https://github.com/CosmoGao/rollbook/pull/57)、[#58](https://github.com/CosmoGao/rollbook/pull/58)、[#59](https://github.com/CosmoGao/rollbook/pull/59)、[#60](https://github.com/CosmoGao/rollbook/pull/60) 归档。

### 新增

- 新增右上角头像账号入口和个人设置路由；按会话能力展示本地改密或上游密码指引，系统设置保留备份恢复。

- 可独立配置的 LDAP/LDAPS、通用 OIDC 与飞书 OAuth 登录入口；外部身份需本机显式绑定并列入允许名单。
- 会话身份类型与本地改密能力契约、本机本地入口关闭及恢复命令、认证操作审计。

### 修复

- 登录页与应用顶栏的主题控件改为显式选择浅色、深色或跟随系统；单次选择即时更新主题并保留原有浏览器持久化。
- 全局搜索输入框与外框不再重复描边，键盘焦点由组合控件统一显示；新增可键盘操作的明确清空按钮。
- 拓扑站点卡片的内容区在溢出时使用原生滚动，并优先接收卡片内滚轮；主内容滚动条贴近视口右缘，固定侧栏仍独立。

### 变更

- 资产维护的站点位置树改为左对齐的卡片导航；打开详情与展开下级位置使用独立按钮，保持原有导航和层级语义。
- 数据库支持无本地口令的外部账号与认证源会话；完整 YAML 备份包含绑定和入口设置，旧版备份可恢复。

### 升级注意事项

- 从 `v0.8.0` 升级前，保存 `.env`、认证 pepper 及所有已配置身份源密钥，并在停服务后保存完整 `/data` 数据卷快照；独立使用 `/backups` 时也保存该卷。SQLite 的数据库、WAL 与 SHM 文件须一起保存。完整 YAML 备份不能替代文件级快照。
- 本版的用户表允许无本地口令账号，并新增身份绑定、认证设置、审计及认证源会话结构；数据库迁移只保证向前执行。回退须停服务、恢复升级前的完整 `/data`（及独立 `/backups`）快照和原有配置与密钥，再启动 `v0.8.0` 正式镜像；不能仅换回旧镜像读取迁移后的数据库。
- 旧版完整 YAML 可恢复到新版库，缺省外部绑定为空且本地入口开放；新版完整 YAML 即使仍为 `schema_version: 1`，也不保证旧程序能够导入其中的身份绑定与设置。真实 LDAP、OIDC、飞书身份源联调尚未进行。

## [v0.8.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.8.0)

### 变更

- 全站现有业务视图按固定版前端与 VI 规范 v1.0.0 统一语义颜色、控件轮廓、长内容排版与浅深主题；保留原有业务、API 与授权行为。
- 资产表单的 JSON 字段错误与输入关联并保留内容；待处理批量驳回弹层采用可管理焦点的 Dialog。
- 拓扑主机和子资产名称、侧栏账号操作使用规范字号；首次引导关闭后将键盘焦点还给当前导航入口。资产读取权限不足时显示明确提示。
- 拓扑筛选字段标签适配桌面与窄屏正文，窄屏菜单及抽屉关闭按钮扩大至 44px 触控目标；桌面资产表单输入恢复 36px 默认高度。

### 升级注意事项

- 本版相较 v0.7.0 未新增数据库迁移；升级前仍须保存 `.env`、认证密钥、完整 `/data` 快照，独立启用 `/backups` 时也须备份。回退先停服务、恢复升级前完整快照，再启动旧版；不要让旧版直接读取新库。
- 浏览器用例已对现有路由在五种 CSS 视口宽度、浅深两主题下生成同数据截图；真人读屏及系统软键盘专项尚未验证。

## [v0.7.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.7.0)

### 新增

- 设备与主机新增十类：智能电视、游戏机、机顶盒与播放器、音箱与音频设备、摄像头与门铃、打印与扫描设备、智能家居中枢与网关、家电、传感器与控制器、其他设备；原有六类保留。无需为设备登记 OS、IP、管理 URL 或服务。
- 设备列表支持类别精确筛选，并与站点、搜索和树视图组合；列表与全局搜索可按名称、ID、别名、标签、型号和类别检索。

### 变更

- 网页统一使用「设备与主机」入口；设备详情可直接新增由该设备承载的服务。服务可由任意真实设备或计算实例承载，仍须指定承载对象；纯外部/SaaS 服务尚不能作为无宿主 service 登记。
- 分层拓扑默认覆盖实体设备和无部署父的独立实例，按需展开部署实例、服务与入口；无 IP、无依赖关系或遗留未归属站点的设备仍可定位。`physical/virtual/all` 参数保持兼容。
- SQLite 向前迁移扩充 `hosts.kind` 约束并重建搜索索引；旧记录不自动重分类，REST/MCP/CLI 的 host 契约、CSV 旧列名和 YAML `schema_version: 1` 保持不变（[#48](https://github.com/CosmoGao/rollbook/pull/48)）。

### 升级注意事项

- 升级前保存 `.env`、认证密钥以及完整 `/data` 卷快照；单独使用 `/backups` 时也须备份。回退须恢复升级前完整快照，不能让旧镜像直接打开迁移后的数据库。
- 含新增设备类别的备份不能直接导入 v0.6.0；不要在新旧版本间共用同一数据库。

## [v0.6.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.6.0)

### 新增

- 总览任务入口、待核实范围及提议差异（[#45](https://github.com/CosmoGao/rollbook/pull/45)）。
- 分层拓扑画布的拓扑、访问链和影响面三视图及站点筛选；服务和主机详情展示递归影响面（[#46](https://github.com/CosmoGao/rollbook/pull/46)、[#43](https://github.com/CosmoGao/rollbook/pull/43)）。

### 变更

- 搜索关联上下文、站点主机树及资产录入流程得到完善（[#44](https://github.com/CosmoGao/rollbook/pull/44)）。

## [v0.5.1](https://github.com/CosmoGao/rollbook/releases/tag/v0.5.1)

### 变更

- 固定桌面侧栏和账号区，统一浅色/深色主题、页面标题、资产页签与表格、详情面包屑及待处理工具栏；手机端保留抽屉菜单。
- 待处理增加数量角标，批量驳回增加确认。

### 升级注意事项

- 本版仅修整前端，无新的数据库迁移；升级和回退步骤见 [Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.5.1)。

## [v0.5.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.5.0)

### 新增

- Agent 接入页整合 Key 管理、MCP 配置、Skill zip 和 CLI Release 入口；新增深浅色主题和手机布局。

### 变更

- 网页迁移至 React、TypeScript、Vite 与 shadcn/ui；主菜单改为总览、资产、拓扑、待处理、Agent 接入、设置六项，全局搜索移至顶栏。仍保持单一 Go 二进制、镜像及 Compose 部署方式。

### 升级注意事项

- 升级前备份 `.env`、认证密钥、完整 `/data` 卷及启用时的 `/backups` 卷；回退须恢复升级前数据库快照，详见 [Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.5.0)。

## [v0.4.2](https://github.com/CosmoGao/rollbook/releases/tag/v0.4.2)

### 新增

- 登录前后展示统一构建版本（[#38](https://github.com/CosmoGao/rollbook/pull/38)）。

### 安全

- 统一新设、重设和修改密码的复杂度规则，更新引导提示；已有密码仍可登录（[#39](https://github.com/CosmoGao/rollbook/pull/39)）。

## [v0.4.1](https://github.com/CosmoGao/rollbook/releases/tag/v0.4.1)

### 新增

- 首次管理员环境变量引导和可选 Compose secret（[#36](https://github.com/CosmoGao/rollbook/pull/36)）。

### 安全与配置

- 通过 `ROLLBOOK_TRUSTED_PROXY_CIDRS` 仅信任指定 TCP 代理的 HTTPS 转发头，按请求决定 Cookie 安全标记；部署时须规范化转发头（[#37](https://github.com/CosmoGao/rollbook/pull/37)）。

## [v0.4.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.4.0)

### 新增

- MCP resources 与 prompts；中英文界面与英文枚举别名兼容（[#28](https://github.com/CosmoGao/rollbook/pull/28)、[#29](https://github.com/CosmoGao/rollbook/pull/29)）。
- 服务/主机拓扑与访问链、主机树和网段 IP 占用（[#30](https://github.com/CosmoGao/rollbook/pull/30)、[#31](https://github.com/CosmoGao/rollbook/pull/31)）。
- 手机端查询与主屏入口、Key 元数据管理（[#34](https://github.com/CosmoGao/rollbook/pull/34)、[#35](https://github.com/CosmoGao/rollbook/pull/35)）。

### 变更

- 收敛搜索关联，完善排序和安全链接；统一详情、最近变更及共享上下文（[#32](https://github.com/CosmoGao/rollbook/pull/32)、[#33](https://github.com/CosmoGao/rollbook/pull/33)）。

## [v0.3.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.3.0)

### 新增

- 首个公开 Release 包含清册模型、关系、搜索、账号和 Key 权限、REST/MCP/CLI、网页审批、上游版本检查及 YAML 备份恢复（[#4](https://github.com/CosmoGao/rollbook/pull/4)、[#5](https://github.com/CosmoGao/rollbook/pull/5)、[#6](https://github.com/CosmoGao/rollbook/pull/6)、[#7](https://github.com/CosmoGao/rollbook/pull/7)、[#8](https://github.com/CosmoGao/rollbook/pull/8)、[#9](https://github.com/CosmoGao/rollbook/pull/9)）。
- stdio MCP 桥、多平台 CLI 安装包、CSV 合并导入、备份轮转及恢复预览（[#24](https://github.com/CosmoGao/rollbook/pull/24)、[#26](https://github.com/CosmoGao/rollbook/pull/26)、[#23](https://github.com/CosmoGao/rollbook/pull/23)）。

### 安全与修复

- 登录、账号及 URL 加固；修复反代链、主机换址、HTTP 示例导入及本机重设密码后的 IP 锁定问题（[#20](https://github.com/CosmoGao/rollbook/pull/20)、[#12](https://github.com/CosmoGao/rollbook/pull/12)、[#18](https://github.com/CosmoGao/rollbook/pull/18)、[#19](https://github.com/CosmoGao/rollbook/pull/19)、[#27](https://github.com/CosmoGao/rollbook/pull/27)）。

### 配置注意事项

- 直接 HTTP 登录须显式开启 `ROLLBOOK_ALLOW_INSECURE_HTTP=true`（[#10](https://github.com/CosmoGao/rollbook/pull/10)）。
