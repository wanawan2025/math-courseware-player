import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

async function openFresh(page: Page) {
  await page.goto('/courseware.html');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__deck));
}

async function draw(page: Page, x1: number, y1: number, x2: number, y2: number) {
  const canvas = page.locator('.slide.on canvas.ink');
  const box = await canvas.boundingBox();
  if (!box) throw new Error('active ink canvas not visible');
  const sx = box.width / 1600;
  const sy = box.height / 900;
  await page.mouse.move(box.x + x1 * sx, box.y + y1 * sy);
  await page.mouse.down();
  await page.mouse.move(box.x + x2 * sx, box.y + y2 * sy, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(260);
}

async function currentStrokes(page: Page) {
  return page.evaluate(() => {
    const deck = (window as any).__deck;
    return deck.ink.get(deck.slides()[deck.cur()]).strokes.length;
  });
}

async function saveSerialized(page: Page, filename: string) {
  const html = await page.evaluate(() => (window as any).__deck.serializeHTML());
  const output = path.join('test-results', filename);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, html, 'utf8');
  return `/test-results/${filename}`;
}

test('loads offline with KaTeX and no page errors', async ({ page }) => {
  const errors: string[] = [];
  const external: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:4173/') && !request.url().startsWith('data:')) {
      external.push(request.url());
    }
  });
  await openFresh(page);
  await expect(page.locator('.slide')).toHaveCount(3);
  await expect(page.locator('.slide.on')).toHaveCount(1);
  expect(await page.locator('.katex').count()).toBeGreaterThan(0);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});

test('works from a double-click style file URL', async ({ page }) => {
  const fileUrl = pathToFileURL(path.resolve('courseware.html')).href;
  await page.goto(fileUrl);
  await page.waitForFunction(() => Boolean((window as any).__deck));
  await draw(page, 120, 120, 180, 180);
  const html = await page.evaluate(() => (window as any).__deck.serializeHTML());
  fs.mkdirSync('test-results', { recursive: true });
  const savedPath = path.resolve('test-results/file-saved.html');
  fs.writeFileSync(savedPath, html, 'utf8');
  await page.goto(pathToFileURL(savedPath).href);
  await page.waitForFunction(() => Boolean((window as any).__deck));
  await draw(page, 260, 260, 320, 320);
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__deck));
  expect(await currentStrokes(page)).toBe(2);
});

test('supports buttons and all documented arrow keys', async ({ page }) => {
  await openFresh(page);
  await page.locator('#bNext').click();
  await expect(page.locator('#pg')).toHaveText('2 / 3');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#pg')).toHaveText('3 / 3');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#pg')).toHaveText('2 / 3');
  await page.keyboard.press('Home');
  await expect(page.locator('#pg')).toHaveText('1 / 3');
  await page.keyboard.press('End');
  await expect(page.locator('#pg')).toHaveText('3 / 3');
});

test('supports undo and redo keyboard shortcuts', async ({ page }) => {
  await openFresh(page);
  await draw(page, 120, 120, 180, 180);
  expect(await currentStrokes(page)).toBe(1);
  await page.keyboard.press('Control+z');
  expect(await currentStrokes(page)).toBe(0);
  await page.keyboard.press('Control+Shift+z');
  expect(await currentStrokes(page)).toBe(1);
});

test('draws at the correct coordinates on DPR 2 displays', async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await openFresh(page);
  await draw(page, 400, 300, 500, 400);
  const pixels = await page.evaluate(() => {
    const canvas = document.querySelector('.slide.on canvas.ink') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    return {
      dpr: window.devicePixelRatio,
      width: canvas.width,
      height: canvas.height,
      expected: ctx.getImageData(800, 600, 1, 1).data[3],
      doubled: ctx.getImageData(1600, 1200, 1, 1).data[3],
    };
  });
  expect(pixels).toEqual({ dpr: 2, width: 3200, height: 1800, expected: 255, doubled: 0 });
  await context.close();
});

test('rebuilds the canvas when display DPR changes', async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await openFresh(page);
  await draw(page, 400, 300, 500, 400);
  expect(await page.locator('.slide.on canvas.ink').evaluate((canvas: HTMLCanvasElement) => canvas.width)).toBe(1600);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 720,
    deviceScaleFactor: 2,
    mobile: false,
  });
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await page.waitForTimeout(200);
  const pixels = await page.evaluate(() => {
    const canvas = document.querySelector('.slide.on canvas.ink') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    return {
      dpr: window.devicePixelRatio,
      width: canvas.width,
      expected: ctx.getImageData(800, 600, 1, 1).data[3],
      doubled: ctx.getImageData(1600, 1200, 1, 1).data[3],
    };
  });
  expect(pixels).toEqual({ dpr: 2, width: 3200, expected: 255, doubled: 0 });
  await context.close();
});

