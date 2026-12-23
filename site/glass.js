/* glass-kit 1.1.0. Master copy: ui-kit/glass.js
   1.1.0: ES export, returns a cleanup function, gives elements added later the lens too,
          and blurs large panels (sheets) more so what is behind them stays quiet. */
/* ===== GLASS KIT: REFRACTION =====
   Bends the backdrop at the rim, like thick glass. Only Chromium can draw it, so every other
   browser keeps the blur from .glass. Add data-refract to at most 4 visible elements. */
export function initRefraction() {
  const brands = navigator.userAgentData?.brands?.some(b => b.brand === "Chromium");
  const chromium = brands ?? (/Chrome\//.test(navigator.userAgent) && !/Mobile.*Safari.*CriOS/.test(navigator.userAgent));
  const calm = matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more)").matches;
  if (!chromium || calm) return () => {};

  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("width", 0); svg.setAttribute("height", 0); svg.setAttribute("aria-hidden", "true");
  svg.style.position = "absolute";
  document.body.append(svg);
  let id = 0;

  // Red and green store how far each pixel looks sideways and up; 128 means straight through
  function lensMap(w, h, r, rim) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const ctx = c.getContext("2d"), img = ctx.createImageData(w, h), d = img.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px = x + .5 - w / 2, py = y + .5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), len = Math.hypot(ox, oy);
      const depth = r - len - Math.min(Math.max(qx, qy), 0);
      let nx = 0, ny = 0;
      if (len > 0) { nx = ox / len * Math.sign(px); ny = oy / len * Math.sign(py); }
      else if (qx > qy) nx = Math.sign(px); else ny = Math.sign(py);
      const t = Math.min(Math.max(1 - depth / rim, 0), 1), bend = t * t * t, i = (y * w + x) * 4;
      d[i] = 128 - nx * bend * 127; d[i + 1] = 128 - ny * bend * 127; d[i + 2] = 128; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL();
  }

  function apply(el) {
    const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
    if (!w || !h || el._size === w + "x" + h) return;
    el._size = w + "x" + h;
    const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
    const rim = Math.max(10, Math.min(26, h * .32)), name = "lens" + ++id;
    const f = document.createElementNS(NS, "filter");
    f.id = name;
    for (const [k, v] of Object.entries({ x: 0, y: 0, width: w, height: h, filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" })) f.setAttribute(k, v);
    f.innerHTML = `<feGaussianBlur in="SourceGraphic" stdDeviation="${h > 240 ? 18 : 7}" result="b"/>
      <feImage href="${lensMap(w, h, r, rim)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/>
      <feDisplacementMap in="b" in2="m" scale="${rim * 2.6}" xChannelSelector="R" yChannelSelector="G" result="d"/>
      <feColorMatrix in="d" type="saturate" values="1.7"/>`;
    el._lens?.remove(); el._lens = f; svg.append(f);
    el.style.backdropFilter = `url(#${name})`;
  }
  const ro = new ResizeObserver(list => list.forEach(e => apply(e.target)));
  const seen = new Set();
  function drop(el) {
    ro.unobserve(el); seen.delete(el);
    el._lens?.remove(); delete el._lens; delete el._size;
    el.style.backdropFilter = "";
  }
  // Picks up sheets and menus that appear later, and forgets the ones that are gone
  function scan() {
    seen.forEach(el => { if (!el.isConnected) drop(el); });
    document.querySelectorAll("[data-refract]").forEach(el => { if (!seen.has(el)) { seen.add(el); ro.observe(el); } });
  }
  const mo = new MutationObserver(scan);
  mo.observe(document.body, { childList: true, subtree: true });
  scan();
  return () => { mo.disconnect(); seen.forEach(drop); ro.disconnect(); svg.remove(); };
}
