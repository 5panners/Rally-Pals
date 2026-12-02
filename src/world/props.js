// Reusable set-dressing props: cottages, picnic blankets, picket fences, hedges, mountains.
import * as THREE from 'three';
import { M, blob, lathe, taperTube, painted, RoundedBoxGeometry } from '../util/geo.js';
import { rng, noise2, clamp } from '../util/noise.js';

const mul = (a, b) => new THREE.Matrix4().multiplyMatrices(a, b);

// A storybook cottage. style: { wall, roof, trim, door, shutter, log (bool) }
export function cottage(b, x, y, z, ry, s = 1, style = {}) {
  const T = M(x, y, z, 0, ry, 0, s);
  const w = style.w || 4.2, d = style.d || 3.6, h = style.h || 2.8;
  const wall = style.wall || '#f4e6c8', roof = style.roof || '#c4553c', trim = style.trim || '#ffffff';
  // Foundation and walls.
  b.add('matte', new RoundedBoxGeometry(w + 0.3, 0.4, d + 0.3, 2, 0.06), '#8d8a84', mul(T, M(0, 0.2, 0)));
  if (style.log) {
    for (let i = 0; i < 9; i++) {
      const yy = 0.45 + i * (h / 9);
      for (const [lx, lz, len, rot] of [[0, d / 2, w + 0.5, 0], [0, -d / 2, w + 0.5, 0], [w / 2, 0, d + 0.5, Math.PI / 2], [-w / 2, 0, d + 0.5, Math.PI / 2]]) {
        b.add('matte', new THREE.CylinderGeometry(0.17, 0.17, len, 10), painted(style.wall || '#8a5a35', 0.08, 4, i), mul(T, M(lx, yy + (rot ? 0.08 : 0), lz, 0, rot, Math.PI / 2)));
      }
    }
    b.add('matte', new THREE.BoxGeometry(w - 0.1, h, d - 0.1), '#6e472b', mul(T, M(0, 0.4 + h / 2, 0)));
  } else {
    b.add('matte', new RoundedBoxGeometry(w, h, d, 3, 0.08), painted(wall, 0.05, 2.5), mul(T, M(0, 0.4 + h / 2, 0)));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add('matte', new THREE.BoxGeometry(0.16, h, 0.16), trim, mul(T, M(sx * w / 2, 0.4 + h / 2, sz * d / 2)));
  }
  // Gable ends.
  const top = 0.4 + h, rh = style.roofH || 1.9;
  const gs = new THREE.Shape(); gs.moveTo(-w / 2, 0); gs.lineTo(w / 2, 0); gs.lineTo(0, rh); gs.lineTo(-w / 2, 0);
  for (const sz of [-1, 1]) b.add('matte', new THREE.ExtrudeGeometry(gs, { depth: 0.12, bevelEnabled: false }), style.log ? '#7a5032' : wall, mul(T, M(0, top, sz * (d / 2) - 0.06)));
  // Roof slabs with shingle rows painted in.
  const ang = Math.atan2(rh, w / 2), slant = Math.hypot(w / 2, rh) + 0.45;
  const rc = new THREE.Color(roof), rd = rc.clone().offsetHSL(0, 0, -0.1);
  for (const sx of [-1, 1]) {
    const g = new RoundedBoxGeometry(slant, 0.18, d + 0.8, 2, 0.06);
    b.add('matte', g, (p) => (Math.sin(p.y * 14 + p.x * 2) > 0.55 ? rd : rc), mul(T, M(sx * (w / 4 + 0.1), top + rh / 2 + 0.05, 0, 0, 0, -sx * ang)));
  }
  b.add('matte', new THREE.CylinderGeometry(0.12, 0.12, d + 0.85, 8), rd, mul(T, M(0, top + rh + 0.1, 0, Math.PI / 2, 0, 0)));
  // Chimney.
  b.add('matte', new RoundedBoxGeometry(0.6, 1.6, 0.6, 2, 0.05), style.chimney || '#a8604a', mul(T, M(w * 0.25, top + rh * 0.75, -d * 0.15)));
  b.add('matte', new RoundedBoxGeometry(0.75, 0.15, 0.75, 2, 0.04), '#6e6e6e', mul(T, M(w * 0.25, top + rh * 0.75 + 0.85, -d * 0.15)));
  // Door with arch and step.
  const door = style.door || '#5b8bd6';
  b.add('gloss', new RoundedBoxGeometry(0.95, 1.8, 0.14, 3, 0.1), door, mul(T, M(-w * 0.18, 0.4 + 0.9, d / 2 + 0.02)));
  b.add('gloss', new THREE.SphereGeometry(0.05, 8, 6), '#f2c94c', mul(T, M(-w * 0.18 + 0.3, 1.3, d / 2 + 0.11)));
  b.add('matte', new RoundedBoxGeometry(1.3, 0.16, 0.6, 2, 0.04), '#a9a49a', mul(T, M(-w * 0.18, 0.32, d / 2 + 0.35)));
  // Windows with frames, glowing panes, shutters and flower boxes.
  const wins = [[w * 0.22, 1.7, d / 2, 0], [-w * 0.3, 1.7, -d / 2, Math.PI], [w * 0.22, 1.7, -d / 2, Math.PI], [w / 2, 1.7, 0, Math.PI / 2], [-w / 2, 1.7, 0, -Math.PI / 2]];
  for (const [wx, wy, wz, wr] of wins) {
    const W = mul(T, M(wx, wy, wz, 0, wr, 0));
    b.add('win', new THREE.BoxGeometry(0.8, 0.9, 0.06), '#3a4a63', mul(W, M(0, 0, 0.02)));
    b.add('matte', new THREE.BoxGeometry(0.95, 0.1, 0.12), trim, mul(W, M(0, 0.5, 0.05)));
    b.add('matte', new THREE.BoxGeometry(0.95, 0.1, 0.12), trim, mul(W, M(0, -0.5, 0.05)));
    b.add('matte', new THREE.BoxGeometry(0.08, 0.9, 0.1), trim, mul(W, M(0, 0, 0.06)));
    b.add('matte', new THREE.BoxGeometry(0.8, 0.06, 0.1), trim, mul(W, M(0, 0, 0.06)));
    for (const sx of [-1, 1]) b.add('matte', new RoundedBoxGeometry(0.36, 0.95, 0.06, 2, 0.02), (p) => (Math.sin(p.y * 30) > 0.3 ? style.shutter || '#3d8a5e' : new THREE.Color(style.shutter || '#3d8a5e').offsetHSL(0, 0, -0.08)), mul(W, M(sx * 0.62, 0, 0.06)));
    b.add('matte', new RoundedBoxGeometry(0.95, 0.2, 0.25, 2, 0.04), '#8a5a3a', mul(W, M(0, -0.62, 0.15)));
    for (let i = 0; i < 5; i++) b.add('matte', new THREE.SphereGeometry(0.09, 6, 5), ['#ff6fa8', '#ffd84a', '#ff5a5a', '#ffffff', '#c58cff'][i], mul(W, M(-0.36 + i * 0.18, -0.48, 0.16)));
  }
}