test('keeps newer autosave after reopening a saved HTML file', async ({ page }) => {
  await openFresh(page);
  await draw(page, 120, 120, 180, 180);
  const savedUrl = await saveSerialized(page, 'saved-autosave.html');
  await page.goto(savedUrl);
  await page.waitForFunction(() => Boolean((window as any).__deck));
  await draw(page, 260, 260, 320, 320);
  expect(await currentStrokes(page)).toBe(2);
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__deck));
  expect(await currentStrokes(page)).toBe(2);
});

test('restores embedded HTML snapshot without localStorage', async ({ page }) => {
  await openFresh(page);
  await draw(page, 120, 120, 180, 180);
  const savedUrl = await saveSerialized(page, 'portable.html');
  await page.evaluate(() => localStorage.clear());
  await page.goto(savedUrl);
  await page.waitForFunction(() => Boolean((window as any).__deck));
  expect(await currentStrokes(page)).toBe(1);
});

test('autosaves inserted pages and their ink', async ({ page }) => {
  await openFresh(page);
  await page.locator('#bBlank').click();
  await draw(page, 220, 220, 280, 280);
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__deck));
  await expect(page.locator('.slide')).toHaveCount(4);
  await expect(page.locator('#pg')).toHaveText('2 / 4');
  expect(await currentStrokes(page)).toBe(1);
});

test('persists duplicated and deleted page structure', async ({ page }) => {
  await openFresh(page);
  await page.locator('#bDup').click();
  await expect(page.locator('.slide')).toHaveCount(4);
  await draw(page, 220, 220, 280, 280);
  await page.locator('#bDel').click();
  await page.locator('#confirmOk').click();
  await expect(page.locator('.slide')).toHaveCount(3);
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__deck));
  await expect(page.locator('.slide')).toHaveCount(3);
  expect(await currentStrokes(page)).toBe(0);
});

test('rejects script injection in imported JSON without changing ink', async ({ page }) => {
  await openFresh(page);
  await draw(page, 120, 120, 180, 180);
  const deckId = await page.evaluate(() => (window as any).__deck.deckId());
  const payload = {
    v: 2,
    deckId,
    title: '数学课件播放器',
    revision: 999,
    pages: [{
      id: 'p_9f0cf83528f7a76a',
      kind: 'content',
      contentIndex: 0,
      strokes: [{
        kind: 'pen',
        pts: [{ x: 10, y: 10 }],
        color: '</script><script>window.__xss=1</script>',
        width: 4,
      }],
    }],
  };
  await page.locator('#fileInk').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(payload)),
  });
  await expect(page.locator('#toast')).toHaveText('笔迹文件格式不正确，未修改当前课件');
  await expect(page.locator('#confirmMask')).toBeHidden();
  expect(await currentStrokes(page)).toBe(1);
  expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
});

test('rejects active HTML in imported custom pages', async ({ page }) => {
  await openFresh(page);
  const identity = await page.evaluate(() => {
    const deck = (window as any).__deck;
    return { deckId: deck.deckId(), pageId: deck.slides()[0].dataset.pageId };
  });
  const payload = {
    v: 2,
    deckId: identity.deckId,
    title: '数学课件播放器',
    revision: 999,
    pages: [{
      id: identity.pageId,
      kind: 'custom',
      html: '<img src="x" onerror="window.__xss=1">',
      strokes: [],
    }],
  };
  await page.locator('#fileInk').setInputFiles({
    name: 'active-html.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(payload)),
  });
  await expect(page.locator('#toast')).toHaveText('笔迹文件格式不正确，未修改当前课件');
  await expect(page.locator('#confirmMask')).toBeHidden();
  expect(await page.evaluate(() => (window as any).__xss)).toBeUndefined();
});

