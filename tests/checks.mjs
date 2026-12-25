/* glass-kit tests 1.2.0. Master copy: ui-kit/tests/checks.mjs
   1.2.0: expectBlur also wants sheets nearly solid; expectScrollbars also wants the kit's scrollbar in sheets.
   1.1.1: expectBlur reads the style in Firefox and WebKit, whose screenshots leave backdrop-filter out.
   1.1.0: expectBlur, expectScrollbars and expectNoticeClear are new. expectGlassContrast also runs expectBlur.
   1.0.5: text that cannot be seen (clipped by a scroller, or behind a sticky part of the glass) is not measured.
   Fields are measured where their text is, not over their border, corners or the date picker icon.
   Every check first waits for running animations and transitions to end. */
import { expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

export const WIDTHS = [320, 390, 768, 1024, 1440, 1920];

// Springs, fades and theme changes end before anything is measured. Endless animations are left alone.
const settle = (page) => page.evaluate(async () => {
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  await Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished.catch(() => {})));
});

/** Call first in a test. The returned function fails the test on console errors, page errors or failed requests. */
export function watch(page, { allow = [] } = {}) {
  const problems = [];
  const add = (text) => { if (!allow.some((a) => a.test(text))) problems.push(text); };
  page.on('console', (m) => m.type() === 'error' && add(`console: ${m.text()}`));
  page.on('pageerror', (e) => add(`page: ${e}`));
  page.on('response', (r) => r.status() >= 400 && add(`${r.status()} ${r.url()}`));
  return () => expect(problems).toEqual([]);
}

/** No sideways scroll, nothing outside the window, no text cut off by its own box. */
export async function expectLayout(page, { ignore = '' } = {}) {
  await settle(page);
  const bad = await page.evaluate((ignored) => {
    const out = [], wide = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    if (wide > 0) out.push(`page scrolls sideways by ${wide}px`);
    for (const el of document.querySelectorAll('body *')) {
      if (ignored && el.closest(ignored)) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!own) continue;
      const s = getComputedStyle(el), r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue; // text for screen readers only
      const name = `<${el.tagName.toLowerCase()}> "${el.textContent.trim().slice(0, 40)}"`;
      const scrolls = (() => { for (let p = el.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth) return true; return false; })();
      if (!scrolls && (r.right > innerWidth + 1 || r.left < -1)) out.push(`${name} leaves the window`);
      const clips = /hidden|clip/.test(s.overflowX);
      if (clips && s.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 1) out.push(`${name} is cut off`);
      if (/hidden|clip/.test(s.overflowY) && s.webkitLineClamp === 'none' && el.scrollHeight > el.clientHeight + 2) out.push(`${name} is cut off at the bottom`);
    }
    return out;
  }, ignore);
  expect(bad, `layout at ${page.viewportSize().width}px`).toEqual([]);
}

/** axe: no serious or critical issue. Contrast on glass is measured by expectGlassContrast instead. */
export async function expectAccessible(page) {
  await settle(page);
  const { violations } = await new AxeBuilder({ page }).analyze();
  const bad = violations.filter((v) => ['serious', 'critical'].includes(v.impact))
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')}`);
  expect(bad).toEqual([]);
}

/** Every visible control is at least 44 px in both directions, counting its label and padding. */
export async function expectTouchTargets(page, { ignore = 'p a, li a, dd a' } = {}) {
  await settle(page);
  const small = await page.evaluate((ignored) => [...document.querySelectorAll('a[href], button, input, select, textarea, [role=button], summary')]
    .filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !(ignored && el.matches(ignored)))
    .map((el) => {
      const label = el.labels?.[0], a = el.getBoundingClientRect(), b = label?.contains(el) ? label.getBoundingClientRect() : a;
      return [Math.max(a.width, b.width), Math.max(a.height, b.height), el];
    })
    .filter(([w, h]) => w > 1 && (w < 43.5 || h < 43.5))
    .map(([w, h, el]) => `<${el.tagName.toLowerCase()}> "${(el.getAttribute('aria-label') || el.textContent || el.name || '').trim().slice(0, 30)}" ${Math.round(w)}x${Math.round(h)}`), ignore);
  expect(small).toEqual([]);
}

const BUSY = 'repeating-conic-gradient(#fff 0 25%, #000 0 50%) 0 0/46px 46px, #e33';

/** The blur must not depend on the lens: with the lens filters deleted, sharp black and white stripes behind the glass
    may not stay sharp. The limit is a share of what the glass's own tint lets through, so nearly solid sheets are held to it too. */