// Checkered picnic blanket with a basket and lemonade.
export function picnic(b, x, y, z, ry, c1 = '#e8514a', c2 = '#fff7ec') {
  const T = M(x, y + 0.02, z, 0, ry, 0);
  const g = new THREE.PlaneGeometry(2.4, 2.0, 8, 8).toNonIndexed(); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(p.getX(i) * 3) * 0.01 + noise2(p.getX(i) * 2, p.getZ(i) * 2) * 0.015);
  g.computeVertexNormals();
  const cA = new THREE.Color(c1), cB = new THREE.Color(c2);
  // Colour by triangle centre so squares stay crisp.
  const cols = [];
  for (let i = 0; i < p.count; i += 3) {
    const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    const k = (Math.floor((cx + 1.2) / 0.3) + Math.floor((cz + 1) / 0.25)) % 2;
    cols.push(k ? cA : cB);
  }
  b.add('matte', g, (v, n, i) => cols[Math.floor(i / 3)], T);
  // Basket.
  b.add('matte', lathe([[0.01, 0], [0.32, 0], [0.36, 0.28], [0.38, 0.3]], 14), (q) => (Math.sin(q.y * 60) > 0 ? '#c28a4d' : '#a8723c'), mul(T, M(0.7, 0.01, -0.5, 0, 0, 0, 1, 1, 0.7)));
  b.add('matte', new THREE.TorusGeometry(0.28, 0.025, 6, 16, Math.PI), '#9a6534', mul(T, M(0.7, 0.3, -0.5)));
  b.add('matte', new THREE.BoxGeometry(0.5, 0.04, 0.35), c1, mul(T, M(0.7, 0.29, -0.5, 0.2, 0, 0)));
  // Jug and cups.
  b.add('glass', lathe([[0.01, 0], [0.12, 0], [0.13, 0.2], [0.09, 0.3], [0.1, 0.34]], 14), '#fff3a0', mul(T, M(-0.6, 0.01, -0.4)));
  for (let i = 0; i < 3; i++) b.add('gloss', new THREE.CylinderGeometry(0.05, 0.04, 0.1, 10), ['#5bc0ff', '#ff8ab3', '#8be08b'][i], mul(T, M(-0.3 + i * 0.18, 0.06, -0.6)));
  // Plate of sandwiches.
  b.add('gloss', new THREE.CylinderGeometry(0.22, 0.2, 0.03, 18), '#ffffff', mul(T, M(0, 0.02, 0.1)));
  for (let i = 0; i < 3; i++) b.add('matte', new THREE.CylinderGeometry(0.1, 0.1, 0.06, 3), '#f6d79a', mul(T, M(Math.cos(i * 2.1) * 0.09, 0.07, 0.1 + Math.sin(i * 2.1) * 0.09, 0, i, 0)));
}

