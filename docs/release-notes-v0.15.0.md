# v0.15.0 正式发布说明

本版已正式发布：[v0.15.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.15.0)。发布文档（[#88](https://github.com/CosmoGao/rollbook/pull/88)）经 CI 与测试审查独立验收并 squash 合入 `main` 后，已于最终 `main` 提交推送 annotated tag `v0.15.0`；下文记录真实产物核验。**CI 推 tag 仅发布镜像与 Release，不自动触碰生产宿主机**；现有实例不会自动升级，现网登录策略与身份源配置保持不变。本文发版后证据回写位于后续 `main`，不属于不可变的 `v0.15.0` tag。

## 变更范围（`v0.14.0..v0.15.0`）

本版依据 `v0.14.0..v0.15.0` 的已合并提交（[#80](https://github.com/CosmoGao/rollbook/pull/80)–[#87](https://github.com/CosmoGao/rollbook/pull/87) 及发布文档 [#88](https://github.com/CosmoGao/rollbook/pull/88)）归档。其中 **[#80](https://github.com/CosmoGao/rollbook/pull/80) 仅为 `v0.14.0` 正式发布产物证据回写，[#88](https://github.com/CosmoGao/rollbook/pull/88) 为 `v0.15.0` 发布文档归档，均不是本版功能变更**；其余 7 个 PR（[#81](https://github.com/CosmoGao/rollbook/pull/81)–[#87](https://github.com/CosmoGao/rollbook/pull/87)）全部为前端界面、静态图形标、令牌校验脚本与文档演进：

1. **统一系统设置页与个人设置重构（[#81](https://github.com/CosmoGao/rollbook/pull/81)、[#82](https://github.com/CosmoGao/rollbook/pull/82)）**
   - 主侧栏「设置」直达统一系统设置页 `/settings`，将本地登录、LDAP / LDAPS、通用 OIDC、飞书、账号与绑定、认证审计、备份与恢复七个分组收拢于同一路由（`/settings?section=ldap|oidc|feishu|accounts|audit|backup`），提供桌面二级导航与窄屏单行切换栏；组间切换无弹窗保留草稿并标出「未保存」，离开设置或刷新时二次确认。
   - 个人设置（`/settings/personal`）收整为「账号信息」「界面偏好」（[#83](https://github.com/CosmoGao/rollbook/pull/83) 增补语言与三态主题）「邮箱与飞书」「安全与会话」四个区块，完整保留 `/settings/personal` 飞书授权绑定回调路径与会话边界；改进备份下载按钮与导入预览布局。
   - 修复账号与绑定表单中「允许登录」复选框受全宽文本控件规则影响导致的尺寸拉伸问题（[#82](https://github.com/CosmoGao/rollbook/pull/82)）。
2. **CSS 分层架构重构、组件原语与 P0 清零（[#83](https://github.com/CosmoGao/rollbook/pull/83)）**
   - 废除单行压缩旧样式 `web/src/base.css`，拆分为 `reset-and-base.css`、`shell.css`、`primitives.css`、`views.css`、`topology.css` 五个分层样式模块，全站 `!important` 清零，媒体查询断点收口至 `1199px` / `767px` 与标准能力查询。
   - 补齐共享 `queryClient`、本地化时间格式化与剪贴板复制原语、中文字段与操作词典及 Radix `ConfirmDialog` / `PromptDialog` / `DropdownMenu` / `Toast`，将全站 14 处原生 `confirm`/`prompt` 弹窗全部替换为可管理焦点的 Radix Dialog。
   - 清零深色模式链接与面包屑对比度不足、ReactFlow 暗色 Controls/MiniMap/边标签漏白、危险按钮被 `.row button` 覆写、Webhook 提醒表单与备份文件选择器等 UI 工艺缺陷；侧栏与移动抽屉增补「变更与上下文」（页内切换 `/changes` 与 `/contexts`），桌面顶栏收口为全局搜索入口、单键主题切换与右上角头像账户菜单，移动端压缩为 2 行紧凑顶栏且保持 44px 触控目标与零横向溢出。
3. **全站核心业务视图等宽排版、去重与交互提档（[#84](https://github.com/CosmoGao/rollbook/pull/84)）**
   - 全站 IP、CIDR、端口、版本号、对象 ID、Key 名称与时间戳统一等宽 `tabular-nums` 排版并提供一键复制与 Toast 反馈。
   - 总览移除重复搜索框与冗余快捷卡片并改用轻文字链；资产维护补齐主 Tab 实时计数、1px 主机导轨树及 390px 响应式卡片行；详情页将破坏性操作收口至「更多操作」溢出菜单；搜索页统一等宽网格并新增动态类型筛选芯片；Agent 接入页将多段配置收口为 5 客户端 Tab 切换器与内置复制按钮。
4. **项目级视觉令牌覆盖、新石板蓝几何图形标与登录页升级（[#85](https://github.com/CosmoGao/rollbook/pull/85)）**
   - 保持固定基线 `docs/frontend-standard/*`（`v1.0.0`）只读不变，依据规范 §14.7 维护 `web/src/styles/brand-overrides.css`（主/危险实心按钮去灰边、柔化控件边界、极浅卡片微投影、深色沉静石板表面阶梯与浅色克制侧栏），配套纯 Python 3 标准库校验脚本 `scripts/validate-brand-tokens.py` 及[项目视觉覆盖记录](brand-overrides.md)（全量 252 组对比度与 125 项结构断言通过）。
   - 替换历史墨绿图标为全新石板蓝几何图形标（`web/public/icon.svg`、`icon-192.png`、`icon-512.png`、`BrandMark`，同步更新 `manifest.webmanifest` 与 `theme-color`）；登录页升级本地/LDAP 分段控制器、第三方登录分隔线与线性图标及紧凑右上角主题/语言栏。
5. **`⌘K` Command Palette、拓扑右侧检视抽屉、三段表单与视觉 Diff（[#86](https://github.com/CosmoGao/rollbook/pull/86)）**
   - 已登录工作台任意页支持 `⌘K` / `Ctrl+K` 或点击顶栏搜索入口唤起 Radix Dialog 悬浮 Command Palette（空输入态含 12 项快捷导航与 2 项高频动作，输入关键词防抖 160ms 实时检索 `/api/search`，完整支持键盘导航与携带查询词直达 `/search`）。
   - 拓扑页移除写死高度的站点卡片与主机下方全宽粗框「查看」按钮，改为自适应高度卡片与紧凑节点卡片，并新增右侧检视抽屉（窄屏 `<768px` 自适应为底部抽屉），展示徽标、所属站点/宿主、一键复制等宽 IP/安全 URL、直接子资产及跳转操作入口。
   - 资产新建/编辑表单重构为「基本信息」「位置与归属」「进阶设置」三段分组与语义「必填」标签，技术 `ID` 字段降级至进阶设置折叠区并保留自动 slug 预览与手动编辑；待处理提案差异列表升级为新旧值视觉 Diff 对比（旧值红底删除线 `→` 新值绿底高亮），保留冲突警示与 `rev` 校验。
6. **搜索框聚焦几何修复与审计/冲突字段中文化补全（[#87](https://github.com/CosmoGao/rollbook/pull/87)）**
   - 修复搜索页 `.search-box` 聚焦态高度塌陷并在离开 `/search` 时清空顶栏搜索词恢复默认占位文案；补全 `mark_verified`、`record_note`、`put_context`、`host_offline`、`host_restore`、`revoke_key` 等审计操作名及待处理提案冲突字段（`fields.*`）的中英文映射，消除裸露后端原始键。

本版未新增目标版本截图。真实 LDAP、OIDC、飞书上游联调仍须在受控环境单独验证，真人读屏与系统软键盘专项尚未验证；没有新增全站 RBAC、自动开户或群组映射。外部身份登录与公开回调校验规则继续以[外部身份登录](external-auth.md)与[公开地址与校验](public-auth-origin.md)为准。

## 升级与回退

经源码复核 `v0.14.0..v0.15.0`，全部功能改动均位于前端代码、静态资产、校验脚本与文档，**无新增数据库迁移**（最新前向迁移仍为 `internal/db/migrations/018_feishu_email.sql`）、**无 Go 后端 API、认证/权限模型或密钥方案变更**；不改变现有登录策略或身份源启用状态。

升级前仍须严格执行文件级冷快照与恢复点核验：先停服（例如 `docker compose stop rollbook`），完整备份包含 SQLite 主库及 `-wal`、`-shm` 文件的 `/data` 目录/卷，并另存独立使用的 `/backups` 卷；同时妥善保存原 `.env`、环境变量、`ROLLBOOK_AUTH_PEPPER`（或其 `_FILE` 文件）、身份源环境变量或 `_FILE` 文件以及认证配置加密所需密钥材料，并在隔离环境使用该快照验证可恢复性。**完整 YAML 备份不含页面身份源凭据，不可替代文件级快照。**Compose 停服与快照复制示例见 [README 升级和回退](../README.md#升级和回退)；仓库默认 `compose.yaml` 不自动转发身份源环境变量，须核对实际部署配置。

回退时先停服，恢复升级前完整 `/data` 与独立 `/backups` 文件级快照、当时的配置与原 pepper 及身份源密钥材料，再启动上一正式镜像 `ghcr.io/cosmogao/rollbook:v0.14.0@sha256:5b116dabebd401bcda38197db329680f7ca05fc2c277fd9f4ecb6998f39a01bc`（不要仅靠 YAML 恢复替代快照，也不得让新旧版本同时打开同一数据库）。若原 pepper 丢失或更换导致页面密文无法解密，须先在本机运行 `rollbook auth local-login enable` 保留本地恢复入口，再重新填写页面凭据。生产环境升级请固定下文已核验的多架构镜像针 `ghcr.io/cosmogao/rollbook:v0.15.0@sha256:799f491e33adf5dd00370ce89511ba619248c94e297f099fd887edf68eb3c6f6`，严禁使用 `:main`、`:latest` 或 `:sha-*`；实际宿主机部署另行办理，不在本发版范围内执行。

## 正式产物核验

正式 [v0.15.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.15.0)（非草稿、非预发布）。annotated tag `v0.15.0`（tag 对象 `47097588566e648542e10cfb3170ee06352d5c26`）解引用完整提交 SHA 为 `46ccc86bcdfbbfc0e0272206a8e8c1b95dc67f1c`，与推 tag 时最终 `main`（[#88](https://github.com/CosmoGao/rollbook/pull/88)）一致。tag `Build` 工作流 [49579695439](https://github.com/CosmoGao/rollbook/actions/runs/49579695439) 的 `test` 与 `publish` 均成功。

正式多架构镜像固定针：`ghcr.io/cosmogao/rollbook:v0.15.0@sha256:799f491e33adf5dd00370ce89511ba619248c94e297f099fd887edf68eb3c6f6`。

- `linux/amd64` manifest：`sha256:308d72bcfd32a4c60b017c0d5abb570f8d08a11ebd35be9a388ea94e152f96f3`（image config `sha256:9010b577633944cace058d314595807b56e5c9da6188c24b62d54890e436bedc`）
- `linux/arm64` manifest：`sha256:2a1cd456b4537673c3ee1017d19c7b20c6cbc78cf71c8e01254d8ad6297851bc`（image config `sha256:5c9a8a3b3003221d306ee186fd7dd7ab5ca970fc7c9693aa1534c46503d28a9d`）
- 两个平台 image config 的 OCI 标签均已读取并核对：`org.opencontainers.image.version=v0.15.0`、`org.opencontainers.image.revision=46ccc86bcdfbbfc0e0272206a8e8c1b95dc67f1c`、`org.opencontainers.image.source=https://github.com/CosmoGao/rollbook`、`org.opencontainers.image.licenses=Apache-2.0`。

从正式 Release 下载六平台 CLI 归档、`install.sh` 与 `SHA256SUMS` 后，执行 `sha256sum -c SHA256SUMS`：七项全部 `OK`。`SHA256SUMS` 自身 SHA-256 为 `b4039000d15a07e6154c657834293723559e82d07ad42df8d8da8b15c5662ff8`。清单内容：

```text
783d90077c54376ad152441b051f9e3fa40ee33810a25449132f79bc31d14396  rollbook_v0.15.0_darwin_amd64.tar.gz
51c05fba1fe8e9e9d4054325936be5ff30a19a8208fe15a5db801bc33a1086d2  rollbook_v0.15.0_darwin_arm64.tar.gz
b8392442d6a3ad074b4a360fa312cf5cf192c94e5688f719ab037edf8de75c4f  rollbook_v0.15.0_linux_amd64.tar.gz
d705425707b25581c015cdf08a8ac594acd9399dfbbd7e9f0b30cb355ee247f7  rollbook_v0.15.0_linux_arm64.tar.gz
80c1b3726453800907ddce735b0cdb00aa66cff3d8651d3166348277311fb31b  rollbook_v0.15.0_windows_amd64.tar.gz
4189431abe074298855b5101f2f73ea806a2d0dc4fa1b8591114f52a0052daf6  rollbook_v0.15.0_windows_arm64.tar.gz
0aaba784085c18ccfb2a8a4b45b28a3b999bcf4aab9979d960381da177ef9515  install.sh
```

在 `linux/amd64` 解包并执行 `./rollbook version`，输出：`rollbook v0.15.0 (46ccc86)`。**CI 推 tag 仅发布镜像与 Release，不自动触碰生产宿主机**；本节产物核验完成**不代表现网已部署**。

复核命令：`git ls-remote origin refs/tags/v0.15.0 refs/tags/v0.15.0^{}`、`gh release view v0.15.0 --json url,name,isDraft,isPrerelease,assets`、`docker buildx imagetools inspect ghcr.io/cosmogao/rollbook:v0.15.0`、`crane manifest` 与 `crane config --platform linux/amd64|linux/arm64`（复算原始字节 SHA-256 并核对 OCI Labels）、`gh release download v0.15.0 --dir release-assets`、`cd release-assets && sha256sum -c SHA256SUMS`、`tar -xzf rollbook_v0.15.0_linux_amd64.tar.gz rollbook && ./rollbook version`。
