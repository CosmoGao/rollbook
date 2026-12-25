# Rollbook v0.17.0 发布说明 · Agent 按授权证据批量核实资产

[Rollbook v0.17.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.17.0) 已于 2026-12-25（UTC）正式发布。推送 tag 仅通过 GitHub Actions 发布镜像和 Release，不会自动触碰生产宿主机或升级现有实例。

可信 Agent 可用独立清单或快照核实站点、主机和服务。待审硬件提议依赖主机当前版本时，清册会暂缓该主机的核实，让原提议继续接受人工审批。从 `v0.16.1` 升级无新增数据库迁移，仍须**停服冷备完整 `/data` 和 `/backups`，并在隔离环境验证恢复**。

部署时请固定以下 GHCR 镜像。`linux/amd64` 和 `linux/arm64` 共用同一个多架构 index 摘要。

```text
ghcr.io/cosmogao/rollbook:v0.17.0@sha256:2750b7db16e514a597a8b970e8a09ed956d34e3c7dffec3ca62eca97ca16120b
```

## 变更范围

[`v0.16.1..v0.17.0`](https://github.com/CosmoGao/rollbook/compare/v0.16.1...v0.17.0) 中，[#99](https://github.com/CosmoGao/rollbook/pull/99)（`90b5d77`）新增分页查询、独立证据核实和网页审计展示，[#100](https://github.com/CosmoGao/rollbook/pull/100)（`07a6fce`）保护待审硬件提议。[#98](https://github.com/CosmoGao/rollbook/pull/98)（`f82d899`）仅回写 [v0.16.1 正式产物证据](release-notes-v0.16.1.md)。[#101](https://github.com/CosmoGao/rollbook/pull/101)（`eabdc51`）仅归档本版发布文档。后两项均不计入新增功能或修复。

| 场景 | 可验证的行为 |
| --- | --- |
| 查询超过 500 项待办 | `rollbook unverified` 收齐从未核实或上次核实超过 30 天的站点、主机和服务。REST 首次用 `GET /api/assets/unverified?after=`，MCP 用 `list_unverified({})`。每页最多 100 项，将非空 `next_after` 作为下一页的 `after`。按不可变 ID 升序翻页，核实前页对象不会漏掉后页已有的待办。运行期间新增在游标之前的待办留到下次。网页省略 `after` 仍返回完整对象数组。 |
| 读取或提交含特殊字符的 ID | 将整个 ID 编码为一个路径段。斜杠编码为 `%2F`，字面量 `%2F` 编码为 `%252F`。服务端逐段解码一次，能区分这两种 ID。 |
| 提交独立观测 | REST `POST /api/assets/{id}/verify-evidence` 或 MCP `verify_evidence` 逐项提交 `rev` 和 `evidence`。一致时仅更新该对象的核实及修订元数据，`rev` 加一并追加一条审计。立即重跑跳过已核实对象。 |
| 待审配件流转 `move_parts` 或硬件计划 `change_plan`（含备件预留）依赖当前主机版本 | 证据比对通过后，服务端在同一事务内检查待审提议，写入前返回 HTTP `409 pending_host_review`，MCP 返回同名错误码。主机仍在待办中，`rev` 与核实信息不变，不写成功审计。CLI 本轮跳过该主机，继续处理其他对象，不将其列入 `connection_help`。人工批准或驳回后，下次运行重读版本并重新取证。 |
| 在「变更与上下文 → 最近变更」（`/changes`）回读 | `verify_evidence` 显示为「Agent 证据核实」或 “Agent evidence check”。可核对执行者、脱敏来源引用、采集时间、`base_rev → rev` 与比对一致的字段名。清单凭据、端点、原始响应和观测值不写入审计。 |

## 使用与权限边界

使用配套的 `v0.17.0+` CLI 和服务端。`read`、`propose` 和 `write` Key 都能查询待办。仅 `write` 级 Agent Key 能执行证据核实，网页会话无此权限。任何 Key 均不能代批。`verify`、`mark_verified` 与 `verify-batch` 仍供人工核实，拒绝夹带 `evidence`。

1. 用 `rollbook login` 配置清册连接。运行 `rollbook verify-evidence [--inventory HTTPS地址] [--snapshot JSONL文件]`，至少指定一个已授权的独立来源。CLI 只向指定清单发起 GET，可通过独立的 `ROLLBOOK_INVENTORY_TOKEN` 提供只读授权。清册 Key 只发给清册。JSONL 每行一条记录，登记 ID 唯一。快照可单独使用或在断连、缺记录、来源服务异常时补足，不能覆盖已有在线观测的冲突。
2. CLI 在取证前收齐待办，逐页检查 `protocol=evidence-v1` 和 `can_verify=true`。若旧版服务端缺少能力或权限不足，CLI 在取证与写入前停止。MCP 客户端先用 `tools/list` 核对工具，按 `list_unverified`、`get_asset`、`verify_evidence`、`get_changes` 的顺序查询、重读、提交与回读。不得回退到人工入口自动标记。
3. 服务端在同一事务内复核 ID、类型、当前 `rev`、待核实状态及已登记的规范事实。`source_ref` 限 `inventory:<清单编号>:<记录编号>` 或 `snapshot:<清单编号>:<记录编号>`，编号均为 1 至 18 位正整数。`observed_at` 取自原始 `collected_at`，须在最近 24 小时内，不早于对象 `updated_at` 且不晚于服务端当前时间。名称、状态及各类型必填和已登记的比对字段须逐字一致。不得用清册导出充当独立来源或改写采集时间。
4. 命令成功退出只表示报告已生成，请逐项查看 `outcome`。遇到版本冲突、过期、缺证或事实不符时，CLI 重新读取对象和来源，每项最多三轮。只对连续三轮断连且无可用替代记录的对象汇总 `connection_help`。权限不足、格式错误和事实不符均不属于断连。

来源真实性依赖受信任的 Agent 和独立清单。清册服务端不访问外部清单，不新增主动扫描、远程执行或定时任务。见 [CLI 示例](../README.md#agent-批量核实资产)、[事实字段与失败处理](design.md#agent-证据核实)和 [MCP 示例](../skills/rollbook/SKILL.md#agent-证据核实)。

可在仓库根目录用合成数据复核，无需外部账号或真实资产。第一条命令的 15 项中应有 7 项通过，仅 `service:offline` 进入 `connection_help`。第二条验证待审主机暂缓核实、同批其余 3 项通过，提议驳回后补齐该主机，再次运行没有新增写入。

```sh
go test -v -count=1 -run '^TestEvidenceMixedRun$' ./cmd/rollbook
go test -v -count=1 -run '^TestEvidencePendingHostBatch$' ./cmd/rollbook
```

## 升级前必读

- 从 `v0.16.x` 升级，数据库版本保持 `022`，最新迁移仍为 `022_hardware_plans.sql`。相对 `v0.16.1`，用户认证流程、pepper 与密钥方案、审批权限均未改变。
- 从 `v0.15.0` 跨版升级，首次启动仍会依次执行[四个不可逆的 SQLite 前向迁移](release-notes-v0.16.0.md#变更范围)（`018 → 022`）。更早版本会先补齐缺失的迁移。禁止用 `v0.15.0` 或更早镜像打开已迁移至 `022` 的数据库，禁止两个版本共用同一库。
- `full` YAML 不含页面加密保存的身份源凭据，完整恢复还会清除目标库中的页面身份源配置。`v0.15.0` 及更早版本的 YAML 缺少硬件表，覆盖恢复会清空后来新增的硬件数据。**YAML 不能替代文件级冷快照。**

## 停服、验证与切换

1. 按下方核验记录核对版本、提交及 GHCR 多架构 index 摘要。生产环境禁用 `:main`、`:latest` 和 `:sha-*`。保留原登录策略、卷映射与网络边界。
2. 停服并确认全部写入停止。对完整 `/data`（含 SQLite 主库及现存 `-wal`、`-shm`）和独立 `/backups` 分别做文件级冷快照。将两卷快照、原 Compose 配置、`.env`、环境变量、`ROLLBOOK_AUTH_PEPPER` 或 `ROLLBOOK_AUTH_PEPPER_FILE` 指向的原文件、密钥卷及身份源密钥材料成套加密保存。默认 Compose 使用 `secrets/auth_pepper`，不会自动透传身份源环境变量。见 [Compose 冷备示例](../README.md#升级和回退)。
3. 在隔离环境恢复副本，核对文件清单、属主、权限和数据库版本。用已核验的目标固定镜像演练启动。`v0.16.x` 应保持 `022`，`v0.15.0` 应完成 `018 → 022`。演练前后检查 `PRAGMA integrity_check` 返回 `ok`、`PRAGMA foreign_key_check` 无结果。复核登录策略与存量资产。任一检查失败即停止切换，保留原始快照。
4. 演练通过后，在 Compose 的 `.env` 中设置 `ROLLBOOK_VERSION=v0.17.0@sha256:2750b7db16e514a597a8b970e8a09ed956d34e3c7dffec3ca62eca97ca16120b`。执行 `docker compose pull rollbook && docker compose up -d`。确认 `docker compose ps` 显示服务健康，`/healthz` 返回 `ok`，`/api/version` 返回 `version=v0.17.0`、`commit=eabdc51`。复核网页登录、存量资产、备份目录，用只读 Key 查询待办，再用网页会话打开 `/changes` 检查审计页面。写入场景只在隔离环境验证。

## 回退到 v0.16.1

1. 停服，另存升级后的数据供核对增量。快照之后的写入不会自动保留。
2. 成套恢复升级前的 `v0.16.1` 冷快照（`/data`、`/backups`）、原配置、pepper 和身份源密钥材料。确认恢复的是原 `022` 库，避免混入升级后的 WAL 或共享内存文件。
3. 启动下列[官方固定镜像](release-notes-v0.16.1.md#容器镜像)，复核健康、版本、登录、存量资产与备份目录。

```text
ghcr.io/cosmogao/rollbook:v0.16.1@sha256:289651388355fa7f4d95d0d7a74b0d83f84cc7bceb7d476a4e10fb12aea4b192
```

若从其他版本直接升级，须恢复该版本升级前的快照、配置与密钥并使用[配套镜像](../README.md#升级和回退)。例如回退至 `v0.15.0` 须恢复原 `018` 库。

## 正式产物核验

- [GitHub Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.17.0) 已公开，`draft=false`、`prerelease=false`。附注标签（annotated tag）`v0.17.0` 的对象 SHA 为 `fd09a1f5b4e523d50f34823495d3a9224e485989`，解引用至 [`eabdc517b75b0b1214970935e1c321d777450865`](https://github.com/CosmoGao/rollbook/commit/eabdc517b75b0b1214970935e1c321d777450865)，与发布时的 `main` 一致。
- 标签触发的 [Build #51801573794](https://github.com/CosmoGao/rollbook/actions/runs/51801573794) 中，`test` 与 `publish` 均通过。核验记录通过独立文档 PR 补入后续 `main`，不改变 `v0.17.0` 标签及其指向的提交。

### 容器镜像

按版本和摘要从 GHCR 读取的多架构 index 一致。已复算页首的 index 摘要及下表中每份 manifest 和 image config 的 SHA-256，全部匹配。

| 平台 | manifest 摘要 | image config 摘要 |
| --- | --- | --- |
| `linux/amd64` | `sha256:988de8f2b5b5de748b82ab947c088ce61df4692dcb2de2b1a1b7c21d91728651` | `sha256:a092e98e7da6d1136fe2851b891f4b738d8df132bf8d6d3f5dce6847e9c86e01` |
| `linux/arm64` | `sha256:3da5d946df42d9a2ed2f9977acf7f51a6b3aa37ee84f48527c0e223c6a04ec73` | `sha256:d072ead67eaffa90772332830b0dfd1381f7d495807fd81becf0d9d572665ddc` |

两份 image config 均包含以下 OCI 标签。

```text
org.opencontainers.image.version=v0.17.0
org.opencontainers.image.revision=eabdc517b75b0b1214970935e1c321d777450865
org.opencontainers.image.source=https://github.com/CosmoGao/rollbook
org.opencontainers.image.licenses=Apache-2.0
```

### CLI 与安装脚本

从正式 Release 下载的六个 CLI 归档、[`install.sh`](https://github.com/CosmoGao/rollbook/releases/download/v0.17.0/install.sh) 和 [`SHA256SUMS`](https://github.com/CosmoGao/rollbook/releases/download/v0.17.0/SHA256SUMS) 均与 GitHub 记录的大小和 SHA-256 一致。`SHA256SUMS` 自身的 SHA-256 为 `ca6503547c22b9ef537f5618fbd1481f3de984551aa576feaa3cc761d33466cf`。清单中七项校验全部通过。

```text
f8bd4b01794cb6595b38aa867a13d921d6593e14f9b9dbb5bfcca8d15685a796  rollbook_v0.17.0_darwin_amd64.tar.gz
603d6299d45efa40bd5bb6bf3273f03c8fb099a28235fffd00e37537f89f2183  rollbook_v0.17.0_darwin_arm64.tar.gz
6faebb3a797a1da6e084f4af060f8e02cdbf1e6622cf58882b4c6a26b8ea74e6  rollbook_v0.17.0_linux_amd64.tar.gz
7f8b22ae3983335cca9169cb57e6fdfb13c775f2cd65df2a9aa6bbf16d1de3f3  rollbook_v0.17.0_linux_arm64.tar.gz
60dc3587fac010ec8184d260047075e7b6df83bfadb4ff07d9326434602befd0  rollbook_v0.17.0_windows_amd64.tar.gz
6679f9ad582291269a6b5f8ad014e7f06fcba5ae86a13ff2e0febad4fdf49196  rollbook_v0.17.0_windows_arm64.tar.gz
0aaba784085c18ccfb2a8a4b45b28a3b999bcf4aab9979d960381da177ef9515  install.sh
```

已核对六个二进制的目标系统、架构、版本与构建提交。从标签检出源码，使用 Go `1.24.13` 按 `build.yml` 的顺序重建，六份二进制均与发布归档内的文件逐字节一致。首个目标 `linux/amd64` 的 Go 构建信息为 `vcs.modified=false`。之后 `dist/` 中已有前面生成的未跟踪归档，后五个目标均显示 `vcs.modified=true`。重建时所有受 Git 跟踪的文件均保持不变。

仅在 `linux/amd64` 实际运行，`./rollbook version` 输出 `rollbook v0.17.0 (eabdc51)`。用 `ROLLBOOK_INSTALL_DIR` 指向独立临时目录，执行 `ROLLBOOK_VERSION=v0.17.0 sh install.sh`，安装结果与归档内二进制逐字节一致。

在空目录中下载并复核全部文件。先核对清单自身的摘要，再根据清单验证归档与脚本。macOS 可用 `shasum -a 256` 代替 `sha256sum`。最后两行仅适用于 `linux/amd64`。

```sh
gh release download v0.17.0 --repo CosmoGao/rollbook
sha256sum SHA256SUMS
sha256sum -c SHA256SUMS
tar -xzf rollbook_v0.17.0_linux_amd64.tar.gz rollbook
./rollbook version
```

核验通过后，Linux 和 macOS 可运行 `ROLLBOOK_VERSION=v0.17.0 sh install.sh`。Windows 请解压对应架构的归档。Agent 证据核实需要配套的 `v0.17.0+` CLI 和服务端。
