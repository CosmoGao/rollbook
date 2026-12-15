# Rollbook 项目级视觉覆盖与品牌资产记录

本文件依据 `docs/frontend-standard/FRONTEND-SPEC.md` §2.1、§2.2 与 §14.7 编写，记录 Rollbook（清册）在不改动固定基线 `docs/frontend-standard/*`（`v1.0.0`，commit `d20328e1f79c3aa3243fc48f25a581136d86719d`）的前提下，经项目所有者批准的项目级视觉令牌覆盖、WCAG 2.x 实算对比度汇总及品牌图形标资产清单。

## 1. 版本与批准依据

- **基线规范**：`docs/frontend-standard` v1.0.0（保持原目录只读不变，`python3 docs/frontend-standard/validate.py` 始终通过）。
- **项目覆盖版本**：Rollbook Brand Overrides `v1.0`（实现文件：`web/src/styles/brand-overrides.css`，在 `web/src/style.css` 中紧随 `tokens.css` 之后导入）。
- **批准依据**：由项目负责人 Cosmo 明确批准在 Rollbook 项目内落地以下 4 项视觉令牌升级与新石板蓝几何图形标替换（不修改上游公共 `frontend-standard` 仓库，避免影响其他消费项目）：
  1. 主实心按钮与危险实心按钮去灰边（浅色透明边 + 极轻内高光/微投影；深色同色系柔和蓝/红边 + 顶部微高光；`forced-colors: active` 下强制保留系统 `ButtonText` 轮廓）。
  2. 柔化 `control-border`（浅色 `#7C8B9E`，深色 `#6B7E97`，全中性表面实算稳过 WCAG 3:1）。
  3. 卡片允许极浅环境微投影（浅色 `0 1px 2px rgba(15, 23, 42, 0.04)`，深色 `inset 0 1px 0 rgba(255, 255, 255, 0.05)`）。
  4. 深色沉静石板表面阶梯（`#0B1120` → `#0F172A` → `#131C31` → `#1A2540` → `#223052`）与浅色克制侧栏底色（`--color-sidebar-bg: #F8FAFC`）。

## 2. 产品品牌参数（`FRONTEND-SPEC.md §2.1`）

| 参数 | 值 | 说明 |
|---|---|---|
| `nameZh` | `清册` | 中文产品简称 |
| `nameEn` | `Rollbook` | 英文产品名 |
| `shortName` | `清册` | PWA `manifest.webmanifest` 短名称 |
| `logoLight` | `web/src/components/ui/brand-mark.tsx` | 浅底使用的石板蓝几何图形标（内联 SVG） |
| `logoDark` | `web/src/components/ui/brand-mark.tsx` | 深底使用的同源石板蓝几何图形标（内联 SVG） |
| `appIcon` | `web/public/icon.svg`、`web/public/icon-192.png`、`web/public/icon-512.png` | 矢量主标及透明背景 / maskable 合规 PNG 图标 |
| `favicon` | `web/public/icon.svg` | 浏览器标签页 SVG 图标 |
| `logoClearSpaceRatio` | `0.25` | 图形标内部留白及外部安全区比例；前景元素完整位于 80% maskable 安全圆内 |
| `logoMinSizePx` | `16`（favicon 缩小核验）/ `20`（独立标）/ `32`（侧栏与登录页） | 实际在侧栏使用 `36px`、登录页使用 `40px`、移动抽屉使用 `28px` |
| `themeOverrides` | `web/src/styles/brand-overrides.css` | 浅/深双主题项目覆盖与扩展令牌 |
| `version` | `1.0` | Rollbook 品牌覆盖版本 |

## 3. 项目级覆盖与扩展令牌表

以下令牌声明在 `web/src/styles/brand-overrides.css`，其余未列出的语义色、字号、间距与圆角均原样继承 `docs/frontend-standard/tokens.css`（v1.0.0）。

