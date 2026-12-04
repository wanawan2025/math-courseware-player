# -*- coding: utf-8 -*-
"""
把「内容文件 + 播放器 + KaTeX」打成单个 HTML 文件。

用法:
    python build/pack.py <内容.js> [输出.html]

产物: 一个文件，双击即开，无外链、无网络依赖。

KaTeX 不在仓库里（体积大），先自行获取：
    npm install katex
    # 或从 https://github.com/KaTeX/KaTeX/releases 下载，解压后把 katex/ 放到仓库根目录
本脚本按以下顺序找 KaTeX：
    1) 仓库根目录 ./katex/
    2) 环境变量 KATEX_DIR
    3) ../node_modules/katex   (npm install katex 的位置)
"""
import io, os, re, sys, base64

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def b64(path):
    return base64.b64encode(open(path, 'rb').read()).decode('ascii')


def find_katex():
    """返回 KaTeX 根目录，找不到就报错并说明怎么装"""
    cands = [
        os.environ.get("KATEX_DIR"),
        os.path.join(ROOT, "katex"),
        os.path.join(ROOT, "node_modules", "katex"),        # npm install katex（在仓库根）
        os.path.join(os.path.dirname(ROOT), "node_modules", "katex"),
    ]
    for c in cands:
        if c and os.path.exists(os.path.join(c, "katex.min.js")):
            return c
    sys.exit(
        "找不到 KaTeX。请任选一种方式安装后重试：\n"
        "  1) npm install katex          （装在仓库根，脚本会自动找到）\n"
        "  2) 从 https://github.com/KaTeX/KaTeX/releases 下载，解压后把 katex/ 放到仓库根目录\n"
        "  3) 设置环境变量 KATEX_DIR 指向 KaTeX 目录"
    )


def inline_katex_css(css_path, katex_dir):
    css = io.open(css_path, encoding="utf-8").read()
    # 把 url(fonts/xxx.woff2) 换成 data URI
    n = [0]

    def rep(m):
        q = m.group(1)
        fn = q.split("?")[0].split("#")[0]
        p = os.path.join(katex_dir, fn)
        if not os.path.exists(p):
            return m.group(0)
        ext = os.path.splitext(p)[1].lower()
        mime = {".woff2": "font/woff2", ".woff": "font/woff",
                ".ttf": "font/ttf", ".otf": "font/otf"}.get(ext, "application/octet-stream")
        n[0] += 1
        return "url(data:%s;base64,%s)" % (mime, b64(p))

    css = re.sub(r"url\(([^)]+)\)", rep, css)
    return css, n[0]


def main():
    content_js = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        ROOT, "examples", "content.trig.js")
    out_path = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, "courseware.html")

    kdir = find_katex()
    player = io.open(os.path.join(ROOT, "src", "player.html"), encoding="utf-8").read()
    content = io.open(content_js, encoding="utf-8").read()

    kcss, nfont = inline_katex_css(os.path.join(kdir, "katex.min.css"), kdir)
    kjs = io.open(os.path.join(kdir, "katex.min.js"), encoding="utf-8").read()
    kauto = io.open(os.path.join(kdir, "contrib", "auto-render.min.js"), encoding="utf-8").read()

    # 1. 把三个 <script src> 换成内联
    player = player.replace(
        '<script src="katex/katex.min.js"></script>\n'
        '<script src="katex/contrib/auto-render.min.js"></script>\n'
        '<script src="内容.js"></script>',
        '<script>/* KaTeX 引擎 */\n' + kjs + '\n</script>\n'
        '<script>/* 公式自动渲染 */\n' + kauto + '\n</script>\n'
        '<script>/* ===== 课件内容 ===== */\n' + content + '\n</script>')

    # 2. 插入 KaTeX 样式（字体已转 data URI）
    player = player.replace('</style>',
                            '\n/* ===== KaTeX 样式（字体已内嵌）===== */\n' + kcss + '\n</style>', 1)

    assert 'src="katex/' not in player, "仍有外链 katex"
    assert 'src="内容.js"' not in player, "仍有外链 内容.js"

    io.open(out_path, "w", encoding="utf-8").write(player)
    size = os.path.getsize(out_path)
    print("写出:", out_path)
    print("大小: %.2f MB" % (size / 1048576))
    print("内嵌字体: %d 个" % nfont)
    print("外链检查: 无")


if __name__ == "__main__":
    main()
