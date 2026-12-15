## 前端与 VI 基线

涉及 UI、主题、组件或品牌呈现时，先完整读取 `docs/frontend-standard/FRONTEND-SPEC.md`、`AI-INSTRUCTIONS.md` 和 `CHECKLIST.md`。该目录固定为 `v1.0.0`（commit `d20328e1f79c3aa3243fc48f25a581136d86719d`），严禁直接修改其内文件。以 `tokens.json` 为机器值来源、`tokens.css` 为变量、主规范为解释与验收依据；有冲突先报告。

Rollbook 项目级视觉覆盖按 `FRONTEND-SPEC.md §14.7` 统一维护在 `web/src/styles/brand-overrides.css`（在 `web/src/style.css` 中紧随 `tokens.css` 之后导入），批准依据、完整覆盖令牌、对比度实算与品牌图形标资产清单记录在 `docs/brand-overrides.md`。凡改动样式或令牌，须同时跑通 `python3 docs/frontend-standard/validate.py` 与 `python3 scripts/validate-brand-tokens.py`。

复用现有业务结构与组件，保留清册名称和已有标识；必要控件使用 `control-border`，保持固定应用壳、独立内容滚动及浅深主题的完整状态。验收时逐项记录真实路由、视口、截图和未验证项。项目安全、业务、开发规则优先。