test('rejects SVG styles and legacy background assets in custom pages', async ({ page }) => {
  await openFresh(page);
  const identity = await page.evaluate(() => {
    const deck = (window as any).__deck;
    return { deckId: deck.deckId(), pageId: deck.slides()[0].dataset.pageId };
  });
  for (const html of [
    '<svg><style>@import url(https://example.com/x.css)</style></svg>',
    '<svg><rect fill="url(https://example.com/x.svg)"></rect></svg>',
    '<div style="background-image:u\\72l(https://example.com/x.png)"></div>',
    '<table background="https://example.com/x.png"></table>',
  ]) {
    const payload = {
      v: 2,
      deckId: identity.deckId,
      title: '数学课件播放器',
      revision: 999,
      pages: [{ id: identity.pageId, kind: 'custom', html, strokes: [] }],
    };
    await page.locator('#fileInk').setInputFiles({
      name: 'blocked.html.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(payload)),
    });
    await expect(page.locator('#toast')).toHaveText('笔迹文件格式不正确，未修改当前课件');
  }
});

test('releases the shape preview canvas after each stroke', async ({ page }) => {
  await openFresh(page);
  await draw(page, 120, 120, 180, 180);
  expect(await page.locator('.slide.on canvas.ink-preview').evaluate((canvas: HTMLCanvasElement) => canvas.width)).toBe(1);
  await page.locator('#bLine').click();
  await draw(page, 220, 220, 320, 320);
  expect(await page.locator('.slide.on canvas.ink-preview').evaluate((canvas: HTMLCanvasElement) => canvas.width)).toBe(1);
});

test('validates an entire import before replacing any page', async ({ page }) => {
  await openFresh(page);
  await draw(page, 120, 120, 180, 180);
  const snapshot = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((key) => key.startsWith('deck_ink_v2:'))!)));
  snapshot.pages[0].strokes = [];
  snapshot.pages[1].strokes = [{ kind: 'pen', pts: [], color: '#C0392B', width: 4 }];
  await page.locator('#fileInk').setInputFiles({
    name: 'malformed.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(snapshot)),
  });
  await expect(page.locator('#toast')).toHaveText('笔迹文件格式不正确，未修改当前课件');
  expect(await currentStrokes(page)).toBe(1);
});

test('exports JSON from the new toolbar button', async ({ page }) => {
  await openFresh(page);
  await draw(page, 120, 120, 180, 180);
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#bExportInk').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('数学课件播放器-笔迹.json');
  const file = await download.path();
  expect(file).toBeTruthy();
  const data = JSON.parse(fs.readFileSync(file!, 'utf8'));
  expect(data.v).toBe(2);
  expect(data.pages[0].strokes).toHaveLength(1);
});

test('imports a valid JSON backup after confirmation', async ({ page }) => {
  await openFresh(page);
  await draw(page, 120, 120, 180, 180);
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#bExportInk').click();
  const download = await downloadPromise;
  const file = await download.path();
  await page.locator('#bClear').click();
  await page.locator('#confirmOk').click();
  expect(await currentStrokes(page)).toBe(0);
  await page.locator('#fileInk').setInputFiles(file!);
  await expect(page.locator('#confirmMask')).toBeVisible();
  await page.locator('#confirmOk').click();
  expect(await currentStrokes(page)).toBe(1);
});

test('restores tool, colour and width with the saved deck', async ({ page }) => {
  await openFresh(page);
  await page.locator('#bar .dot[data-c="#1565C0"]').click();
  await page.locator('#bar .wd[data-w="7"]').click();
  await page.locator('#bErase').click();
  const savedUrl = await saveSerialized(page, 'saved-tools.html');
  await page.goto(savedUrl);
  await page.waitForFunction(() => Boolean((window as any).__deck));
  const state = await page.evaluate(() => {
    const deck = (window as any).__deck;
    return { tool: deck.S.tool, color: deck.S.color, width: deck.S.width };
  });
  expect(state).toEqual({ tool: 'erase', color: '#1565C0', width: 7 });
  await expect(page.locator('#bErase')).toHaveClass(/on/);
  await expect(page.locator('#bar .dot[data-c="#1565C0"]')).toHaveClass(/on/);
  await expect(page.locator('#bar .wd[data-w="7"]')).toHaveClass(/on/);
});

test('autosaves current page and tool changes without exporting HTML', async ({ page }) => {
  await openFresh(page);
  await page.locator('#bNext').click();
  await page.locator('#bErase').click();
  await page.locator('#bar .dot[data-c="#1565C0"]').click();
  await page.locator('#bErase').click();
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__deck));
  const state = await page.evaluate(() => {
    const deck = (window as any).__deck;
    return { cur: deck.cur(), tool: deck.S.tool, color: deck.S.color };
  });
  expect(state).toEqual({ cur: 1, tool: 'erase', color: '#1565C0' });
});

