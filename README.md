# 跨平台数学课件播放器：单文件 HTML、离线公式、手写批注

[![Release](https://img.shields.io/github/v/release/wanawan2025/math-courseware-player)](https://github.com/wanawan2025/math-courseware-player/releases)
[![Build](https://github.com/wanawan2025/math-courseware-player/actions/workflows/build.yml/badge.svg)](https://github.com/wanawan2025/math-courseware-player/actions/workflows/build.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![中文说明](https://img.shields.io/badge/%E8%AF%B4%E6%98%8E-%E4%B8%AD%E6%96%87-blue.svg)](docs/使用说明.md)

**一个 HTML 文件，跨平台使用。公式永不变形。手写笔迹能存回 HTML。**

这是一个面向教师、课堂和投影场景的**数学课件播放器**，也可以用来展示其他需要 LaTeX/KaTeX 排版的内容。最终产物是**单个自包含 HTML 文件**：Windows、macOS、Linux 上的 Chrome、Edge、Firefox 等现代浏览器都能直接打开，不需要安装、不需要服务器、不依赖 CDN，断网也能上课。

> 关键词：数学课件播放器、网页课件、HTML 课件、LaTeX 公式、KaTeX、手写批注、课堂板书、离线课件、PPT 替代、投影课件、跨平台课件。

## 直接下载使用

前往 [Releases 下载页](https://github.com/wanawan2025/math-courseware-player/releases)，下载 `courseware.html`，双击打开后按 `F` 全屏即可。

版本变化见 [CHANGELOG](CHANGELOG.md)。

- 单文件约 **1.7 MB**，KaTeX 引擎和 60 个字体文件全部内嵌。
- 可以拷到 U 盘、发邮件附件、放进学校内网，完全离线。
- 手写、翻页、公式渲染都不需要网络。

## 为什么做这个

数学排版经常住在图片里：PPT 中的公式可能糊掉，PDF 不方便写，大多数网页课件又依赖 CDN。这个播放器换了一个思路：

- **公式每次从源码渲染。** KaTeX 直接渲染 `$...$` 和 `$$...$$`，不会把公式变成图片。
- **笔迹跟着课件走。** 透明 canvas 盖在内容层上，点「保存笔迹」会把整份课件和所有笔迹存成一个 HTML。
- **所有东西装进一个文件。** 引擎、字体、内容、播放器代码和许可证都在 HTML 里，适合没网的教室电脑。

## 功能

| 功能 | 说明 |
|---|---|
| 单文件离线产物 | `npm ci && npm run build` 生成一个 `.html`，无外链、无网络依赖 |
| LaTeX / KaTeX 公式 | 行内 `$x$`、独立成行 `$$x$$` |
| 手写层 | 鼠标、触屏、手写笔直接写，支持防手掌误触 |
| 笔迹持久化 | 自动保存到浏览器；也可保存整份 HTML 或导出/导入 JSON |
| 页面管理 | 复制当前页、插入空白页、删除当前页，页结构也会自动保存 |
| 翻页 | 工具栏按钮、方向键、空格、PageUp/PageDown、Home/End |
| 全屏 | `F` 切换，页面内确认框不会打断全屏 |
| 绘图工具 | 自由笔、橡皮、直线、箭头、矩形、椭圆 |
| 撤销 / 重做 | `Ctrl+Z` 撤销，`Ctrl+Shift+Z` 或 `Ctrl+Y` 重做 |
| 固定 1600×900 舞台 | 等比缩放，投影布局一致，4:3 屏幕自动留黑边 |
| 数据安全 | 不同课件使用独立 ID；导入 JSON 完整校验；保存 HTML 防脚本注入 |

## 三步上课

1. 下载 Releases 中的 `courseware.html`。
2. 双击打开，按 `F` 全屏。
3. 用翻页笔或键盘翻页，直接在页面上手写。

讲完记得点「💾 保存笔迹」，把带笔迹的课件另存一份。

## 导入自己的课件

1. 复制 [`examples/content.trig.js`](examples/content.trig.js) 为 `mycontent.js`。
2. 修改 `window.DECK_CSS` 和 `window.SLIDES`。
3. 在仓库目录运行：

   ```bash
   npm ci
   npm run build -- mycontent.js mycourseware.html
   ```

4. 双击生成的 `mycourseware.html`。

也可以把教案、题目或 PPT 大纲交给 AI，让它按内容文件结构生成 `window.SLIDES`。完整语法、公式写法与可复制提示词见 [完整使用说明](docs/使用说明.md)。

> 不支持直接把 PPT 或 PDF 拖进播放器。这个工具适合文字、公式和简单排版；视频、动画和复杂演示仍建议使用 PPT 或希沃。

## 从源码构建

前置环境：Node.js 20+、Python 3.10+，并确保 `python` 命令在 PATH 中。

```bash
git clone https://github.com/wanawan2025/math-courseware-player.git
cd math-courseware-player
npm ci
npx playwright install chromium
npm run build
```

Linux 若缺少浏览器运行库，请使用 `npx playwright install --with-deps chromium`。

依赖版本固定在 [`package-lock.json`](package-lock.json) 中，KaTeX 固定为 `0.16.11`。打包脚本会同时支持 npm 的 `dist/` 目录和 GitHub Release 解压目录。

运行全部检查：

```bash
npx playwright install chromium
npm test
```

测试包括：离线构建、许可证、外链检查、DPR=2 笔迹位置、翻页、自动保存、另存 HTML 后继续书写、页结构恢复、JSON 导入防注入、JSON 导出、旧版 JSON 手动导入等。

Release 同时提供 `SHA256SUMS`。Linux/macOS 可在下载目录运行 `sha256sum -c SHA256SUMS`；Windows PowerShell 可运行 `Get-FileHash courseware.html -Algorithm SHA256` 并对照文件内容。

## 快捷键

| 按键 | 作用 |
|---|---|
| `→` `↓` `Space` `PageDown` `Enter` | 下一页 |
| `←` `↑` `PageUp` `Backspace` | 上一页 |
| `Home` `End` | 第一页 / 最后一页 |
| `F` | 全屏 |
| `P` `E` | 笔 / 橡皮 |
| `L` `A` `R` `O` | 直线 / 箭头 / 矩形 / 椭圆 |
| `Ctrl+Z` | 撤销一笔 |
| `Ctrl+Shift+Z` / `Ctrl+Y` | 重做 |
| `D` | 复制当前页为空白页 |
| `N` | 插入空白页 |

## 数据保存说明

- **浏览器自动保存**：每笔结束后会保存笔迹、页结构、当前页和工具状态。清理浏览器数据、换电脑或换浏览器后会丢失。
- **保存 HTML**：点「💾 保存笔迹」把整份课件和笔迹存成一个可移植的 HTML 文件，推荐上课前和下课后各保存一次。
- **导出 JSON**：点「⇩ 导出笔迹」保存备份；「载笔迹」会在完整校验后询问是否替换当前页和笔迹。
- 不同课件使用独立 `deckId`，不会因为同名而串笔迹。高级用户可在内容文件中设置 `window.DECK_ID` 做进一步隔离。

## 设计取舍

**为什么固定 1600×900？** 课件写一次，要投到差别很大的投影仪上。固定舞台再等比缩放，布局不会随屏幕重排。

**为什么手写层独立？** 笔迹保存在 canvas 上，内容层保持干净，保存和恢复都可以逐页确定性处理。

**为什么坚持单文件？** 课件是要被发邮件、拷 U 盘、带到没网学校电脑上的文件。依赖 CDN 的课件，可能在最要紧那天罢工。

## 截图

- [`docs/screenshots/preview-1920x1080.png`](docs/screenshots/preview-1920x1080.png) — 1080p 投影效果
- [`docs/screenshots/preview-1024x768.png`](docs/screenshots/preview-1024x768.png) — 小屏缩放效果
- [`docs/screenshots/exported-with-ink.pdf`](docs/screenshots/exported-with-ink.pdf) — 带手写笔迹的打印效果

## 许可

MIT，见 [LICENSE](LICENSE)。KaTeX 代码为 MIT，字体和部分 SVG 字形使用 SIL OFL 1.1，完整第三方声明见 [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt)。

[English](README.en.md) · [完整使用说明](docs/使用说明.md) · [Releases](https://github.com/wanawan2025/math-courseware-player/releases)
