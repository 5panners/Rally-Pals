// Procedural canvas textures: court surfaces, wood, net, ball, banners.
import * as THREE from 'three';
import { fbm2, noise2, rng, clamp } from './noise.js';

export function canvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return c;
}

export function toTex(c, { repeat = [1, 1], srgb = true, aniso = 8, wrap = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (wrap) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

const hex = (c) => new THREE.Color(c);

// Generic per-pixel painter: fn(u, v, x, y) -> [r,g,b] in 0..1 (and optional bump channel).
function paint(w, h, fn, bump = false) {
  const c = canvas(w, h), ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  let b = null, bctx, bimg;
  if (bump) { b = canvas(w, h); bctx = b.getContext('2d'); bimg = bctx.createImageData(w, h); }
  const out = [0, 0, 0, 0.5];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      fn(x / w, y / h, x, y, out);
      const i = (y * w + x) * 4;
      img.data[i] = clamp(out[0], 0, 1) * 255; img.data[i + 1] = clamp(out[1], 0, 1) * 255; img.data[i + 2] = clamp(out[2], 0, 1) * 255; img.data[i + 3] = 255;
      if (bump) { const v = clamp(out[3], 0, 1) * 255; bimg.data[i] = bimg.data[i + 1] = bimg.data[i + 2] = v; bimg.data[i + 3] = 255; }
    }
  }
  ctx.putImageData(img, 0, 0);
  if (bump) bctx.putImageData(bimg, 0, 0);
  return { c, b };
}

