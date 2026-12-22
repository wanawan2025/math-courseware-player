(function(){
"use strict";

var W = 1600, H = 900, SCHEMA_VERSION = 2;
var deck  = document.getElementById('deck');
var wrap  = document.getElementById('wrap');
var bar   = document.getElementById('bar');
var pgEl  = document.getElementById('pg');
var prevBtn = document.getElementById('bPrev');
var nextBtn = document.getElementById('bNext');
var toast = document.getElementById('toast');
var confirmMask = document.getElementById('confirmMask');
var confirmText = document.getElementById('confirmText');
var confirmOk = document.getElementById('confirmOk');
var confirmCancel = document.getElementById('confirmCancel');
var saveWarn = document.getElementById('saveWarn');
var saveWarnBtn = document.getElementById('saveWarnBtn');
var confirmAction = null;
var confirmReturnFocus = null;

var cur = 0, slides = [], ink = new Map();
var state = { revision:0, dirty:false, saveFailed:false };
var S = { tool:'pen', color:'#C0392B', width:4, drawing:false, rec:null, pts:[],
          pid:null, rect:null, raf:0, drawnN:1 };
var TOOL_BTNS = { pen:'bPen', erase:'bErase', line:'bLine', arrow:'bArrow', rect:'bRect', ellipse:'bEllipse' };
var SHAPE_TOOLS = { line:true, arrow:true, rect:true, ellipse:true };

/* ================= 0. 课件身份与内容 ================= */
function hashString(value){
  var h1 = 0x811c9dc5, h2 = 0x9e3779b9;
  var text = String(value);
  for (var i = 0; i < text.length; i++){
    var c = text.charCodeAt(i);
    h1 ^= c; h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i; h2 = Math.imul(h2, 0x85ebca6b);
  }
  return ('00000000' + (h1 >>> 0).toString(16)).slice(-8) +
         ('00000000' + (h2 >>> 0).toString(16)).slice(-8);
}

function computeDeckId(){
  if (typeof window.DECK_ID === 'string' && window.DECK_ID.trim()){
    return window.DECK_ID.trim().slice(0, 120);
  }
  var source = (window.SLIDES && window.SLIDES.length) ? window.SLIDES.join('\n\u0000') : '';
  return 'd_' + hashString((document.title || 'untitled') + '\n' + source);
}

var DECK_ID = computeDeckId();
var KEY = 'deck_ink_v2:' + DECK_ID;

var SLIDES = (window.SLIDES && window.SLIDES.length) ? window.SLIDES : [
  '<div class="top"></div><div style="font-size:40px;font-weight:700">还没有内容</div>' +
  '<p style="font-size:24px;color:#8A8578;margin-top:16px">请先在内容文件中定义 window.SLIDES。</p>'
];

if (window.DECK_CSS){
  var st = document.createElement('style');
  st.textContent = window.DECK_CSS;
  document.head.appendChild(st);
}

function newPageId(){
  return 'p_' + hashString(String(Date.now()) + ':' + String(Math.random()) + ':' + String(slides.length));
}

function makeContentSlide(html, index){
  var s = document.createElement('section');
  var inner = document.createElement('div');
  s.className = 'slide';
  s.dataset.pageId = 'p_' + hashString(String(index) + ':' + html);
  s.dataset.pageKind = 'content';
  s.dataset.contentIndex = String(index);
  inner.className = 'slide-inner';
  inner.innerHTML = html;
  s.appendChild(inner);
  return s;
}

if (!deck.querySelector('.slide')){
  SLIDES.forEach(function(html, i){
    deck.appendChild(makeContentSlide(html, i));
  });
}
slides = [].slice.call(deck.querySelectorAll('.slide'));
slides.forEach(function(s, i){
  if (!s.dataset.pageId) s.dataset.pageId = 'p_' + hashString(String(i) + ':' + (s.innerHTML || ''));
  if (!s.dataset.pageKind) s.dataset.pageKind = 'content';
  if (s.dataset.pageKind === 'content' && s.dataset.contentIndex === undefined){
    s.dataset.contentIndex = String(i);
  }
});

/* ================= 1. 公式渲染与缩放 ================= */
function render(node){
  if (!window.renderMathInElement) return;
  try{
    renderMathInElement(node, {
      delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false}],
      throwOnError:false
    });
  }catch(e){}
}

var scale = 1;
function fit(){
  var vw = window.innerWidth, vh = window.innerHeight;
  scale = Math.min(vw / W, vh / H);
  wrap.style.width  = (W * scale) + 'px';
  wrap.style.height = (H * scale) + 'px';
  deck.style.transform = 'scale(' + scale + ')';
}

/* ================= 2. 手写层 ================= */
function getDPR(){ return Math.min(window.devicePixelRatio || 1, 2); }