| 令牌 | 浅色基线 (v1.0) | 浅色覆盖值 | 深色基线 (v1.0) | 深色覆盖值 | 用途与语义 |
|---|---|---|---|---|---|
| `--color-bg` | `#F8FAFC` | 沿用 `#F8FAFC` | `#0F172A` | `#0B1120` | 页面主背景底色（深色最底层） |
| `--color-sidebar-bg` | 新增扩展 | `#F8FAFC` | 新增扩展 | `#0F172A` | 侧栏背景（浅色与底色统一克制；深色与底色形成 1 级阶梯） |
| `--color-surface` | `#FFFFFF` | 沿用 `#FFFFFF` | `#1E293B` | `#131C31` | 内容卡片、顶栏与弹层表面 |
| `--color-surface-hover` | `#F1F5F9` | 沿用 `#F1F5F9` | `#253247` | `#1A2540` | 次按钮、列表行、导航悬停表面 |
| `--color-surface-active` | `#EDF2F7` | 沿用 `#EDF2F7` | `#29364B` | `#223052` | 次按钮、列表行、导航按下表面 |
| `--color-border` | `#E2E8F0` | 沿用 `#E2E8F0` | `#334155` | `#24314A` | 装饰分割线（不充当必要控件边界） |
| `--color-selected-bg` | `#EFF6FF` | 沿用 `#EFF6FF` | `#1E3A8A` | `#172C59` | 当前导航、选中行与分段器激活底色 |
| `--color-selected-fg` | `#1D4ED8` | 沿用 `#1D4ED8` | `#BFDBFE` | `#BFDBFE` | 选中区域文字与图标 |
| `--color-disabled-bg` | `#F1F5F9` | 沿用 `#F1F5F9` | `#253247` | `#1A2540` | 真正禁用控件背景 |
| `--color-disabled-border` | `#CBD5E1` | 沿用 `#CBD5E1` | `#334155` | `#24314A` | 真正禁用控件边框 |
| `--color-control-border` | `#64748B` | `#7C8B9E` | `#94A3B8` | `#6B7E97` | 必要输入框、选择框、次按钮轮廓 |
| `--color-control-border-hover` | `#475569` | `#5B6B80` | `#CBD5E1` | `#94A3B8` | 必要控件悬停轮廓 |
| `--color-control-border-active` | `#334155` | `#334155` | `#F1F5F9` | `#CBD5E1` | 必要控件按下轮廓 |
| `--color-primary-border` | 新增扩展 | `transparent` | 新增扩展 | `#3B82F6` | 主实心按钮边框（浅色凭 5.17:1 填色辨识；深色用柔和同色系蓝边） |
| `--color-danger-border` | 新增扩展 | `transparent` | 新增扩展 | `#F08A8A` | 危险实心按钮边框（浅色凭 6.25:1 填色辨识；深色用柔和同色系红边） |
| `--shadow-card` | `none` | `0 1px 2px rgba(15, 23, 42, 0.04)` | `none` | `inset 0 1px 0 rgba(255, 255, 255, 0.05)` | 卡片/表单容器极浅微投影或顶部微光边 |
| `--shadow-primary-btn` | 新增扩展 | `inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 1px 2px rgba(37, 99, 235, 0.22)` | 新增扩展 | `inset 0 1px 0 rgba(255, 255, 255, 0.18)` | 主实心按钮顶部轻高光（浅色辅以极轻蓝阴影） |

## 4. WCAG 2.x 实算对比度汇总

机器校验命令（纯 Python 3 标准库，算法与 `docs/frontend-standard/validate.py` 完全一致，未四舍五入值判定）：

```bash
python3 docs/frontend-standard/validate.py
python3 scripts/validate-brand-tokens.py
```