export async function expectBlur(page, selector) {
  const glass = page.locator(selector).first();
  await expect(glass).toBeVisible();
  await settle(page);
  // Sheets hold text and forms: at least 0.88 solid in light, 0.92 in dark.
  const [tint, floor] = await glass.evaluate((el) => {
    if (!el.matches('dialog.sheet')) return [1, 0];
    const c = document.createElement('canvas').getContext('2d');
    c.fillStyle = getComputedStyle(el).backgroundColor; c.fillRect(0, 0, 1, 1);
    return [c.getImageData(0, 0, 1, 1).data[3] / 255, document.documentElement.dataset.theme === 'dark' ? .92 : .88];
  });
  expect(tint, `${selector}: how solid the sheet is`).toBeGreaterThanOrEqual(floor - .005);
  // Playwright's screenshots in Firefox and WebKit are painted without backdrop-filter: they show sharp stripes where
  // a screen recording of the same page shows them blurred. So there the style must hold a real blur and no lens.
  if (page.context().browser().browserType().name() !== 'chromium') {
    const [filter, solid] = await glass.evaluate((el) => {
      const c = document.createElement('canvas').getContext('2d');
      c.fillStyle = getComputedStyle(el).backgroundColor; c.fillRect(0, 0, 1, 1);
      return [getComputedStyle(el).backdropFilter || getComputedStyle(el).webkitBackdropFilter, c.getImageData(0, 0, 1, 1).data[3] === 255];
    });
    if (solid) return; // reduced transparency, more contrast or no backdrop-filter: nothing shows through
    expect(parseFloat(filter.match(/blur\(([\d.]+)px\)/)?.[1] ?? 0), `${selector}: blur in "${filter}"`).toBeGreaterThanOrEqual(5);
    expect(filter).not.toContain('url(');
    return;
  }
  const through = await glass.evaluate((el) => {
    const lens = [...document.querySelectorAll('body > svg filter[id^=lens]')].map((f) => [f, f.parentNode]);
    lens.forEach(([f]) => f.remove());
    const back = document.createElement('div'), css = document.createElement('style');
    el.dataset.blurGlass = '';
    // Only the glass itself is measured, on a square part of it, without its contents.
    css.textContent = '[data-blur-glass] > * { visibility: hidden !important; } [data-blur-glass] * { visibility: hidden !important; } [data-blur-glass], [data-blur-glass]::before { color: transparent !important; transition: none !important; }';
    back.style.cssText = 'z-index:2147483647;margin:0;background:repeating-linear-gradient(90deg,#000 0 40px,#fff 40px 80px)';
    if (el.closest('dialog:modal, [popover]:popover-open')) {
      back.style.cssText += ';position:fixed;inset:0';
      document.body.append(back);
    } else {
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      back.style.position = s.position === 'fixed' ? 'fixed' : 'absolute';
      back.style.zIndex = s.zIndex;
      el.before(back);
      back.style.left = back.style.top = '0px';
      const at = back.getBoundingClientRect();
      Object.assign(back.style, { left: `${r.left - at.left - 60}px`, top: `${r.top - at.top - 60}px`, width: `${r.width + 120}px`, height: `${r.height + 120}px` });
    }
    document.head.append(css);
    window.undoBlurTest = () => { back.remove(); css.remove(); delete el.dataset.blurGlass; lens.forEach(([f, parent]) => parent.append(f)); };
    // Painted on a canvas, because a color-mix() tint is not written as rgb().
    const c = document.createElement('canvas').getContext('2d');
    c.fillStyle = getComputedStyle(el).backgroundColor; c.fillRect(0, 0, 1, 1);
    return 255 - c.getImageData(0, 0, 1, 1).data[3];
  });
  let jump;
  try {
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const shot = (await glass.screenshot({ animations: 'disabled' })).toString('base64');
    jump = await page.evaluate(async (png) => {
      const img = new Image(); img.src = `data:image/png;base64,${png}`; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
      const y = Math.floor(img.height / 2), edge = Math.min(Math.floor(img.width * .1), 30 * devicePixelRatio);
      const d = ctx.getImageData(edge, y, img.width - 2 * edge, 1).data;
      let most = 0;
      // Over 2 CSS pixels, so a sharp edge that falls between two screen pixels counts in full.
      const step = 2 * Math.ceil(devicePixelRatio);
      for (let i = 0; i + step * 4 < d.length; i += 4) most = Math.max(most, Math.abs(d[i + 1] - d[i + 1 + step * 4]));
      return most;
    }, shot);
  } finally {
    await page.evaluate(() => window.undoBlurTest());
  }
  await settle(page);
  expect(jump, `${selector}: stripes behind the glass stay sharp without the lens (${jump} of ${through} levels in 2px)`).toBeLessThanOrEqual(Math.max(3, through * .3));
}

