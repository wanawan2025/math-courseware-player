# 跨平台数学课件播放器

**一个 HTML 文件，跨平台使用。公式永不变形。手写笔迹能存回 HTML。**

一个为数学课堂做的跨平台幻灯片播放器，最终产物是**单个自包含的 HTML 文件**。支持
Windows、macOS、Linux 等系统上的 Chrome、Edge、Firefox 等现代浏览器。用浏览器打开、投影、
在上面手写，保存下来的 HTML 里带着你的板书。

不需要安装，不需要服务器，不发网络请求，用的时候也不需要任何构建步骤。

---

## 为什么做这个

数学排版有个坏毛病：**它住在图片里。**

在 PowerPoint 里，公式是一张图片：投影会糊，没法当文本编辑，也没法重排。
大多数网页幻灯片工具里，你把 LaTeX 粘进文本框，然后指望渲染器跟你的源码一致。
而在 PDF 里，你什么都写不了。

这个播放器换了个思路：

- **公式每次都从源码渲染。** KaTeX 直接渲染内容文件里的 `$...$` 和 `$$...$$`。
  整条链路里没有任何一张公式图片。
- **可以在课件上手写，笔迹能存回 HTML。** 内容层之上盖一张透明 canvas。
  点「保存笔迹」就把整份课件连同笔迹存成一个 HTML 文件——下次打开，笔迹原样还在。
- **所有东西装在一个文件里。** KaTeX 引擎和字体全部以 base64 内联。
  你发出去的邮件附件，就是那个能打开的文件。不装环境、不依赖 CDN，
  在没有外网的机器上照样能用。

---

## 特性

| | |
|---|---|
| **单文件产物** | `python build/pack.py` 产出一个 `.html`，引擎与字体全部内联。完全离线可用。 |
| **LaTeX 公式** | KaTeX，行内 `$x$`、独立成行 `$$x$$`。永远不会被转成图片。 |
| **手写层** | 幻灯片之上的透明 canvas。笔尖落下就写，不用切模式。 |
| **保存笔迹** | 一键把当前课件和所有笔迹存成一个 HTML 文件。 |
| **笔迹可存可载** | 保存成 HTML；也支持把笔迹存成 `.json` 再读回。重开时按页自动恢复。 |
| **页面管理** | 复制当前页（空白页，带图不带笔迹）、插入空白页、删除当前页。 |
| **上一页 / 下一页** | 底部工具栏提供固定按钮，首尾页自动禁用；也支持键盘翻页。 |
| **全屏** | `F` 进出全屏，`Esc` 退出；清空和删页使用页面内确认框，不打断全屏。 |
| **键盘翻页** | `→` `←` `Space` `PageUp` `PageDown` `Enter` `Backspace`。 |
| **固定 1600×900 舞台** | 课件在固定尺寸下编写，再等比缩放到任何投影仪。布局处处一致。 |
| **直线 / 箭头 / 矩形 / 椭圆** | 除自由手写外，可画直线、箭头、矩形、椭圆。 |
| **撤销 / 橡皮** | `Ctrl+Z` 撤销一笔。六种颜色、三种笔粗。 |
| **不依赖打印机** | 不调用系统打印/虚拟 PDF 打印机，用「保存笔迹」直接存 HTML。 |

---

## 如何导入 / 更换课件

1. **直接使用现成课件**：双击 `courseware.html`，按 `F` 全屏，不需要导入。
2. **准备自己的内容**：复制 `examples/content.trig.js` 为 `mycontent.js`，用 VS Code 或记事本修改文字、题目和公式；也可以让 AI 按下面的格式生成完整内容文件。
3. **重新打包**：在仓库目录运行：

   ```bash
   python build/pack.py mycontent.js mycourseware.html
   ```

4. **开始使用**：双击生成的 `mycourseware.html` 即可上课，也可以用它替换 `courseware.html`。

