# Rollbook 清册

Rollbook 是面向家庭与小企业的自建服务和资产清册。请只在可信内网运行。英文说明见 [README.en.md](README.en.md)，版本变化见 [CHANGELOG.md](CHANGELOG.md)，发版检查见 [docs/releasing.md](docs/releasing.md)。

## v0.18.0 预览并一键永久删除服务及多层笔记

在[网页详情](#网页使用)中，先核对服务、所属端口、访问入口、版本及各层笔记，确认后即可一次永久删除。清单内的记录有外部引用或待审提议时，系统会阻止删除。预览和确认按钮分列，清单变化后必须重新预览。

[v0.18.0 正式版](https://github.com/CosmoGao/rollbook/releases/tag/v0.18.0) 已发布。相对 `v0.17.0` 无新增数据库迁移，发布不会自动升级现有实例。请先阅读[升级和回退](#升级和回退)。[发布说明](docs/release-notes-v0.18.0.md)中的[产物核验记录](docs/release-notes-v0.18.0.md#正式产物核验)通过独立文档 PR 补入后续 `main`，原标签保持不变。

## v0.17.0 Agent 按授权证据批量核实资产

可信 Agent 可以从独立清单或快照取证，批量核实站点、主机和服务。在「最近变更」可查看比对依据。待审配件流转或硬件计划依赖主机当前版本时，系统暂缓该主机的核实，保留提议供人工审批。见[使用方法](#agent-批量核实资产)。

[v0.17.0 正式版](https://github.com/CosmoGao/rollbook/releases/tag/v0.17.0) 已发布。[发布说明](docs/release-notes-v0.17.0.md) 中的[产物核验记录](docs/release-notes-v0.17.0.md#正式产物核验) 通过独立文档 PR 补入后续 `main`，原标签保持不变。相对 `v0.16.1` 无新增数据库迁移。发布不会自动升级现有实例，请先阅读[升级和回退](#升级和回退)。

## v0.16.1 页面布局与资产页刷新修复

[v0.16.1 正式版](https://github.com/CosmoGao/rollbook/releases/tag/v0.16.1) 已发布。[发布说明](docs/release-notes-v0.16.1.md) 包含修复清单和[产物核验记录](docs/release-notes-v0.16.1.md#正式产物核验)。核验记录通过独立文档 PR 补入后续 `main`，原标签保持不变。发布不会自动升级现有实例。

- 宽屏下各页主栏居中，详情页的基本字段和变更记录与其他区块左右对齐。
- 窄屏下长名称换行，页签与筛选栏自动重排。主栏滚到底时顶栏与侧栏保持固定，页签焦点框完整可见。窗口较矮时也能用 Tab 到达编辑弹窗的保存和取消按钮。
- 站点、服务、网段列表现在和设备与主机列表一样，可以直接打开或刷新。未知静态资源仍返回 404。

相对 `v0.16.0` 无新增数据库迁移，REST、MCP、CLI 协议、权限、认证流程与密钥方案不变。升级前仍须停服冷备，详见[升级和回退](#升级和回退)。

## v0.16.0 硬件管理

本版支持从单件采购追溯到装机和退役，也可在换机前核算可复用库存和采购缺口。版本状态见[发布说明](docs/release-notes-v0.16.0.md)。从 `v0.15.0` 升级涉及四个不可逆迁移，请先阅读[升级和回退](#升级和回退)。

### 硬件配件与套装采购

在「资产 → 硬件配件」（`/assets?tab=parts`）逐件登记 HDD、SSD、内存、电源、主板、CPU 和其他配件。旧件只需选类别、状态、件数并写明操作原因，序列号、位置和保修可后补。登记一套 2 × 32 GB 内存时，件数填 2，单件容量填 32，实付填整套总价。保存后可按编号分别送修或退役。按型号、规格（如 `DDR5`）、类别和状态筛选时，每笔匹配采购按币种只计一次，未知金额单列。

实付按精确十进制金额和币种记录，免费填 `0`，未知留空。明确保修截止日优先。否则从采购日按自然月推算，目标月没有同日时取月末，依据不足时保留未知。全局搜索可按编号或型号查找。参见[保修规则](docs/design.md#硬件配件)与[套装示例](skills/rollbook/SKILL.md#硬件配件)。

### 装拆、换板与整机退役

从实体设备详情打开「装拆配件」，可以把库存件装入空槽，也可以在一笔操作中更换 PSU1，保持 PSU2 不变。点击编号查看单件的当前位置、原采购与流转历史。每件只能装在一处，同一设备上的非空槽位不能重复。在已装主板的在用设备上点击「更换主板」，选新板并逐件核对旧板去向和沿用件槽位，原设备 ID、IP 和服务保持不变。

临时停用保留装机关系和计划。「整机退役」不可恢复，须先逐件确认移装、入库、送修或退役。需要释放 IP 或停用相关服务时先走停用预览。待审流转或装拆历史引用的设备不能删除。[移装提议示例](skills/rollbook/SKILL.md#装拆与移装)展示了如何一次提交多件去向，发生冲突时整批回滚。

### 显示器

在「资产 → 设备与主机」（`/assets/hosts`）新建显示器，或编辑一台「其他设备」并主动改选「显示器」。补录保留原编号、位置、型号、别名、标签、笔记和审计。无需关联电脑，也无需填写 OS、IP 或管理地址。移到另一张桌子时只改位置，换用或闲置时改使用状态。

若设备有待确认的配件流转，须先在「待处理」核对提议。已有装拆历史的设备不能补录为显示器。选择「未归属站点」后，仍可按具体位置筛选。无 IP 的显示器可以在这些位置补录、编辑和移位。已有 IP 时，请选择网段匹配的站点内位置。

调整位置层级、新增或修改网段时，若显示器的 IP 不再指向本站点唯一的最长前缀匹配网段，系统会列出受影响的显示器和 IP，取消本次变更。请先处理这些绑定，或通过合并导入一并提交正确的引用。合并和备份恢复遇到冲突会整批回滚。

在设备类别中选择「显示器」，再选位置、闲置、4K UHD、USB-C，最低供电填 `65`。结果按单台列出刷新率和功率。功率未知留空，确认不供电填 `0`。可记录采购日期、实付价与币种、保修以及计划更换日期和原因。参见[补录提议示例](skills/rollbook/SKILL.md#显示器)。

### 季度更新清单

打开「资产 → 季度更新清单」（`/assets?tab=plans`），选择基准日。未来 90 天过保包含基准日和第 90 天，可另查已过保、在保和保修未知的实物。配件和显示器档案中的更换日期、原因会出现在对应季度。提醒只供复核，建立采购计划后才会计入预算。

例如将工作站从 64 GB 升到 128 GB，内存目标填 4，勾选沿用的两条 32 GB 内存，预计单价填 `350` 和 `CNY`。初始缺 2 条，预算 700 元。在「预留备件」里按 `32 GB` 筛选，人工确认规格适配并预留一条，预算降到 350 元。若取消预留，预算恢复到 700 元。若将预留件装到目标机，则显示「已兑现」，核算依据可追溯到实物和安装。已预留件送修或退役会释放预留。送修返库后需重新确认预留。

单项或批量审批整机退役时只需确认一次。批准时会取消该机的所有季度计划并释放预留，包括申请后新增的计划和预留。清册和完整备份恢复前都会核对预留、规格与流转记录，发现不一致会拒绝恢复并保留原库。

整机或显示器单独建计划，同一设备每季度每类需求汇总为一项。只淘汰请填目标 0。采购缺口为目标数减去沿用数与已确认复用数，最低为零。预算按币种分别合计，新购单价未知留空待估。历史实付仅供参考。参见[查询与提议示例](skills/rollbook/SKILL.md#季度更新清单)。

### 硬件操作接口

下表使用虚构编号。请替换为实际编号，按 [Skill](skills/rollbook/SKILL.md) 准备对应的 `request.json`。变更须写明原因，修改前读取最新 `rev`。季度查询中的 `category` 和 `q` 只筛选可用备件，适配性须人工核对。

| 操作 | REST | MCP | CLI |
| --- | --- | --- | --- |
| 配件查询 | `GET /api/parts?q=DDR5` | `list_parts` | `rollbook parts DDR5` |
| 设备装机明细 | `GET /api/parts?host_id=host:nas` | `list_parts` | `rollbook parts --host host:nas` |
| 单件历史 | `GET /api/parts?id=part:012345abcdef-01` | `list_parts` | `rollbook parts --id part:012345abcdef-01` |
| 建档或编辑 | `POST /api/parts` | `save_part` | `rollbook save-part @request.json` |
| 装拆、换板或退役 | `POST /api/parts/moves` | `move_parts` | `rollbook move-parts @request.json` |
| 显示器筛选 | `GET /api/monitors?state=idle&resolution=4K&interface=USB-C&min_usb_c_watts=65` | `list_monitors` | `rollbook monitors --state idle --resolution 4K --interface USB-C --min-usb-c-watts 65` |
| 显示器补录提议 | `POST /api/changes/proposals` | `propose_change` | `rollbook propose host:screen --set kind=monitor --set 'monitor={"state":"unknown"}' --reason 'Check display label'` |
| 季度清单 | `GET /api/plans?category=memory&q=32GB` | `list_plans` | `rollbook plans --category memory --q 32GB` |
| 计划或预留变更 | `POST /api/plans` | `change_plan` | `rollbook change-plan @request.json` |

`read` 只读，`propose` 提交提议，`write` 可直接执行获准的写入。**任何 API Key 发起的备件预留和整机永久退役都须在网页「待处理」（`/pending`）批准**。待审预留不占库存。不要将密码、令牌或私钥写入清册、笔记和原因，只记录密钥库引用。

## v0.15.0 统一设置页与全站 UI 升级

主侧栏「设置」直达统一系统设置页 `/settings`，左侧分组覆盖本地登录、LDAP / LDAPS、通用 OIDC、飞书、账号与绑定、认证审计、备份与恢复，`/settings?section=ldap|oidc|feishu|accounts|audit|backup` 可直接打开对应分组；组间切换无弹窗保留草稿并标出「未保存」，离开设置或刷新时会确认。右上角头像进入「个人设置」（`/settings/personal`），收整为账号信息、界面偏好（语言与三态主题）、邮箱与飞书、安全与会话四个区块，保留 `/settings/personal` 飞书绑定回调，并修复绑定表单复选框尺寸。

全站 UI 完成分层样式重构（零 `!important`、Radix Dialog 替换全部原生 `confirm`/`prompt`）与项目级视觉升级：按 `docs/frontend-standard` §14.7 维护 `web/src/styles/brand-overrides.css` 与[项目视觉覆盖记录](docs/brand-overrides.md)，启用新石板蓝几何图形标（`icon.svg`、`icon-192.png`、`icon-512.png`、`BrandMark`）及升级后的登录页；工作台新增 `⌘K` / `Ctrl+K` 悬浮 Command Palette 命令面板、拓扑右侧检视抽屉（窄屏自适应为底部抽屉）与自适应紧凑节点卡片、资产表单三段分组与语义「必填」标签、待处理提案新旧值视觉 Diff 对比，并补全审计操作名与冲突字段中英文映射及搜索框聚焦态几何修复。

经源码复核，相对 `v0.14.0` **无新增数据库迁移、无 Go 后端 API、权限或密钥方案变更**。[v0.15.0 正式 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.15.0)、多架构镜像与六平台 CLI 均已核验，详情见[本版说明](docs/release-notes-v0.15.0.md)；正式镜像针为 `ghcr.io/cosmogao/rollbook:v0.15.0@sha256:799f491e33adf5dd00370ce89511ba619248c94e297f099fd887edf68eb3c6f6`。**CI 推 tag 仅发布镜像与 Release，不自动触碰生产宿主机**，发版本身不部署，也不改变现网登录策略。升级前仍须停服保存包含 SQLite、`-wal`、`-shm` 的完整 `/data` 与独立 `/backups` 文件级快照、原 `.env`、`ROLLBOOK_AUTH_PEPPER`（或 `_FILE`）及身份源密钥材料并在隔离环境校验恢复（完整 YAML 不可替代快照，也不含页面凭据）；回退目标为上一正式镜像 `ghcr.io/cosmogao/rollbook:v0.14.0@sha256:5b116dabebd401bcda38197db329680f7ca05fc2c277fd9f4ecb6998f39a01bc`。详见[升级和回退](#升级和回退)。

## v0.14.0 飞书邮箱与授权绑定

`v0.14.0` 在「个人设置」（`/settings/personal`）新增邮箱与飞书绑定入口、「设置 → 账号与绑定」（当前统一位于 `/settings?section=accounts`）邮箱编辑，以及按飞书邮箱自动绑定登录。邮箱可空；非空时去首尾空格并按 ASCII 大小写折叠，全局唯一。飞书登录优先沿用已允许的稳定主体绑定；若返回的邮箱唯一对应另一用户则拒绝。尚无主体绑定时，仅当飞书返回邮箱且唯一匹配启用的现有清册用户，才原子绑定并登录；缺失或不匹配时，请先本地登录并在个人设置绑定。禁用绑定、停用用户不能绕过，不按姓名匹配，不自动开户。本地登录保留。飞书应用须启用 `auth:user.id:read` 与 `contact:user.email:readonly` 并发布对应权限；授权请求包含两者。邮箱权限未开通或上游未返回 `data.email` 时，不进行邮箱匹配；无唯一匹配不发 session，可先本地登录后绑定，权限缺失不阻塞正式发版。绑定入口沿用同一应用和回调，公开 HTTPS 地址须精确包含非标准端口，例如 `:5443`。详见[外部身份登录](docs/external-auth.md)。

此变更含 `018_feishu_email.sql` 前向迁移：新增 `users.email` 及非空唯一索引、`auth_pending.purpose`、`user_id`、`session_hash`；认证后端与绑定流程有变更，未新增 pepper 或密钥方案。[v0.14.0 正式 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.14.0)、镜像与 CLI 已核验，详情见[本版说明](docs/release-notes-v0.14.0.md)；正式镜像针为 `ghcr.io/cosmogao/rollbook:v0.14.0@sha256:5b116dabebd401bcda38197db329680f7ca05fc2c277fd9f4ecb6998f39a01bc`。发版本身不部署，也不改变现网登录策略。升级前先停服，保存完整 `/data` 文件级快照（SQLite、`-wal`、`-shm`）及独立 `/backups` 快照，保留当时的环境配置、pepper 或其 `_FILE`、身份源与认证加密材料，并在隔离环境验证恢复。完整 YAML 不能代替快照，也不含页面凭据。回退时先停服，恢复升级前完整快照及当时密钥配置，再启动上一正式镜像；不能只换旧镜像读取迁移后的数据库。

## v0.13.0 飞书设置校验与公开回调修复

本版已正式发布：[v0.13.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.13.0)。tag 解引用提交为 `8b478b4c8ab4199baf68ffc33411e3cdac23c92f`；正式镜像 `ghcr.io/cosmogao/rollbook:v0.13.0` 及六平台 CLI、`install.sh` 已核验，详情见[本版说明](docs/release-notes-v0.13.0.md)。此处发版后文档补正只进入后续 `main`，不在不可变 tag 内。正式发布不会自动部署现有实例；升级仍须按下文备份和验证恢复。

系统「设置 → 飞书」（当前统一位于 `/settings?section=feishu`）显示的非 443 HTTPS 公开回调现在可以保存。飞书 App ID 缺失、凭据动作无效或缺少新凭据、回调地址与公开入口不符时，服务端返回中英文字段级 `422 validation`（`client_id`、`secret_action`、`redirect_url`）。公开 origin 取自直连 Host/TLS，或仅采信可信直接代理的单值转发头；伪造、冲突、多值转发头会被拒绝。未启用飞书时登录页不显示入口。代理配置和错误处理见[公开地址与校验](docs/public-auth-origin.md)、[外部身份登录说明](docs/external-auth.md)。LDAP/OIDC 的 HTTPS、固定回调、显式绑定与安全失败约束保持不变。

搜索快捷键、主题、认证凭据只写不读、防锁死恢复路径、现有 Key 权限和已登录网页用户权限保持不变。真实 LDAP、OIDC、飞书 IdP 尚未联调；没有新增全站 RBAC 或群组映射。本地登录开关和生产身份源配置保持不变，不要为本次升级启用外部身份源。

相对 `v0.12.0` 无新增数据库迁移、无密钥方案变更；HTTP API 公开 origin 与设置校验确有变化。升级前停服并保存完整 `/data` 文件级快照（含 SQLite 数据库、`-wal`、`-shm`）及独立使用的 `/backups` 卷；保留原环境变量、`ROLLBOOK_AUTH_PEPPER` 或其 `_FILE` 文件、身份源环境变量或 `_FILE` 文件及认证配置加密所需密钥材料，在隔离环境验证恢复。完整 YAML 不能代替快照或恢复页面凭据。回退先停服，恢复升级前完整快照、原配置和密钥，再运行 `v0.12.0` 正式镜像；不能只换旧镜像读取升级后的数据。原 pepper 丢失或更换时，先在本机运行 `rollbook auth local-login enable` 保留本地恢复入口，再重新填写页面凭据。详见[升级和回退](#升级和回退)中的停服与快照示例。

## v0.12.0 全站文本控件焦点修复

本版已正式发布：[v0.12.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.12.0)。tag 指向 `47f96d343eb91c06c6ceb23122de7a1bd058a3af`；正式镜像 `ghcr.io/cosmogao/rollbook:v0.12.0` 和六平台 CLI、`install.sh` 已核验。此处发版后文档补正只进入后续 `main`，不在已发布的 tag 内。正式发布不等于生产部署，现有实例不会自动更新；升级前仍须按下文核对产物并备份。

全站独立文本 `input`、`textarea`、`select` 在自身 `border-box` 内显示与外框重合的焦点色和可辨识强度；「待处理 → 筛选记录」（`/pending`）等实际路由与弹窗已覆盖。搜索页 `form.search-box` 及 HEADER 的桌面、窄屏搜索与主题组合控件由外层绘制唯一外框。错误边框与 forced-colors 焦点反馈保留；原生 select 的系统展开层不受页面 CSS 控制。路由矩阵、脱敏截图和复现命令见[文本控件验证记录](docs/control-geometry.md)。搜索快捷键、主题选择、认证凭据只写不读及原有登录策略保持不变；真实 LDAP、OIDC、飞书 IdP 尚未联调，没有新增全站 RBAC 或群组映射。

相对 `v0.11.0` 无新增数据库迁移、无密钥方案变更。升级前停服，保存完整 `/data` 文件级快照（SQLite 数据库、`-wal`、`-shm`）及独立使用的 `/backups` 卷；保留原环境变量、`ROLLBOOK_AUTH_PEPPER` 或其 `_FILE` 文件、身份源环境变量或 `_FILE` 文件及认证配置加密所需密钥材料，并在隔离环境验证恢复。完整 YAML 不能代替快照，也不能恢复页面身份源凭据。回退先停服，恢复升级前完整快照、原配置与密钥，再启动 `v0.11.0` 正式镜像，不能只换旧镜像读取升级后的数据。原 pepper 丢失或更换时，先在本机运行 `rollbook auth local-login enable` 保留本地恢复入口，再重新填写页面凭据。具体步骤见[升级和回退](#升级和回退)。

## v0.11.0 HEADER 控件与设置导航

本版已正式发布：[v0.11.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.11.0)。发布镜像和 CLI 不会自动更新现有实例。

`v0.11.0` 修复了当时顶栏搜索和主题控件的重复边框与焦点环偏移，保留 Ctrl/⌘+K、搜索提交和主题偏好保存。历史截图见 [HEADER 控件验证记录](docs/HEADER-CONTROLS-VERIFICATION.md)，当前入口见[网页使用](#网页使用)。

系统认证设置（本地登录、LDAP、OIDC、飞书、账号与绑定、认证审计六组）支持分组深链、刷新与历史导航，现已与「备份与恢复」统一收拢于系统「设置」（`/settings`，可用 `?section=ldap|oidc|feishu|accounts|audit|backup` 直达）；「个人设置」（`/settings/personal`）保持独立。切换分组或离开页面有未保存草稿保护，按身份源独立保存反馈。页面凭据只写不读；任一同源环境变量或 `_FILE` 存在时，启动环境接管整个身份源并使页面配置只读，移除后须重启才能切源。连通测试不等于真实外部身份试登录；关闭本地登录前须按[外部身份登录说明](docs/external-auth.md)核对真实试登录与本机恢复通道。真实 LDAP、OIDC、飞书 IdP 尚未联调；所有已登录网页用户仍有完整管理权，没有新增全站 RBAC 或群组映射。

相对 `v0.10.0` 无新增数据库迁移、无密钥方案变更。升级前须停服，保存完整 `/data` 文件级快照（SQLite 数据库、`-wal`、`-shm`），独立使用 `/backups` 时也保存该卷；保留原环境变量、`ROLLBOOK_AUTH_PEPPER` 或其 `_FILE` 文件、身份源环境变量或 `_FILE` 文件及认证配置加密所需密钥材料，并在隔离环境验证恢复。完整 YAML 不能代替快照，也不含页面身份源凭据。回退时先停服，恢复升级前完整快照、配置和密钥，再启动 `v0.10.0` 正式镜像；不能只换旧镜像读取升级后的数据。页面密文只能用原 pepper 解密；丢失或更换时须先在本机运行 `rollbook auth local-login enable` 保留恢复入口，再重新填写页面凭据。

## v0.10.0 认证设置与搜索框修复

本版已正式发布：[v0.10.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.10.0)。发布镜像与 CLI 不会自动更新现有实例。

系统「设置」（当前统一位于 `/settings`，涵盖认证分组与 `?section=backup` 备份恢复）可配置并启停 LDAP/LDAPS、通用 OIDC、飞书身份源，管理用户、显式身份绑定、允许登录、本地入口与只读认证审计；「个人设置」（`/settings/personal`）处理当前账号。所有已登录网页用户均有完整管理权，没有全站 RBAC 或群组映射；Bearer API Key 不能调用这些管理接口。页面凭据只写不读，以现有 pepper 派生密钥在服务端加密保存；完整与定时 YAML 不含页面凭据，也不能恢复它们。任一同源环境变量或 `_FILE` 存在时，启动环境接管整个身份源，页面只读并提示来源，已保存配置被遮蔽；移除后须重启才能切源。无环境接管时，页面保存与启停热生效。配置步骤和回调登记见[外部身份登录说明](docs/external-auth.md)。

从 `v0.9.0` 升级会执行 `017_auth_providers.sql`。升级前停服务，保存完整 `/data` 文件级快照（包括 SQLite 数据库、`-wal`、`-shm`）及独立使用的 `/backups`，保留当时的 `ROLLBOOK_AUTH_PEPPER` 或 `_FILE` 文件、身份源环境变量或 `_FILE` 文件和必要密钥材料。完整 YAML 不能代替快照；全量 YAML 导入会清除目标库页面身份源配置，且拒绝本地入口已关闭的文件。密文只能用原 pepper 解密；丢失或更换后须先用本机 `rollbook auth local-login enable` 保留恢复路径，再重新填写页面凭据。回退须恢复升级前完整快照和配置，然后启动 `v0.9.0` 正式镜像；旧镜像不能直接读迁移后数据库。真实 LDAP、OIDC、飞书 IdP 联调尚未进行。

网页首次进入空库会显示引导弹层；按 Escape 关闭后可继续使用当前导航。资产列表读取权限不足时显示「权限不足」及重试入口；离线读取会显示加载失败，清册不提供离线编辑。

全局搜索框在深浅主题的选中、悬停和聚焦状态沿真实框线高亮，不再出现偏离边框的外圈。`v0.10.0` 已有正式 tag、Release 与核验通过的镜像产物；实例升级仍须按下文备份和回退步骤办理。

## v0.9.0 身份登录与界面更新

可选启用 LDAP/LDAPS、通用 OIDC、飞书独立 OAuth 登录，三者默认关闭。LDAP 明文连接必须升级到 StartTLS；OIDC 与飞书回调使用固定 HTTPS 地址。本地登录默认保留；LDAP/OIDC 仍须显式绑定稳定主体；飞书可显式绑定，也可在邮箱唯一匹配已启用用户时自动绑定，不按姓名绑定。每个网页用户仍有清册全部管理能力，没有 RBAC 或群组映射。受控试登录后才可通过本机命令关闭本地入口；本机可运行 `rollbook auth local-login enable` 恢复入口，必要时运行 `rollbook reset-password <已有清册登录名>`。配置、完整命令与会话失效边界见[外部身份登录说明](docs/external-auth.md)。真实 LDAP、OIDC、飞书 IdP 联调尚未进行。

桌面与窄屏共用右上角头像账号入口；个人设置按会话能力显示本地改密或上游密码指引，并提供退出当前会话和退出所有设备；系统设置保留备份恢复。退出操作只撤销清册浏览器会话，不退出上游 SSO 或撤销 API Key。

全局搜索使用单层组合控件边框与统一焦点环，输入、清空与提交均可用键盘操作，搜索结果和接口行为不变。登录页和右上角头像菜单可选择浅色、深色或跟随系统，顶栏按钮可快速切换浅色和深色。资产维护的站点位置使用卡片导航，正文打开详情、独立按钮展开下级。拓扑站点卡片接收卡片内滚轮，主内容使用贴近视口右缘的原生滚动条。

## 前端规范

现有业务页基于固定版前端与 VI 规范 `v1.0.0`（`docs/frontend-standard/` 只读基线），并按规范 §14.7 在 `web/src/styles/brand-overrides.css` 中维护经批准的 Rollbook 项目级视觉覆盖（柔和控件边界、主按钮去灰边、极浅卡片微投影、深色沉静石板表面阶梯与石板蓝几何图形标），覆盖明细与实算对比度见[项目视觉覆盖记录](docs/brand-overrides.md)，并由 `python3 docs/frontend-standard/validate.py` 与 `python3 scripts/validate-brand-tokens.py` 共同校验。全站样式分层零 `!important`，原生 `confirm`/`prompt` 已替换为可管理焦点的 Radix Dialog，资产表单采用「基本信息 / 位置与归属 / 进阶设置」三段分组与语义「必填」标签，JSON 错误关联对应字段并保留已输入内容。业务、API 和授权行为保持原样。实现与历史截图见[前端实施记录](docs/frontend-implementation.md)；真人读屏和系统软键盘专项尚未验证。

## v0.7.0 设备与主机

「资产 → 设备与主机」现在可登记智能电视、游戏机、机顶盒与播放器、音箱与音频设备、摄像头与门铃、打印与扫描设备、智能家居中枢与网关、家电、传感器与控制器、其他设备；原有物理机、NAS、虚拟机、LXC、容器、网络设备保持原值。新建设备须主动选择类别、名称与位置。型号可填厂商和型号，别名与标签可分别添加多个值。电视、传感器等可以不登记 OS、IP、管理 URL 或服务；「未登记 IP」仅表示清册没有地址记录。

示例：在「客厅」登记「电视」为智能电视，型号填「Example 55」，不填 OS、IP、URL；登记「游戏机」为游戏机，型号填「Example Console 5」，别名填「PS5」；登记「门磁」为传感器与控制器，标签填「Zigbee」，不填 IP。若确知门磁依赖网关，可手工建立门磁→网关的依赖，不能把网关填为部署宿主。路由器 DNS、NAS 媒体服务、打印机打印服务均可在对应设备详情点击「加服务」；服务仍须指向一台真实设备或实例。纯外部/SaaS 服务当前不能作为无宿主 service 登记，也不要创建假主机。

全局搜索及设备列表可按名称、ID、别名、标签、型号、类别查找；列表可与站点、类别精确筛选和树视图组合。拓扑默认显示实体设备与无部署父的独立实例，按需展开部署实例、服务和入口。API 分层参数 physical/virtual/all 保留，分别表示默认层、实例层、全部层。

升级前请保留完整数据库卷快照。v0.7.0 会向前迁移 SQLite 的 hosts.kind 约束并重建搜索索引，旧记录不自动改类；YAML 仍为 schema_version: 1，CSV 旧列名和 REST/MCP/CLI 的 host 契约保持。含新类别的备份不能直接导入 v0.6.0；不能直接用旧镜像打开迁移后的数据库，回退须恢复升级前的完整快照。

## 本地运行

需要 Go 1.24 或更新版本。

```sh
go test ./...
export ROLLBOOK_AUTH_PEPPER="$(openssl rand -hex 32)"
go run ./cmd/rollbook bootstrap-user owner
go run ./cmd/rollbook serve
```

上述临时密钥只供本地试用；正式部署须长期保存同一密钥。默认监听 `127.0.0.1:8080`，数据库写入 `./data/rollbook.db`。`bootstrap-user` 只允许创建首个用户，密码从终端读取；也可在首次 `serve` 前配置 `ROLLBOOK_BOOTSTRAP_USER` 与 `ROLLBOOK_BOOTSTRAP_PASSWORD` 或 `ROLLBOOK_BOOTSTRAP_PASSWORD_FILE` 自动创建。访问 `/` 可打开清册网页，`/healthz` 返回 `ok`。网页登录的会话 Cookie 默认带 `Secure`，实际访问需要 HTTPS 反向代理。环境变量 `ROLLBOOK_LISTEN_ADDR` 和 `ROLLBOOK_DB_PATH` 可修改监听地址与数据库路径。首次启动自动迁移；再次启动不会重复执行已应用的迁移。数据库使用 WAL、外键约束和 FTS5。

新设或重设密码不得包含用户名（不区分大小写）、不得使用常见弱口令，且不超过 bcrypt 的 72 字节上限；已有密码无需修改。网页右上角头像提供个人设置、改密与退出操作；只有具备可用本地口令的账号可修改密码（须输入旧密码）。改密或退出所有设备会撤销当前及其他清册浏览器会话，退出登录仅撤销当前会话；两种退出都不会退出上游 SSO 或撤销 API Key。本机管理员可运行 `rollbook reset-password <login>`，在终端交互输入至少 8 字符，且大写、小写、数字、符号四类至少三类的新密码。此命令只操作 `ROLLBOOK_DB_PATH` 指向的已有数据库文件，不接受命令行明文密码，成功后撤销该账号的所有会话。重置后该账号可从重置前被锁定的 IP 使用新密码立即登录；其他账号的 IP 限速不受重置影响。

登录失败按规范化账号和客户端 IP 分别计数，默认第 5 次失败锁定 15 分钟，指数退避上限 1 小时；可通过 `ROLLBOOK_LOGIN_THRESHOLD`、`ROLLBOOK_LOGIN_LOCK_DURATION`、`ROLLBOOK_LOGIN_MAX_BACKOFF` 调整。日志记录失败及锁定类别，不记录口令、Cookie 或 Key。默认只使用 TCP 对端 IP，忽略 `X-Forwarded-For`。仅在单跳可信反向代理部署时，才将代理地址段填入 `ROLLBOOK_TRUSTED_PROXY_CIDRS`（逗号分隔的 CIDR）；届时采用代理追加的最后一个 `X-Forwarded-For` 地址。多跳代理应先在入口规范化转发头。清册 URL 字段仅接受绝对 HTTP/HTTPS 地址，页面展示链接时再次检查协议。页面响应带固定 CSP、防嵌入、防 MIME 嗅探及无来源引用头。

待处理导入最多每提交者 10 份、全局 100 份；提交 7 天后自动过期并清除原始 YAML，服务启动及每小时清理一次。已批准、驳回和过期的记录保留状态、提交者、时间及审批人等元数据，原始文件不再保留。

REST `/api/` 与 Streamable HTTP `/mcp` 使用 `Authorization: Bearer <key>`；网页使用用户会话。启动服务或创建首用户须设置至少 32 字节的 `ROLLBOOK_AUTH_PEPPER`，或使用 `ROLLBOOK_AUTH_PEPPER_FILE` 指向密钥文件；两者不能同时设置。文件内容按原始字节读取，不裁剪换行。该值应保存在部署环境中，不要提交到仓库。网页可搜索和维护资产、查看分层拓扑与递归影响面、审核提议并管理 Key。key 生成后只显示一次。MCP 支持 `initialize`、`tools/list`、`tools/call` 的 JSON 响应模式，工具调用与 REST 共用应用服务和权限检查。`check_versions` 由直接写 key 或网页用户手动触发；服务启动后补查过期项，并每小时扫描一次，确保成功记录不超过 24 小时未检查。

CLI 使用与服务端相同的 REST API。首次运行 `rollbook login`，依次输入服务地址和网页生成的 Key；交互输入 Key 时终端不回显。配置写入 `~/.config/rollbook/config.toml`（或系统的用户配置目录），文件权限为 `0600`。用 `rollbook --profile home login` 保存另一套配置；最近登录的 profile 是默认值。每次调用可用 `--profile` 选择。环境变量 `ROLLBOOK_URL`、`ROLLBOOK_KEY` 分别覆盖选中 profile 的地址和 Key；地址都未设置时默认 `http://127.0.0.1:8080`。环境变量只对当前进程生效。无 Key 时 `--help`、`version` 和 `completion` 仍可运行。

网页登录后可从「Agent 接入」页复制基于当前访问地址的 HTTP/stdio MCP 配置、下载 `rollbook-skill.zip`，或前往当前版本的 CLI Release。Skill zip 仅允许网页登录会话下载，内容固定为 `rollbook/SKILL.md`；Key 占位符需在本机替换。新 Key 的明文只显示一次，配置片段默认保留占位符，选择临时带入后关闭对话框即清除。

仅支持 stdio 的 MCP 客户端可配置 `{"mcpServers":{"rollbook":{"command":"rollbook","args":["mcp"]}}}`；先在同一用户下执行 `rollbook login`，或设置 `ROLLBOOK_URL` 和 `ROLLBOOK_KEY`。多套清册可在 `args` 中写入 `["--profile","home","mcp"]`。桥接按 JSON-RPC 每行一条消息读写，标准输出只包含协议响应，错误写入标准错误；客户端关闭 stdin 后退出。远端须提供 Rollbook 的 `/mcp` JSON 响应模式。

## 网页使用

主侧栏七项为「总览、资产、拓扑、待处理、变更与上下文、Agent 接入、设置」，手机端由抽屉菜单进入。顶栏提供统一的全局搜索入口（支持 `⌘K` / `Ctrl+K` 或点击顶栏搜索栏在当前页上方唤起悬浮 Command Palette 命令面板，提供快捷导航、高频动作与防抖实时检索，并可一键跳转 `/search` 完整搜索页）、单键浅/深主题切换按钮以及右上角头像菜单（收纳「浅色 / 深色 / 跟随系统」三态主题、「中文 / English」界面语言切换、个人设置、改密与退出登录）。浏览器语言决定初始界面语言，手动切换后在该浏览器记住选择。

总览先列出待确认提议、待核实资产与有新版本的任务入口，再按站点展示主机、服务、主 IP 与网络接入，可直接跳转拓扑或待处理。完整搜索页（`/search`）支持 IP、域名、端口、服务名与别名检索及按类型芯片筛选，仅将安全的 HTTP/HTTPS URL 渲染为链接。

「资产」按类型带数量标签浏览站点、设备与主机、网段、服务等；主机支持列表与结构导轨树切换（窄屏自动转为卡片行），站点视图展示卡片层级（点击正文打开详情，独立按钮展开下级）。新建/编辑资产表单分为「基本信息」「位置与归属」「进阶设置」三段分组，技术 `ID` 降级至进阶设置并支持自动生成与手动修改。资产详情展示部署与依赖、访问入口、版本、笔记与变更记录，危险操作收进「更多操作」溢出菜单；主机停用前先预览影响，选项仅作用于当前主机的直接对象。

**一并删除服务及关联记录**　仅限网页登录会话，所有 API Key 均无法预览或确认整批删除。若要保留历史，请将服务标记为「停用」。

1. 在「资产 → 服务」打开服务详情，选择「更多 → 删除」（英文菜单显示为「More → Deleted」）。填写原因，点击「预览删除范围」。这一步不会删除记录。
2. 按资产核对名称、编号和状态，展开「笔记明细」查看笔记编号与创建时间。服务清单包括服务本身、所属端口、访问入口、版本及各层笔记。从端口、访问入口或版本详情发起时，只包含该记录及其各层笔记，所属服务保留。宿主机、其他服务、共用网关和凭据均保留。
3. 如有阻塞，先处理清单列出的手工依赖、其他入口的反代链、凭据或上下文引用及待审提议，再重新预览。预览时焦点默认在右侧「取消」。点击「永久删除 N 条」才会提交整批删除，**成功后无法撤销**。发生冲突时，本次不删除任何记录，弹窗保留原因，请重新预览。

「拓扑」提供资产分层、访问链与影响面三视图，支持站点筛选与聚焦对象。站点卡片按内容自适应尺寸（仅超大站点溢出时显示细滚动条且不误触画布缩放），主机与实例以紧凑节点卡片呈现；点击任意站点、主机、实例、服务或入口节点即可在画布右侧滑出检视抽屉（Inspector Drawer，窄屏 `<768px` 自适应为底部抽屉），查看类型与类别徽标、所属站点/宿主、可一键复制的等宽 IP、安全访问 URL 与直接子资产，并直达资产详情、访问链、影响面或拓扑聚焦。

「待处理」集中待确认提议、待核实资产与有新版本；提案差异以旧值删除线与新值高亮并排呈现，冲突字段按统一中英文词典映射并保留 `rev` 校验，批量驳回须经对话框确认。「变更与上下文」在页内切换最近变更审计（`/changes`）与共享上下文（`/contexts`），完整本地化审计操作名与语义徽标。「Agent 接入」集中管理 Key、按 5 类客户端 Tab 切换的 MCP/CLI 配置片段（内置一键复制）、Skill 下载与 CLI 链接。「个人设置」（`/settings/personal`）管理账号信息、界面偏好、邮箱、飞书绑定、密码与会话；「设置」（`/settings`）统一管理系统认证与备份恢复。

## 安装与版本

硬件命令需要配套的 `v0.16.0+` CLI 和服务端，Agent 证据批量核实命令需要配套的 `v0.17.0+` CLI 和服务端。

从 [v0.18.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.18.0) 下载对应平台的归档（Linux、macOS 或 Windows，amd64 或 arm64）、`install.sh` 与 `SHA256SUMS`。先对照[发布说明](docs/release-notes-v0.18.0.md#正式产物核验)核对 `SHA256SUMS` 自身的 SHA-256，再按清单校验归档与脚本。安装后运行 `rollbook version`，应输出 `rollbook v0.18.0 (8ba87cf)`。

Linux 和 macOS 用户可运行 `ROLLBOOK_VERSION=v0.18.0 sh install.sh`，默认安装到 `~/.local/bin`，可用 `ROLLBOOK_INSTALL_DIR` 调整目录。安装脚本只接受版本号，不要附加容器镜像摘要。Windows 用户请解压对应的归档。安装 CLI 只替换本机二进制，不更改数据库。`rollbook version`、网页登录页、登录后的页脚、`GET /api/version` 与 MCP `initialize.serverInfo` 使用同一构建版本。网页中 tag 显示版本号，main 显示版本号和短提交号。

YAML 备份当前使用 `schema_version: 1`。导入仅接受程序支持的 schema 版本；新版若提高 schema 版本，会先提供升级路径，不承诺新版 YAML 能由旧程序导入。数据库在启动时执行向前迁移；不承诺降级读取已迁移数据库，升级前须保留完整文件级快照。完整回退流程见下文“升级和回退”。

`--output json|yaml|table` 适用于 REST JSON 响应，默认 JSON；`export` 始终原样输出 YAML，适合重定向到文件。表格会展平首层字段，嵌套字段以紧凑 JSON 显示。输出中的 Key、token、密码等敏感字段会隐藏。可用 `rollbook completion bash|zsh|fish` 生成相应的补全脚本，例如 `rollbook completion bash > ~/.local/share/bash-completion/completions/rollbook`。

以下命令按需选用。先替换示例 ID 和文件，创建主机前确认位置已存在。

```sh
rollbook search Overleaf
rollbook get service:overleaf
rollbook --output table site location:home
rollbook create '{"id":"host:demo","type":"host","name":"Demo","fields":{"kind":"physical","location_id":"location:home"}}' 'Register workstation'
rollbook update host:demo --set name=Demo2 --reason 'Correct label'
rollbook propose host:demo --set fields.model=Example --reason 'Confirm model'
rollbook propose create @new-service.json 'Register service'
rollbook note host:demo --body 'Checked' --kind 运维笔记 --reason 'Inspection'
rollbook verify host:demo --reason 'Checked on site'
rollbook changes --pending
rollbook topology service:overleaf --depth 2
rollbook topology service:overleaf --view access
rollbook topology host:server --depth 2
rollbook network network:example
rollbook versions --outdated
rollbook versions --check
rollbook context get
rollbook context put @context.json
```

`update`、`propose`、`note`、`verify` 省略 `--rev` 时会先读取对象当前 rev；若其他人并发修改导致 409，请重新 `get` 后重试。修改字段用 `--set field=value`，普通字段如 `name` 直接写，业务字段可写 `fields.kind`；含空格的值请按 shell 规则加引号。传入有效 JSON 数字、布尔值或对象时按 JSON 解析，其余按字符串。若要提议删除，使用 `rollbook propose <id> --action delete --reason 文本`。上下文新增文件是含 `id` 的对象 JSON；更新时包含 `id`、`rev`、`body_md` 和 `reason`。401、403、409、422 会给出中文原因和下一步建议。

拓扑也可通过 `GET /api/services/{id}/topology` 和 `GET /api/hosts/{id}/topology` 查询。`view=access` 返回入口经反代、服务和宿主到父主机的访问链；默认返回拓扑。响应保留原有 `nodes`（ID 数组）与 `edges`，另有 `details`（名称、类型、状态）供绘图使用。MCP `topology` 工具接受同样的 `id`、`depth` 和 `view` 参数。

REST 和 MCP 创建、修改时接受 `active`、`physical` 等英文枚举别名，响应和存储仍使用中文规范值。REST 错误支持 `Accept-Language: en` 或 `X-Rollbook-Language: en`，错误码和状态码不变。MCP 还支持资源和提示，可通过 `tools/list` 查看工具参数。

## Agent 批量核实资产

使用配套的 `v0.17.0+` CLI 和服务端。`read`、`propose`、`write` 三档 Key 均可列出未核实或上次核实超过 30 天的站点、主机和服务。仅可信 Agent 的 `write` Key 可按证据核实，网页会话无此权限。任何 Key 均不能代批。

```sh
rollbook unverified
rollbook verify-evidence --inventory https://inventory.example.invalid/records
rollbook verify-evidence --snapshot observations.jsonl
```

将示例地址或文件换成已授权的独立来源。后两条按需选用，也可在同一命令中同时指定在线清单和备用 JSONL 快照。CLI 通过只读 GET 查询清单，可用独立的 `ROLLBOOK_INVENTORY_TOKEN` 授权。来源须提供登记 ID、事实和实际采集时间。观测须在最近 24 小时内，不早于对象的 `updated_at`，也不能来自未来。

MCP 客户端先用 `tools/list` 确认工具可用，再用 `list_unverified` 翻页、`get_asset` 重读对象、`verify_evidence` 提交证据、`get_changes` 回读审计。证据核实要求每页均有 `protocol=evidence-v1` 和 `can_verify=true`。MCP 缺少必要工具时应停止。旧版服务端缺少证据核实能力时，CLI 会在取证和写入前退出。不要改用人工核实入口 `verify`、`mark_verified` 或 `verify-batch` 自动标记。

- **核实成功**只更新核实及修订元数据。在「变更与上下文 → 最近变更」（`/changes`）查看「Agent 证据核实」的脱敏来源引用、采集时间、`base_rev → rev` 和比对一致的字段名。
- **`pending_host_review`** 表示待审配件流转或硬件计划（含备件预留）依赖主机当前 `rev`。该主机暂缓核实，版本不变，不写成功审计，不列入 `connection_help`。继续处理其他对象，待人工批准或驳回后，下次运行重新取证。
- **复查报告**时逐项查看 `outcome`。版本冲突、证据过期或缺失时，CLI 重读对象并重新取证，每项最多三轮。未解决的保留待办。只对 `connection_help` 中连续三轮断连且无可用替代记录的对象请求连接协助。

详见[数据格式与隔离回放](docs/design.md#agent-证据核实)和 [MCP 操作步骤](skills/rollbook/SKILL.md#agent-证据核实)。可直接运行 `go test -v -count=1 -run '^TestEvidenceMixedRun$' ./cmd/rollbook`，无需外部清单或账号。

## 从空库到第一次查询

1. 按「本地运行」或 Compose 部署章节创建首用户并启动服务，然后登录网页。空库会提示建立首个站点，或导入使用 `192.0.2.0/24`、`.invalid` 域名的**虚构示例**。也可以到「资产」手工新建站点、网段、主机等。
2. 在「Agent 接入」创建只读 Key。Token 只显示一次；页面提供复制按钮、CLI 环境变量，以及 Claude Code、Codex、Cursor 的 Streamable HTTP 配置片段。将对应片段放入客户端配置，替换其中的地址为实际可访问的 HTTPS 地址。配置默认使用占位符，含 Key 的配置只保存在受保护的本地文件中。
3. 将 [`skills/rollbook/SKILL.md`](skills/rollbook/SKILL.md) 复制到客户端的 `skills/rollbook/SKILL.md`（Codex 可放在 `~/.agents/skills/rollbook/SKILL.md`；Claude Code 放在 `~/.claude/skills/rollbook/SKILL.md`；Cursor 放在项目 `.cursor/skills/rollbook/SKILL.md`），重启客户端后让 agent “搜索示例站点并读取详情”。HTTP MCP 客户端使用 `https://rollbook.example.invalid/mcp`（替换为实际地址）和 `Authorization: Bearer <key>`。也可执行 `rollbook login` 后用 `rollbook search 示例` 验证。

若需提议变更，另建 `propose` 级 Key，先读取最新 `rev`，提交提议后在网页「待处理」审批。只向可信 Agent 授予 `write`，直接写入仍受[硬件操作接口](#硬件操作接口)中的审批限制。

## 上游版本检查

在服务的 `upstream_json` 中配置一个上游，并为服务建立版本记录（首次检查也会自动创建空白版本记录）：

```jsonl
{"provider":"github_releases","repository":"owner/repo"}
{"provider":"docker_hub","image":"namespace/image"}
{"provider":"endoflife_date","product":"go"}
```

只使用固定公开 API 域名，标识符不接受 URL。Docker Hub 从最多 100 个标签中选择匹配且可比较的最高版本，忽略 `latest` 等别名；GitHub 默认取最新正式 Release；endoflife.date 使用 v1 API 的最新 release。`tag_prefix` 可限制前缀，`tag_regex` 可限制正则；Docker Hub 的正则若含第一个捕获组，会把该组当作数字版本比较，同时保留完整原始 tag。例如 `{"provider":"docker_hub","image":"namespace/image","tag_regex":"^([0-9]+\\.[0-9]+)-alpine$"}`。非法或过宽正则在保存服务时拒绝。网页显示上游来源和原始 tag。

版本状态分为“已锁定”“90 天内停止支持”“有新版本”“上游数据可疑，需人工确认”“无法判断”“已是最新”。锁定版本不会出现在“有新版本”列表或提醒中；当前版本高于上游值时须人工确认。手动重查仍是 `POST /api/versions/check`，MCP 为 `check_versions`；自动检查在启动及每小时扫描，成功记录每 24 小时重查。上游错误不覆盖上次成功值，也不改当前版本、固定理由或清册 rev。GHCR 暂不支持。

网页登录后可在「待处理 → 有新版本」（`/pending?tab=outdated`）填写机器人 Webhook URL、选择飞书或企业微信格式并启用提醒；默认关闭，未启用时不会发送外部请求。发现新版本或 90 天内停止支持时每天最多发送一次摘要；失败记录在数据库中，最多重试 3 次，每次至少间隔 1 小时。Webhook 请求 5 秒超时、拒绝重定向、响应最多读取 4 KiB，失败记录不含 URL 或响应正文。每天生成一条全局共享 context（key 为 `version-alert:YYYY-MM-DD`），agent 可以通过 `get_context` 读取。YAML 全量和清册备份包含共享 context 与版本数据；Webhook 地址及投递记录仅保存在本机数据库，不进入 YAML 备份。恢复 YAML 时保留本机提醒配置与投递记录；文件级数据库快照包含两者。

## Docker Compose 部署

宿主机需要 Docker Engine 和 Compose 插件。下列命令仅用于全新检出的仓库首次试用，默认镜像标签为 `latest`。正式部署在 `.env` 固定已核验的版本和摘要。已有实例请直接看[升级和回退](#升级和回退)，不要覆盖配置或重新生成 pepper。

```sh
umask 077
cp .env.example .env
mkdir -p secrets
openssl rand -hex 32 | tr -d '\n' > secrets/auth_pepper
docker compose up -d
docker compose ps
curl -fsS http://127.0.0.1:8080/healthz
```

`docker compose ps` 的 `rollbook` 应变为 `healthy`，健康接口返回 `ok`。`secret-init` 一次性读取本地 `secrets/auth_pepper`，把密钥复制到仅 UID 10001 可读的 `rollbook-secret` 卷，服务从 `/run/secrets/auth_pepper` 读取；原文件保持 `0600`。此文件与 `.env` 均被 Git 和 Docker 构建忽略。密钥至少 32 字节，必须长期保存，重建容器或升级时继续使用同一文件；换密钥可能使现有凭据失效。请勿在 `.env` 中另设 `ROLLBOOK_AUTH_PEPPER`。

推荐用可选的 Docker secret 自动创建首位管理员。先将用户名写入 `.env`（例如 `ROLLBOOK_BOOTSTRAP_USER=owner`），再创建仅部署管理员可读的口令文件，首次启动时带上覆盖文件：

```bash
umask 077
read -rsp '首次管理员口令（至少8字符，且四类字符至少三类）: ' bootstrap_password; printf '\n'
printf '%s' "$bootstrap_password" > secrets/bootstrap_password
unset bootstrap_password
docker compose -f compose.yaml -f compose.bootstrap.yaml up -d
```

`compose.bootstrap.yaml` 仅在显式指定时加载；默认 `docker compose config` 和 `docker compose up -d` 都不需要 `secrets/bootstrap_password`。口令文件内容可带一个结尾换行，程序会去掉。也可在 `compose.yaml` 的 `rollbook.environment` 中设置 `ROLLBOOK_BOOTSTRAP_USER: ${ROLLBOOK_BOOTSTRAP_USER}` 和 `ROLLBOOK_BOOTSTRAP_PASSWORD: ${ROLLBOOK_BOOTSTRAP_PASSWORD}`，在 `.env` 中提供对应值；这种方式会使口令出现在 Compose 配置和容器环境中，建议只用于本地测试。两种口令来源不可同时设置，口令至少 8 字符，且大写、小写、数字、符号四类至少三类。

首次登录后移除引导环境变量、覆盖文件配置及口令文件，再按默认命令重建服务；已有用户时自动引导只记录一次忽略提示，不会更改原密码。也可继续使用交互式命令创建首位用户，按提示输入至少 8 字符，且大写、小写、数字、符号四类至少三类的密码：

```sh
docker compose run --rm -it rollbook bootstrap-user owner
# 已运行的服务也可使用：
docker compose exec rollbook rollbook bootstrap-user owner
```

两条命令二选一。再次执行会报告用户已存在，不会覆盖密码。容器监听 8080，Compose 默认只把宿主机 `127.0.0.1:8080` 暴露给本机反向代理。反代终结 TLS 时，须将其连接到清册的 TCP 地址段填入 `ROLLBOOK_TRUSTED_PROXY_CIDRS`，例如仅同机代理可用 `127.0.0.1/32`。Compose 部署需将该变量显式加入 `compose.yaml` 的 `rollbook.environment`，例如 `ROLLBOOK_TRUSTED_PROXY_CIDRS: ${ROLLBOOK_TRUSTED_PROXY_CIDRS:-}`，并在 `.env` 设置实际代理来源地址段；Zoraxy 应开启并覆盖上游 `X-Forwarded-Proto`，Nginx 可用 `proxy_set_header X-Forwarded-Proto $scheme;`。反代须先清除客户端传入的同名头和 `Forwarded` 头，或将它们规范化为单一值；不要信任整个内网或公网地址段，也不要把清册后端端口直接暴露到公网。只有 TCP 对端在可信地址段内，清册才采信协议头；直连 TLS 始终按 HTTPS 处理。页面风险提示和会话、CSRF Cookie 的 `Secure` 标记均按每次请求实际协议决定。

若必须在可信内网直接用 HTTP 访问，把 `.env` 中 `ROLLBOOK_BIND_ADDR` 设为内网接口地址，并把 `ROLLBOOK_ALLOW_INSECURE_HTTP` 设为 `true` 后运行 `docker compose up -d`。HTTP 请求会显示风险提示，Cookie 不带 `Secure`；未开启该选项时 HTTP 登录会被拒绝。启动日志会提示此选项允许 HTTP 登录。**HTTP 下口令和 key 会在网络中明文传输，只能在可信内网使用。**

数据库、WAL 与默认备份目录均位于 `/data`，由 Compose 的 `rollbook-data` 卷持久化。`docker compose down && docker compose up -d` 不会删除卷；不要使用 `down -v`。启动后及每 24 小时写一次完整 YAML 日备份，首次启动及每 7 天另写周备份。需要把 YAML 备份放在独立卷时，在 `.env` 设 `ROLLBOOK_BACKUP_DIR=/backups`；Compose 已为 `/backups` 提供持久卷。自行换用宿主机绑定目录时，两个目录都要持久化并允许容器用户 `10001:10001` 读写。密钥卷在服务中只读挂载。备份卷应定期复制到其他安全位置。

### 升级和回退

`linux/amd64` 和 `linux/arm64` 共用以下 [GHCR 多架构 index 摘要](docs/release-notes-v0.18.0.md#容器镜像)。推送 tag 仅发布镜像与 Release，不会自动部署。

```text
ghcr.io/cosmogao/rollbook:v0.18.0@sha256:b46d225391fbcb46ff56c6df7f1156acf5a0bfc83c2a43610218f34c9e503862
```

- **`v0.16.x / v0.17.0 → v0.18.0`** 无新增数据库迁移，SQLite 数据库版本保持 `022`。仍须按下文停服冷备并演练恢复。
- **`v0.15.0 → v0.16.x+`**（含直接升级至 `v0.18.0`）首次启动依次执行四个不可逆的前向迁移（`018 → 022`），分别是 `019_parts.sql`、`020_part_moves.sql`、`021_monitors.sql`（重建 `hosts`，提交前执行 `PRAGMA foreign_key_check`）和 `022_hardware_plans.sql`。从更早版本升级时还会先补齐缺失的迁移。

**禁止用 `v0.15.0` 或更早镜像打开已迁移至 `022` 的数据库，也不要让新旧版本共用同一库。**

先核验正式发布的镜像和摘要，再安排升级窗口。**升级前停服并做文件级冷快照。** 停止所有写入，完整保存 `/data`（SQLite 主库和现存的 `-wal`、`-shm` 文件）及独立 `/backups`。以下命令在仓库上级目录创建私有目录，分别归档两个卷并生成文件清单。执行后服务保持停止。

```sh
set -eu
umask 077
snapshot=$(mktemp -d ../rollbook-snapshot.XXXXXX)
docker compose stop rollbook
docker compose cp rollbook:/data/. - > "$snapshot/data.tar"
docker compose cp rollbook:/backups/. - > "$snapshot/backups.tar"
tar -tf "$snapshot/data.tar" > "$snapshot/data.list"
tar -tf "$snapshot/backups.tar" > "$snapshot/backups.list"
printf '%s\n' "$snapshot"
```

1. 复核清单。将两卷归档、原 Compose 配置、`.env`、环境变量、`ROLLBOOK_AUTH_PEPPER` 或 `ROLLBOOK_AUTH_PEPPER_FILE` 指向的文件、密钥卷和身份源密钥材料成套加密保存。默认 Compose 使用 `secrets/auth_pepper`，不会自动转发身份源环境变量。`full` YAML 不含页面加密保存的身份源凭据，不能替代冷快照。
2. 在隔离环境恢复副本，检查属主、权限和登录策略。用已核验的目标固定镜像演练升级。从 `v0.16.x` 或 `v0.17.0` 升级应保持 `022`，从 `v0.15.0` 升级须演练 `018 → 022`。演练前后均应满足 `PRAGMA integrity_check` 返回 `ok`、`PRAGMA foreign_key_check` 无结果。任一检查失败即停止升级。
3. 演练通过后，在 `.env` 中设置 `ROLLBOOK_VERSION=v0.18.0@sha256:b46d225391fbcb46ff56c6df7f1156acf5a0bfc83c2a43610218f34c9e503862`。执行 `docker compose pull rollbook && docker compose up -d`。核对 `docker compose ps` 和 `/healthz`，确认 `/api/version` 返回 `version=v0.18.0`，`commit=8ba87cf`。复核网页登录、存量资产和备份目录。生产环境不用 `main`、`latest` 或 `sha-*`。

**回退时先停服并另存升级后的数据。** 快照之后的写入不会自动保留。成套恢复升级前的 `/data` 和 `/backups` 冷快照、原配置与密钥，避免混入新库文件。按升级前的版本核对数据库，启动对应的官方固定镜像，再复核健康、版本、登录和存量资产。

- 回退至 [`v0.17.0`](docs/release-notes-v0.17.0.md#容器镜像)（`022`）使用 `ghcr.io/cosmogao/rollbook:v0.17.0@sha256:2750b7db16e514a597a8b970e8a09ed956d34e3c7dffec3ca62eca97ca16120b`。
- 回退至 [`v0.16.1`](docs/release-notes-v0.16.1.md#容器镜像)（`022`）使用 `ghcr.io/cosmogao/rollbook:v0.16.1@sha256:289651388355fa7f4d95d0d7a74b0d83f84cc7bceb7d476a4e10fb12aea4b192`。
- 回退至 `v0.16.0`（`022`）使用 `ghcr.io/cosmogao/rollbook:v0.16.0@sha256:55388cc902970f6cde1fac6d486d0ab588222b94787793a2edc6252e6de98156`。
- 回退至 `v0.15.0`（`018`）使用 `ghcr.io/cosmogao/rollbook:v0.15.0@sha256:799f491e33adf5dd00370ce89511ba619248c94e297f099fd887edf68eb3c6f6`。

更早版本的迁移及回退说明见[更新记录](CHANGELOG.md)。

## 备份与恢复

**`v0.15.0` 及更早版本的 `catalog` 或 `full` YAML 缺少硬件表，覆盖恢复会清空后来新增的硬件数据。** 从 `v0.16.0` 起，两种备份都保留采购、配件、装拆历史、整机退役记录、显示器、计划和预留。恢复前会核对预留审计、规格与流转记录。`catalog` 替换清册，`full` 还替换账号和 Key、清除目标库的页面身份源配置。`full` 不含页面加密保存的身份源凭据，文件中关闭了本地登录时会拒绝完整恢复。

服务启动时及每 24 小时在 `ROLLBOOK_BACKUP_DIR` 指定目录原子写入带唯一时间戳的日备份（0600）；未设置时使用数据库目录。首次启动及每 7 天另写周备份。默认保留最近 7 份日备份、4 份周备份，仅轮转 `rollbook-daily-*` 和 `rollbook-weekly-*` 受管文件。`ROLLBOOK_BACKUP_INTERVAL` 与 `ROLLBOOK_BACKUP_WEEKLY_INTERVAL` 使用 Go duration 格式，例如 `1h`、`168h`；`ROLLBOOK_BACKUP_DAILY_KEEP` 与 `ROLLBOOK_BACKUP_WEEKLY_KEEP` 是正整数。周期或保留数无效时使用默认值。网页的「设置 → 备份与恢复」（`/settings?section=backup`）可列出受管文件的时间和大小、下载或选择一份提交恢复，也可上传 YAML。恢复预览列出每类对象的新增、修改、删除及将丢失的变更；审批时若数据已变化会返回冲突，需重新提交。恢复前必须成功保存当前库快照；批准后会清除所有会话，需重新登录。完整备份含密码与 key 的哈希，请按敏感文件管理。

在「设置 → 备份与恢复」选择与文件一致的恢复类型，预览后再批准。用 CLI 运行 `rollbook export > catalog.yaml` 可导出清册，`read` 级 Key 即可。`rollbook import merge.yaml` 只提交合并导入（`kind: merge`），需要 `propose` 或 `write` 级 Key 和网页审批。合并只新增或更新支持的资产，不导入硬件专用表。API Key 不能下载完整备份、提交覆盖恢复或审批。未知 `schema_version` 或校验失败时保留原库。

CSV 合并导入支持 `host`、`network`、`ip`、`service` 四类对象。网页「设置 → 备份与恢复」（`/settings?section=backup`）可下载各类模板并提交 CSV；CLI 用 `rollbook template csv host > hosts.csv` 下载模板，用 `rollbook import csv host hosts.csv` 提交，其他类型替换 `host` 即可。CLI 使用所选 profile 的服务地址与 Key。文件提交后进入与 YAML 合并导入相同的预览和审批队列；即使使用提议级 Key，也须由网页用户批准后才能写入。导入文件上限 16 MiB；待处理数量与 7 天过期规则同 YAML。

CSV 使用 UTF-8 编码（可带 BOM），首行是模板列名，列名区分大小写；未知、重复、缺少必填列会返回行列错误。每行 `id` 必须带类型前缀（如 `host:`），文件内重复 ID 会被拒绝。新增对象不填 `rev`；更新现有对象必须填写当前正整数 `rev`，不一致会在预览中标为冲突。空单元格表示不提供该字段，不会把现有值清空；必填列不能留空。JSON 列填写合法 JSON；URL 列只接受绝对 HTTP/HTTPS 地址。关联列填对象 ID，可引用库中已有对象或同批文件中的对象；不存在的引用会显示定位错误。CSV 会映射到原合并模型，原 YAML 导入格式与行为不变。

## 前端开发

网页源码位于 `web/src/`，使用 React、TypeScript 和 Vite。首次开发运行 `npm ci --prefix web`，修改后运行 `npm run typecheck --prefix web` 与 `npm run build --prefix web`；改动样式或视觉令牌时同时运行 `python3 docs/frontend-standard/validate.py` 与 `python3 scripts/validate-brand-tokens.py`。构建产物 `web/dist/` 随仓库提交，并由 Go 内嵌，因此直接执行 `go build ./cmd/rollbook` 无需 Node。提交前确认重新构建后的 `web/dist/` 与源码一致。

采用 Apache-2.0 许可证开源。