export function picketFence(b, pts, { color = '#ffffff', h = 0.9, spacing = 0.22 } = {}) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], c = pts[i + 1];
    const len = a.distanceTo(c), n = Math.floor(len / spacing);
    const ry = Math.atan2(c.x - a.x, c.z - a.z);
    for (let k = 0; k < n; k++) {
      const p = a.clone().lerp(c, (k + 0.5) / n);
      b.add('matte', new THREE.BoxGeometry(0.09, h, 0.03), color, M(p.x, p.y + h / 2, p.z, 0, ry + Math.PI / 2, 0));
      b.add('matte', new THREE.ConeGeometry(0.065, 0.12, 4), color, M(p.x, p.y + h + 0.05, p.z, 0, ry + Math.PI / 4, 0));
    }
    for (const yy of [0.25, 0.65]) {
      const mid = a.clone().lerp(c, 0.5);
      b.add('matte', new THREE.BoxGeometry(0.04, 0.07, len), color, M(mid.x, mid.y + yy * h, mid.z, 0, ry, 0));
    }
  }
}

// Neatly trimmed hedge with leafy top.
export function hedge(b, x, z, len, ry, { h = 1.0, dark = '#2e6b34', light = '#5fa24a', seed = 1, flowers = null } = {}) {
  const T = M(x, 0, z, 0, ry, 0);
  const r = rng(seed);
  b.add('matte', new RoundedBoxGeometry(len, h * 0.8, 0.9, 3, 0.2), painted(dark, 0.1, 3, seed), mul(T, M(0, h * 0.4, 0)));
  const n = Math.floor(len / 0.45);
  const cd = new THREE.Color(dark), cl = new THREE.Color(light);
  for (let i = 0; i < n; i++) {
    const lx = -len / 2 + 0.25 + (i / (n - 1 || 1)) * (len - 0.5);
    b.add('matte', blob(0.42, 1, 0.3, 2.2, r() * 50), (p, nn) => cd.clone().lerp(cl, clamp(nn.y * 0.6 + 0.3, 0, 1)), mul(T, M(lx, h * 0.78, r.range(-0.12, 0.12), 0, r() * 6, 0, 1, 0.75, 1.05)));
    if (flowers && r() < 0.5) b.add('matte', new THREE.SphereGeometry(0.06, 6, 4), r.pick(flowers), mul(T, M(lx + r.range(-0.2, 0.2), h * 0.75 + r.range(0, 0.3), r.sign() * 0.45)));
  }
}

// Distant mountain ring with snow caps and atmospheric tint.
export function mountains(b, { count = 16, rMin = 260, rMax = 340, base = '#7d9bc4', cap = '#f4f7ff', hMin = 40, hMax = 110, seed = 9, capLine = 0.62 } = {}) {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + r.range(-0.1, 0.1);
    const d = r.range(rMin, rMax), h = r.range(hMin, hMax), w = r.range(50, 90);
    const g = blob(1, 3, 0.28, 2.2, r() * 100, [w, h, w * 0.8]);
    const cb = new THREE.Color(base), cc = new THREE.Color(cap);
    b.add('matte', g, (p) => {
      const t = p.y / h;
      if (cap && t > capLine + noise2(p.x * 0.08, p.z * 0.08) * 0.12) return cc;
      return cb.clone().offsetHSL(0, 0, (t - 0.3) * 0.15);
    }, M(Math.cos(a) * d, -h * 0.15, Math.sin(a) * d, 0, r() * 6, 0));
  }
}
