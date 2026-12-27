# Rollbook v0.18.0 发布说明 · 预览并一键永久删除服务所属记录与多层笔记

[Rollbook v0.18.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.18.0) 已于 2026-12-27（UTC）正式发布。推送 tag 时，GitHub Actions 仅发布镜像与 Release，不会自动触碰宿主机或升级现有实例。

在网页中清理服务时，可以先预览全部所属记录和笔记，核对后一次确认删除整份清单。**删除成功后无法撤销。** 若只需标记服务下线并保留历史，请将状态改为「停用」。从 `v0.17.0` 升级无新增数据库迁移，仍须**停服冷备完整 `/data` 和 `/backups`，并在隔离环境验证恢复**。

部署时请固定以下 GHCR 镜像。`linux/amd64` 和 `linux/arm64` 共用同一个多架构 index 摘要。

```text
ghcr.io/cosmogao/rollbook:v0.18.0@sha256:b46d225391fbcb46ff56c6df7f1156acf5a0bfc83c2a43610218f34c9e503862
```

## 变更范围

[`v0.17.0..v0.18.0`](https://github.com/CosmoGao/rollbook/compare/v0.17.0...v0.18.0) 中，只有 [#103](https://github.com/CosmoGao/rollbook/pull/103)（`2159628`）引入了新功能，包含网页删除弹窗、服务端预览与确认接口、内嵌网页、测试及使用说明。[#102](https://github.com/CosmoGao/rollbook/pull/102)（`76f82be`）仅回写 [v0.17.0 正式产物证据](release-notes-v0.17.0.md#正式产物核验)，[#104](https://github.com/CosmoGao/rollbook/pull/104)（`8ba87cf`）仅归档本版发布文档。两项文档变更均不计入新增功能或修复。

在「资产 → 服务 → 详情 → 更多 → 删除」填写原因，点击「预览删除范围」。清单按资产分组展示名称、编号和状态。展开「笔记明细」可核对笔记编号与创建时间，预览不返回笔记正文。

| 场景 | 可验证的行为 |
| --- | --- |
| 从服务详情发起 | 服务端列出服务本身、所属端口、访问入口、版本和各层附属笔记，包括笔记下的笔记。清单不受详情页笔记显示条数限制。 |
| 从端口、访问入口或版本详情发起 | 仅列出该记录及各层附属笔记，保留所属服务及其余记录。两种发起方式都保留宿主机、其他服务、共用网关和凭据。 |
| 存在手工依赖、其他入口的反代链、凭据或上下文引用，或清单对象有待审提议 | 弹窗列出阻塞项，禁止确认。先处理相关引用或提议，再重新预览。 |
| 双击预览、取消或返回 | 预览和永久删除按钮分列，忽略同一次连击的后续点击。清单独立滚动，右侧「取消」默认获得焦点。取消不写入，返回可修改原因。 |
| 预览后记录发生变化 | 确认时发现冲突会返回 HTTP `409`，本次不删除任何记录。弹窗清空过期清单、保留原因并聚焦错误提示。重新预览后焦点回到「取消」。若发起对象本身的版本已变化，先刷新详情。 |
| 明确确认「永久删除 N 条」 | N 包含笔记，不含自动依赖。提交期间防止重复提交。成功后可在「变更与上下文 → 最近变更」（`/changes`）逐条核对删除审计。 |

## 使用与权限边界

两个接口仅接受网页登录会话，沿用同源与 CSRF 校验，拒绝 `read`、`propose` 和 `write` 全部 API Key。单条删除与 Agent 删除提议仍执行原有引用检查，Agent 不能代批或发起整批删除。

1. `POST /api/changes/delete-preview` 只提交发起对象的 `id` 和 `rev`。服务端根据归属关系计算 `items` 和 `blockers`，仅无阻塞时返回摘要 `snapshot`。摘要用于检测变化，不能代替会话授权。
2. `POST /api/changes/delete-confirm` 提交 `id`、`rev`、`snapshot` 和必填的 `reason`。服务端在写事务内重算范围与摘要，核对修订号、创建和修改时间、自动依赖及新增阻塞项。客户端不能自行指定待删编号列表。
3. 核对通过后，在同一事务内清理自动依赖，从叶到根删除记录及搜索索引，为每条记录写入包含原因和根对象编号的删除审计。若其他入口仍共用同一反代节点，保留所需的自动依赖。任一步失败整批回滚。

详见[网页操作](../README.md#网页使用)和[整批删除设计](design.md#服务及附属记录的整批删除)。可在仓库根目录用临时数据库复核以下场景，无需真实资产。示例服务含 1 个端口、1 个入口和 6 条笔记，合计 9 条。模拟末项删除失败时应保留全部记录且无删除审计，成功时应有 9 条审计，宿主机和共用网关仍在。

```sh
go test -v -count=1 -run '^(TestDeleteGroup.*|TestDeleteEndpointPreservesSharedProxy|TestGroupDeletionWebOnly)$' ./internal/catalog ./internal/httpapi
```

## 升级前必读

- 从 `v0.16.x` 或 `v0.17.0` 升级无新增数据库迁移，数据库版本保持 `022`，最新迁移仍为 `022_hardware_plans.sql`。相对 `v0.17.0`，用户认证流程、pepper 与密钥方案、审批权限均未改变。
- 从 `v0.15.0` 跨版升级，首次启动仍会依次执行[四个不可逆的前向迁移](release-notes-v0.16.0.md#变更范围)（`018 → 022`）。更早版本会先补齐缺失的迁移。**严禁用 `v0.15.0` 或更早镜像打开已迁移至 `022` 的数据库，禁止新旧版本共用同一库。**
- `full` YAML 不含页面加密保存的身份源凭据，完整恢复还会清除目标库的页面身份源配置。`v0.15.0` 及更早版本的 YAML 缺少硬件表，覆盖恢复会清空后来新增的硬件数据。**YAML 不能替代文件级冷快照。**

## 停服、验证与切换

1. 升级前对照文末的核验记录，确认版本、标签指向的提交和 GHCR 多架构 index 摘要。生产环境禁用 `:main`、`:latest` 和 `:sha-*`。保留原登录策略、卷映射和网络边界。
2. 停服并确认全部写入停止。对完整 `/data`（含 SQLite 主库和现存的 `-wal`、`-shm`）与独立 `/backups` 分别做文件级冷快照。将两卷快照、原 Compose 配置、`.env`、环境变量、`ROLLBOOK_AUTH_PEPPER` 或 `ROLLBOOK_AUTH_PEPPER_FILE` 指向的原文件、密钥卷及身份源密钥材料成套加密保存。默认 Compose 使用 `secrets/auth_pepper`，不会自动透传身份源环境变量。见 [Compose 冷备示例](../README.md#升级和回退)。
3. 在隔离环境恢复副本，检查文件清单、属主、权限和数据库版本。用核验过的目标固定镜像演练启动。`v0.16.x` 和 `v0.17.0` 应保持 `022`，`v0.15.0` 应完成 `018 → 022`。演练前后检查 `PRAGMA integrity_check` 返回 `ok`、`PRAGMA foreign_key_check` 无结果，并核对登录策略与存量资产。任一检查失败即停止切换，保留原始快照。
4. 演练通过后，在 Compose 的 `.env` 中设置 `ROLLBOOK_VERSION=v0.18.0@sha256:b46d225391fbcb46ff56c6df7f1156acf5a0bfc83c2a43610218f34c9e503862`。执行 `docker compose pull rollbook && docker compose up -d`。确认 `docker compose ps` 显示服务健康，`/healthz` 返回 `ok`，`/api/version` 返回 `version=v0.18.0` 且 `commit=8ba87cf`。复核网页登录、存量资产、变更记录和备份目录。永久删除只用隔离测试数据验证。

## 回退到 v0.17.0

1. 停服并另存升级后的数据，核对快照之后的增量。这些写入不会自动保留。
2. 成套恢复升级前 `v0.17.0` 的 `/data` 与 `/backups` 冷快照、原配置、`.env`、pepper 及身份源密钥材料。确认恢复的是原 `022` 库，避免混入升级后的 WAL 或共享内存文件。
3. 启动下列[官方固定镜像](release-notes-v0.17.0.md#容器镜像)，复核健康、版本、登录、存量资产与备份目录。

```text
ghcr.io/cosmogao/rollbook:v0.17.0@sha256:2750b7db16e514a597a8b970e8a09ed956d34e3c7dffec3ca62eca97ca16120b
```

若从其他版本直接升级，请恢复对应版本的升级前快照、配置和密钥，使用[配套镜像](../README.md#升级和回退)。例如回退至 `v0.15.0` 必须恢复原 `018` 库。

## 正式产物核验

- [GitHub Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.18.0) 已公开，`draft=false`、`prerelease=false`。附注标签（annotated tag）`v0.18.0` 的对象 SHA 为 `939964443e3c059fb447580d013c0d6a3c3c1e9f`，解引用至 [`8ba87cfb9859c086591e45c7393998d87ff2d24e`](https://github.com/CosmoGao/rollbook/commit/8ba87cfb9859c086591e45c7393998d87ff2d24e)，与发布时的 `main` 一致。
- 标签触发了 [Build #52097515594](https://github.com/CosmoGao/rollbook/actions/runs/52097515594)，`test` 与 `publish` 均通过。
- 标签中的文档保留发布前的表述。核验记录通过独立文档 PR 补入后续 `main`，不改变 `v0.18.0` 标签及其指向的提交。

### 容器镜像

从 GHCR 按版本和摘要读取的多架构 index 一致。复算 index、两份 manifest 及两份 image config 的 SHA-256，结果均与 GHCR 记录匹配。部署时使用页首的 index 摘要。

| 平台 | manifest 摘要 | image config 摘要 |
| --- | --- | --- |
| `linux/amd64` | `sha256:f36772d177ad510f2ceceec005fdcfb74da302e12da2ad116bed521b2df3956d` | `sha256:e56a6d4b2efd98ab4987e44d8982b40c17540b3ebcfa6311614180fa6d6af2fd` |
| `linux/arm64` | `sha256:86ca2bc637ec1905df587b88f670ab91586f7052731fe003fea7fc0a28a60eea` | `sha256:6c300634b30179d362ae8ef031951a252c41832c41431583e3f4516012d92928` |

两份 image config 均包含以下 OCI 标签。

```text
org.opencontainers.image.version=v0.18.0
org.opencontainers.image.revision=8ba87cfb9859c086591e45c7393998d87ff2d24e
org.opencontainers.image.source=https://github.com/CosmoGao/rollbook
org.opencontainers.image.licenses=Apache-2.0
```

### CLI 与安装脚本

六个 CLI 归档、[`install.sh`](https://github.com/CosmoGao/rollbook/releases/download/v0.18.0/install.sh) 与 [`SHA256SUMS`](https://github.com/CosmoGao/rollbook/releases/download/v0.18.0/SHA256SUMS) 的大小和 SHA-256 均与 GitHub Release 记录一致。`SHA256SUMS` 自身的 SHA-256 为 `813a4d77cfd5ab7f66c23eac74678cc2af32afce518b548822537e5d49751dbd`。清单中七项校验全部通过。

```text
e1e3c4f4d80442ecc9b54693547a74548464eaf366b4ddf366eace8f49796ae9  rollbook_v0.18.0_darwin_amd64.tar.gz
25056d84c9bd74d8b2c9ff45fd09aea34a24075255ee5acef27cdbcff099bc05  rollbook_v0.18.0_darwin_arm64.tar.gz
843fd8adc4e4e54612f8dc880eb056a838a247fea80a03eaa09e426e0e012525  rollbook_v0.18.0_linux_amd64.tar.gz
05eeb3ace9603a593868393d5e5297cd082bdc7072fcf078903bfaf4e339d172  rollbook_v0.18.0_linux_arm64.tar.gz
841738a01745f4d4a01304bd00d0b4d2c37eae1756a3498799ea5fab56b329ea  rollbook_v0.18.0_windows_amd64.tar.gz
d5ce8fb4ee28d5280cb434912a5238e253def381a23532fd950a67a0cbe8420e  rollbook_v0.18.0_windows_arm64.tar.gz
0aaba784085c18ccfb2a8a4b45b28a3b999bcf4aab9979d960381da177ef9515  install.sh
```

从 `v0.18.0` 标签检出源码，用 Go `1.24.13` 按 [Build 工作流](https://github.com/CosmoGao/rollbook/blob/v0.18.0/.github/workflows/build.yml) 的目标顺序和参数重建。六个二进制均与对应归档内的文件逐字节一致。首个目标 `linux/amd64` 的构建信息为 `vcs.modified=false`。此后 `dist/` 中已有前面生成的未跟踪归档，后五个目标均显示 `vcs.modified=true`。重建过程中受 Git 跟踪的文件保持不变。

仅在 `linux/amd64` 实际运行。`./rollbook version` 输出 `rollbook v0.18.0 (8ba87cf)`。将 `ROLLBOOK_INSTALL_DIR` 指向独立临时目录并执行 `ROLLBOOK_VERSION=v0.18.0 sh install.sh`，安装结果与归档内二进制逐字节一致。

在空目录中下载全部文件。先核对清单自身的摘要，再校验归档和脚本。macOS 可用 `shasum -a 256` 代替 `sha256sum`。最后两行仅适用于 `linux/amd64`。

```sh
gh release download v0.18.0 --repo CosmoGao/rollbook
sha256sum SHA256SUMS
sha256sum -c SHA256SUMS
tar -xzf rollbook_v0.18.0_linux_amd64.tar.gz rollbook
./rollbook version
```

校验通过后，Linux 和 macOS 可运行 `ROLLBOOK_VERSION=v0.18.0 sh install.sh`。Windows 请解压对应架构的归档。安装脚本只接受版本号，容器镜像摘要仅用于部署。