function makeInk(slide){
  var c = document.createElement('canvas');
  c.className = 'ink';
  c.width = 1; c.height = 1;
  var preview = document.createElement('canvas');
  preview.className = 'ink-preview';
  preview.width = 1; preview.height = 1;
  var inner = slide.querySelector('.slide-inner') || slide;
  inner.appendChild(c);
  inner.appendChild(preview);
  var rec = {
    canvas:c, ctx:c.getContext('2d'),
    preview:preview, pctx:preview.getContext('2d'),
    strokes:[], redo:[], ready:false, dpr:0, previewReady:false, dirty:false
  };
  ink.set(slide, rec);
  return rec;
}

function sizeInkCanvas(canvas, ctx){
  var dpr = getDPR();
  canvas.width  = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function ensureInk(rec){
  var dpr = getDPR();
  if (rec.ready && rec.dpr === dpr) return false;
  sizeInkCanvas(rec.canvas, rec.ctx);
  if (rec.previewReady) sizeInkCanvas(rec.preview, rec.pctx);
  rec.dpr = dpr;
  rec.ready = true;
  return true;
}

function ensurePreview(rec){
  if (rec.previewReady) return;
  sizeInkCanvas(rec.preview, rec.pctx);
  rec.previewReady = true;
}

function releasePreview(rec){
  if (!rec.previewReady) return;
  rec.preview.width = 1;
  rec.preview.height = 1;
  rec.previewReady = false;
}

function clearCanvas(canvas, ctx){
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}

function resetContext(ctx){
  var dpr = getDPR();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function clearPreview(rec){
  if (!rec.previewReady) return;
  clearCanvas(rec.preview, rec.pctx);
  resetContext(rec.pctx);
}

function posIn(e, r){
  return {
    x: Math.round(((e.clientX - r.left) * (W / r.width)) * 10) / 10,
    y: Math.round(((e.clientY - r.top ) * (H / r.height)) * 10) / 10
  };
}

function drawSeg(rec, pts, color, width, ctx){
  ctx = ctx || rec.ctx;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (color === 'erase'){
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineWidth = width;
    ctx.strokeStyle = 'rgba(0,0,0,1)';
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
  }
  var n = pts.length;
  ctx.beginPath();
  if (n === 1){
    ctx.arc(pts[0].x, pts[0].y, width / 2, 0, Math.PI * 2);
    ctx.fillStyle = (color === 'erase') ? 'rgba(0,0,0,1)' : color;
    ctx.fill();
  } else if (n > 1){
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < n; i++){
      var p0 = pts[i-1], p1 = pts[i];
      ctx.quadraticCurveTo(p0.x, p0.y, (p0.x + p1.x) / 2, (p0.y + p1.y) / 2);
    }
    ctx.lineTo(pts[n-1].x, pts[n-1].y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawShape(rec, s, ctx){
  ctx = ctx || rec.ctx;
  var p0 = s.pts[0], p1 = s.pts[1] || s.pts[0];
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = s.color;
  ctx.lineWidth = s.width;
  ctx.beginPath();
  if (s.kind === 'line'){
    ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
  } else if (s.kind === 'arrow'){
    ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
    var ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    var hd = Math.max(14, s.width * 3.2);
    ctx.moveTo(p1.x, p1.y); ctx.lineTo(p1.x - hd * Math.cos(ang - 0.42), p1.y - hd * Math.sin(ang - 0.42));
    ctx.moveTo(p1.x, p1.y); ctx.lineTo(p1.x - hd * Math.cos(ang + 0.42), p1.y - hd * Math.sin(ang + 0.42));
  } else if (s.kind === 'rect'){
    ctx.rect(Math.min(p0.x, p1.x), Math.min(p0.y, p1.y), Math.abs(p1.x - p0.x), Math.abs(p1.y - p0.y));
  } else if (s.kind === 'ellipse'){
    ctx.ellipse((p0.x + p1.x) / 2, (p0.y + p1.y) / 2,
                Math.abs(p1.x - p0.x) / 2, Math.abs(p1.y - p0.y) / 2, 0, 0, Math.PI * 2);
  }
  ctx.stroke();
  ctx.restore();
}

function drawStroke(rec, s){
  if (s.kind && s.kind !== 'pen' && s.kind !== 'erase') drawShape(rec, s);
  else drawSeg(rec, s.pts, s.color, s.width);
}

function redraw(rec){
  ensureInk(rec);
  clearCanvas(rec.canvas, rec.ctx);
  resetContext(rec.ctx);
  for (var i = 0; i < rec.strokes.length; i++){
    drawStroke(rec, rec.strokes[i]);
  }
  clearPreview(rec);
  rec.dirty = false;
}

function ensurePageVisible(slide){
  var rec = ink.get(slide);
  if (rec && (rec.dirty || (rec.ready && rec.dpr !== getDPR()))) redraw(rec);
}

/* ---- 触屏 / 手写笔跟手优化 ---- */
function isShapeTool(){ return !!SHAPE_TOOLS[S.tool]; }
var rafFn = window.requestAnimationFrame || function(f){ return setTimeout(f, 16); };
var cafFn = window.cancelAnimationFrame || function(id){ clearTimeout(id); };

function strokeStart(e){
  var rec = ink.get(slides[cur]);
  if (!rec) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (S.drawing) return;
  ensureInk(rec);
  S.drawing = true;
  S.pid = e.pointerId;
  S.rec = rec;
  S.rect = rec.canvas.getBoundingClientRect();
  S.pts = [posIn(e, S.rect)];
  S.drawnN = 1;
  rec.redo.length = 0;
  try{ rec.canvas.setPointerCapture(e.pointerId); }catch(err){}
  if (!isShapeTool()){
    drawSeg(rec, [S.pts[0]], S.tool === 'erase' ? 'erase' : S.color,
            S.tool === 'erase' ? 26 : S.width);
  } else {
    ensurePreview(rec);
    clearPreview(rec);
  }
  e.preventDefault();
}

function addSample(e){
  var p = posIn(e, S.rect);
  if (isShapeTool()){
    S.pts[1] = p;
    return true;
  }
  var last = S.pts[S.pts.length-1];
  if (Math.abs(p.x-last.x) < 0.6 && Math.abs(p.y-last.y) < 0.6) return false;
  S.pts.push(p);
  return true;
}

function strokeMove(e){
  if (!S.drawing || e.pointerId !== S.pid) return;
  var evs = (e.getCoalescedEvents ? e.getCoalescedEvents() : null);
  if (!evs || !evs.length) evs = [e];
  var changed = false;
  for (var i = 0; i < evs.length; i++){ if (addSample(evs[i])) changed = true; }
  if (changed && !S.raf){
    S.raf = rafFn(function(){
      S.raf = 0;
      if (!S.drawing || !S.rec) return;
      var rec = S.rec;
      if (isShapeTool()){
        clearPreview(rec);
        resetContext(rec.pctx);
        drawShape(rec, { kind:S.tool, pts:[S.pts[0], S.pts[1] || S.pts[0]], color:S.color, width:S.width }, rec.pctx);
      } else if (S.pts.length > S.drawnN){
        drawSeg(rec, S.pts.slice(Math.max(0, S.drawnN - 1)),
                S.tool === 'erase' ? 'erase' : S.color,
                S.tool === 'erase' ? 26 : S.width);
        S.drawnN = S.pts.length;
      }
    });
  }
  e.preventDefault();
}

function strokeEnd(e){
  if (!S.drawing || !S.rec) return;
  if (e && e.pointerId !== undefined && e.pointerId !== S.pid) return;
  var rec = S.rec;
  var pts = S.pts;
  var tool = S.tool;
  S.drawing = false;
  if (S.raf){ cafFn(S.raf); S.raf = 0; }
  if (SHAPE_TOOLS[tool]){
    clearPreview(rec);
    releasePreview(rec);
    var p0 = pts[0], p1 = pts[1] || pts[0];
    if (Math.abs(p1.x - p0.x) > 3 || Math.abs(p1.y - p0.y) > 3){
      var shape = { kind:tool, pts:[p0, p1], color:S.color, width:S.width };
      rec.strokes.push(shape);
      drawShape(rec, shape);
    }
  } else if (pts.length){
    if (pts.length > S.drawnN){
      drawSeg(rec, pts.slice(Math.max(0, S.drawnN - 1)),
              tool === 'erase' ? 'erase' : S.color,
              tool === 'erase' ? 26 : S.width);
    }
    rec.strokes.push({
      kind:'pen', pts:pts,
      color:tool === 'erase' ? 'erase' : S.color,
      width:tool === 'erase' ? 26 : S.width
    });
  }
  rec.dirty = false;
  scheduleSave();
  S.rec = null; S.pts = []; S.pid = null; S.rect = null;
  if (e && e.preventDefault) e.preventDefault();
}

/* ================= 3. 工具栏状态 ================= */
function syncToolbar(){
  Object.keys(TOOL_BTNS).forEach(function(k){
    var b = document.getElementById(TOOL_BTNS[k]);
    if (b) b.classList.toggle('on', k === S.tool);
  });
  [].slice.call(document.querySelectorAll('#bar .dot')).forEach(function(d){
    d.classList.toggle('on', d.dataset.c.toLowerCase() === S.color.toLowerCase());
  });
  [].slice.call(document.querySelectorAll('#bar .wd')).forEach(function(d){
    d.classList.toggle('on', Number(d.dataset.w) === Number(S.width));
  });
  slides.forEach(function(s){
    var r = ink.get(s);
    if (r) r.canvas.style.cursor = (S.tool === 'erase') ? 'cell' : 'crosshair';
  });
}

function setTool(t){
  if (!Object.prototype.hasOwnProperty.call(TOOL_BTNS, t)) return;
  S.tool = t;
  syncToolbar();
  scheduleSave();
}

function setColor(color){
  if (!/^#[0-9a-f]{6}$/i.test(color)) return;
  S.color = color;
  setTool('pen');
}

function setWidth(width){
  var n = Number(width);
  if (!isFinite(n) || n <= 0 || n > 100) return;
  S.width = n;
  setTool('pen');
}

/* ================= 4. 翻页与页面管理 ================= */
function go(i){
  if (i < 0 || i >= slides.length) return;
  slides[cur].classList.remove('on');
  cur = i;
  slides[cur].classList.add('on');
  ensurePageVisible(slides[cur]);
  updateBar();
  scheduleSave();
}

function updateBar(){
  pgEl.textContent = (cur + 1) + ' / ' + slides.length;
  prevBtn.disabled = cur === 0;
  nextBtn.disabled = cur === slides.length - 1;
}

function reindex(){
  slides = [].slice.call(deck.querySelectorAll('.slide'));
}

function cleanInnerHTML(slide){
  var inner = slide.querySelector('.slide-inner') || slide;
  var clone = inner.cloneNode(true);
  [].slice.call(clone.querySelectorAll('canvas.ink, canvas.ink-preview')).forEach(function(c){ c.remove(); });
  return clone.innerHTML;
}

function addPage(mode){
  var curSlide = slides[cur], node;
  if (mode === 'dup'){
    node = curSlide.cloneNode(true);
    [].slice.call(node.querySelectorAll('canvas.ink, canvas.ink-preview')).forEach(function(c){ c.remove(); });
    node.classList.remove('on');
    node.dataset.pageId = newPageId();
    deck.insertBefore(node, curSlide.nextSibling);
    reindex();
    makeInk(node);
    go(slides.indexOf(node));
    showToast('已复制本页（空白）');
  } else {
    node = document.createElement('section');
    node.className = 'slide blank';
    node.dataset.pageId = newPageId();
    node.dataset.pageKind = 'custom';
    node.innerHTML = '<div class="slide-inner"><div class="top"></div></div>';
    deck.insertBefore(node, curSlide.nextSibling);
    reindex();
    makeInk(node);
    render(node);
    go(slides.indexOf(node));
    showToast('已插入空白页');
  }
  scheduleSave();
}

function delPage(){
  if (slides.length <= 1){ showToast('只剩一页，不能删'); return; }
  var s = slides[cur];
  askConfirm('删除第 ' + (cur+1) + ' 页？', function(){
    var rec = ink.get(s);
    if (rec) ink.delete(s);
    s.remove();
    reindex();
    cur = Math.min(cur, slides.length - 1);
    slides[cur].classList.add('on');
    ensurePageVisible(slides[cur]);
    updateBar();
    scheduleSave();
    showToast('已删除');
  });
}

/* ================= 5. 撤销 / 清空 ================= */
function undo(){
  var rec = ink.get(slides[cur]);
  if (!rec || !rec.strokes.length){ showToast('本页没有可撤销的笔迹'); return; }
  rec.redo.push(rec.strokes.pop());
  redraw(rec);
  scheduleSave();
}

function redo(){
  var rec = ink.get(slides[cur]);
  if (!rec || !rec.redo.length){ showToast('本页没有可重做的笔迹'); return; }
  rec.strokes.push(rec.redo.pop());
  redraw(rec);
  scheduleSave();
}

function clearPage(){
  var rec = ink.get(slides[cur]);
  if (!rec || !rec.strokes.length){ showToast('本页没有手写'); return; }
  askConfirm('清空本页手写？', function(){
    rec.strokes.length = 0; rec.redo.length = 0;
    rec.canvas.width = 1; rec.canvas.height = 1;
    rec.preview.width = 1; rec.preview.height = 1;
    rec.ready = false; rec.dpr = 0; rec.previewReady = false; rec.dirty = false;
    scheduleSave();
    showToast('已清空本页手写');
  });
}

/* ================= 6. 快照校验与持久化 ================= */
function validColor(color){ return color === 'erase' || /^#[0-9a-f]{6}$/i.test(color); }

function sanitizeStroke(stroke){
  if (!stroke || typeof stroke !== 'object') return null;
  var kind = stroke.kind || 'pen';
  if (['pen','erase','line','arrow','rect','ellipse'].indexOf(kind) < 0) return null;
  var isErase = kind === 'erase';
  if (isErase) kind = 'pen';
  if (!Array.isArray(stroke.pts) || !stroke.pts.length) return null;
  if (SHAPE_TOOLS[kind] && stroke.pts.length < 2) return null;
  var width = Number(stroke.width);
  if (!isFinite(width) || width <= 0 || width > 100) return null;
  var color = isErase ? 'erase' : stroke.color;
  if (!validColor(color)) return null;
  var pts = [];
  for (var i = 0; i < stroke.pts.length; i++){
    var p = stroke.pts[i];
    if (!p || typeof p.x !== 'number' || typeof p.y !== 'number' ||
        !isFinite(p.x) || !isFinite(p.y) || Math.abs(p.x) > 10000 || Math.abs(p.y) > 10000){
      return null;
    }
    pts.push({ x:Math.round(p.x * 10) / 10, y:Math.round(p.y * 10) / 10 });
  }
  return { kind:kind, pts:pts, color:color, width:width };
}

function sanitizePages(pages){
  if (!Array.isArray(pages) || !pages.length || pages.length > 500) return null;
  var seen = Object.create(null);
  var clean = [];
  for (var i = 0; i < pages.length; i++){
    var p = pages[i];
    if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !/^p_[0-9a-f]{8,32}$/.test(p.id) || seen[p.id]){
      return null;
    }
    seen[p.id] = true;
    if (!Array.isArray(p.strokes) || p.strokes.length > 100000) return null;
    var strokes = [];
    for (var j = 0; j < p.strokes.length; j++){
      var stroke = sanitizeStroke(p.strokes[j]);
      if (!stroke) return null;
      strokes.push(stroke);
    }
    var kind = p.kind === 'custom' ? 'custom' : 'content';
    var item = { id:p.id, kind:kind, blank:!!p.blank, strokes:strokes };
    if (kind === 'content'){
      var index = Number(p.contentIndex);
      if (!Number.isInteger(index) || index < 0 || index >= SLIDES.length) return null;
      item.contentIndex = index;
    } else {
      item.html = sanitizeCustomHTML(p.html);
      if (item.html === null) return null;
    }
    clean.push(item);
  }
  return clean;
}

function sanitizeTool(tool){
  tool = tool || {};
  var t = typeof tool.tool === 'string' && Object.prototype.hasOwnProperty.call(TOOL_BTNS, tool.tool) ? tool.tool : 'pen';
  var c = validColor(tool.color) && tool.color !== 'erase' ? tool.color : '#C0392B';
  var w = Number(tool.width);
  if (!isFinite(w) || w <= 0 || w > 100) w = 4;
  return { tool:t, color:c, width:w };
}

function sanitizeCustomHTML(value){
  if (typeof value !== 'string' || value.length > 1000000) return null;
  var doc;
  try{ doc = new DOMParser().parseFromString(value, 'text/html'); }
  catch(e){ return null; }
  var forbiddenTags = {
    SCRIPT:true, IFRAME:true, OBJECT:true, EMBED:true, LINK:true, META:true,
    BASE:true, FORM:true, INPUT:true, BUTTON:true, TEXTAREA:true, SELECT:true,
    STYLE:true
  };
  var forbiddenAttrs = {
    SRC:true, SRCSET:true, SRCDOC:true, HREF:true, POSTER:true, BACKGROUND:true, STYLE:true, FORMACTION:true,
    ACTION:true, 'XLINK:HREF':true
  };
  var elements = doc.body.querySelectorAll('*');
  for (var i = 0; i < elements.length; i++){
    var el = elements[i];
    if (forbiddenTags[el.tagName.toUpperCase()]) return null;
    if (el.classList.contains('slide') || el.hasAttribute('id')) return null;
    var attrs = el.attributes;
    for (var j = 0; j < attrs.length; j++){
      var name = attrs[j].name.toUpperCase();
      var attrValue = attrs[j].value;
      if (/^ON/.test(name) || forbiddenAttrs[name]) return null;
      if (/javascript\s*:/i.test(attrValue)) return null;
      if (/url\s*\(|image-set\s*\(/i.test(attrValue)) return null;
      if (name === 'STYLE' && /url\s*\(|image-set\s*\(|expression\s*\(/i.test(attrValue)) return null;
    }
  }
  return doc.body.innerHTML;
}

function validateSnapshot(data, allowLegacy){
  if (!data || typeof data !== 'object') return null;
  if (data.v === SCHEMA_VERSION){
    if (data.deckId !== DECK_ID) return null;
    var pages = sanitizePages(data.pages);
    if (!pages) return null;
    var revision = Number(data.revision);
    if (!Number.isInteger(revision) || revision < 0) revision = 0;
    return {
      v:SCHEMA_VERSION, deckId:DECK_ID, title:String(data.title || document.title),
      revision:revision, savedAt:String(data.savedAt || ''),
      currentPageId:typeof data.currentPageId === 'string' ? data.currentPageId : '',
      tool:sanitizeTool(data.tool), pages:pages
    };
  }
  if (allowLegacy && data.v === 1 && data.title === document.title &&
      Array.isArray(data.pages) && data.pages.length === slides.length){
    var legacyPages = slides.map(function(s, i){
      var strokes = data.pages[i];
      if (!Array.isArray(strokes)) strokes = [];
      return {
        id:s.dataset.pageId,
        kind:s.dataset.pageKind || 'content',
        contentIndex:Number(s.dataset.contentIndex || i),
        blank:s.classList.contains('blank'),
        html:s.dataset.pageKind === 'custom' ? cleanInnerHTML(s) : '',
        strokes:strokes
      };
    });
    var cleanLegacy = sanitizePages(legacyPages);
    if (!cleanLegacy) return null;
    return {
      v:SCHEMA_VERSION, deckId:DECK_ID, title:document.title,
      revision:0, savedAt:String(data.savedAt || ''), currentPageId:'',
      tool:sanitizeTool(null), pages:cleanLegacy
    };
  }
  return null;
}

function parseSnapshot(text, allowLegacy){
  if (!text) return null;
  try{ return validateSnapshot(JSON.parse(text), allowLegacy); }
  catch(e){ return null; }
}

function readEmbeddedSnapshot(){
  var emb = document.getElementById('deckInkData');
  if (!emb) return null;
  return parseSnapshot(emb.textContent, false);
}

function readLocalSnapshot(){
  var raw = null;
  try{ raw = localStorage.getItem(KEY); }catch(e){}
  return parseSnapshot(raw, false);
}

function snapshotTime(data){
  var t = Date.parse(data.savedAt);
  return isFinite(t) ? t : 0;
}

function chooseSnapshot(embedded, local){
  if (!embedded) return local;
  if (!local) return embedded;
  if (local.revision !== embedded.revision) return local.revision > embedded.revision ? local : embedded;
  return snapshotTime(local) >= snapshotTime(embedded) ? local : embedded;
}

function makeSnapshot(){
  var pages = slides.map(function(s){
    var rec = ink.get(s);
    var kind = s.dataset.pageKind === 'custom' ? 'custom' : 'content';
    var page = {
      id:s.dataset.pageId,
      kind:kind,
      blank:s.classList.contains('blank'),
      strokes:rec ? rec.strokes : []
    };
    if (kind === 'content') page.contentIndex = Number(s.dataset.contentIndex || 0);
    else page.html = cleanInnerHTML(s);
    return page;
  });
  return {
    v:SCHEMA_VERSION, deckId:DECK_ID, title:document.title,
    revision:state.revision + 1, savedAt:new Date().toISOString(),
    currentPageId:slides[cur] ? slides[cur].dataset.pageId : '',
    tool:{ tool:S.tool, color:S.color, width:S.width },
    pages:pages
  };
}

function showSaveWarning(){
  state.saveFailed = true;
  if (saveWarn) saveWarn.hidden = false;
}

function hideSaveWarning(){
  state.saveFailed = false;
  if (saveWarn) saveWarn.hidden = true;
}

function storageAvailable(){
  try{
    var probe = '__deck_storage_probe__';
    localStorage.setItem(probe, '1');
    if (localStorage.getItem(probe) !== '1') return false;
    localStorage.removeItem(probe);
    return true;
  }catch(e){ return false; }
}

function storeSnapshot(data){
  state.revision = data.revision;
  try{
    localStorage.setItem(KEY, JSON.stringify(data));
    hideSaveWarning();
    return true;
  }catch(e){
    showSaveWarning();
    return false;
  }
}

function commitSnapshot(){
  var data = makeSnapshot();
  state.dirty = false;
  storeSnapshot(data);
  return data;
}

var saveTimer = 0;
function scheduleSave(){
  state.dirty = true;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(function(){
    saveTimer = 0;
    saveInk(true);
  }, 180);
}

function saveInk(force){
  if (!force && !state.dirty) return;
  if (saveTimer){ clearTimeout(saveTimer); saveTimer = 0; }
  commitSnapshot();
}

function flushSave(){
  if (state.dirty) saveInk(true);
}

function applySnapshot(data){
  deck.textContent = '';
  ink.clear();
  slides = [];
  data.pages.forEach(function(p){
    var s = document.createElement('section');
    s.className = 'slide' + (p.blank ? ' blank' : '');
    s.dataset.pageId = p.id;
    s.dataset.pageKind = p.kind;
    var inner = document.createElement('div');
    inner.className = 'slide-inner';
    if (p.kind === 'content'){
      s.dataset.contentIndex = String(p.contentIndex);
      inner.innerHTML = SLIDES[p.contentIndex];
    } else {
      inner.innerHTML = p.html;
    }
    s.appendChild(inner);
    deck.appendChild(s);
    slides.push(s);
    var rec = makeInk(s);
    rec.strokes = p.strokes;
    rec.redo = [];
    rec.dirty = p.strokes.length > 0;
  });
  state.revision = data.revision;
  state.dirty = false;
  S.tool = data.tool.tool;
  S.color = data.tool.color;
  S.width = data.tool.width;
  var next = 0;
  for (var i = 0; i < slides.length; i++){
    if (slides[i].dataset.pageId === data.currentPageId){ next = i; break; }
  }
  cur = next;
  slides[cur].classList.add('on');
  render(deck);
  syncToolbar();
  updateBar();
  ensurePageVisible(slides[cur]);
}

function restoreInk(){
  var embedded = readEmbeddedSnapshot();
  var local = readLocalSnapshot();
  var data = chooseSnapshot(embedded, local);
  if (!data) return null;
  applySnapshot(data);
  return data.pages.filter(function(p){ return p.strokes.length; }).length;
}

/* ================= 7. 导入 / 导出 ================= */
function downloadBlob(blob, filename){
  var a = document.createElement('a');
  var url = URL.createObjectURL(blob);
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(function(){
    a.remove();
    URL.revokeObjectURL(url);
  }, 4000);
}

function exportInk(){
  var data = commitSnapshot();
  var blob = new Blob([JSON.stringify(data, null, 2)], {type:'application/json;charset=utf-8'});
  downloadBlob(blob, (document.title || '课件') + '-笔迹.json');
  showToast('笔迹已存成文件');
}

function importInk(file){
  var fr = new FileReader();
  fr.onload = function(){
    var data = parseSnapshot(fr.result, true);
    if (!data){ showToast('笔迹文件格式不正确，未修改当前课件'); return; }
    askConfirm('载入将替换当前课件页和笔迹，是否继续？', function(){
      applySnapshot(data);
      commitSnapshot();
      showToast('已载入 ' + data.pages.filter(function(p){ return p.strokes.length; }).length + ' 页笔迹');
    });
  };
  fr.onerror = function(){ showToast('文件读取失败'); };
  fr.readAsText(file);
}

/* ================= 8. 保存整份 HTML ================= */
function serializeHTML(){
  var data = commitSnapshot();
  var clone = document.documentElement.cloneNode(true);
  [].slice.call(clone.querySelectorAll('canvas.ink, canvas.ink-preview')).forEach(function(c){ c.remove(); });
  [].slice.call(clone.querySelectorAll('.slide')).forEach(function(s){ s.classList.remove('on'); });
  var old = clone.querySelector('#deckInkData'); if (old) old.remove();
  var tt = clone.querySelector('#toast'); if (tt) tt.textContent = '';
  var warn = clone.querySelector('#saveWarn'); if (warn) warn.hidden = true;
  var mask = clone.querySelector('#confirmMask'); if (mask) mask.hidden = true;
  var barClone = clone.querySelector('#bar'); if (barClone) barClone.classList.remove('show');
  var sc = document.createElement('script');
  sc.id = 'deckInkData';
  sc.type = 'application/json';
  sc.textContent = JSON.stringify(data).replace(/</g, '\\u003c');
  var ps = clone.querySelector('#player-code');
  if (ps && ps.parentNode) ps.parentNode.insertBefore(sc, ps);
  else clone.querySelector('body').appendChild(sc);
  return '<!doctype html>\n' + clone.outerHTML;
}

function saveHTML(){
  try{
    var blob = new Blob([serializeHTML()], {type:'text/html;charset=utf-8'});
    downloadBlob(blob, (document.title || '课件') + '.html');
    showToast('已保存带笔迹的 HTML');
  }catch(err){ showToast('保存失败：' + (err && err.message || err)); }
}

/* ================= 9. Toast 与确认框 ================= */
var tTimer;
function showToast(msg){
  toast.textContent = msg;
  toast.classList.add('on');
  clearTimeout(tTimer);
  tTimer = setTimeout(function(){ toast.classList.remove('on'); }, 2600);
}

function askConfirm(message, action){
  confirmText.textContent = message;
  confirmAction = action;
  confirmReturnFocus = document.activeElement;
  confirmMask.hidden = false;
  confirmCancel.focus();
}

function closeConfirm(){
  confirmMask.hidden = true;
  confirmAction = null;
  if (confirmReturnFocus && confirmReturnFocus.focus) confirmReturnFocus.focus();
  confirmReturnFocus = null;
}

/* ================= 10. 事件 ================= */
slides.forEach(function(s){ makeInk(s); });

confirmOk.onclick = function(){
  var action = confirmAction;
  closeConfirm();
  if (action) action();
};
confirmCancel.onclick = closeConfirm;
confirmMask.onclick = function(e){
  if (e.target === confirmMask) closeConfirm();
};
if (saveWarnBtn) saveWarnBtn.onclick = saveHTML;

deck.addEventListener('pointerdown', function(e){
  if (e.target.classList && e.target.classList.contains('ink')) strokeStart(e);
}, {passive:false});
deck.addEventListener('pointermove', strokeMove, {passive:false});
deck.addEventListener('pointerup',   strokeEnd, {passive:false});
deck.addEventListener('pointercancel', strokeEnd, {passive:false});
deck.addEventListener('touchstart', function(e){ e.preventDefault(); }, {passive:false});
deck.addEventListener('touchmove',  function(e){ e.preventDefault(); }, {passive:false});

document.getElementById('bPen').onclick   = function(){ setTool('pen'); };
document.getElementById('bErase').onclick = function(){ setTool('erase'); };
document.getElementById('bLine').onclick    = function(){ setTool('line'); };
document.getElementById('bArrow').onclick   = function(){ setTool('arrow'); };
document.getElementById('bRect').onclick    = function(){ setTool('rect'); };
document.getElementById('bEllipse').onclick = function(){ setTool('ellipse'); };
document.getElementById('bUndo').onclick  = undo;
document.getElementById('bClear').onclick = clearPage;
document.getElementById('bDup').onclick   = function(){ addPage('dup'); };
document.getElementById('bBlank').onclick = function(){ addPage('blank'); };
document.getElementById('bDel').onclick   = delPage;
document.getElementById('bSaveHTML').onclick = saveHTML;
document.getElementById('bExportInk').onclick = exportInk;
document.getElementById('bLoadInk').onclick = function(){ document.getElementById('fileInk').click(); };
document.getElementById('fileInk').onchange = function(e){
  if (e.target.files && e.target.files[0]) importInk(e.target.files[0]);
  e.target.value = '';
};
document.getElementById('bFull').onclick = toggleFull;
prevBtn.onclick = function(){ go(cur - 1); };
nextBtn.onclick = function(){ go(cur + 1); };

[].slice.call(document.querySelectorAll('#bar .dot')).forEach(function(d){
  d.onclick = function(){ setColor(d.dataset.c); };
});
[].slice.call(document.querySelectorAll('#bar .wd')).forEach(function(d){
  d.onclick = function(){ setWidth(d.dataset.w); };
});

function fullscreenError(){
  showToast('当前浏览器无法进入全屏');
}

function toggleFull(){
  if (!document.fullscreenElement && !document.webkitFullscreenElement){
    var el = document.documentElement;
    var req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req){ showToast('当前浏览器不支持全屏'); return; }
    try{
      var result = req.call(el);
      if (result && result.catch) result.catch(fullscreenError);
    }catch(e){ fullscreenError(); }
  } else {
    var exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (!exit){ showToast('当前浏览器不支持退出全屏'); return; }
    try{
      var out = exit.call(document);
      if (out && out.catch) out.catch(fullscreenError);
    }catch(e){ fullscreenError(); }
  }
}

function isEditableTarget(el){
  return !!(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' || el.isContentEditable));
}

document.addEventListener('keydown', function(e){
  var k = e.key;
  if (e.isComposing) return;
  if (e.repeat && (k === 'n' || k === 'N' || k === 'd' || k === 'D' || k === 'f' || k === 'F')) return;
  if (!confirmMask.hidden){
    if (k === 'Escape'){ e.preventDefault(); closeConfirm(); }
    else if (k === 'Tab'){
      var first = confirmCancel, last = confirmOk;
      if (e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
    }
    return;
  }
  if (isEditableTarget(e.target)) return;
  if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'Z')){
    e.preventDefault();
    if (e.shiftKey) redo(); else undo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && (k === 'y' || k === 'Y')){ e.preventDefault(); redo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if ((k === ' ' || k === 'Enter') && e.target && e.target.tagName === 'BUTTON') return;
  switch (k){
    case 'ArrowRight': case 'ArrowDown': case 'PageDown': case ' ': case 'Enter':
      e.preventDefault(); go(cur + 1); break;
    case 'ArrowLeft': case 'ArrowUp': case 'PageUp': case 'Backspace':
      e.preventDefault(); go(cur - 1); break;
    case 'Home': e.preventDefault(); go(0); break;
    case 'End':  e.preventDefault(); go(slides.length - 1); break;
    case 'p': case 'P': setTool('pen'); break;
    case 'e': case 'E': setTool('erase'); break;
    case 'l': case 'L': setTool('line'); break;
    case 'a': case 'A': setTool('arrow'); break;
    case 'r': case 'R': setTool('rect'); break;
    case 'o': case 'O': setTool('ellipse'); break;
    case 'n': case 'N': addPage('blank'); break;
    case 'd': case 'D': addPage('dup'); break;
    case 'f': case 'F': toggleFull(); break;
  }
});

document.addEventListener('mousemove', function(e){
  if (e.clientY > window.innerHeight - 96) bar.classList.add('show');
  else bar.classList.remove('show');
});

function handleResize(){
  fit();
  if (slides[cur]) ensurePageVisible(slides[cur]);
}
document.addEventListener('fullscreenchange', handleResize);
window.addEventListener('resize', function(){
  if (window.__deckResizeTimer) clearTimeout(window.__deckResizeTimer);
  window.__deckResizeTimer = setTimeout(handleResize, 80);
});
window.addEventListener('pagehide', flushSave);
document.addEventListener('visibilitychange', function(){
  if (document.visibilityState === 'hidden') flushSave();
});

/* ================= 11. 启动 ================= */
fit();
updateBar();
var restored = restoreInk();
if (restored === null){
  render(deck);
  syncToolbar();
  restored = 0;
}
if (!storageAvailable()) showSaveWarning();
if (!deck.querySelector('.slide.on')) slides[cur].classList.add('on');
window.__deck = {
  go:go, addPage:addPage, delPage:delPage, ink:ink, S:S,
  saveHTML:saveHTML, serializeHTML:serializeHTML, setTool:setTool,
  setColor:setColor, setWidth:setWidth, exportInk:exportInk,
  saveInk:saveInk, redo:redo,
  slides:function(){ return slides; }, cur:function(){ return cur; },
  scale:function(){ return scale; }, deckId:function(){ return DECK_ID; },
  revision:function(){ return state.revision; }
};
if (restored) showToast('已恢复上次的 ' + restored + ' 页笔迹');
})();
