from __future__ import annotations

import tempfile
import unittest
import importlib.util
from pathlib import Path
from unittest import mock

SPEC = importlib.util.spec_from_file_location("courseware_pack", Path(__file__).resolve().parents[1] / "build" / "pack.py")
assert SPEC and SPEC.loader
pack = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(pack)


class PackTests(unittest.TestCase):
    def test_find_katex_supports_npm_dist_layout(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            dist = root / "node_modules" / "katex" / "dist"
            dist.mkdir(parents=True)
            (dist / "katex.min.js").write_text("", encoding="utf-8")
            (dist.parent / "package.json").write_text('{"version":"0.16.11"}', encoding="utf-8")
            with mock.patch.object(pack, "ROOT", root), mock.patch.dict("os.environ", {}, clear=True):
                self.assertEqual(pack.find_katex(), dist)

    def test_wrong_katex_version_is_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            dist = root / "node_modules" / "katex" / "dist"
            dist.mkdir(parents=True)
            (dist / "katex.min.js").write_text("", encoding="utf-8")
            (dist.parent / "package.json").write_text('{"version":"0.19.1"}', encoding="utf-8")
            with mock.patch.object(pack, "ROOT", root), mock.patch.dict("os.environ", {}, clear=True):
                with self.assertRaisesRegex(SystemExit, "版本不匹配"):
                    pack.find_katex()

    def test_missing_font_is_a_build_error(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            css = root / "katex.min.css"
            css.write_text("@font-face{src:url(fonts/missing.woff2)}", encoding="utf-8")
            with self.assertRaisesRegex(SystemExit, "字体缺失"):
                pack.inline_katex_css(css, root)

    def test_external_css_url_is_rejected(self) -> None:
        with self.assertRaisesRegex(SystemExit, "外部资源引用"):
            pack.verify_self_contained("<style>@font-face{src:url(fonts/a.woff2)}</style>", 60)

    def test_release_layout_version_is_read_from_minified_engine(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            katex = root / "katex"
            katex.mkdir()
            (katex / "katex.min.js").write_text('var Yn={version:"0.16.11"};', encoding="utf-8")
            with mock.patch.object(pack, "ROOT", root), mock.patch.dict("os.environ", {}, clear=True):
                self.assertEqual(pack.find_katex(), katex)

    def test_external_script_is_rejected(self) -> None:
        with self.assertRaisesRegex(SystemExit, "外部资源引用"):
            pack.verify_self_contained('<script src="https://example.com/a.js"></script>', 60)

    def test_external_asset_inside_content_is_rejected(self) -> None:
        with self.assertRaisesRegex(SystemExit, "内容文件包含外部资源引用"):
            pack.verify_content_assets('window.SLIDES=[`<img src="https://example.com/a.png">`]')

    def test_external_css_inside_content_is_rejected(self) -> None:
        with self.assertRaisesRegex(SystemExit, "内容文件包含外部 CSS 资源"):
            pack.verify_content_assets('window.DECK_CSS=`body{background:url(https://example.com/a.png)}`')

    def test_unquoted_external_image_is_rejected(self) -> None:
        with self.assertRaisesRegex(SystemExit, "内容文件包含外部资源引用"):
            pack.verify_content_assets('window.SLIDES=[`<img src=https://example.com/a.png>`]')

    def test_iframe_srcdoc_external_image_is_rejected(self) -> None:
        with self.assertRaisesRegex(SystemExit, "内容文件包含外部资源引用"):
            pack.verify_content_assets('window.SLIDES=[`<iframe srcdoc="<img src=https://example.com/a.png>"></iframe>`]')

    def test_svg_image_external_href_is_rejected(self) -> None:
        with self.assertRaisesRegex(SystemExit, "内容文件包含外部资源引用"):
            pack.verify_content_assets('window.SLIDES=[`<svg><image href="https://example.com/a.png"/></svg>`]')

    def test_additional_external_resource_vectors_are_rejected(self) -> None:
        cases = [
            '<use xlink:href="https://example.com/a.svg#x"></use>',
            '<link rel=preload as=image imagesrcset="https://example.com/a.png">',
            '<video><track src="https://example.com/a.vtt"></video>',
            '<input type=image src="https://example.com/a.png">',
            '<table background="https://example.com/a.png"></table>',
            '<td background="https://example.com/a.png"></td>',
            '<base href="https://example.com/">',
            '<meta http-equiv=refresh content="0;url=https://example.com/">',
            '<div style="background:image-set(https://example.com/a.png 1x)"></div>',
            '<div style="background:image(https://example.com/a.png)"></div>',
        ]
        for markup in cases:
            with self.subTest(markup=markup):
                with self.assertRaises(SystemExit):
                    pack.verify_content_assets(f'window.SLIDES=[`{markup}`]')

    def test_local_css_fragment_is_allowed(self) -> None:
        pack.verify_content_assets('window.DECK_CSS=`.x{fill:url(#gradient)}`')

    def test_data_uri_image_is_allowed(self) -> None:
        pack.verify_content_assets('window.SLIDES=[`<img src="data:image/png;base64,AAAA">`]')

    def test_data_uri_srcset_is_allowed(self) -> None:
        pack.verify_content_assets('window.SLIDES=[`<img srcset="data:image/png;base64,AAAA 1x">`]')

    def test_mixed_srcset_candidates_are_rejected(self) -> None:
        cases = [
            '<img srcset="#a 1x, https://example.com/x.png 2x">',
            '<img srcset="data:image/png;base64,AAAA 1x, relative.png 2x">',
            '<img srcset="data:image/png;base64,AAAA, relative.png 2x">',
            '<img srcset="data:image/png;base64,AAAA, https://example.com/x.png 2x">',
            '<link rel=preload as=image imagesrcset="data:image/png;base64,AAAA 1x, relative.png 2x">',
        ]
        for markup in cases:
            with self.subTest(markup=markup):
                with self.assertRaises(SystemExit):
                    pack.verify_content_assets(f'window.SLIDES=[`{markup}`]')

    def test_deck_css_image_set_is_rejected(self) -> None:
        with self.assertRaisesRegex(SystemExit, "image-set"):
            pack.verify_content_assets('window.DECK_CSS=`div{background-image:image-set("https://example.com/x.png" 1x)}`')

    def test_script_closing_sequence_is_escaped(self) -> None:
        self.assertEqual(pack.safe_inline_script("x='</script>'"), r"x='<\/script>'")

    def test_real_build_contains_licenses_and_fonts(self) -> None:
        if not pack.find_katex().is_dir():
            self.skipTest("KaTeX is not installed; run npm ci")
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "courseware.html"
            pack.build(pack.ROOT / "examples" / "content.trig.js", output)
            html = output.read_text(encoding="utf-8")
            self.assertIn("Khan Academy and other contributors", html)
            self.assertIn("SIL OPEN FONT LICENSE", html)
            self.assertIn("Design Science", html)
            self.assertIn("Yang Wanqiao", html)
            self.assertIn('id="player-code"', html)
            self.assertGreaterEqual(html.count("data:font/"), 60)
            self.assertNotIn("KATEX_STYLES", html)


if __name__ == "__main__":
    unittest.main()
