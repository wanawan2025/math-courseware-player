/* =========================================================
   内容.js —— 只写课件内容，播放器（手写/翻页/导出）在另一个文件里
   改课件只改这个文件。
   ---------------------------------------------------------
   DECK_CSS : 这一套课件专用的排版样式
   SLIDES   : 一页一个字符串，按顺序排
   公式写法 : $行内$   $$独立成行$$
   ========================================================= */

window.DECK_CSS = `
  /* ---- 页眉 ---- */
  .top{position:absolute;left:0;top:0;height:6px;width:100%;background:#9C3D2E}
  .hd{display:flex;align-items:baseline;gap:26px;margin-bottom:18px}
  .subj{font-size:66px;font-weight:700;letter-spacing:2px;line-height:1.05}
  .tag{font-size:23px;color:#6E6A60;letter-spacing:3px}
  .when{font-size:29px;color:#9C3D2E;font-weight:700;margin-left:auto;letter-spacing:1px}
  .rule{height:1.5px;background:#C9D4C2;margin:0 0 26px}

  /* ---- 正文块 ---- */
  .label{font-size:17px;color:#8A8578;letter-spacing:10px;margin-bottom:16px}
  .item{font-size:44px;font-weight:700;line-height:1.5;margin-bottom:16px}
  .no{color:#9C3D2E;margin-right:14px}
  .body{font-size:32px;line-height:1.95}
  .body .katex-display{margin:10px 0}
  .hl{color:#9C3D2E;font-weight:700}
  .note{font-size:26px;color:#5A564E;line-height:1.7}
  .katex{font-size:1.02em}
`;

window.SLIDES = [

/* ==================== 第 1 页 ==================== */
String.raw`
<div class="top"></div>
<div class="hd">
  <div class="subj">数学</div>
  <div class="tag">三角恒等变换</div>
  <div class="when">5.5.2　辅助角公式</div>
</div>
<div class="rule"></div>
<div class="label">例 题</div>
<div class="item"><span class="no">①</span>化简 $f(x)=\sin\left(\dfrac{\pi}{3}+4x\right)+\sin\left(4x-\dfrac{\pi}{6}\right)$</div>
<div class="body" style="margin-top:10px">
解：展开两角和差公式，合并同类项，得
$$f(x)=\sqrt{3}\sin 4x+\cos 4x=2\sin\left(4x+\dfrac{\pi}{6}\right)$$
故周期 $T=\dfrac{2\pi}{4}=\dfrac{\pi}{2}$．
</div>
`,

/* ==================== 第 2 页 ==================== */
String.raw`
<div class="top"></div>
<div class="hd">
  <div class="subj">数学</div>
  <div class="tag">三角恒等变换</div>
  <div class="when">5.5.2　单调区间</div>
</div>
<div class="rule"></div>
<div class="label">求 解</div>
<div class="item"><span class="no">②</span>求 $f(x)=2\sin\left(4x+\dfrac{\pi}{6}\right)$ 的单调递增区间</div>
<div class="body" style="margin-top:10px">
令 $-\dfrac{\pi}{2}+2k\pi \leqslant 4x+\dfrac{\pi}{6} \leqslant \dfrac{\pi}{2}+2k\pi$，<br>
解得 $-\dfrac{\pi}{6}+\dfrac{k\pi}{2} \leqslant x \leqslant \dfrac{\pi}{12}+\dfrac{k\pi}{2}$．<br><br>
所以增区间为 $\left[-\dfrac{\pi}{6}+\dfrac{k\pi}{2},\ \dfrac{\pi}{12}+\dfrac{k\pi}{2}\right](k\in\mathbf{Z})$．
</div>
`,

/* ==================== 第 3 页（板书页示例）==================== */
String.raw`
<div class="top"></div>
<div class="hd">
  <div class="subj">数学</div>
  <div class="tag">课堂生成</div>
  <div class="when">板书</div>
</div>
<div class="rule"></div>
<div class="label">课 堂 追 加</div>
<div class="note">这一页留白，讲课时直接在上面写。<br>
写完按 <span class="hl">D</span> 复制成新页继续写，原页保留；按 <span class="hl">N</span> 插空白页。</div>
`
];
