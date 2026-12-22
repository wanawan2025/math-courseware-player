# Cross-platform Math Courseware Player

**One HTML file, cross-platform. Formulas never distort. Handwriting is saved back into an HTML file.**

[中文](README.md) · English

A cross-platform slide player for teaching mathematics (and anything else that needs typeset formulas),
built as a single self-contained HTML file. It runs in modern browsers on Windows, macOS, and Linux.
Open it in a browser, project it, write on it with a stylus, and save the annotated deck as an HTML file.

No installation, no server, no network calls, and no build step required to *use* it.

---

## Why this exists

Math typesetting has a bad habit of living in pictures.

In PowerPoint, a formula is an image: it blurs when projected, it cannot be edited as text,
and it does not reflow. In most web slide tools, you paste LaTeX into a text box and hope
the renderer agrees with your source. In a PDF, you cannot write anything at all.

This player takes a different position:

- **Formulas are rendered from source, every time.** KaTeX renders `$...$` and `$$...$$`
  in your content file. There is no formula image anywhere in the pipeline.
- **You can write on the slide, and the ink is saved back into the HTML.** A transparent
  canvas layer sits above the content. "Save ink" writes the whole deck plus every stroke
  into one HTML file, so you can reopen it later and keep writing.
- **Everything ships in one file.** The KaTeX engine is inlined and its fonts are embedded as base64 data URIs.
  The file you email is the file that opens. Nothing to install, no CDN, works on a
  machine with no internet.

---

## Features

| | |
|---|---|
| **Single-file output** | `npm run build` produces one `.html` with engine, fonts, player and licenses inlined. Works offline. |
| **LaTeX formulas** | KaTeX, inline `$x$` and display `$$x$$`. Never rasterized. |
| **Handwriting layer** | Transparent canvas over the slide. Pen down = write. No mode switch. |
| **Save ink** | One click saves the current deck and all strokes into a single HTML file. |
| **Ink persistence** | Browser autosave includes ink and page structure. HTML and `.json` export/import are also supported. |
| **Page management** | Duplicate the current page (blank copy, figure kept, ink not copied), insert a blank page, delete a page. |
| **Previous / next buttons** | Always-available toolbar buttons, disabled at the first and last slide; keyboard navigation also works. |
| **Full-screen** | `F` toggles fullscreen. `Esc` exits. Clear/delete use an in-page dialog and do not interrupt fullscreen. |
| **Keyboard navigation** | Arrow keys, `Space`, `PageUp` `PageDown`, `Enter`, `Backspace`, `Home`, `End`. |
| **Fixed 1600×900 stage** | Slides are authored at a fixed size and scaled to fit any projector. Identical layout everywhere. |
| **Shapes** | Besides freehand: line, arrow, rectangle, ellipse. |
| **Undo / redo / erase** | `Ctrl+Z` undoes, `Ctrl+Shift+Z`/`Ctrl+Y` redoes. Six colours, three nib widths. |
| **Print / PDF** | Browser printing and Save as PDF work without a virtual PDF printer. |

---

## How to import or replace a deck

1. **Use the included deck**: double-click `courseware.html` and press `F`. Nothing to import.
2. **Prepare your content**: copy `examples/content.trig.js` to `mycontent.js`, then edit the text,
   questions, and formulas in VS Code or Notepad. You can also ask an AI to generate the content file
   using the structure below.
3. **Build the single-file player**:

   ```bash
   npm run build -- mycontent.js mycourseware.html
   ```

4. **Use it in class**: double-click `mycourseware.html`, or replace `courseware.html` with it.

> PPT and PDF files cannot be dragged directly into the player. You can give your lesson plan,
> questions, or PPT outline to an AI and ask it to convert them into the content structure.
> See the [full usage guide](docs/使用说明.md) for syntax, formulas, and a ready-to-copy AI prompt.

---

## Quick start

### Just use it

Download `courseware.html` from [Releases](https://github.com/wanawan2025/math-courseware-player/releases), double-click it, press `F`.

### Build from source

Requirements: Node.js 20+ and Python 3.10+.

```bash
git clone https://github.com/wanawan2025/math-courseware-player.git
cd math-courseware-player

# Install pinned build and test dependencies:
npm ci
npx playwright install chromium

npm run build
```

`pack.py` supports both the npm `dist/` layout and the GitHub release layout. It inlines
the engine, styles, every font, the player, content and license notices, then fails if
common external static asset references remain.

Run all checks with `npm test` after installing Chromium once with
`npx playwright install chromium` (use `--with-deps` on Linux).

### Write your own deck

Everything about a deck lives in one file — the content file. It exports two globals:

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

Use `String.raw` so backslashes in LaTeX survive. Then:

```bash
npm run build -- mycontent.js mycourseware.html
```

---

## Keyboard shortcuts

| Key | Action |
|---|---|
| `→` `↓` `Space` `PageDown` `Enter` | Next slide |
| `←` `↑` `PageUp` `Backspace` | Previous slide |
| `Home` `End` | First / last slide |
| `F` | Fullscreen |
| `P` | Pen |
| `E` | Eraser |
| `Ctrl+Z` | Undo stroke |
| `Ctrl+Shift+Z` / `Ctrl+Y` | Redo stroke |
| `D` | Duplicate current page (blank) |
| `N` | Insert blank page |
| `L` `A` `R` `O` | Line / arrow / rectangle / ellipse |

---

## Notes on the design

**Why a fixed 1600×900 stage?** Slide decks are authored once and shown on wildly
different projectors. Authoring at a fixed size and scaling with a CSS transform means
the layout is identical everywhere — nothing reflows, nothing wraps differently, and
what you rehearsed is what the class sees.

**Why is the ink a separate canvas?** If strokes were injected into the DOM, exporting
would require re-serialising the DOM and the PDF would contain your handwriting as
unselectable vector noise interleaved with the layout. Keeping strokes on a canvas above
the slide lets the print path composite them deterministically, one page at a time.

**Why single file?** Courseware gets emailed, put on a USB stick, opened on a school
PC with no internet. A deck that needs a CDN is a deck that fails on the day it matters.

---

## Screenshots

- `docs/screenshots/preview-1920x1080.png` — the player at projector resolution
- `docs/screenshots/preview-1024x768.png` — scaled down to a small display
- `docs/screenshots/exported-with-ink.pdf` — an exported PDF showing that the
  handwriting survives the export

---

## License

MIT — see [LICENSE](LICENSE).

KaTeX code is MIT licensed; bundled fonts and adapted SVG glyphs include OFL 1.1 notices. See
[THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).

---

[中文版](README.md) · [MIT License](LICENSE)
