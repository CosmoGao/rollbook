# Rollbook v0.16.1 发布说明 · 页面布局与资产页刷新修复

[Rollbook v0.16.1](https://github.com/CosmoGao/rollbook/releases/tag/v0.16.1) 已于 2026-12-25 正式发布。推送 tag 仅通过 GitHub Actions 发布镜像和 Release，不会自动触碰生产宿主机或升级现有实例。

本版修复宽屏详情页左偏、窄屏内容溢出和资产页刷新 404。从 `v0.16.0` 升级没有新增数据库迁移。**升级前仍请停服，完整冷备 `/data` 和 `/backups`，并在隔离环境验证恢复。**

部署时请固定以下 GHCR 多架构镜像，两个平台共用同一个 index 摘要。

```text
ghcr.io/cosmogao/rollbook:v0.16.1@sha256:289651388355fa7f4d95d0d7a74b0d83f84cc7bceb7d476a4e10fb12aea4b192
```

## 变更范围

[`v0.16.0..v0.16.1`](https://github.com/CosmoGao/rollbook/compare/v0.16.0...v0.16.1) 中，[#95](https://github.com/CosmoGao/rollbook/pull/95)（`58ff8aa`）仅回写 [v0.16.0 正式产物证据](release-notes-v0.16.0.md)。[#97](https://github.com/CosmoGao/rollbook/pull/97)（`066b80a`）仅归档本版发布文档。唯一的修复来自 [#96](https://github.com/CosmoGao/rollbook/pull/96)（`a5a9bc3`）。

| 场景 | 修复后可验证的行为 |
| --- | --- |
| 宽屏查看设备详情 | 展开「基本字段与审计信息」和「变更记录」，两侧与已装配件等区块对齐。切换页面时主栏保持居中，左右边距一致。 |
| 窄屏浏览与键盘操作 | 长名称换行，页签与筛选栏自动重排。主栏滚到底后继续滚动，顶栏与侧栏保持固定。字段值颜色恢复，标签与值按基线对齐。用 End 切至末项页签，文字和焦点框完整可见。窗口较矮时，仍可用 Tab 到达编辑弹窗的末项、取消和保存按钮。 |
| 直接打开或刷新资产列表 | `/assets/sites`、`/assets/services`、`/assets/networks` 与原有的 `/assets/hosts` 均进入对应列表。未知静态资源如 `/assets/missing.js` 仍返回 404。 |

该修复同步更新了内嵌的 `web/dist/`，并补充了[路由单测](../cmd/rollbook/main_test.go)与[浏览器回归测试](../web/content-layout.browser.test.cjs)。相对 `v0.16.0`，REST、MCP、CLI 协议、权限模型、认证流程与密钥方案均未改变。

## 升级前必读

- **从 `v0.16.0` 升级**时，数据库版本保持 `022`，最新迁移仍是 `022_hardware_plans.sql`。
- **从 `v0.15.0` 跨版升级**时，首次启动仍会依次执行[四个不可逆的 SQLite 前向迁移](release-notes-v0.16.0.md#变更范围)（`018 → 022`）。更早版本会先补齐缺失的迁移。禁止用 `v0.15.0` 或更早镜像打开已迁移至 `022` 的数据库，禁止两个版本共用同一库。

`full` YAML 不含页面加密保存的身份源凭据，完整恢复还会清除目标库中的页面身份源配置。`v0.15.0` 及更早版本的 YAML 缺少硬件表，覆盖恢复会清空后来新增的硬件数据。**YAML 不能替代文件级冷快照。**

## 停服、验证与切换

1. 核对页首的 `v0.16.1` 多架构镜像及下方的[核验记录](#正式产物核验)。生产环境禁用 `:main`、`:latest` 和 `:sha-*`。保留原有登录策略、卷映射和网络边界。
2. 停止服务并确认全部写入已停止。对完整 `/data`（含 SQLite 主库及现存的 `-wal`、`-shm`）与独立 `/backups` 分别做文件级冷快照。将两卷快照、原 Compose 配置、`.env`、环境变量、`ROLLBOOK_AUTH_PEPPER` 或 `ROLLBOOK_AUTH_PEPPER_FILE` 指向的原文件、密钥卷及身份源密钥材料成套加密保存。默认 Compose 使用 `secrets/auth_pepper`，不会自动透传身份源环境变量。见 [Compose 冷备示例](../README.md#升级和回退)。
3. 在隔离环境恢复副本，核对文件清单、属主、权限和数据库版本。用已核验的目标镜像演练启动，从 `v0.16.0` 升级应保持 `022`，从 `v0.15.0` 升级应完成 `018 → 022`。演练前后均须确认 `PRAGMA integrity_check` 返回 `ok`、`PRAGMA foreign_key_check` 无结果。复核登录策略和存量资产。任一检查失败即停止切换，保留原始快照。
4. 演练通过后，在 Compose 的 `.env` 中将 `ROLLBOOK_VERSION` 设为 `v0.16.1@sha256:289651388355fa7f4d95d0d7a74b0d83f84cc7bceb7d476a4e10fb12aea4b192`，执行 `docker compose pull rollbook && docker compose up -d`。确认 `docker compose ps` 显示服务健康，`/healthz` 返回 `ok`，`/api/version` 的版本为 `v0.16.1`、短提交号为 `066b80a`。复核网页登录、存量资产与备份目录，再按上表验证三项修复。

## 回退到 v0.16.0

1. 停服，另存升级后的数据供核对增量。恢复快照不会自动保留快照之后的写入。
2. 成套恢复升级前的 `v0.16.0` 冷快照（`/data`、`/backups`）、原配置、pepper 和身份源密钥材料。确认恢复的是原 `022` 库，避免混入升级后的 WAL 或共享内存文件。
3. 启动下列官方固定镜像，复核健康、版本、登录、存量资产与备份目录。

```text
ghcr.io/cosmogao/rollbook:v0.16.0@sha256:55388cc902970f6cde1fac6d486d0ab588222b94787793a2edc6252e6de98156
```

若从 `v0.15.0` 直接升级，应恢复该版本的 `018` 冷快照、原配置与密钥，按[回退到 v0.15.0](release-notes-v0.16.0.md#回退到-v0150) 启动配套镜像。

## 正式产物核验

- [GitHub Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.16.1) 公开可用，`draft` 和 `prerelease` 均为 `false`。附注标签（annotated tag）`v0.16.1` 的对象 SHA 为 `09eff0550c7a38af625ba3aaa8158e1d77f51357`，解引用至 [`066b80a46c7829e840482324e415e0cb96e478e4`](https://github.com/CosmoGao/rollbook/commit/066b80a46c7829e840482324e415e0cb96e478e4)，与发布时的 `main` 一致。
- 标签触发的 [Build #51708496714](https://github.com/CosmoGao/rollbook/actions/runs/51708496714) 中，`test` 和 `publish` 均通过。核验记录通过独立文档 PR 补入后续 `main`，不改变 `v0.16.1` 标签及其指向的提交。

### 容器镜像

从 GHCR 按版本和摘要分别读取多架构 index，结果一致。复算 index、两个平台的 manifest 和 image config 的 SHA-256，均与 GHCR 记录相符。部署时使用页首的 index 摘要。

| 平台 | manifest 摘要 | image config 摘要 |
| --- | --- | --- |
| `linux/amd64` | `sha256:e549094fedc4c840f46a27ae772295db098124130895d5af2a91fd5b922bd3c7` | `sha256:04535640d9aa17a2b4510e736179b5bca5182a1e0d633d90991e957e95fae0cd` |
| `linux/arm64` | `sha256:052f9cfc7635af6cb4e717b18dda3779c9fa8806683f1fb668d745fda7e43c77` | `sha256:50a2a8ea0b25b4cd0a4bf6d549cf6a2adff0746a3b9dedc108c2c934e1b574e7` |

两个平台的 image config 均包含以下 OCI 标签。

```text
org.opencontainers.image.version=v0.16.1
org.opencontainers.image.revision=066b80a46c7829e840482324e415e0cb96e478e4
org.opencontainers.image.source=https://github.com/CosmoGao/rollbook
org.opencontainers.image.licenses=Apache-2.0
```

### CLI 与安装脚本

已从正式 Release 下载六个 CLI 归档、[`install.sh`](https://github.com/CosmoGao/rollbook/releases/download/v0.16.1/install.sh) 和 [`SHA256SUMS`](https://github.com/CosmoGao/rollbook/releases/download/v0.16.1/SHA256SUMS)。八个文件的大小与 SHA-256 均匹配 GitHub 记录。`SHA256SUMS` 自身的 SHA-256 为 `8af90dcc9506907a9565eb9d26c2c55df80cfcf86b0941a85a366c9534b206ac`，清单中的七项校验全部通过。

```text
0746ec0cad36ffae90a0c43d30b5d8932509e756e36138afcd18da712d6b2004  rollbook_v0.16.1_darwin_amd64.tar.gz
b1e9b42425f789478d5cdb25a1d60dc1101628d474b69a575e0a451a3f0ab7ba  rollbook_v0.16.1_darwin_arm64.tar.gz
05d1d40bf3999f0ce05738b4b0fbc6ee0d48b686e6ab71bfcaf1cb3068e050e5  rollbook_v0.16.1_linux_amd64.tar.gz
23a945c4762a975106097b7db7e80fa6ceae984bca5393c94a338ed4a4e0befb  rollbook_v0.16.1_linux_arm64.tar.gz
8861f3d903dddb69aaed6f7b12e59e8bfddfd1906031910337f1098be45bde44  rollbook_v0.16.1_windows_amd64.tar.gz
24f3e70877d224e1da5643350a3bd47fb633f955dd34f144687cbf76bac52691  rollbook_v0.16.1_windows_arm64.tar.gz
0aaba784085c18ccfb2a8a4b45b28a3b999bcf4aab9979d960381da177ef9515  install.sh
```

六个二进制的目标系统、架构、版本和构建提交均已核对。仅在 `linux/amd64` 上实际运行，`./rollbook version` 输出 `rollbook v0.16.1 (066b80a)`。用 `ROLLBOOK_INSTALL_DIR` 指向独立临时目录，运行 `ROLLBOOK_VERSION=v0.16.1 sh install.sh`，安装结果与归档内二进制逐字节一致。

可在空目录中下载并复核全部文件。macOS 可将第二行替换为 `shasum -a 256 -c SHA256SUMS`。最后两行仅适用于 `linux/amd64`。

```sh
gh release download v0.16.1 --repo CosmoGao/rollbook
sha256sum -c SHA256SUMS
tar -xzf rollbook_v0.16.1_linux_amd64.tar.gz rollbook
./rollbook version
```

核验通过后，Linux 和 macOS 可运行 `ROLLBOOK_VERSION=v0.16.1 sh install.sh`。Windows 请解压对应架构的归档。硬件命令需要配套的 `v0.16.0+` CLI 和服务端。