// Tileable noise (wraps by blending four samples).
function tnoise(u, v, scale, oct = 4) {
  const a = fbm2(u * scale, v * scale, oct), b = fbm2((u - 1) * scale, v * scale, oct);
  const c = fbm2(u * scale, (v - 1) * scale, oct), d = fbm2((u - 1) * scale, (v - 1) * scale, oct);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

// --- Court surfaces. Each covers the whole playing apron (W x L metres), mapped 0..1.
export function grassSurface(W, L, base = '#4fa83d') {
  const col = hex(base);
  const { c, b } = paint(512, 1024, (u, v, x, y, o) => {
    const wx = u * W, wz = v * L;
    const stripe = Math.floor(wz / 2.4) % 2 === 0 ? 1.07 : 0.93;
    const n = fbm2(wx * 1.3, wz * 1.3, 4) * 0.14 + noise2(wx * 9, wz * 9) * 0.06;
    // Worn patches on both baselines.
    const dz1 = Math.abs(wz - (L / 2 - 11.885)), dz2 = Math.abs(wz - (L / 2 + 11.885));
    const dx = Math.abs(wx - W / 2);
    const wear = Math.max(Math.exp(-(dz1 * dz1) / 2.2 - (dx * dx) / 9), Math.exp(-(dz2 * dz2) / 2.2 - (dx * dx) / 9)) * (0.6 + fbm2(wx * 2, wz * 2) * 0.8);
    const g = [col.r * stripe * (1 + n), col.g * stripe * (1 + n), col.b * stripe * (1 + n)];
    const dirt = [0.62, 0.5, 0.33];
    const t = clamp(wear, 0, 0.75);
    o[0] = g[0] * (1 - t) + dirt[0] * t; o[1] = g[1] * (1 - t) + dirt[1] * t; o[2] = g[2] * (1 - t) + dirt[2] * t;
    o[3] = 0.5 + n * 2;
  }, true);
  return { map: toTex(c, { wrap: false }), bump: toTex(b, { srgb: false, wrap: false }), detail: 'grass' };
}

export function claySurface(W, L, base = '#c8643b', sprinkles = null) {
  const col = hex(base);
  const r = rng(7);
  const { c, b } = paint(512, 1024, (u, v, x, y, o) => {
    const wx = u * W, wz = v * L;
    const n = fbm2(wx * 2.2, wz * 2.2, 4) * 0.1 + noise2(wx * 30, wz * 30) * 0.05;
    const slide = Math.max(0, noise2(wx * 0.6, wz * 6) - 0.3) * 0.12; // brushed drag marks
    const k = 1 + n - slide;
    o[0] = col.r * k; o[1] = col.g * k; o[2] = col.b * k; o[3] = 0.5 + n * 3;
  }, true);
  if (sprinkles) {
    const ctx = c.getContext('2d');
    for (let i = 0; i < 1600; i++) {
      const x = r() * 512, y = r() * 1024;
      // Keep sprinkles off the playing area.
      const wx = (x / 512) * W - W / 2, wz = (y / 1024) * L - L / 2;
      if (Math.abs(wx) < 5.8 && Math.abs(wz) < 12.6) continue;
      ctx.save(); ctx.translate(x, y); ctx.rotate(r() * Math.PI);
      ctx.fillStyle = sprinkles[i % sprinkles.length];
      ctx.beginPath(); ctx.roundRect(-3, -1, 6, 2, 1); ctx.fill(); ctx.restore();
    }
  }
  return { map: toTex(c, { wrap: false }), bump: toTex(b, { srgb: false, wrap: false }), detail: 'clay' };
}

// Acrylic hard court: inner colour for the court rectangle, outer for the run-off.
export function hardSurface(W, L, inner = '#3f7fc2', outer = '#3c8a5a', courtW = 10.97, courtL = 23.77) {
  const ci = hex(inner), co = hex(outer);
  const { c, b } = paint(512, 1024, (u, v, x, y, o) => {
    const wx = (u - 0.5) * W, wz = (v - 0.5) * L;
    const inside = Math.abs(wx) < courtW / 2 + 0.15 && Math.abs(wz) < courtL / 2 + 0.15;
    const base = inside ? ci : co;
    const n = noise2(wx * 40, wz * 40) * 0.035 + fbm2(wx * 0.8, wz * 0.8, 3) * 0.05;
    o[0] = base.r * (1 + n); o[1] = base.g * (1 + n); o[2] = base.b * (1 + n); o[3] = 0.5 + n * 4;
  }, true);
  return { map: toTex(c, { wrap: false }), bump: toTex(b, { srgb: false, wrap: false }), detail: 'hard' };
}

export function sandSurface(W, L, base = '#ecd3a0') {
  const col = hex(base);
  const { c, b } = paint(512, 1024, (u, v, x, y, o) => {
    const wx = u * W, wz = v * L;
    const ripple = Math.sin(wz * 5 + fbm2(wx * 0.7, wz * 0.7) * 6) * 0.03;
    const n = fbm2(wx * 3, wz * 3, 4) * 0.08 + noise2(wx * 50, wz * 50) * 0.07 + ripple;
    o[0] = col.r * (1 + n); o[1] = col.g * (1 + n); o[2] = col.b * (1 + n * 1.2); o[3] = 0.5 + n * 3;
  }, true);
  return { map: toTex(c, { wrap: false }), bump: toTex(b, { srgb: false, wrap: false }), detail: 'sand' };
}

// Tileable close-up grain used by the court shader (mid grey = neutral).
const detailCache = {};
export function detailTexture(kind) {
  if (detailCache[kind]) return detailCache[kind];
  const S = 512, c = canvas(S, S), x = c.getContext('2d'), r = rng(kind.length * 97 + 5);
  x.fillStyle = 'rgb(128,128,128)'; x.fillRect(0, 0, S, S);
  const wrap = (fn, px, py) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) if (px + ox > -20 && px + ox < S + 20 && py + oy > -20 && py + oy < S + 20) fn(px + ox, py + oy); };
  if (kind === 'grass') {
    x.lineCap = 'round';
    for (let i = 0; i < 9000; i++) {
      const px = r() * S, py = r() * S, a = -Math.PI / 2 + (r() - 0.5) * 1.4, len = 5 + r() * 11;
      const v = Math.floor(60 + r() * 175);
      x.strokeStyle = `rgb(${v},${v},${v})`; x.lineWidth = 1 + r() * 1.8;
      wrap((ax, ay) => { x.beginPath(); x.moveTo(ax, ay); x.lineTo(ax + Math.cos(a) * len, ay + Math.sin(a) * len); x.stroke(); }, px, py);
    }
  } else {
    const n = kind === 'hard' ? 5000 : 7000, max = kind === 'hard' ? 1.6 : 3.2, spread = kind === 'hard' ? 60 : 110;
    for (let i = 0; i < n; i++) {
      const px = r() * S, py = r() * S, rad = 0.6 + r() * max, v = Math.floor(128 + (r() - 0.5) * 2 * spread);
      x.fillStyle = `rgb(${v},${v},${v})`;
      wrap((ax, ay) => { x.beginPath(); x.arc(ax, ay, rad, 0, Math.PI * 2); x.fill(); }, px, py);
    }
  }
  return (detailCache[kind] = toTex(c, { srgb: false }));
}

// Wooden deck planks (tileable). Planks run along V.
export function planks(base = '#b07a48', plankW = 0.2, size = 512) {
  const col = hex(base);
  const r = rng(3);
  const tones = Array.from({ length: 64 }, () => 0.82 + r() * 0.3);
  const offs = Array.from({ length: 64 }, () => r());
  const { c, b } = paint(size, size, (u, v, x, y, o) => {
    const nP = Math.round(1 / plankW);
    const pi = Math.floor(u * nP);
    const pu = u * nP - pi;
    const vv = (v + offs[pi % 64]) % 1;
    const joint = vv < 0.012 || pu < 0.03 || pu > 0.97;
    const grain = Math.sin((pu * 6 + tnoise(pu * 0.3, vv, 3, 3) * 4) * Math.PI * 2) * 0.05 + tnoise(u, v * 0.2, 12, 3) * 0.06;
    const k = joint ? 0.45 : tones[pi % 64] * (1 + grain);
    o[0] = col.r * k; o[1] = col.g * k; o[2] = col.b * k; o[3] = joint ? 0.1 : 0.55 + grain * 2;
  }, true);
  return { map: toTex(c), bump: toTex(b, { srgb: false }) };
}

