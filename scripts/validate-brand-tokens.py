#!/usr/bin/env python3
"""Rollbook 项目级视觉令牌覆盖对比度与结构一致性校验脚本。

仅使用 Python 3 标准库，与 docs/frontend-standard/validate.py 采用完全相同的
WCAG 2.x sRGB 相对亮度公式（线性化阈值 0.04045）校验合并后的浅/深主题令牌。
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE_TOKENS_PATH = ROOT / "docs" / "frontend-standard" / "tokens.json"
OVERRIDES_CSS_PATH = ROOT / "web" / "src" / "styles" / "brand-overrides.css"
STYLE_ENTRY_PATH = ROOT / "web" / "src" / "style.css"

HEX_COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}(?:[0-9A-Fa-f]{2})?$")
OPAQUE_HEX_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")
TRANSPARENT_ALLOWED_KEYS = {"primary-border", "danger-border"}
REQUIRED_EXTENDED_COLOR_KEYS = {"sidebar-bg", "primary-border", "danger-border"}
REQUIRED_SHADOW_KEYS = {"shadow-card", "shadow-primary-btn"}


def strip_css_comments(text: str) -> str:
    return re.sub(r"/\*.*?\*/", "", text, flags=re.S)


def parse_theme_blocks(css_text: str) -> dict[str, dict[str, str]]:
    cleaned = strip_css_comments(css_text)
    blocks = re.findall(r"([^{}]+)\{([^{}]*)\}", cleaned)
    themes: dict[str, dict[str, str]] = {"light": {}, "dark": {}}
    for selector, body in blocks:
        sel = " ".join(selector.split())
        props = dict(re.findall(r"--([\w-]+)\s*:\s*([^;]+);", body))
        props = {k: v.strip() for k, v in props.items()}
        if '[data-theme="light"]' in sel or "[data-theme='light']" in sel:
            themes["light"].update(props)
        elif '[data-theme="dark"]' in sel or "[data-theme='dark']" in sel:
            themes["dark"].update(props)
    return themes


def luminance(hex_color: str) -> float:
    channels = [int(hex_color[i : i + 2], 16) / 255.0 for i in (1, 3, 5)]
    linear = [
        x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
        for x in channels
    ]
    return sum(x * w for x, w in zip(linear, (0.2126, 0.7152, 0.0722)))


def contrast(color_a: str, color_b: str) -> float:
    la, lb = sorted((luminance(color_a), luminance(color_b)))
    return (lb + 0.05) / (la + 0.05)


def main() -> int:
    base = json.loads(BASE_TOKENS_PATH.read_text(encoding="utf-8"))
    overrides_css = OVERRIDES_CSS_PATH.read_text(encoding="utf-8")
    style_entry = STYLE_ENTRY_PATH.read_text(encoding="utf-8")

    checks: list[dict[str, object]] = []
    rows: list[dict[str, object]] = []

    def check(label: str, ok: bool, detail: str = "") -> None:
        item: dict[str, object] = {"check": label, "pass": bool(ok)}
        if detail:
            item["detail"] = detail
        checks.append(item)

    def pair(
        theme: str,
        colors: dict[str, str],
        fg_key: str,
        bg_key: str,
        minimum: float,
        purpose: str,
    ) -> None:
        fg_val = colors.get(fg_key, "")
        bg_val = colors.get(bg_key, "")
        if not OPAQUE_HEX_RE.fullmatch(fg_val) or not OPAQUE_HEX_RE.fullmatch(bg_val):
            rows.append(
                {
                    "theme": theme,
                    "foreground": fg_key,
                    "background": bg_key,
                    "fg": fg_val,
                    "bg": bg_val,
                    "ratio": 0.0,
                    "required": minimum,
                    "purpose": purpose,
                    "pass": False,
                    "detail": "非不透明 6 位 HEX 色值，无法实算对比度",
                }
            )
            return
        value = contrast(fg_val, bg_val)
        ok = value + 1e-10 >= minimum
        rows.append(
            {
                "theme": theme,
                "foreground": fg_key,
                "background": bg_key,
                "fg": fg_val,
                "bg": bg_val,
                "ratio": round(value, 4),
                "required": minimum,
                "purpose": purpose,
                "pass": ok,
            }
        )

    parsed = parse_theme_blocks(overrides_css)
    check("brand-overrides.css 不含 !important", "!important" not in overrides_css)
    check("brand-overrides.css 含浅色主题块", bool(parsed["light"]))
    check("brand-overrides.css 含深色主题块", bool(parsed["dark"]))

    # 验证 style.css 紧随 tokens.css 之后导入 brand-overrides.css
    import_lines = [
        line.strip()
        for line in style_entry.splitlines()
        if line.strip().startswith("@import")
    ]
    tokens_idx = next(
        (i for i, line in enumerate(import_lines) if "docs/frontend-standard/tokens.css" in line),
        -1,
    )
    brand_idx = next(
        (i for i, line in enumerate(import_lines) if "./styles/brand-overrides.css" in line),
        -1,
    )
    check(
        "style.css 紧随 tokens.css 导入 brand-overrides.css",
        tokens_idx >= 0 and brand_idx == tokens_idx + 1,
        f"tokens_idx={tokens_idx}, brand_idx={brand_idx}",
    )

    merged_colors: dict[str, dict[str, str]] = {}
    for theme in ("light", "dark"):
        merged = dict(base["themes"][theme])
        for prop_name, prop_val in parsed[theme].items():
            if prop_name.startswith("color-"):
                key = prop_name[len("color-") :]
                merged[key] = prop_val
        merged_colors[theme] = merged

        for req_key in sorted(REQUIRED_EXTENDED_COLOR_KEYS):
            check(f"{theme}: 定义扩展颜色令牌 --color-{req_key}", req_key in merged)
        for shadow_key in sorted(REQUIRED_SHADOW_KEYS):
            check(f"{theme}: 定义阴影令牌 --{shadow_key}", shadow_key in parsed[theme])

        for key, val in merged.items():
            valid = bool(HEX_COLOR_RE.fullmatch(val)) or (
                key in TRANSPARENT_ALLOWED_KEYS and val == "transparent"
            )
            check(f"{theme}.color-{key} 值合法 ({val})", valid)

    check(
        "浅/深合并颜色令牌键一一对应",
        set(merged_colors["light"]) == set(merged_colors["dark"]),
    )

    neutrals = ("bg", "sidebar-bg", "surface", "surface-hover", "surface-active")
    for theme in ("light", "dark"):
        colors = merged_colors[theme]
        for bg in neutrals:
            for fg in ("text", "text-muted", "link", "link-hover", "link-active"):
                pair(theme, colors, fg, bg, 4.5, "正文/次要文字/链接")
            for status in ("success", "warning", "danger", "info"):
                pair(theme, colors, f"{status}-text", bg, 4.5, "状态说明/错误文字")
            for fg in (
                "control-border",
                "control-border-hover",
                "control-border-active",
                "focus",
                "danger-text",
            ):
                pair(theme, colors, fg, bg, 3.0, "必要轮廓/焦点/错误轮廓")

            # 主实心按钮边界：若边框透明，则实心填色（默认/hover/active）本身对所有中性表面必须 >= 3:1；
            # 若定义了实体边框（如深色同色系蓝边），则边框对所有中性表面必须 >= 3:1。
            if colors.get("primary-border") == "transparent":
                for p_bg in ("primary", "primary-hover", "primary-active"):
                    pair(theme, colors, p_bg, bg, 3.0, "透明边主实心按钮填色可见边界")
            else:
                pair(theme, colors, "primary-border", bg, 3.0, "主实心按钮可见外轮廓")

            if colors.get("danger-border") == "transparent":
                for d_bg in ("danger", "danger-hover", "danger-active"):
                    pair(theme, colors, d_bg, bg, 3.0, "透明边危险实心按钮填色可见边界")
            else:
                pair(theme, colors, "danger-border", bg, 3.0, "危险实心按钮可见外轮廓")

        # 选中项与页签文字对比度
        pair(theme, colors, "selected-fg", "selected-bg", 4.5, "当前项文字/图标")
        for surface_bg in ("bg", "sidebar-bg", "surface"):
            pair(theme, colors, "selected-fg", surface_bg, 4.5, "激活页签/侧栏角标文字")

        # 实心按钮标签对比度
        for btn_bg in ("primary", "primary-hover", "primary-active"):
            pair(theme, colors, "primary-fg", btn_bg, 4.5, "主按钮标签")
        for btn_bg in ("danger", "danger-hover", "danger-active"):
            pair(theme, colors, "danger-fg", btn_bg, 4.5, "危险按钮标签")

        # 状态徽标对比度
        for status in ("success", "warning", "danger", "info"):
            pair(theme, colors, f"{status}-fg", status, 4.5, "实心状态标签")
            pair(
                theme,
                colors,
                f"{status}-on-subtle",
                f"{status}-subtle",
                4.5,
                "浅底状态标签",
            )

        # 图表色在中性表面上的非文本对比度
        for idx in range(1, 7):
            for chart_bg in ("bg", "sidebar-bg", "surface"):
                pair(theme, colors, f"chart-{idx}", chart_bg, 3.0, "图表必要图形")

    failed_rows = [r for r in rows if not r["pass"]]
    failed_checks = [c for c in checks if not c["pass"]]
    text_ratios = [r["ratio"] for r in rows if r["required"] == 4.5]
    ui_ratios = [r["ratio"] for r in rows if r["required"] == 3.0]

    summary = {
        "baselineVersion": base["meta"]["version"],
        "overridesFile": str(OVERRIDES_CSS_PATH.relative_to(ROOT)),
        "contrastTests": len(rows),
        "contrastPass": sum(1 for r in rows if r["pass"]),
        "structuralChecks": len(checks),
        "structuralPass": sum(1 for c in checks if c["pass"]),
        "minTextRatio": min(text_ratios) if text_ratios else 0.0,
        "minNonTextRatio": min(ui_ratios) if ui_ratios else 0.0,
    }
    print(json.dumps(summary, ensure_ascii=False))

    if failed_rows or failed_checks:
        print(
            json.dumps(
                {"failedChecks": failed_checks, "failedContrast": failed_rows},
                ensure_ascii=False,
                indent=2,
            ),
            file=sys.stderr,
        )
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
