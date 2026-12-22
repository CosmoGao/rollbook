# Rollbook v0.16.0 发布说明 · 硬件管理一期

[Rollbook v0.16.0](https://github.com/CosmoGao/rollbook/releases/tag/v0.16.0) 已于 2026-12-22 正式发布。清册现在可以按件追溯采购、保修与装拆历史，独立登记显示器，并按季度核算可复用库存和采购缺口。

**升级前请先停服，完整冷备 `/data` 和 `/backups`。** 本版包含四个不可逆的数据库迁移。推送 tag 仅触发镜像与 Release 发布，现有实例不会自动升级。

部署时请固定多架构镜像及其 index 摘要。

```text
ghcr.io/cosmogao/rollbook:v0.16.0@sha256:55388cc902970f6cde1fac6d486d0ab588222b94787793a2edc6252e6de98156
```

## 变更范围

[`v0.15.0..v0.16.0`](https://github.com/CosmoGao/rollbook/compare/v0.15.0...v0.16.0) 共合入六个 PR。[#89](https://github.com/CosmoGao/rollbook/pull/89) 仅回写 [v0.15.0 正式产物证据](release-notes-v0.15.0.md)，[#94](https://github.com/CosmoGao/rollbook/pull/94) 归档本版发布文档。其余四项功能与迁移逐一对应。

| 功能 | 操作与结果 | SQLite 前向迁移 |
| --- | --- | --- |
| [#90 硬件配件](https://github.com/CosmoGao/rollbook/pull/90) | 在「资产 → 硬件配件」逐件建档，按规格、状态和存放位置筛选库存。套装共用一笔采购，按币种精确汇总十进制实付金额，未知和零分开。明确保修截止日优先，按月推算时目标月没有同日则取月末。 | `019_parts.sql` 新增 `purchases`、`parts` |
| [#91 装拆与退役](https://github.com/CosmoGao/rollbook/pull/91) | 从实体设备查装机明细，从单件追溯装拆与移装历史。同一件只能装在一处，同设备非空槽位不能重复，冲突时整批回滚。换主板逐件核对去向和槽位，保留主机 ID、IP 和服务关系。 | `020_part_moves.sql` 新增 `part_moves`、`host_retirements` |
| [#92 显示器](https://github.com/CosmoGao/rollbook/pull/92) | 在「资产 → 设备与主机」独立建档，按位置、状态、分辨率、接口及 USB-C 供电筛选。存量「其他设备」须显式补录，保留原 ID、笔记和历史。保存、提议、审批、合并和恢复时均拦截位置、网段与 IP 绑定冲突。 | `021_monitors.sql` 重建 `hosts`、扩展类别并新增 `monitors`，提交前执行 `PRAGMA foreign_key_check` |
| [#93 季度更新清单](https://github.com/CosmoGao/rollbook/pull/93) | 在「资产 → 季度更新清单」分开查看 90 天过保提醒、本季更换与淘汰计划、可复用库存。人工确认后独占预留备件，装入目标机即兑现，取消计划、送修或退役会释放预留。仅按采购缺口和预计新购单价分币种计算预算，未知单价列为待估。 | `022_hardware_plans.sql` 新增 `hardware_plans`、`part_reservations` |

例如，工作站从 64 GB 扩到 128 GB，目标是四条 32 GB 内存。沿用原套装两条，再预留一条已核对规格的库存件，只需新购一条。按预计单价 350 元计算，预算从 700 元降至 350 元。过保提醒只供复核，不自动淘汰或增加预算。

REST、MCP 与 CLI 共用权限、修订号校验和审计。任何 API Key 发起的备件预留或整机永久退役都要经网页批准。临时停用保留安装关系与计划。**整机退役不可撤销**，须逐件确认去向。单项或批量批准一次即取消批准时该机的全部计划并释放预留，包括提交后新增的记录。退役不会自动释放 IP 或停用服务。操作与请求示例见[使用说明](../README.md#硬件操作接口)和 [Rollbook Skill](../skills/rollbook/SKILL.md)。

## 升级前必读

从 `v0.15.0` 升级，首次启动将依次执行上述四个不可逆的 SQLite 前向迁移，数据库版本从 `018` 升至 `022`。**禁止用 `v0.15.0` 或更早镜像直接打开已迁移至 `022` 的数据库**，也不要让两个版本同时访问同一库。

YAML 仍为 `schema_version: 1`。新版 `catalog` 和 `full` 都保留上述七张新增表。恢复时会核对预留审计、确认时规格、设备归属和后续流转。**旧版备份缺少硬件表，覆盖恢复会将缺失的台账按空表处理，清空后来新增的硬件数据。** `full` 含账号与 Key 哈希，但不含页面加密保存的身份源凭据，完整恢复会清除目标库的页面身份源配置。`full` YAML 不能替代文件级冷快照。

## 停服、验证与切换

1. 使用页首的固定镜像。生产环境禁用 `:main`、`:latest` 和 `:sha-*`。保留现有登录策略、卷映射与网络边界。
2. 停止服务并确认所有写入已停止。对完整 `/data`（含 SQLite 主库和现存 `-wal`、`-shm`）与独立 `/backups` 分别做文件级冷快照。成套加密保存两卷、原 Compose 配置、`.env`、环境变量、`ROLLBOOK_AUTH_PEPPER` 或 `ROLLBOOK_AUTH_PEPPER_FILE` 指向的原文件、密钥卷及身份源密钥材料。默认 Compose 不会自动透传身份源环境变量。见 [Compose 冷备示例](../README.md#升级和回退)。
3. 在隔离环境恢复副本，核对文件清单、属主、权限和原库版本。用已核验的目标镜像在副本演练 `018 → 022`，迁移前后均核对 `PRAGMA integrity_check` 返回 `ok`、`PRAGMA foreign_key_check` 无结果，并复核原有资产和登录策略。任一检查失败即停止切换，保留原始快照。
4. 演练通过后再升级实例，检查 `/healthz` 返回 `ok`、`/api/version` 与正式 tag 及提交相符，复核网页登录、存量设备、硬件入口和备份目录。

## 回退到 v0.15.0

1. 停服，另存升级后数据供核对增量。回到旧快照会丢失快照之后的写入。
2. 成套恢复升级前的 `/data` 与 `/backups` 冷快照、当时的配置、原 pepper 和身份源密钥材料。避免混入新库的 WAL 或共享内存文件，确认恢复的是 `018` 库。
3. 再启动上一正式固定镜像 `ghcr.io/cosmogao/rollbook:v0.15.0@sha256:799f491e33adf5dd00370ce89511ba619248c94e297f099fd887edf68eb3c6f6`，复核健康、版本、登录与原有资产。

## 正式产物核验

- [正式 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.16.0) 公开可用，草稿和预发布标志均为 `false`。annotated tag `v0.16.0` 的对象 SHA 为 `de287f2b5044da4b8e28d23f9bcad7c66dc9cdbb`，解引用后为 [`dcbeefc0907e0a759bb3a3d9f0ba17ab2b1fe8ee`](https://github.com/CosmoGao/rollbook/commit/dcbeefc0907e0a759bb3a3d9f0ba17ab2b1fe8ee)，与发布时的 `main` 一致。
- [tag 构建 50979684227](https://github.com/CosmoGao/rollbook/actions/runs/50979684227) 的 `test` 和 `publish` 均成功。产物核验记录在发布后补入文档，原 tag 保留发布前的说明草稿。

### 容器镜像

从 GHCR 读取多架构 index、两个平台的 manifest 及各自的 image config，逐项复算 SHA-256，与登记的摘要一致。部署使用页首的 index 摘要。

| 平台 | manifest 摘要 | image config 摘要 |
| --- | --- | --- |
| `linux/amd64` | `sha256:b096b5eaeffe673d6cac2b6e9259d9d058340efbbd529e05286f9905813a0c41` | `sha256:196612f7d4f3a7600bd384bcfa88eb3a08f0a94fb918c578f58779e869390905` |
| `linux/arm64` | `sha256:7a59de8bea8140c1c5f1d7c6f4e8ecb6791979b1f01bc8854b9307f14a573cd1` | `sha256:8703e36965742bd57df7142081d09f2c62a6bc58841a148c9ef482d382c76a58` |

两个平台的 image config 均包含以下 OCI 标签。

```text
org.opencontainers.image.version=v0.16.0
org.opencontainers.image.revision=dcbeefc0907e0a759bb3a3d9f0ba17ab2b1fe8ee
org.opencontainers.image.source=https://github.com/CosmoGao/rollbook
org.opencontainers.image.licenses=Apache-2.0
```

### CLI 与安装脚本

从正式 Release 下载六个 CLI 归档、`install.sh` 和 [`SHA256SUMS`](https://github.com/CosmoGao/rollbook/releases/download/v0.16.0/SHA256SUMS)。八个文件的大小和 SHA-256 均与 GitHub 记录一致，`sha256sum -c SHA256SUMS` 七项全部通过。校验清单自身的 SHA-256 为 `f527384212b69dc17836b48f31c0bde29cda8a95f861bbd9a996d44517b13a89`。

```text
78af6e743cb9793e1d35e434e4e5f3939c27cd05dbb325f7ff3124c7cc835528  rollbook_v0.16.0_darwin_amd64.tar.gz
e37ca2c4c06df0d8b00aae2fe72e4f46f4ea2705bcba475d519c94d1010bc223  rollbook_v0.16.0_darwin_arm64.tar.gz
d46287200e961d4709ed090ac2772bdb5e3dd8a1f80c38df6c5c6ca4f0c4d6b4  rollbook_v0.16.0_linux_amd64.tar.gz
c081ff9476aefad369419b56445e89c4d092cb0b90cc290dbd8af9fb7ed1170c  rollbook_v0.16.0_linux_arm64.tar.gz
361efffd363b1daa3bb7bdcbca05fb9b65882cab7f597d8eb58a47c317c8a404  rollbook_v0.16.0_windows_amd64.tar.gz
f79ea56c690b2e35a21062c7bdc9c11d54ac387e8878f6c77a33b3b30980c040  rollbook_v0.16.0_windows_arm64.tar.gz
0aaba784085c18ccfb2a8a4b45b28a3b999bcf4aab9979d960381da177ef9515  install.sh
```

已核对六个二进制的目标系统、架构和构建提交。在 `linux/amd64` 上解压后执行 `./rollbook version`，输出 `rollbook v0.16.0 (dcbeefc)`。指定 `ROLLBOOK_VERSION=v0.16.0` 在独立目录试装，安装结果与归档内的二进制逐字节一致。其他五个平台未实跑。

可在空目录中下载并复核 CLI。最后两行适用于 `linux/amd64`。

```sh
gh release download v0.16.0 --repo CosmoGao/rollbook
sha256sum -c SHA256SUMS
tar -xzf rollbook_v0.16.0_linux_amd64.tar.gz rollbook
./rollbook version
```
