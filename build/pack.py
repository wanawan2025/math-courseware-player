# -*- coding: utf-8 -*-
"""Build the self-contained math courseware HTML file.

Usage:
    python build/pack.py [content.js] [output.html]

KaTeX is installed with ``npm ci``. The script accepts both the npm ``dist/``
layout and the GitHub release tarball layout, then inlines the engine, styles,
fonts, courseware content, player code and license notices.
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import re
from html.parser import HTMLParser
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
KATEX_VERSION = "0.16.11"

SCRIPT_BLOCK = (
    '<script src="katex/katex.min.js"></script>\n'
    '<script src="katex/contrib/auto-render.min.js"></script>\n'
    '<script src="内容.js"></script>\n'
    '<script src="player.js"></script>'
)
STYLE_MARKER = "/* === KATEX_STYLES === */"
URL_RE = re.compile(r"url\(\s*([^)]+?)\s*\)", re.IGNORECASE)


class AssetParser(HTMLParser):
    """Find resource-loading attributes, including inside content templates."""

    ASSET_TAGS = {
        "script", "link", "img", "source", "video", "audio", "iframe",
        "object", "embed", "image", "use", "track", "input", "table", "body",
        "base", "td", "th",
    }
    ASSET_ATTRS = {"src", "href", "poster", "data", "xlink:href", "imagesrcset", "background"}

    def __init__(self, context: str):
        super().__init__(convert_charrefs=True)
        self.context = context
        self.assets: list[str] = []
        self.in_style = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        if tag == "style":
            self.in_style = True
        for name, value in attrs:
            name = name.lower()
            value = value or ""
            if tag == "meta" and name == "http-equiv" and value.strip().lower() == "refresh":
                self.assets.append("meta refresh")
            if name == "srcdoc":
                parser = AssetParser(self.context)
                parser.feed(value)
                parser.close()
                self.assets.extend(parser.assets)
            elif name in {"srcset", "imagesrcset"}:
                if value.strip():
                    self.assets.extend(srcset_urls(value.strip()))
            elif tag in self.ASSET_TAGS and name in self.ASSET_ATTRS:
                if value.strip():
                    self.assets.append(value.strip())
            elif name == "style":
                self._check_css(value)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)
        if tag.lower() == "style":
            self.in_style = False

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "style":
            self.in_style = False

    def handle_data(self, data: str) -> None:
        if self.in_style:
            self._check_css(data)

    def _check_css(self, css: str) -> None:
        if re.search(r"@import\b", css, re.IGNORECASE):
            self.assets.append("@import")
        if re.search(r"image-set\s*\(", css, re.IGNORECASE):
            self.assets.append("image-set")
        if re.search(r"(?<![\w-])image\s*\(", css, re.IGNORECASE):
            self.assets.append("image()")
        for match in URL_RE.finditer(css):
            value = match.group(1).strip().strip("\"'")
            if value and not value.lower().startswith("data:") and not value.startswith("#"):
                self.assets.append(value)

    def external_assets(self) -> list[str]:
        external = []
        for value in self.assets:
            if value == "@import":
                external.append(value)
                continue
            url = value.strip().split(" ", 1)[0]
            if url and not url.lower().startswith("data:") and not url.startswith("#"):
                external.append(url)
        return external


def srcset_urls(value: str) -> list[str]:
    """Extract srcset candidates without splitting commas inside data URLs."""
    urls: list[str] = []
    pattern = re.compile(r"(?:^|,)\s*(data:[^,\s]*(?:,[^,\s]*)?|[^\s,]+)")
    for match in pattern.finditer(value):
        token = match.group(1).rstrip(",")
        if token.lower().startswith("data:") and token.count(",") > 1:
            header, rest = token.split(",", 1)
            parts = rest.split(",")
            urls.append(header + "," + parts[0])
            urls.extend(parts[1:])
        else:
            urls.append(token)
    return urls


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def b64(path: Path) -> str:
    return base64.b64encode(path.read_bytes()).decode("ascii")


def find_katex() -> Path:
    """Return a KaTeX directory containing the required build files."""
    candidates = [
        ROOT / "node_modules" / "katex" / "dist",  # npm layout
        ROOT / "node_modules" / "katex",  # release tarball layout
        os.environ.get("KATEX_DIR"),
        ROOT / "katex",
    ]
    for candidate in candidates:
        if not candidate:
            continue
        directory = Path(candidate).expanduser()
        if (directory / "katex.min.js").is_file():
            package_json = directory / "package.json"
            if not package_json.is_file() and directory.name == "dist":
                package_json = directory.parent / "package.json"
            version = None
            try:
                version = json.loads(read_text(package_json))["version"]
            except (OSError, ValueError, KeyError, TypeError):
                match = re.search(
                    r"\bversion\s*:\s*[\"']([0-9]+\.[0-9]+\.[0-9]+)[\"']",
                    read_text(directory / "katex.min.js"),
                )
                if match:
                    version = match.group(1)
            if not version:
                raise SystemExit(f"无法验证 KaTeX 版本：{directory}")
            if version != KATEX_VERSION:
                raise SystemExit(
                    f"KaTeX 版本不匹配：{directory} 为 {version}，预期 {KATEX_VERSION}。请运行 npm ci。"
                )
            return directory
    raise SystemExit(
        "找不到 KaTeX。请先在仓库根目录运行 `npm ci`，"
        "或设置 KATEX_DIR 指向包含 katex.min.js 的目录。"
    )


def inline_katex_css(css_path: Path, katex_dir: Path) -> tuple[str, int]:
    """Inline every CSS font URL; fail loudly if any asset is missing."""
    css = read_text(css_path)
    count = 0

    def replace(match: re.Match[str]) -> str:
        nonlocal count
        raw = match.group(1).strip().strip("\"'")
        if raw.lower().startswith("data:"):
            return match.group(0)
        filename = raw.split("?", 1)[0].split("#", 1)[0]
        path = (katex_dir / filename).resolve()
        if not path.is_file():
            raise SystemExit(f"KaTeX 字体缺失，无法生成离线单文件：{path}")
        mime = {
            ".woff2": "font/woff2",
            ".woff": "font/woff",
            ".ttf": "font/ttf",
            ".otf": "font/otf",
        }.get(path.suffix.lower(), "application/octet-stream")
        count += 1
        return f"url(data:{mime};base64,{b64(path)})"

    return URL_RE.sub(replace, css), count


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise SystemExit(f"模板标记异常：{label} 应出现 1 次，实际 {count} 次")
    return text.replace(old, new, 1)


def safe_inline_script(source: str) -> str:
    """Prevent an embedded `</script>` sequence from closing its wrapper."""
    return re.sub(r"</script", r"<\\/script", source, flags=re.IGNORECASE)


def license_comment() -> str:
    project_license = read_text(ROOT / "LICENSE").strip()
    katex_license = read_text(HERE / "katex.LICENSE").strip()
    katex_fonts_license = read_text(HERE / "katex-fonts.LICENSE").strip()
    notice = (
        "Math Courseware Player\n"
        "Single-file offline build. Embedded third-party component: KaTeX 0.16.11.\n"
        "KaTeX code is MIT licensed; bundled fonts and SVG glyphs include OFL 1.1 notices.\n\n"
        "PROJECT LICENSE\n"
        f"{project_license}\n\n"
        "KATEX LICENSE\n"
        f"{katex_license}\n\n"
        "KATEX FONT AND SVG GLYPH LICENSE\n"
        f"{katex_fonts_license}"
    )
    return '<script type="application/x-license" id="license-notices">\n' + notice + "\n</script>"


def verify_content_assets(content: str) -> None:
    if re.search(r"@import\b", content, re.IGNORECASE):
        raise SystemExit("内容文件包含 CSS @import，无法生成离线单文件")
    if re.search(r"image-set\s*\(", content, re.IGNORECASE):
        raise SystemExit("内容文件包含 image-set，无法生成离线单文件")
    if re.search(r"(?<![\w-])image\s*\(", content, re.IGNORECASE):
        raise SystemExit("内容文件包含 image()，无法生成离线单文件")
    for match in URL_RE.finditer(content):
        value = match.group(1).strip().strip("\"'")
        if value and not value.lower().startswith("data:") and not value.startswith("#"):
            raise SystemExit(f"内容文件包含外部 CSS 资源：{value}")
    parser = AssetParser("内容文件")
    parser.feed(content)
    parser.close()
    external = parser.external_assets()
    if external:
        raise SystemExit(f"内容文件包含外部资源引用：{external[0]}")


def verify_self_contained(output: str, expected_fonts: int) -> None:
    if expected_fonts < 60:
        raise SystemExit(f"内嵌字体数量异常：{expected_fonts}，预期至少 60 个")
    if "KATEX_STYLES" in output or 'src="player.js"' in output:
        raise SystemExit("模板标记没有被完全替换")
    parser = AssetParser("产物")
    parser.feed(output)
    parser.close()
    external = parser.external_assets()
    if external:
        raise SystemExit(f"产物仍包含外部资源引用：{external[0]}")
    for style in re.findall(r"<style\b[^>]*>(.*?)</style>", output, re.IGNORECASE | re.DOTALL):
        if re.search(r"@import\b", style, re.IGNORECASE):
            raise SystemExit("产物仍包含 CSS @import")
        for match in URL_RE.finditer(style):
            value = match.group(1).strip().strip("\"'")
            if value and not value.lower().startswith("data:") and not value.startswith("#"):
                raise SystemExit(f"产物仍包含外部 CSS 资源：{value}")
    if "Khan Academy and other contributors" not in output:
        raise SystemExit("产物缺少 KaTeX 许可证")
    if "SIL OPEN FONT LICENSE" not in output or "Design Science" not in output:
        raise SystemExit("产物缺少 KaTeX 字体 / SVG 的 OFL 许可证")
    if "MIT License" not in output or "Yang Wanqiao" not in output:
        raise SystemExit("产物缺少项目许可证")


def build(content_path: Path, output_path: Path) -> None:
    katex_dir = find_katex()
    player = read_text(ROOT / "src" / "player.html")
    content = read_text(content_path)
    player_code = read_text(ROOT / "src" / "player.js")

    katex_css, font_count = inline_katex_css(katex_dir / "katex.min.css", katex_dir)
    katex_js = safe_inline_script(read_text(katex_dir / "katex.min.js"))
    katex_auto = safe_inline_script(read_text(katex_dir / "contrib" / "auto-render.min.js"))
    content = safe_inline_script(content)
    player_code = safe_inline_script(player_code)
    verify_content_assets(content)

    inline_scripts = (
        '<script id="katex-engine">/* KaTeX 引擎 */\n' + katex_js + "\n</script>\n"
        '<script id="katex-auto-render">/* 公式自动渲染 */\n' + katex_auto + "\n</script>\n"
        '<script id="courseware-content">/* ===== 课件内容 ===== */\n' + content + "\n</script>\n"
        '<script id="player-code">/* ===== 播放器代码 ===== */\n' + player_code + "\n</script>"
    )
    player = replace_once(player, SCRIPT_BLOCK, inline_scripts, "外部脚本块")
    player = replace_once(player, STYLE_MARKER, "/* ===== KaTeX 样式（字体已内嵌）===== */\n" + katex_css, "KaTeX 样式标记")
    player = replace_once(player, '<meta charset="utf-8">', '<meta charset="utf-8">\n' + license_comment(), "许可证位置")

    verify_self_contained(player, font_count)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(player)

    print("写出:", output_path)
    print("大小: %.2f MB" % (output_path.stat().st_size / 1048576))
    print("KaTeX %s:" % KATEX_VERSION, katex_dir)
    print("内嵌字体: %d 个" % font_count)
    print("许可证: 已内嵌项目 MIT、KaTeX MIT 与字体/SVG OFL 1.1")
    print("常见静态外链检查: 无")


def main() -> None:
    parser = argparse.ArgumentParser(description="生成自包含的数学课件 HTML 单文件")
    parser.add_argument("content", nargs="?", default=str(ROOT / "examples" / "content.trig.js"))
    parser.add_argument("output", nargs="?", default=str(ROOT / "courseware.html"))
    args = parser.parse_args()
    content_path = Path(args.content).expanduser().resolve()
    output_path = Path(args.output).expanduser().resolve()
    if not content_path.is_file():
        raise SystemExit(f"内容文件不存在：{content_path}")
    build(content_path, output_path)


if __name__ == "__main__":
    main()