- **全量合并组合结果**：`252 / 252` 对比度组合全部通过，`125 / 125` 结构与一致性断言全部通过。
- **最低文字对比度**：`4.5889:1`（浅色 `link / surface-active`，门槛 `≥ 4.5:1`）；深色最低文字为 `5.0788:1`（深色 `text-muted / surface-active`）。
- **最低非文本对比度**：`3.0850:1`（浅色 `control-border / surface-active`，门槛 `≥ 3.0:1`）；深色最低非文本为 `3.1355:1`（深色 `control-border / surface-active`）。

### 关键组合实算明细

| 主题 | 组合 | 色值 | 实算对比度 | 门槛 | 结论 |
|---|---|---|---|---|---|
| 浅色 | `text / bg`（含 `sidebar-bg`） | `#0F172A` / `#F8FAFC` | `17.06:1` | ≥ 4.5:1 | 通过 |
| 浅色 | `text / surface` | `#0F172A` / `#FFFFFF` | `17.85:1` | ≥ 4.5:1 | 通过 |
| 浅色 | `text-muted / surface-active` | `#475569` / `#EDF2F7` | `6.73:1` | ≥ 4.5:1 | 通过 |
| 浅色 | `link / surface-active` | `#2563EB` / `#EDF2F7` | `4.59:1` | ≥ 4.5:1 | 通过 |
| 浅色 | `selected-fg / selected-bg` | `#1D4ED8` / `#EFF6FF` | `6.16:1` | ≥ 4.5:1 | 通过 |
| 浅色 | `primary-fg / primary` | `#FFFFFF` / `#2563EB` | `5.17:1` | ≥ 4.5:1 | 通过 |
| 浅色 | `primary / surface`（去灰边可见边界） | `#2563EB` / `#FFFFFF` | `5.17:1` | ≥ 3.0:1 | 通过 |
| 浅色 | `primary / bg`（去灰边可见边界） | `#2563EB` / `#F8FAFC` | `4.94:1` | ≥ 3.0:1 | 通过 |
| 浅色 | `danger / surface`（去灰边可见边界） | `#C01515` / `#FFFFFF` | `6.25:1` | ≥ 3.0:1 | 通过 |
| 浅色 | `control-border / surface` | `#7C8B9E` / `#FFFFFF` | `3.47:1` | ≥ 3.0:1 | 通过 |
| 浅色 | `control-border / bg` | `#7C8B9E` / `#F8FAFC` | `3.32:1` | ≥ 3.0:1 | 通过 |
| 浅色 | `control-border / surface-hover` | `#7C8B9E` / `#F1F5F9` | `3.17:1` | ≥ 3.0:1 | 通过 |
| 浅色 | `control-border / surface-active` | `#7C8B9E` / `#EDF2F7` | `3.09:1` | ≥ 3.0:1 | 通过 |
| 深色 | `text / bg` | `#F1F5F9` / `#0B1120` | `17.19:1` | ≥ 4.5:1 | 通过 |
| 深色 | `text / sidebar-bg` | `#F1F5F9` / `#0F172A` | `16.30:1` | ≥ 4.5:1 | 通过 |
| 深色 | `text / surface` | `#F1F5F9` / `#131C31` | `15.48:1` | ≥ 4.5:1 | 通过 |
| 深色 | `text-muted / surface-active` | `#94A3B8` / `#223052` | `5.08:1` | ≥ 4.5:1 | 通过 |
| 深色 | `link / surface-active` | `#60A5FA` / `#223052` | `5.12:1` | ≥ 4.5:1 | 通过 |
| 深色 | `selected-fg / selected-bg` | `#BFDBFE` / `#172C59` | `9.59:1` | ≥ 4.5:1 | 通过 |
| 深色 | `control-border / bg` | `#6B7E97` / `#0B1120` | `4.53:1` | ≥ 3.0:1 | 通过 |
| 深色 | `control-border / sidebar-bg` | `#6B7E97` / `#0F172A` | `4.30:1` | ≥ 3.0:1 | 通过 |
| 深色 | `control-border / surface` | `#6B7E97` / `#131C31` | `4.08:1` | ≥ 3.0:1 | 通过 |
| 深色 | `control-border / surface-hover` | `#6B7E97` / `#1A2540` | `3.66:1` | ≥ 3.0:1 | 通过 |
| 深色 | `control-border / surface-active` | `#6B7E97` / `#223052` | `3.14:1` | ≥ 3.0:1 | 通过 |
| 深色 | `primary-border / bg` | `#3B82F6` / `#0B1120` | `5.12:1` | ≥ 3.0:1 | 通过 |
| 深色 | `primary-border / surface` | `#3B82F6` / `#131C31` | `4.61:1` | ≥ 3.0:1 | 通过 |
| 深色 | `primary-border / surface-active` | `#3B82F6` / `#223052` | `3.54:1` | ≥ 3.0:1 | 通过 |
| 深色 | `danger-border / surface` | `#F08A8A` / `#131C31` | `7.03:1` | ≥ 3.0:1 | 通过 |
| 深色 | `danger-border / surface-active` | `#F08A8A` / `#223052` | `5.40:1` | ≥ 3.0:1 | 通过 |

