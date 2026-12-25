# Rollbook v0.16.1 发布说明 · 页面布局与资产页刷新修复

**发布前草稿，待打 tag。** [v0.16.1 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.16.1) 链接将在正式发布后生效。GitHub Actions 在推送 tag 时仅发布镜像与 Release，不会自动触碰生产宿主机。正式发布不等于现网已部署。

本版修复宽屏详情页左偏、窄屏内容溢出和资产页刷新 404。从 `v0.16.0` 升级没有新增数据库迁移。**升级前仍请停服，完整冷备 `/data` 和 `/backups`，并在隔离环境验证恢复。**

## 变更范围

`v0.16.0..main` 中，[#95](https://github.com/CosmoGao/rollbook/pull/95)（`58ff8aa`）仅回写 [v0.16.0 正式产物证据](release-notes-v0.16.0.md)。本 PR 仅归档发布文档。唯一的修复来自 [#96](https://github.com/CosmoGao/rollbook/pull/96)（`a5a9bc3`）。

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

1. 正式发布并核验产物后，固定 `v0.16.1` 对应的 GHCR 多架构镜像 index 摘要。生产环境禁用 `:main`、`:latest` 和 `:sha-*`。保留原有登录策略、卷映射和网络边界。
2. 停止服务并确认全部写入已停止。对完整 `/data`（含 SQLite 主库及现存的 `-wal`、`-shm`）与独立 `/backups` 分别做文件级冷快照。将两卷快照、原 Compose 配置、`.env`、环境变量、`ROLLBOOK_AUTH_PEPPER` 或 `ROLLBOOK_AUTH_PEPPER_FILE` 指向的原文件、密钥卷及身份源密钥材料成套加密保存。默认 Compose 使用 `secrets/auth_pepper`，不会自动透传身份源环境变量。见 [Compose 冷备示例](../README.md#升级和回退)。
3. 在隔离环境恢复副本，核对文件清单、属主、权限和数据库版本。用已核验的目标镜像演练启动，从 `v0.16.0` 升级应保持 `022`，从 `v0.15.0` 升级应完成 `018 → 022`。演练前后均须确认 `PRAGMA integrity_check` 返回 `ok`、`PRAGMA foreign_key_check` 无结果。复核登录策略和存量资产。任一检查失败即停止切换，保留原始快照。
4. 演练通过后，在 Compose 的 `.env` 中将 `ROLLBOOK_VERSION` 设为已核验的版本号和多架构摘要（`vX.Y.Z@sha256:<digest>`），执行 `docker compose pull rollbook && docker compose up -d`。确认 `docker compose ps` 显示服务健康，`/healthz` 返回 `ok`，`/api/version` 的版本与短提交号匹配正式 tag。复核网页登录、存量资产与备份目录，再按上表验证三项修复。

## 回退到 v0.16.0

1. 停服，另存升级后的数据供核对增量。恢复快照不会自动保留快照之后的写入。
2. 成套恢复升级前的 `v0.16.0` 冷快照（`/data`、`/backups`）、原配置、pepper 和身份源密钥材料。确认恢复的是原 `022` 库，避免混入升级后的 WAL 或共享内存文件。
3. 启动下列官方固定镜像，复核健康、版本、登录、存量资产与备份目录。

```text
ghcr.io/cosmogao/rollbook:v0.16.0@sha256:55388cc902970f6cde1fac6d486d0ab588222b94787793a2edc6252e6de98156
```

若从 `v0.15.0` 直接升级，应恢复该版本的 `018` 冷快照、原配置与密钥，按[回退到 v0.15.0](release-notes-v0.16.0.md#回退到-v0150) 启动配套镜像。

## 正式产物核验

以下步骤在正式发布后执行。核验通过后由独立的证据回写 PR 补录 annotated tag 对象及解引用提交、发布构建结果、GHCR 多架构 index 摘要与 CLI 校验和。

### 容器镜像

确认 tag 解引用提交与发布时的 `main` 一致，GitHub Release 已公开且未标记为草稿或预发布。核对 GHCR 镜像包含 `linux/amd64` 和 `linux/arm64`，并检查两个平台的版本与提交标签。部署时固定多架构 index 摘要。

### CLI 与安装脚本

安装前请将所下载文件的 SHA-256 与正式 Release 的 `SHA256SUMS` 中同名条目逐一比对。核验全部产物时，在空目录中下载 `SHA256SUMS`、`install.sh` 和六个 CLI 归档（Linux、macOS、Windows 各有 amd64、arm64 两种架构）。运行 `sha256sum -c SHA256SUMS`，或在 macOS 上运行 `shasum -a 256 -c SHA256SUMS`，确认七项校验全部通过。

Linux 和 macOS 可运行 `ROLLBOOK_VERSION=v0.16.1 sh install.sh`。Windows 请解压对应架构的归档。运行 `rollbook version`，核对版本与正式 tag 的短提交号。硬件命令需要配套的 `v0.16.0+` CLI 和服务端。