// Moon base metal floor panels.
export function panels(base = '#9aa3b5', size = 512) {
  const col = hex(base);
  const { c, b } = paint(size, size, (u, v, x, y, o) => {
    const gu = (u * 4) % 1, gv = (v * 4) % 1;
    const seam = gu < 0.012 || gv < 0.012;
    const rivet = (Math.hypot(gu - 0.06, gv - 0.06) < 0.015) || (Math.hypot(gu - 0.94, gv - 0.94) < 0.015);
    const n = tnoise(u, v, 8, 3) * 0.06;
    const k = seam ? 0.55 : rivet ? 1.25 : 1 + n;
    o[0] = col.r * k; o[1] = col.g * k; o[2] = col.b * k; o[3] = seam ? 0.1 : rivet ? 0.9 : 0.5 + n;
  }, true);
  return { map: toTex(c), bump: toTex(b, { srgb: false }) };
}

// Generic tileable noise texture (for terrain detail).
export function detailNoise(size = 256, scale = 6) {
  const { c } = paint(size, size, (u, v, x, y, o) => {
    const n = 0.75 + tnoise(u, v, scale, 4) * 0.35 + tnoise(u, v, scale * 5, 2) * 0.12;
    o[0] = o[1] = o[2] = n;
  });
  return toTex(c);
}

export function netTexture() {
  const c = canvas(128, 128), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(25,25,30,1)'; ctx.lineWidth = 9;
  ctx.strokeRect(0, 0, 128, 128);
  const t = toTex(c, { srgb: true });
  return t;
}

export function ballTexture() {
  const c = canvas(256, 128), ctx = c.getContext('2d');
  const { c: f } = paint(256, 128, (u, v, x, y, o) => {
    const n = noise2(x * 0.7, y * 0.7) * 0.08 + noise2(x * 0.15, y * 0.15) * 0.05;
    o[0] = 0.86 + n; o[1] = 0.95 + n; o[2] = 0.25 + n * 0.5;
  });
  ctx.drawImage(f, 0, 0);
  ctx.strokeStyle = '#fbfbf0'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 256; i++) {
    const a = (i / 256) * Math.PI * 2;
    const y = 64 + Math.sin(a * 2) * 36;
    i ? ctx.lineTo(i, y) : ctx.moveTo(i, y);
  }
  ctx.stroke();
  return toTex(c, { wrap: false });
}

// Perimeter banner with a fun fictional sponsor.
export function bannerTexture(text, bg = '#1f6f4a', fg = '#fff8e0', accent = '#ffd34d', sub = '') {
  const c = canvas(1024, 128), ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, bg); g.addColorStop(1, shade(bg, -0.25));
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1024, 128);
  ctx.fillStyle = accent;
  for (let i = 0; i < 1024; i += 64) { ctx.beginPath(); ctx.arc(i + 32, 10, 5, 0, Math.PI * 2); ctx.arc(i + 32, 118, 5, 0, Math.PI * 2); ctx.fill(); }
  ctx.font = '900 68px ui-rounded, "Arial Rounded MT Bold", "Helvetica Neue", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 10; ctx.strokeStyle = shade(bg, -0.45); ctx.strokeText(text, 512, sub ? 56 : 66);
  ctx.fillStyle = fg; ctx.fillText(text, 512, sub ? 56 : 66);
  if (sub) { ctx.font = '700 24px ui-rounded, sans-serif'; ctx.fillStyle = accent; ctx.fillText(sub, 512, 104); }
  return toTex(c, { wrap: false });
}

export function shade(color, amt) {
  const c = hex(color);
  const hsl = {}; c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, clamp(hsl.l + amt, 0, 1));
  return '#' + c.getHexString();
}

// Planet texture for the Moonbase sky.
export function earthTexture() {
  const { c } = paint(512, 256, (u, v, x, y, o) => {
    const lon = u * Math.PI * 2, lat = (v - 0.5) * Math.PI;
    const px = Math.cos(lat) * Math.cos(lon), py = Math.sin(lat), pz = Math.cos(lat) * Math.sin(lon);
    const land = fbm2(px * 2 + pz * 1.3 + 4, py * 2.2 + pz * 0.7, 5);
    const cloud = fbm2(px * 4 + 10, py * 5 + pz * 3, 4);
    const ice = Math.abs(py) > 0.85;
    let r, g, b;
    if (ice) { r = g = b = 0.95; }
    else if (land > 0.08) { const t = clamp((land - 0.08) * 4, 0, 1); r = 0.25 + t * 0.4; g = 0.55 - t * 0.1; b = 0.22; }
    else { r = 0.12; g = 0.35; b = 0.75 + land; }
    const cl = clamp((cloud - 0.1) * 3, 0, 0.9);
    o[0] = r * (1 - cl) + cl; o[1] = g * (1 - cl) + cl; o[2] = b * (1 - cl) + cl;
  });
  return toTex(c, { wrap: false });
}

// Soft round sprite for glows, fireflies, sparkles.
export function glowSprite(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const c = canvas(64, 64), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, inner); g.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.55)')); g.addColorStop(1, outer);
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return toTex(c, { wrap: false });
}