test('renders imported erase strokes with destination-out compositing', async ({ page }) => {
  await openFresh(page);
  await draw(page, 400, 300, 500, 400);
  const snapshot = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((item) => item.startsWith('deck_ink_v2:'))!;
    return JSON.parse(localStorage.getItem(key)!);
  });
  snapshot.pages[0].strokes.push({ kind: 'erase', pts: [{ x: 400, y: 300 }], color: '#C0392B', width: 26 });
  await page.locator('#fileInk').setInputFiles({
    name: 'erase.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(snapshot)),
  });
  await page.locator('#confirmOk').click();
  const alpha = await page.locator('.slide.on canvas.ink').evaluate((canvas: HTMLCanvasElement) => {
    return canvas.getContext('2d')!.getImageData(400, 300, 1, 1).data[3];
  });
  expect(alpha).toBe(0);
});

test('shows a persistent warning when localStorage is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = function () {
      throw new DOMException('quota exceeded', 'QuotaExceededError');
    };
  });
  await page.goto('/courseware.html');
  await page.waitForFunction(() => Boolean((window as any).__deck));
  await draw(page, 120, 120, 180, 180);
  await expect(page.locator('#saveWarn')).toBeVisible();
});

test('warns at startup when localStorage cannot be read', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = function () {
      throw new DOMException('blocked', 'SecurityError');
    };
  });
  await page.goto('/courseware.html');
  await page.waitForFunction(() => Boolean((window as any).__deck));
  await expect(page.locator('#saveWarn')).toBeVisible();
});

test('does not trigger deck shortcuts while editing text', async ({ page }) => {
  await openFresh(page);
  await page.evaluate(() => {
    const input = document.createElement('input');
    input.id = 'test-input';
    input.style.position = 'fixed';
    input.style.top = '10px';
    input.style.left = '10px';
    input.style.zIndex = '999';
    document.body.appendChild(input);
  });
  await page.locator('#test-input').focus();
  await page.keyboard.press('n');
  await expect(page.locator('.slide')).toHaveCount(3);
});

test('does not share ink between different deck identities', async ({ page }) => {
  await openFresh(page);
  await draw(page, 120, 120, 180, 180);
  const source = fs.readFileSync('courseware.html', 'utf8');
  const other = source.replace(
    '<script id="player-code">',
    '<script>window.DECK_ID="different-deck";</script><script id="player-code">',
  );
  fs.mkdirSync('test-results', { recursive: true });
  fs.writeFileSync('test-results/other-deck.html', other, 'utf8');
  await page.goto('/test-results/other-deck.html');
  await page.waitForFunction(() => Boolean((window as any).__deck));
  expect(await currentStrokes(page)).toBe(0);
});

test('computes different deck IDs for same-title different content', async ({ page }) => {
  await openFresh(page);
  await draw(page, 120, 120, 180, 180);
  const source = fs.readFileSync('courseware.html', 'utf8');
  const other = source.replace(
    '<script id="player-code">',
    '<script>window.SLIDES=[window.SLIDES[0]];</script><script id="player-code">',
  );
  fs.mkdirSync('test-results', { recursive: true });
  fs.writeFileSync('test-results/other-content.html', other, 'utf8');
  await page.goto('/test-results/other-content.html');
  await page.waitForFunction(() => Boolean((window as any).__deck));
  await expect(page.locator('.slide')).toHaveCount(1);
  expect(await currentStrokes(page)).toBe(0);
});

test('does not auto-migrate title-only legacy localStorage', async ({ page }) => {
  await page.goto('/courseware.html');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('deck_ink:数学课件播放器', JSON.stringify({
      v: 1,
      title: '数学课件播放器',
      pages: [
        [{ pts: [{ x: 100, y: 100 }, { x: 140, y: 140 }], color: '#C0392B', width: 4 }],
        [],
        [],
      ],
    }));
  });
  await page.reload();
  await page.waitForFunction(() => Boolean((window as any).__deck));
  expect(await currentStrokes(page)).toBe(0);
});

test('allows explicit manual import of legacy version-1 JSON', async ({ page }) => {
  await openFresh(page);
  const payload = {
    v: 1,
    title: '数学课件播放器',
    pages: [
      [{ pts: [{ x: 100, y: 100 }, { x: 140, y: 140 }], color: '#C0392B', width: 4 }],
      [],
      [],
    ],
  };
  await page.locator('#fileInk').setInputFiles({
    name: 'legacy.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(payload)),
  });
  await expect(page.locator('#confirmMask')).toBeVisible();
  await page.locator('#confirmOk').click();
  expect(await currentStrokes(page)).toBe(1);
});