/** Nothing that scrolls shows the browser's own scrollbar: strips hide it, sheets use the kit's, which ends before the corners.
    Screenshots cannot show this, because test browsers hide scrollbars. */
export async function expectScrollbars(page) {
  await settle(page);
  const raw = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((el) => {
    const s = getComputedStyle(el);
    const scrolls = (/auto|scroll/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1) || (/auto|scroll/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1);
    return scrolls && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && s.scrollbarWidth !== 'none' && !el.matches('.sheet-scroll, textarea');
  }).map((el) => `<${el.tagName.toLowerCase()} class="${el.className}">`));
  expect(raw, 'raw scrollbars').toEqual([]);
  // The kit's scrollbar in sheets is 8px wide and stops 30px before each end, clear of the rounded corners.
  const wrong = await page.evaluate(() => (CSS.supports('selector(::-webkit-scrollbar)') && matchMedia('(pointer: fine)').matches ? [...document.querySelectorAll('.sheet-scroll')] : [])
    .map((el) => [getComputedStyle(el, '::-webkit-scrollbar').width, getComputedStyle(el, '::-webkit-scrollbar-track').marginTop])
    .filter(([width, margin]) => width !== '8px' || margin !== '30px'));
  expect(wrong, 'scrollbars in sheets').toEqual([]);
}

/** An open sheet leaves the demo notice in view. */
export async function expectNoticeClear(page) {
  await settle(page);
  const [notice, sheet] = await page.evaluate(() => [document.querySelector('[data-notice]').getBoundingClientRect().bottom, document.querySelector('dialog.sheet[open]').getBoundingClientRect().top]);
  expect(sheet, 'top of the sheet, below the notice').toBeGreaterThanOrEqual(notice);
}