> 不支持直接把 PPT 或 PDF 拖进播放器。可以先把教案、题目或 PPT 大纲交给 AI，让它整理成 `content.js` 需要的内容结构。完整语法、公式写法和可复制给 AI 的提示词见 [完整使用说明](docs/使用说明.md)。

---

## 快速开始

### 直接用

下载发布版，双击 `courseware.html`，按 `F`。

### 从源码构建

```bash
git clone https://github.com/wanawan2025/math-courseware-player.git
cd math-courseware-player

# KaTeX 不在仓库里（体积太大），先自行获取：
npm install katex          # 装在仓库根，脚本会自动找到
# 或者从 https://github.com/KaTeX/KaTeX/releases 下载，
# 解压后把 katex/ 放到仓库根目录

python build/pack.py examples/content.trig.js courseware.html
```

`pack.py` 会把 `katex.min.js`、`auto-render.min.js` 和每一个字体文件都转成 data URI 内联，
然后校验结果里不再有任何指向 `katex/` 的外部引用。

### 写自己的课件

一份课件的全部内容都在一个文件里——内容文件。它导出两个全局变量：

```js
window.DECK_CSS = `
  .item{font-size:44px;font-weight:700;line-height:1.5;margin-bottom:16px}
  .no{color:#9C3D2E;margin-right:14px}
`;

window.SLIDES = [
  String.raw`
<div class="hd"><div class="subj">数学</div><div class="tag">三角恒等变换</div></div>
<div class="label">例 题</div>
<div class="item"><span class="no">①</span>化简 $f(x)=\sin\left(\frac{\pi}{3}+4x\right)$</div>
`,
  String.raw`
<div class="hd"><div class="subj">数学</div><div class="tag">板书</div></div>
<div class="note">这一页留白，讲课时直接在上面写。</div>
`,
];
```

用 `String.raw`，这样 LaTeX 里的反斜杠不会被吃掉。然后：

```bash
python build/pack.py mycontent.js mycourseware.html
```

`examples/content.trig.js` 是一个完整可用的例子（三角恒等变换三页，含一页留白板书页）。

需要更详细的步骤，可查看 [完整使用说明](docs/使用说明.md)，里面包含内容语法、公式写法、可直接复制给 AI 的提示词，以及打包流程。

---

## 快捷键

| 按键 | 作用 |
|---|---|
| `→` `↓` `Space` `PageDown` | 下一页 |
| `←` `↑` `PageUp` `Backspace` | 上一页 |
| `F` | 全屏 |
| `P` | 笔 |
| `E` | 橡皮 |
| `Ctrl+Z` | 撤销一笔 |
| `D` | 复制当前页（空白） |
| `N` | 插入空白页 |
| `L` `A` `R` `O` | 直线 / 箭头 / 矩形 / 椭圆 |

---

## 设计取舍

**为什么固定 1600×900 舞台？** 课件写一次，要投到差别很大的投影仪上。
在固定尺寸下编写、再用 CSS transform 整体缩放，意味着布局处处相同——
不重排、不换行、不会把你彩排过的版面变成另一个样子。

**为什么手写层单独用 canvas？** 如果把笔迹塞进 DOM，导出时就得重新序列化整个 DOM，
PDF 里你的板书会变成和版面交错的、不可选中的矢量噪点。
把笔迹留在内容层之上的独立 canvas 上，打印路径就能逐页确定性地把它合成进去。

**为什么做成单文件？** 课件是要被发邮件、拷 U 盘、在没网的学校电脑上打开的东西。
依赖 CDN 的课件，恰恰会在最要紧的那天罢工。

---

## 截图

- `docs/screenshots/preview-1920x1080.png` — 投影分辨率下的样子
- `docs/screenshots/preview-1024x768.png` — 缩到小屏上的样子
- `docs/screenshots/exported-with-ink.pdf` — 导出的 PDF，证明手写笔迹确实留下来了

---

## 许可

MIT，见 [LICENSE](LICENSE)。

KaTeX 同样是 MIT 许可，构建时打包进产物，未 vendored 进本仓库。

---

[English](README.md) · [MIT License](LICENSE)