> 校验边界说明：与 `docs/frontend-standard/VALIDATION.md` 一致，静态令牌实算不包含禁用控件（`disabled-*`）、纯装饰分割线（`border`）或整站无障碍认证；真实渲染、高对比度模式（`forced-colors: active`）与键盘焦点由 Playwright 浏览器回归测试及多视口截图共同核验。

## 5. 品牌图形标与 PWA 资产清单（`FRONTEND-SPEC.md §2.2`）

已彻底替换历史墨绿色（`#173d3b` / `#cff1dc`）资产，采用 Rollbook 项目原创的石板蓝几何清册/书脊分栏图形标（许可证同仓库 `Apache-2.0`）：

- **图形构成**：`512×512` `viewBox` 圆角石板蓝底块（右侧 `#2563EB` 与左侧 `#1D4ED8` 书脊封面双色分区），中心前景图形收束于 `[124, 388] × [124, 388]`（最大圆角外距圆心约 `179px`，完整处于半径 `204.8px` 的 80% maskable 安全圆内），由左侧浅冰蓝书脊条（`#DBEAFE`）与右侧三条纯白清册条及索引节点构成，无文字、无脚本、无外部引用。
- **最小尺寸核验记录**：在真实 Chromium 中按 `16×16px`、`32×32px`、`40×40px`、圆形 maskable 裁切及 `512×512px` 在浅底 `#F8FAFC` 与深底 `#0B1120` 同步核验，16px 与 32px 缩小后书脊与分栏间隙清晰锐利，无糊边或不可辨认细节。

| 资产路径 | 尺寸 / 格式 | 用途 | 授权与来源 |
|---|---|---|---|
| `web/public/icon.svg` | `viewBox="0 0 512 512"` SVG | 浏览器 favicon 与矢量源 | 项目原创（Apache-2.0） |
| `web/public/icon-192.png` | `192×192` RGBA 透明背景 PNG | PWA manifest 图标、`apple-touch-icon` | 由 `web/public/icon.svg` 渲染生成（Apache-2.0） |
| `web/public/icon-512.png` | `512×512` RGBA 透明背景 PNG | PWA manifest 高清 / maskable 图标 | 由 `web/public/icon.svg` 渲染生成（Apache-2.0） |
| `web/public/manifest.webmanifest` | Web App Manifest JSON | `background_color: "#F8FAFC"`、`theme_color: "#2563EB"` | 同步更新 |
| `web/index.html` | HTML `<meta name="theme-color">` | 同步设置为 `#2563EB` | 同步更新 |
| `web/src/components/ui/brand-mark.tsx` | React 内联 SVG 组件 | 侧栏（`36px`）、登录页卡片（`40px`）、移动抽屉（`28px`），装饰态默认 `aria-hidden="true"` | 与 `icon.svg` 同源几何 |