/** Puts black, white and a busy pattern behind one piece of glass and measures real pixels behind each text. */
export async function expectGlassContrast(page, selector, minimum = 4.5) {
  const glass = page.locator(selector).first();
  await expect(glass).toBeVisible();
  await settle(page);
  const failures = [];
  for (const [name, background] of [['black', '#000'], ['white', '#fff'], ['busy', BUSY]]) {
    const texts = await glass.evaluate((el, bg) => {
      const back = document.createElement('div');
      back.dataset.contrastBackdrop = '';
      const top = el.closest('dialog:modal, [popover]:popover-open');
      if (top) {
        back.style.cssText = `position:fixed;inset:0;z-index:2147483647;background:${bg}`;
        document.body.append(back);
      } else {
        const r = el.getBoundingClientRect(), fixed = getComputedStyle(el).position === 'fixed';
        back.style.cssText = `position:${fixed ? 'fixed' : 'absolute'};z-index:${getComputedStyle(el).zIndex};background:${bg};margin:0`;
        el.before(back);
        back.style.left = back.style.top = '0px';
        const at = back.getBoundingClientRect();
        Object.assign(back.style, { left: `${r.left - at.left - 60}px`, top: `${r.top - at.top - 60}px`, width: `${r.width + 120}px`, height: `${r.height + 120}px` });
      }
      const clip = el.getBoundingClientRect(), found = [];
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n; (n = walk.nextNode());) {
        const p = n.parentElement;
        if (!n.textContent.trim() || p.closest('option, [hidden], :disabled, [aria-disabled=true]') || !p.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const range = document.createRange(); range.selectNodeContents(n);
        const r = range.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        let hidden = [...el.querySelectorAll('*')].some((c) => getComputedStyle(c).position === 'sticky' && !c.contains(p)
          && (({ top, bottom, left, right }) => r.top < bottom && r.bottom > top && r.left < right && r.right > left)(c.getBoundingClientRect()));
        for (let a = p.parentElement; a && !hidden; a = a.parentElement) {
          if (!/auto|scroll|hidden|clip/.test(getComputedStyle(a).overflowX)) continue;
          const box = a.getBoundingClientRect();
          hidden = r.left < box.left - 1 || r.right > box.right + 1;
        }
        if (hidden) continue;
        found.push({ text: n.textContent.trim().slice(0, 30), color: getComputedStyle(p).color, x: r.x - clip.x, y: r.y - clip.y, w: r.width, h: r.height });
      }
      for (const f of el.querySelectorAll('input:not([type=checkbox], [type=radio], [type=range]), select, textarea')) {
        const r = f.getBoundingClientRect(), s = getComputedStyle(f);
        // An empty field shows its placeholder, or nothing. A select and a date field always show their own text.
        const own = f.value || f.tagName === 'SELECT' || ['date', 'time', 'month', 'datetime-local'].includes(f.type);
        if (r.width < 2 || f.disabled || !(own || f.placeholder)) continue;
        // Only where the text is: the field's border and rounded corners are not behind any letter.
        const left = parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft);
        const right = parseFloat(s.borderRightWidth) + parseFloat(s.paddingRight);
        const line = Math.min(r.height, parseFloat(s.fontSize) * 1.2);
        const down = f.tagName === 'TEXTAREA' ? parseFloat(s.borderTopWidth) + parseFloat(s.paddingTop) : (r.height - line) / 2;
        found.push({ text: `field ${f.name || f.type}`, color: getComputedStyle(f, own ? null : '::placeholder').color, x: r.x + left - clip.x, y: r.y + down - clip.y, w: Math.min(r.width - left - right, 120), h: line });
      }
      const hide = document.createElement('style');
      hide.dataset.contrastBackdrop = '';
      hide.textContent = '* { color: transparent !important; caret-color: transparent !important; text-shadow: none !important; transition: none !important; } ::placeholder { color: transparent !important; } svg, ::-webkit-calendar-picker-indicator { opacity: 0 !important; }';
      document.head.append(hide);
      return found;
    }, background);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const shot = (await glass.screenshot({ animations: 'disabled' })).toString('base64');
    const measured = await page.evaluate(async ({ png, list }) => {
      const img = new Image(); img.src = `data:image/png;base64,${png}`; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
      const k = devicePixelRatio;
      const rgb = (color) => { const o = document.createElement('canvas').getContext('2d'); o.fillStyle = '#fff'; o.fillRect(0, 0, 1, 1); o.clearRect(0, 0, 1, 1); o.fillStyle = color; o.fillRect(0, 0, 1, 1); return o.getImageData(0, 0, 1, 1).data; };
      const lum = (r, g, b) => { const f = (v) => ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
      return list.map((t) => {
        const x = Math.max(0, Math.floor(t.x * k)), y = Math.max(0, Math.floor(t.y * k));
        const w = Math.min(c.width - x, Math.ceil(t.w * k)), h = Math.min(c.height - y, Math.ceil(t.h * k));
        if (w < 1 || h < 1) return null; // scrolled out of the glass
        const d = ctx.getImageData(x, y, w, h).data, [r, g, b, a] = rgb(t.color), ratios = [];
        for (let i = 0; i < d.length; i += 4) {
          const o = a / 255, bg = lum(d[i], d[i + 1], d[i + 2]);
          const fg = lum(r * o + d[i] * (1 - o), g * o + d[i + 1] * (1 - o), b * o + d[i + 2] * (1 - o));
          ratios.push((Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05));
        }
        ratios.sort((p, q) => p - q);
        return { text: t.text, ratio: ratios[Math.floor(ratios.length * .02)] }; // ignore the worst 2%: edges of round shapes
      }).filter(Boolean);
    }, { png: shot, list: texts });
    await page.evaluate(() => document.querySelectorAll('[data-contrast-backdrop]').forEach((e) => e.remove()));
    await settle(page);
    expect(measured.length, `${selector} has text to measure`).toBeGreaterThan(0);
    for (const m of measured) if (m.ratio < minimum) failures.push(`${name}: "${m.text}" ${m.ratio.toFixed(2)}`);
  }
  expect(failures, `contrast on ${selector}`).toEqual([]);
  await expectBlur(page, selector);
}

/** Tab reaches only controls inside the open sheet, Escape closes it, focus returns to the opener. */
export async function expectSheetKeyboard(page, opener, sheet) {
  await opener.focus();
  await page.keyboard.press('Enter');
  await expect(sheet).toBeVisible();
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    const where = await sheet.evaluate((el) => (el.contains(document.activeElement) ? 'in' : document.activeElement === document.body ? 'browser' : document.activeElement.outerHTML.slice(0, 80)));
    expect(['in', 'browser'], `focus left the sheet: ${where}`).toContain(where);
  }
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(opener).toBeFocused();
}

/** Every same-site link and image on the page answers. */
export async function expectLinks(page, request) {
  const urls = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href], img')]
    .map((e) => e.currentSrc || e.src || e.href).filter((u) => u.startsWith(location.origin)).map((u) => u.split('#')[0]))]);
  const bad = (await Promise.all(urls.map(async (u) => [(await request.get(u)).status(), u]))).filter(([s]) => s >= 400);
  expect(bad).toEqual([]);
}

/** Emulates a browser without backdrop-filter by removing it from every rule. */
export async function withoutBackdropFilter(page) {
  await page.addInitScript(() => {
    const css = '.glass { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; background: var(--glass-solid) !important; }';
    document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.append(s); });
  });
}
