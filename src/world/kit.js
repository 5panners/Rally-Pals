// Shared court-building kit: surfaces, lines, net, stands, lights, scoreboard, trees, grass, flowers, water.
import * as THREE from 'three';
import { Batch, M, blob, taperTube, lathe, catenary, prep, swayed, addRim, instanced, painted, gradY, RoundedBoxGeometry, U } from '../util/geo.js';
import { rng, noise2, fbm2, clamp, smooth } from '../util/noise.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { detailTexture, netTexture, bannerTexture, glowSprite, canvas, toTex, shade, detailNoise } from '../util/textures.js';

export const C = {
  L: 23.77, HL: 11.885, W: 8.23, HW: 4.115, WD: 10.97, HWD: 5.485, SERVICE: 6.40,
  NET_H: 0.914, POST_H: 1.07, POST_X: 6.4, APRON_W: 22, APRON_L: 40,
};
export const netHeightAt = (x) => {
  const t = Math.min(1, Math.abs(x) / C.POST_X);
  return C.NET_H + (C.POST_H - C.NET_H) * t * t;
};

const col = (c) => new THREE.Color(c);

// Soft rounded-rectangle darkening that grounds objects (cheap ambient occlusion).
let contactTex = null, edgeTex = null;
export function contactShadow(w, l, opacity = 0.45) {
  if (!contactTex) {
    const c = canvas(64, 64), x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 3, 32, 32, 31); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.55, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    contactTex = toTex(c, { wrap: false });
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.008;
  return m;
}
// Gradient strip along the foot of a wall: dark at the wall, fading inwards.
export function wallShade(len, depth, opacity = 0.4) {
  if (!edgeTex) {
    const c = canvas(4, 64), x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.35, 'rgba(0,0,0,0.4)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 4, 64);
    edgeTex = toTex(c, { wrap: false });
  }
  const geo = new THREE.PlaneGeometry(len, depth); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, depth / 2); // dark edge at local z = 0
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: edgeTex, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.position.y = 0.006;
  return m;
}

// ---------- Playing surface & lines ----------
export function courtSurface({ tex, lineColor = '#ffffff', roughness = 0.85, apronW = C.APRON_W, apronL = C.APRON_L, doubles = true, edge = null }) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ map: tex.map, bumpMap: tex.bump, bumpScale: 0.6, roughness, metalness: 0 });
  if (tex.detail) surfaceDetail(mat, tex.detail, apronW, apronL);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(apronW, apronL), mat);
  plane.rotation.x = -Math.PI / 2; plane.receiveShadow = true;
  g.add(plane);
  // Painted lines.
  const lines = [];
  const add = (x, z, w, l) => lines.push(prep(new THREE.BoxGeometry(w, 0.006, l), lineColor, M(x, 0.003, z)));
  const lw = 0.05;
  for (const s of [-1, 1]) {
    add(0, s * (C.HL - 0.05), C.WD, 0.1); // baselines
    add(s * C.HW, 0, lw, C.L);           // singles sidelines
    if (doubles) add(s * C.HWD, 0, lw, C.L);
    add(0, s * C.SERVICE, C.W, lw);       // service lines
    add(0, s * (C.HL - 0.2), lw, 0.3);    // centre marks
  }
  add(0, 0, lw, C.SERVICE * 2);           // centre service line
  const lineMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 });
  const merged = mergeAll(lines);
  const lm = new THREE.Mesh(merged, lineMat); lm.receiveShadow = true;
  g.add(lm);
  if (edge) {
    // Raised trim around the apron.
    const b = new Batch({ m: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }) });
    for (const s of [-1, 1]) {
      b.add('m', new RoundedBoxGeometry(apronW + 0.6, 0.16, 0.3, 2, 0.06), edge, M(0, 0.05, s * (apronL / 2 + 0.15)));
      b.add('m', new RoundedBoxGeometry(0.3, 0.16, apronL + 0.6, 2, 0.06), edge, M(s * (apronW / 2 + 0.15), 0.05, 0));
    }
    g.add(b.build('edge'));
  }
  return { group: g, mat };
}

export function mergeAll(list) { const m = mergeGeometries(list, false); list.forEach((x) => x.dispose()); return m; }

// Close-up grain tiled in world space over the court texture, so the ground stays crisp near the camera.
function surfaceDetail(mat, kind, w, l) {
  const tex = detailTexture(kind);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDetail = { value: tex };
    sh.fragmentShader = 'uniform sampler2D uDetail;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec2 wuv = vMapUv * vec2(${w.toFixed(1)}, ${l.toFixed(1)});
      float d1 = texture2D(uDetail, wuv * 0.55).r;
      float d2 = texture2D(uDetail, wuv.yx * 0.13 + 0.37).r;
      diffuseColor.rgb *= 0.52 + d1 * 0.62 + d2 * 0.34;
      ${kind === 'grass' ? `
      // Mown stripes catch the light differently from each end of the court.
      float stripe = sign(sin(wuv.y * 3.14159 / 2.4));
      diffuseColor.rgb *= 1.0 + stripe * clamp(normalize(vViewPosition).z, -1.0, 1.0) * 0.07;` : ''}`);
  };
  mat.customProgramCacheKey = () => 'surface_' + kind + w + l;
}

// ---------- Net ----------
export function net({ postColor = '#2f5d46', tapeColor = '#ffffff', netColor = '#1d1d22' } = {}) {
  const g = new THREE.Group();
  const tex = netTexture(); tex.repeat.set(C.POST_X * 2 / 0.045, 1 / 0.045);
  const w = C.POST_X * 2, segX = 48, segY = 6;
  const geo = new THREE.PlaneGeometry(w, 1, segX, segY);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), v = p.getY(i) + 0.5; // 0..1
    const top = netHeightAt(x) - 0.03;
    p.setY(i, 0.02 + v * (top - 0.02));
    p.setZ(i, Math.sin(v * Math.PI) * 0.03 * (1 - (x / w) ** 2 * 4));
  }
  geo.computeVertexNormals();
  const netMat = new THREE.MeshStandardMaterial({ map: tex, color: netColor, alphaTest: 0.35, transparent: false, side: THREE.DoubleSide, roughness: 0.9 });
  const mesh = new THREE.Mesh(geo, netMat); mesh.castShadow = true;
  g.add(mesh);
  const b = new Batch({ m: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.2 }), t: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }) });
  // Top tape follows the sag.
  const pts = []; for (let i = 0; i <= 24; i++) { const x = -C.POST_X + (i / 24) * w; pts.push(new THREE.Vector3(x, netHeightAt(x) - 0.02, 0)); }
  b.add('t', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.035, 6), tapeColor);
  b.add('t', new THREE.BoxGeometry(0.05, C.NET_H, 0.03), tapeColor, M(0, C.NET_H / 2, 0)); // centre strap
  b.add('t', new THREE.BoxGeometry(w, 0.03, 0.03), netColor, M(0, 0.03, 0));
  for (const s of [-1, 1]) {
    const x = s * C.POST_X;
    b.add('m', lathe([[0.0, 0], [0.09, 0], [0.09, 0.02], [0.055, 0.05], [0.05, C.POST_H], [0.065, C.POST_H + 0.02], [0.05, C.POST_H + 0.07], [0.0, C.POST_H + 0.08]], 20), postColor, M(x, 0, 0));
    b.add('m', new THREE.CylinderGeometry(0.03, 0.03, 0.12, 10), '#c9ccd2', M(x + s * 0.08, 0.75, 0, 0, 0, Math.PI / 2)); // winder
    b.add('m', new THREE.SphereGeometry(0.035, 10, 8), '#c9ccd2', M(x + s * 0.14, 0.75, 0));
  }
  g.add(b.build('net'));
  return g;
}

// ---------- Umpire chair, benches ----------
export function courtFurniture(b, theme) {
  const wood = theme.wood || '#c08a55', metal = theme.metal || '#e8e8ea', acc = theme.accent || '#2f7d5a', acc2 = theme.accent2 || '#ffffff';
  const ux = -(C.POST_X + 1.0);
  // Umpire chair: legs, ladder, seat, umbrella.
  for (const [dx, dz] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) {
    b.add('metal', new THREE.CylinderGeometry(0.035, 0.045, 2.0, 8), metal, M(ux + dx * 0.8, 1.0, dz * 0.8, dz * 0.08, 0, -dx * 0.12));
  }
  for (let i = 0; i < 6; i++) b.add('metal', new THREE.CylinderGeometry(0.02, 0.02, 0.62, 6), metal, M(ux - 0.34, 0.25 + i * 0.3, 0, Math.PI / 2, 0, 0));
  b.add('matte', new RoundedBoxGeometry(0.8, 0.12, 0.8, 2, 0.04), wood, M(ux, 2.0, 0));
  b.add('matte', new RoundedBoxGeometry(0.1, 0.6, 0.8, 2, 0.04), wood, M(ux - 0.38, 2.35, 0));
  b.add('matte', new RoundedBoxGeometry(0.85, 0.45, 0.05, 2, 0.02), acc, M(ux, 1.7, 0.42));
  b.add('matte', new RoundedBoxGeometry(0.85, 0.45, 0.05, 2, 0.02), acc, M(ux, 1.7, -0.42));
  b.add('metal', new THREE.CylinderGeometry(0.025, 0.025, 1.6, 6), metal, M(ux - 0.38, 2.9, 0));
  umbrella(b, ux - 0.38, 3.6, 0, 1.0, [acc, acc2], 10);
  // Players' benches with towels, bottles and kit bags.
  for (const s of [-1, 1]) {
    const bx = C.POST_X + 1.3, bz = s * 1.6;
    b.add('matte', new RoundedBoxGeometry(0.5, 0.08, 1.8, 2, 0.03), wood, M(bx, 0.45, bz));
    b.add('matte', new RoundedBoxGeometry(0.08, 0.45, 1.8, 2, 0.03), wood, M(bx + 0.24, 0.75, bz));
    for (const dz of [-0.75, 0.75]) b.add('metal', new RoundedBoxGeometry(0.45, 0.42, 0.05, 1, 0.02), metal, M(bx, 0.22, bz + dz));
    b.add('cloth', new RoundedBoxGeometry(0.45, 0.03, 0.4, 1, 0.01), s > 0 ? '#ffffff' : '#ffe08a', M(bx, 0.5, bz + 0.4, 0, 0.2, 0));
    b.add('cloth', new RoundedBoxGeometry(0.04, 0.3, 0.38, 1, 0.01), s > 0 ? '#ffffff' : '#ffe08a', M(bx - 0.26, 0.37, bz + 0.4));
    for (let i = 0; i < 2; i++) {
      const c = i ? '#5bc0ff' : '#ff8a5b';
      b.add('gloss', new THREE.CylinderGeometry(0.035, 0.035, 0.2, 10), c, M(bx - 0.1 - i * 0.1, 0.6, bz - 0.5));
      b.add('gloss', new THREE.CylinderGeometry(0.02, 0.03, 0.04, 8), '#ffffff', M(bx - 0.1 - i * 0.1, 0.72, bz - 0.5));
    }
    b.add('matte', new RoundedBoxGeometry(0.85, 0.28, 0.3, 3, 0.1), s > 0 ? '#3b6fd8' : '#ef6c3a', M(bx - 0.65, 0.14, bz, 0, 0.3, 0));
    b.add('matte', new RoundedBoxGeometry(0.75, 0.05, 0.05, 1, 0.02), '#333', M(bx - 0.65, 0.3, bz, 0, 0.3, 0));
    // Ball basket.
    b.add('metal', lathe([[0.18, 0], [0.22, 0.4], [0.23, 0.42]], 16).toNonIndexed(), '#888', M(bx - 0.6, 0, bz + 1.4));
    for (let i = 0; i < 9; i++) b.add('matte', new THREE.SphereGeometry(0.06, 10, 8), '#d8f24a', M(bx - 0.6 + Math.cos(i * 2.4) * 0.1, 0.36 + (i % 3) * 0.04, bz + 1.4 + Math.sin(i * 2.4) * 0.1));
  }
}

// A beach-style umbrella with alternating coloured panels and scalloped edge.
export function umbrella(b, x, y, z, r, colors, n = 8, bucket = 'matte') {
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    const g = new THREE.BufferGeometry();
    const tip = [0, 0.32 * r, 0];
    const p0 = [Math.cos(a0) * r, 0, Math.sin(a0) * r], p1 = [Math.cos(a1) * r, 0, Math.sin(a1) * r];
    const am = (a0 + a1) / 2;
    const pm = [Math.cos(am) * r * 0.96, 0.05 * r, Math.sin(am) * r * 0.96];
    g.setAttribute('position', new THREE.Float32BufferAttribute([...tip, ...pm, ...p0, ...tip, ...p1, ...pm, ...pm, ...p1, ...p0], 3));
    g.computeVertexNormals();
    // Keep normals pointing up so both sides shade softly.
    const nn = g.attributes.normal; for (let k = 0; k < nn.count; k++) if (nn.getY(k) < 0) nn.setXYZ(k, -nn.getX(k), -nn.getY(k), -nn.getZ(k));
    b.add(bucket, g, colors[i % colors.length], M(x, y, z));
    // Scallop flap.
    b.add(bucket, new THREE.CircleGeometry(r * 0.2, 8, 0, Math.PI), colors[i % colors.length], M(x + Math.cos(am) * r * 0.93, y - 0.02, z + Math.sin(am) * r * 0.93, 0, -am + Math.PI / 2, Math.PI));
  }
  b.add('gloss', new THREE.SphereGeometry(0.05 * r + 0.02, 8, 6), colors[0], M(x, y + 0.33 * r, z));
}

// ---------- Grandstand ----------
// Local frame: front row faces +Z. Returns seat transforms in world space.
export function grandstand(b, { x = 0, z = 0, ry = 0, length = 20, rows = 7, depth = 0.85, rise = 0.42, base = 0.6, theme = {}, roof = true, seatPattern = null, banner = null, group = null }) {
  const mt = M(x, 0, z, 0, ry, 0);
  const T = (lx, ly, lz, rx = 0, rry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().multiplyMatrices(mt, M(lx, ly, lz, rx, rry, rz, sx, sy, sz));
  const riser = theme.riser || '#e9e3d6', trim = theme.trim || '#2f6f52', seatC = theme.seats || ['#e2574c', '#f7f2e4'];
  const seats = [];
  const totalD = rows * depth;
  // Front wall.
  b.add('matte', new RoundedBoxGeometry(length + 0.4, base + 0.2, 0.25, 2, 0.06), trim, T(0, (base + 0.2) / 2, 0.1));
  for (let r = 0; r < rows; r++) {
    const top = base + rise * (r + 1);
    const zr = -r * depth - depth / 2;
    b.add('matte', new RoundedBoxGeometry(length, top, depth + 0.02, 2, 0.04), r % 2 ? riser : shade(riser, -0.05), T(0, top / 2, zr));
    b.add('matte', new THREE.BoxGeometry(length, 0.04, 0.06), shade(riser, -0.2), T(0, top + 0.01, zr + depth / 2 - 0.03));
    const n = Math.floor((length - 1.4) / 0.62);
    for (let i = 0; i < n; i++) {
      const sx = -((n - 1) * 0.62) / 2 + i * 0.62;
      if (Math.abs(sx) < 0.5 && length > 14) continue; // centre aisle
      const c = seatPattern ? seatPattern(i, r, n, rows) : seatC[(i + r) % seatC.length];
      b.add('gloss', new RoundedBoxGeometry(0.48, 0.08, 0.42, 2, 0.03), c, T(sx, top + 0.22, zr + 0.08));
      b.add('gloss', new RoundedBoxGeometry(0.48, 0.42, 0.07, 2, 0.03), c, T(sx, top + 0.45, zr - 0.15, -0.15));
      b.add('metal', new THREE.CylinderGeometry(0.025, 0.03, 0.2, 6), '#8d939c', T(sx, top + 0.1, zr + 0.05));
      seats.push({ m: T(sx, top + 0.26, zr + 0.06), ry });
    }
  }
  // Centre aisle steps + handrail.
  if (length > 14) {
    for (let r = 0; r < rows * 2; r++) {
      const h = base + (rise / 2) * (r + 1);
      b.add('matte', new THREE.BoxGeometry(0.9, 0.06, depth / 2), shade(riser, -0.12), T(0, h, -r * depth / 2 - depth / 4 + 0.1));
    }
    const hp = [new THREE.Vector3(0, base + 1.0, 0.1), new THREE.Vector3(0, base + rise * rows + 1.0, -totalD + 0.2)];
    b.add('metal', taperTube(hp.map((p) => p.clone().applyMatrix4(mt)), 0.03, 6, 4), '#c9ced6');
  }
  // Side walls.
  for (const s of [-1, 1]) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0); shape.lineTo(0, base + 0.5); shape.lineTo(totalD, base + rise * rows + 0.8); shape.lineTo(totalD, 0); shape.lineTo(0, 0);
    const eg = new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
    b.add('matte', eg, trim, T(s * (length / 2 + 0.11) - 0.11, 0, 0.1, 0, Math.PI / 2, 0));
  }
  // Back wall.
  b.add('matte', new RoundedBoxGeometry(length + 0.4, base + rise * rows + 1.2, 0.25, 2, 0.06), shade(trim, -0.08), T(0, (base + rise * rows + 1.2) / 2, -totalD - 0.1));
  if (roof) {
    const topY = base + rise * rows + 3.4;
    const roofC = theme.roof || [trim, '#f6f1e4'];
    const nP = Math.max(2, Math.round(length / 6));
    for (let i = 0; i <= nP; i++) {
      const px = -length / 2 + (i / nP) * length;
      b.add('metal', new THREE.CylinderGeometry(0.09, 0.11, topY, 10), theme.post || '#f4f4f4', T(px, topY / 2, -totalD - 0.05));
      b.add('metal', taperTube([new THREE.Vector3(px, topY - 0.1, -totalD - 0.05), new THREE.Vector3(px, topY + 0.25, -totalD * 0.5), new THREE.Vector3(px, topY + 0.1, 0.6)].map((p) => p.applyMatrix4(mt)), 0.07, 6, 10), theme.post || '#f4f4f4');
    }
    // Striped canopy panels and scalloped valance.
    const stripes = Math.round(length / 1.2);
    for (let i = 0; i < stripes; i++) {
      const sx = -length / 2 + (i + 0.5) * (length / stripes);
      const c = roofC[i % roofC.length];
      const panel = new THREE.PlaneGeometry(length / stripes + 0.01, totalD + 1.0, 1, 6);
      const pp = panel.attributes.position;
      for (let k = 0; k < pp.count; k++) { const yy = pp.getY(k); const t = (yy + (totalD + 1) / 2) / (totalD + 1); pp.setZ(k, Math.sin(t * Math.PI) * 0.25); }
      panel.computeVertexNormals();
      b.add('cloth', panel, c, T(sx, topY + 0.25, -totalD / 2 + 0.05, -Math.PI / 2 - 0.08, 0, 0));
      b.add('cloth', new THREE.CircleGeometry(length / stripes / 2, 10, Math.PI, Math.PI), c, T(sx, topY + 0.12, 0.62, 0, 0, 0));
    }
    // Pennant flags along the roof ridge.
    for (let i = 0; i <= nP; i += 1) {
      const px = -length / 2 + (i / nP) * length;
      b.add('metal', new THREE.CylinderGeometry(0.025, 0.025, 1.6, 6), '#ffffff', T(px, topY + 1.1, -totalD * 0.5));
      if (group) group.add(flag(new THREE.Vector3(px, topY + 1.7, -totalD * 0.5).applyMatrix4(mt), roofC[i % roofC.length], 0.9, 0.55, ry));
    }
  }
  if (banner && group) {
    const bm = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(length - 1, 12), 0.6), new THREE.MeshStandardMaterial({ map: banner, roughness: 0.6 }));
    bm.applyMatrix4(T(0, base / 2 + 0.12, 0.24));
    group.add(bm);
  }
  return seats;
}

// ---------- Flags & bunting ----------
const flagMat = swayFlag(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }));
function swayFlag(m) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.time; sh.uniforms.uWind = U.wind;
    sh.vertexShader = 'uniform float uTime; uniform vec2 uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float k = max(0.0, position.x);
      float sp = 4.0 + length(uWind) * 3.0;
      transformed.z += sin(uTime * sp - position.x * 4.0 + position.y) * 0.12 * k;
      transformed.y += sin(uTime * sp * 0.7 - position.x * 3.0) * 0.03 * k;`);
  };
  m.customProgramCacheKey = () => 'flagwave';
  return m;
}
export function flag(pos, color, w = 1, h = 0.6, ry = 0) {
  const g = new THREE.PlaneGeometry(w, h, 10, 3); g.translate(w / 2, 0, 0);
  const c = col(color), c2 = col(color).offsetHSL(0, 0, 0.15);
  const pg = prep(g, (p) => (p.y > 0 ? c2 : c));
  const m = new THREE.Mesh(pg, flagMat);
  m.position.copy(pos); m.rotation.y = ry + Math.PI / 2 + 0.4;
  return m;
}

export function bunting(b, a, c, colors, sag = 0.6, spacing = 0.45) {
  const pts = catenary(a, c, sag, 40);
  const curve = new THREE.CatmullRomCurve3(pts);
  b.add('matte', new THREE.TubeGeometry(curve, 40, 0.012, 4), '#f5f0e6');
  const len = curve.getLength(); const n = Math.floor(len / spacing);
  const dir = c.clone().sub(a).setY(0).normalize();
  const ry = Math.atan2(dir.x, dir.z) + Math.PI / 2;
  for (let i = 1; i < n; i++) {
    const p = curve.getPointAt(i / n);
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.15, 0, 0, 0.15, 0, 0, 0, -0.32, 0], 3));
    tri.computeVertexNormals();
    b.add('cloth', tri, colors[i % colors.length], M(p.x, p.y, p.z, 0, ry, 0));
  }
}

// ---------- Floodlights ----------
export class Floodlights {
  constructor(group, b, spots, { color = '#fff4dc', mastColor = '#dfe3ea' } = {}) {
    this.lampMat = new THREE.MeshStandardMaterial({ color: '#cfd3d8', emissive: color, emissiveIntensity: 0, roughness: 0.3 });
    b.mats.lamp = this.lampMat;
    this.lights = []; this.glows = [];
    const sprite = glowSprite('rgba(255,248,225,1)');
    for (const s of spots) {
      const h = s.h || 16;
      // Lattice mast: four tapering legs with zig-zag braces.
      const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (const [lx, lz] of legs) {
        b.add('metal', taperTube([new THREE.Vector3(s.x + lx * 0.6, 0, s.z + lz * 0.6), new THREE.Vector3(s.x + lx * 0.18, h, s.z + lz * 0.18)], 0.05, 5, 2), mastColor);
      }
      for (let k = 0; k < 10; k++) {
        const y0 = (k / 10) * h, y1 = ((k + 1) / 10) * h;
        const w0 = 0.6 - (0.42 * k) / 10, w1 = 0.6 - (0.42 * (k + 1)) / 10;
        for (let e = 0; e < 4; e++) {
          const [ax, az] = legs[e], [bx, bz] = legs[(e + 1) % 4];
          const p0 = new THREE.Vector3(s.x + ax * w0, y0, s.z + az * w0), p1 = new THREE.Vector3(s.x + bx * w1, y1, s.z + bz * w1);
          b.add('metal', taperTube([p0, p1], 0.02, 4, 1), mastColor);
        }
      }
      // Lamp head faces the court centre.
      const yaw = Math.atan2(-s.x, -s.z);
      const pitch = Math.atan2(h, Math.hypot(s.x, s.z) * 0.9);  // aim the lamp head down at the court
      const hm = M(s.x, h + 0.9, s.z, pitch, yaw, 0);
      b.add('metal', new RoundedBoxGeometry(3.2, 1.9, 0.35, 2, 0.08), '#5a6170', hm);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
        b.add('lamp', new THREE.CylinderGeometry(0.28, 0.32, 0.12, 16), '#ffffff', new THREE.Matrix4().multiplyMatrices(hm, M(-1.17 + i * 0.78, -0.6 + j * 0.6, 0.2, Math.PI / 2, 0, 0)));
      }
      b.add('metal', new RoundedBoxGeometry(1.0, 0.1, 1.0, 1, 0.03), mastColor, M(s.x, h, s.z));
      const head = new THREE.Vector3(0, 0, 0.6).applyMatrix4(hm);
      const sp = new THREE.SpotLight(color, 0, 0, Math.PI / 4.2, 0.7, 1.2);
      sp.position.copy(head); sp.target.position.set(s.x * 0.1, 0, s.z * 0.15);
      group.add(sp, sp.target);
      this.lights.push(sp);
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprite, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      gl.position.copy(head); gl.scale.setScalar(4.5);
      group.add(gl); this.glows.push(gl);
    }
    this.level = -1;
  }
  update(night) {
    if (Math.abs(night - this.level) < 0.005) return;
    this.level = night;
    this.lampMat.emissiveIntensity = night * 4;
    for (const l of this.lights) { l.intensity = night * night * 150; l.visible = night > 0.02; } // unlit spots cost nothing
    for (const g of this.glows) { g.material.opacity = night * 0.5; g.visible = night > 0.02; }
  }
}

// ---------- Scoreboard with a live canvas screen ----------
export class Scoreboard {
  constructor(group, b, { x, y, z, ry = 0, w = 6, h = 3, frame = '#2e5d47', trim = '#f5c542', title = 'RALLY PALS' }) {
    this.canvas = canvas(512, 256); this.ctx = this.canvas.getContext('2d');
    this.tex = toTex(this.canvas, { wrap: false }); this.title = title; this.trim = trim;
    const mt = M(x, y, z, 0, ry, 0);
    b.add('matte', new RoundedBoxGeometry(w + 0.6, h + 0.9, 0.5, 3, 0.15), frame, mt);
    b.add('gloss', new RoundedBoxGeometry(w + 0.75, 0.2, 0.6, 2, 0.08), trim, new THREE.Matrix4().multiplyMatrices(mt, M(0, (h + 0.9) / 2, 0)));
    for (const s of [-1, 1]) b.add('metal', new THREE.CylinderGeometry(0.16, 0.2, y, 10), '#8e96a3', new THREE.Matrix4().multiplyMatrices(mt, M(s * w * 0.35, -y / 2, -0.1)));
    // Little decorative stars on top.
    for (const s of [-1, 0, 1]) b.add('gloss', starGeo(0.35, 0.15, 0.1), trim, new THREE.Matrix4().multiplyMatrices(mt, M(s * (w * 0.3), (h + 0.9) / 2 + 0.5, 0)));
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false }));
    screen.applyMatrix4(new THREE.Matrix4().multiplyMatrices(mt, M(0, -0.15, 0.26)));
    group.add(screen);
    this.draw({ names: ['Player 1', 'Player 2'], line: ['0', '0'], sub: ['', ''], msg: 'Welcome!' });
  }
  draw({ names, line, sub, msg, colors = ['#4aa3ff', '#ff9a3d'] }) {
    const c = this.ctx;
    c.fillStyle = '#10161f'; c.fillRect(0, 0, 512, 256);
    // LED dot texture.
    c.fillStyle = 'rgba(255,255,255,0.03)'; for (let y = 0; y < 256; y += 4) for (let x = (y / 4) % 2 * 2; x < 512; x += 4) c.fillRect(x, y, 2, 2);
    c.font = '800 26px ui-rounded, "Arial Rounded MT Bold", sans-serif'; c.textAlign = 'center';
    c.fillStyle = this.trim; c.fillText(this.title, 256, 34);
    for (let i = 0; i < 2; i++) {
      const y = 92 + i * 70;
      c.fillStyle = colors[i]; c.beginPath(); c.roundRect(16, y - 30, 12, 44, 6); c.fill();
      c.textAlign = 'left'; c.font = '800 34px ui-rounded, sans-serif'; c.fillStyle = '#fff';
      c.fillText(names[i].slice(0, 12), 40, y + 4);
      c.textAlign = 'right'; c.fillStyle = '#ffe66d'; c.font = '900 44px ui-rounded, sans-serif';
      c.fillText(line[i], 490, y + 8);
      if (sub[i]) { c.font = '700 26px ui-rounded, sans-serif'; c.fillStyle = '#9fd7ff'; c.fillText(sub[i], 400, y + 6); }
    }
    c.textAlign = 'center'; c.font = '700 22px ui-rounded, sans-serif'; c.fillStyle = '#ffffff';
    c.fillText(msg || '', 256, 240);
    this.tex.needsUpdate = true;
  }
}

export function starGeo(ro = 0.5, ri = 0.22, d = 0.12) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2; const r = i % 2 ? ri : ro; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
  g.translate(0, 0, -d / 2);
  return g;
}

// Perimeter boards with sponsor banners around the run-off.
export function perimeterBoards(group, b, banners, { w = C.APRON_W, l = C.APRON_L, h = 0.9, frame = '#21523b', gapZ = 0 } = {}) {
  const segs = [];
  for (const s of [-1, 1]) {
    segs.push({ x: 0, z: s * (l / 2 + 0.3), len: w, ry: s > 0 ? Math.PI : 0 });
    segs.push({ x: s * (w / 2 + 0.3), z: -l / 4 - 1, len: l / 2 - 3, ry: s > 0 ? -Math.PI / 2 : Math.PI / 2 });
    segs.push({ x: s * (w / 2 + 0.3), z: l / 4 + 1, len: l / 2 - 3, ry: s > 0 ? -Math.PI / 2 : Math.PI / 2 });
  }
  let k = 0;
  for (const sg of segs) {
    const n = Math.max(1, Math.round(sg.len / 6));
    for (let i = 0; i < n; i++) {
      const off = -sg.len / 2 + (i + 0.5) * (sg.len / n);
      const m = M(sg.x, h / 2, sg.z, 0, sg.ry, 0);
      const local = new THREE.Matrix4().multiplyMatrices(m, M(off, 0, 0));
      b.add('matte', new RoundedBoxGeometry(sg.len / n - 0.08, h, 0.12, 2, 0.04), frame, local);
      const tm = new THREE.Mesh(new THREE.PlaneGeometry(sg.len / n - 0.3, h - 0.2), new THREE.MeshStandardMaterial({ map: banners[k++ % banners.length], roughness: 0.55 }));
      tm.applyMatrix4(new THREE.Matrix4().multiplyMatrices(local, M(0, 0, 0.065)));
      tm.receiveShadow = true;
      group.add(tm);
    }
  }
}

// ---------- Terrain ----------
export function terrain({ size = 400, segs = 160, height, color, detail = true, roughness = 0.95 }) {
  const g = new THREE.PlaneGeometry(size, size, segs, segs);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const cols = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const y = height(x, z);
    p.setY(i, y);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const r = color(p.getX(i), p.getY(i), p.getZ(i), n.getY(i));
    c.set(r); cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, map: detail ? detailNoise(256, 5) : null });
  if (mat.map) mat.map.repeat.set(size / 6, size / 6);
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  return mesh;
}

// ---------- Grass tufts & flowers ----------
function tuftGeo(blades = 7, h = 0.28, c0 = '#2f6e2a', c1 = '#9ed65c') {
  const pos = [], nor = [], colA = [];
  const r = rng(77);
  const a = col(c0), bcol = col(c1);
  for (let i = 0; i < blades; i++) {
    const ang = (i / blades) * Math.PI * 2 + r() * 0.6;
    const lean = 0.25 + r() * 0.35, hh = h * (0.6 + r() * 0.6), w = 0.028;
    const dx = Math.cos(ang), dz = Math.sin(ang);
    const px = -dz, pz = dx;
    const seg = 2;
    for (let s = 0; s < seg; s++) {
      const t0 = s / seg, t1 = (s + 1) / seg;
      const P = (t, side) => {
        const ww = w * (1 - t) * side;
        return [dx * lean * t * t * hh + px * ww + dx * 0.02, hh * t, dz * lean * t * t * hh + pz * ww + dz * 0.02];
      };
      const q = [P(t0, -1), P(t0, 1), P(t1, -1), P(t1, 1)];
      for (const idx of [0, 1, 2, 2, 1, 3]) {
        pos.push(...q[idx]);
        nor.push(dx * 0.3, 0.9, dz * 0.3);
        const t = idx < 2 ? t0 : t1;
        const cc = a.clone().lerp(bcol, t);
        colA.push(cc.r, cc.g, cc.b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colA, 3));
  return g;
}

// Split instances into spatial chunks so off-screen patches are culled.
function chunked(geo, mat, items, cell = 28, opts = {}) {
  const g = new THREE.Group();
  const buckets = new Map();
  for (const it of items) { const k = Math.floor(it.x / cell) + ',' + Math.floor(it.z / cell); (buckets.get(k) || buckets.set(k, []).get(k)).push(it); }
  for (const list of buckets.values()) g.add(instanced(geo, mat, list, opts));
  return g;
}

export function grassField({ count = 6000, area = 120, height, exclude, seed = 3, colors = ['#2f6e2a', '#9ed65c'], scale = [0.8, 1.6] }) {
  const r = rng(seed);
  const items = [];
  let tries = 0;
  while (items.length < count && tries++ < count * 6) {
    const x = (r() - 0.5) * area, z = (r() - 0.5) * area;
    if (exclude(x, z)) continue;
    const s = r.range(scale[0], scale[1]);
    items.push({ x, y: height(x, z) - 0.02, z, ry: r() * 6.28, s, color: new THREE.Color().setHSL(0.24 + r() * 0.06, 0.5 + r() * 0.2, 0.45 + r() * 0.15) });
  }
  const mat = swayed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), 0.12, 'instance');
  return chunked(tuftGeo(7, 0.3, colors[0], colors[1]), mat, items);
}

export function flowerField({ count = 900, area = 100, height, exclude, colors = ['#ff6fa8', '#ffd84a', '#ffffff', '#b28cff', '#ff8a4a'], seed = 4 }) {
  const r = rng(seed);
  const items = [];
  let tries = 0;
  while (items.length < count && tries++ < count * 8) {
    // Clumped distribution.
    const x = (r() - 0.5) * area, z = (r() - 0.5) * area;
    if (fbm2(x * 0.08 + 9, z * 0.08) < 0.05 || exclude(x, z)) continue;
    items.push({ x, y: height(x, z), z, ry: r() * 6.28, s: r.range(0.8, 1.3), color: r.pick(colors) });
  }
  const stem = new THREE.Group();
  const stemB = [];
  stemB.push(prep(new THREE.CylinderGeometry(0.008, 0.012, 0.32, 3, 1, true), '#3e8a35', M(0, 0.16, 0)));
  stemB.push(prep(new THREE.SphereGeometry(0.035, 6, 4), '#ffcf3a', M(0, 0.34, 0, 0, 0, 0, 1, 0.6, 1)));
  stemB.push(prep(new THREE.CircleGeometry(0.045, 5), '#4c9a3e', M(0.04, 0.1, 0, -1.1, 0.4, 0)));
  const stemGeo = mergeAll(stemB);
  const petals = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    petals.push(prep(new THREE.CircleGeometry(0.04, 6), '#ffffff', M(Math.cos(a) * 0.05, 0.335, Math.sin(a) * 0.05, -Math.PI / 2 + 0.35, -a + Math.PI / 2, 0, 1, 1.4, 1)));
  }
  const petalGeo = mergeAll(petals);
  const sm = swayed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), 0.1, 'instance');
  const pm = swayed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), 0.1, 'instance');
  stem.add(chunked(stemGeo, sm, items.map((i) => ({ ...i, color: undefined }))));
  stem.add(chunked(petalGeo, pm, items));
  return stem;
}

// ---------- Trees ----------
// Each kind returns { trunk, crown } geometries with baked vertex colours.
export function treeGeo(kind, seed = 1, opts = {}) {
  const r = rng(seed * 17 + 3);
  const det = opts.lod ? 1 : 2;
  const trunk = [], crown = [];
  if (kind === 'round' || kind === 'blossom' || kind === 'autumn') {
    const h = r.range(3.2, 4.4);
    const bend = new THREE.Vector3(r.range(-0.4, 0.4), 0, r.range(-0.4, 0.4));
    const pts = [new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(bend.x * 0.3, h * 0.4, bend.z * 0.3), bend.clone().setY(h)];
    trunk.push(prep(taperTube(pts, (t) => 0.32 - t * 0.2, 9, 10), painted('#7a5236', 0.12, 3)));
    // Root flare.
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + r(); trunk.push(prep(taperTube([new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(Math.cos(a) * 0.5, -0.05, Math.sin(a) * 0.5)], (t) => 0.16 - t * 0.12, 6, 4), '#6e4a31')); }
    const nB = r.int(3, 4);
    const tips = [];
    for (let i = 0; i < nB; i++) {
      const a = (i / nB) * Math.PI * 2 + r();
      const s = new THREE.Vector3(bend.x * 0.6, h * r.range(0.55, 0.8), bend.z * 0.6);
      const e = s.clone().add(new THREE.Vector3(Math.cos(a) * r.range(1.0, 1.6), r.range(0.8, 1.4), Math.sin(a) * r.range(1.0, 1.6)));
      trunk.push(prep(taperTube([s, s.clone().lerp(e, 0.5).add(new THREE.Vector3(0, 0.2, 0)), e], (t) => 0.13 - t * 0.08, 6, 6), '#7a5236'));
      tips.push(e);
    }
    tips.push(bend.clone().setY(h + 0.6));
    const base = kind === 'blossom' ? ['#f7a6c8', '#ffd9ea'] : kind === 'autumn' ? ['#d9772b', '#ffc04a'] : ['#3f8f3a', '#9fd65a'];
    const cA = col(base[0]), cB = col(base[1]);
    for (const tp of tips) {
      const nn = r.int(2, 3);
      for (let k = 0; k < nn; k++) {
        const rad = r.range(1.0, 1.5);
        const c = tp.clone().add(new THREE.Vector3(r.range(-0.6, 0.6), r.range(-0.2, 0.5), r.range(-0.6, 0.6)));
        crown.push(prep(blob(rad, det, 0.22, 1.8, r() * 99, [1, 0.85, 1]), (p, n) => {
          const t = clamp((p.y - c.y + rad) / (rad * 2), 0, 1) * 0.7 + clamp(n.y, 0, 1) * 0.3;
          const sp = kind === 'blossom' && noise2(p.x * 7, p.z * 7 + p.y * 5) > 0.45 ? 0.35 : 0;
          return cA.clone().lerp(cB, t).offsetHSL(0, 0, -0.12 * (1 - t) + sp * 0.5);
        }, M(c.x, c.y, c.z)));
      }
    }
  } else if (kind === 'pine' || kind === 'snowpine') {
    const h = r.range(6, 9);
    trunk.push(prep(new THREE.CylinderGeometry(0.12, 0.3, h * 0.5, 8), painted('#5b3b26', 0.1, 4), M(0, h * 0.25 - 0.1, 0)));
    const tiers = 5;
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers;
      const rad = (1 - t) * 2.3 + 0.5, y0 = h * 0.18 + t * h * 0.72, th = h * 0.32;
      const prof = [];
      const ksteps = opts.lod ? 3 : 6;
      for (let k = 0; k <= ksteps; k++) { const u = k / ksteps; prof.push([rad * (1 - u) * (1 + (u < 0.15 ? -0.15 * (1 - u / 0.15) : 0)), th * u - (u < 0.2 ? 0.15 * (1 - u / 0.2) : 0)]); }
      prof.unshift([0.01, -0.12]);
      const g = lathe(prof, opts.lod ? 9 : 14);
      const pp = g.attributes.position;
      for (let k = 0; k < pp.count; k++) { const x = pp.getX(k), z = pp.getZ(k), y = pp.getY(k); const a = Math.atan2(z, x); const w = 1 + Math.sin(a * 7 + i) * 0.08 * (1 - y / th); pp.setX(k, x * w); pp.setZ(k, z * w); }
      g.computeVertexNormals();
      const dark = col('#1f5a3a'), light = col('#4f9a5a'), snowC = col('#f4f8ff');
      crown.push(prep(g, (p, n) => {
        const base = dark.clone().lerp(light, clamp((p.y - y0) / th, 0, 1) * 0.6 + n.y * 0.2);
        if (kind === 'snowpine' && n.y > 0.45 && noise2(p.x * 3, p.z * 3 + p.y) > -0.25) return snowC;
        return base;
      }, M(0, y0, 0, 0, r() * 6, 0)));
    }
  } else if (kind === 'palm') {
    const h = r.range(6, 8.5), lean = r.range(0.8, 1.8), dir = r() * Math.PI * 2;
    const top = new THREE.Vector3(Math.cos(dir) * lean, h, Math.sin(dir) * lean);
    const pts = [new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(top.x * 0.15, h * 0.45, top.z * 0.15), top];
    const curve = new THREE.CatmullRomCurve3(pts);
    trunk.push(prep(taperTube(curve, (t) => (0.26 - t * 0.1) * (1 + 0.12 * Math.max(0, Math.sin(t * 70))), 10, 60), (p) => {
      const ring = Math.sin(p.y * 9) > 0.6;
      return ring ? '#8b6a44' : '#a98558';
    }));
    for (let i = 0; i < 3; i++) trunk.push(prep(new THREE.SphereGeometry(0.17, 10, 8), '#6b4a2a', M(top.x + Math.cos(i * 2.1) * 0.2, h - 0.25, top.z + Math.sin(i * 2.1) * 0.2)));
    const nF = 9;
    for (let i = 0; i < nF; i++) {
      const a = (i / nF) * Math.PI * 2 + r() * 0.3;
      const len = r.range(3.2, 4.2), up = r.range(0.3, 0.9);
      const pos = [], cols = [];
      const spine = (t) => new THREE.Vector3(Math.cos(a) * len * t, up * t * 2 - t * t * (up * 2 + 1.6), Math.sin(a) * len * t);
      const side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
      const cD = col('#2f7a35'), cL = col('#7cc957');
      const segs = 14;
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs, t1 = (s + 1) / segs;
        const p0 = spine(t0), p1 = spine(t1);
        const wl = Math.sin(t0 * Math.PI) * 0.9 + 0.1;
        for (const sd of [-1, 1]) {
          const tip = p0.clone().add(side.clone().multiplyScalar(sd * wl)).add(new THREE.Vector3(0, -0.35 * wl, 0)).lerp(p1, 0.45);
          pos.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, tip.x, tip.y, tip.z);
          const cc = cD.clone().lerp(cL, t0 * 0.7 + 0.2);
          for (let q = 0; q < 3; q++) cols.push(cc.r, cc.g, cc.b);
        }
      }
      const fg = new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      fg.computeVertexNormals();
      const nn = fg.attributes.normal; for (let k = 0; k < nn.count; k++) if (nn.getY(k) < 0) nn.setXYZ(k, -nn.getX(k), -nn.getY(k), -nn.getZ(k));
      const pg = prep(fg, (p, n, k) => new THREE.Color(cols[k * 3], cols[k * 3 + 1], cols[k * 3 + 2]), M(top.x, top.y, top.z));
      crown.push(pg);
    }
  } else if (kind === 'gumdrop') {
    const h = r.range(2.4, 3.4);
    const stripeA = col('#ffffff'), stripeB = col(opts.stripe || '#ff5a7a');
    trunk.push(prep(new THREE.CylinderGeometry(0.16, 0.2, h, 16, 12), (p) => (Math.sin(Math.atan2(p.z, p.x) * 2 + p.y * 6) > 0 ? stripeA : stripeB), M(0, h / 2, 0)));
    const rad = r.range(1.3, 1.8);
    const prof = [[0.01, 0]]; for (let k = 0; k <= 10; k++) { const a = (k / 10) * Math.PI / 2; prof.push([Math.cos(a) * rad, Math.sin(a) * rad * 1.15 + 0.1]); }
    prof.splice(1, 0, [rad * 0.98, 0.0]);
    const g = lathe(prof, 28);
    const pp = g.attributes.position;
    for (let k = 0; k < pp.count; k++) { const x = pp.getX(k), y = pp.getY(k), z = pp.getZ(k); const nz = noise2(x * 5 + seed, z * 5 + y * 5) * 0.03; pp.setXYZ(k, x * (1 + nz), y, z * (1 + nz)); }
    g.computeVertexNormals();
    crown.push(prep(g, (p) => new THREE.Color().setHSL(0, 0, 0.88 + noise2(p.x * 20, p.y * 20 + p.z * 20) * 0.12), M(0, h - 0.2, 0)));
  } else if (kind === 'lollipop') {
    const h = r.range(3, 4.2);
    trunk.push(prep(new THREE.CylinderGeometry(0.07, 0.08, h, 10), '#fffaf2', M(0, h / 2, 0)));
    const rad = r.range(0.9, 1.3);
    const g = new THREE.CylinderGeometry(rad, rad, 0.3, 40, 1);
    crown.push(prep(g, (p, n) => {
      if (Math.abs(n.y) < 0.5) return '#ffffff';
      const a = Math.atan2(p.z, p.x), d = Math.hypot(p.x, p.z);
      return Math.sin(a * 1 + d * 9) > 0 ? '#ffffff' : '#bbbbbb';
    }, M(0, h + rad * 0.9, 0, Math.PI / 2, r() * 6, 0)));
    crown.push(prep(new THREE.TorusGeometry(rad, 0.08, 8, 40), '#ffffff', M(0, h + rad * 0.9, 0, 0, 0, 0)));
  } else if (kind === 'bush') {
    const cA = col(opts.dark || '#2f7a35'), cB = col(opts.light || '#86c95a');
    for (let k = 0; k < 4; k++) {
      const rad = r.range(0.5, 0.8);
      const c = new THREE.Vector3(r.range(-0.6, 0.6), rad * 0.6, r.range(-0.6, 0.6));
      crown.push(prep(blob(rad, det, 0.25, 2, r() * 50), (p, n) => cA.clone().lerp(cB, clamp(p.y / 1.4, 0, 1) * 0.7 + n.y * 0.25), M(c.x, c.y, c.z)));
    }
    if (opts.berries) for (let k = 0; k < 10; k++) { const a = r() * 6.28; crown.push(prep(new THREE.SphereGeometry(0.06, 6, 4), opts.berries, M(Math.cos(a) * 0.8, r.range(0.4, 1.1), Math.sin(a) * 0.8))); }
  }
  const out = {};
  if (trunk.length) out.trunk = mergeAll(trunk);
  if (crown.length) out.crown = mergeAll(crown);
  return out;
}

// Place many trees using instancing. specs: [{x,z,y,s,ry,tint}]
export function forest(kind, specs, { variants = 3, seed = 1, shadow = true, opts = {}, sway = 0.012, near = 46 } = {}) {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: kind === 'gumdrop' || kind === 'lollipop' ? 0.35 : 0.9 });
  const crownMat = addRim(swayed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: kind === 'gumdrop' || kind === 'lollipop' ? 0.25 : 0.88 }), sway, 'instance'), 0.75);
  // Near trees: full detail and shadows. Far trees: lighter geometry, no shadows.
  for (const far of [false, true]) {
    const set = specs.filter((s) => (Math.hypot(s.x, s.z) > near) === far);
    for (let v = 0; v < variants; v++) {
      const list = set.filter((_, i) => i % variants === v);
      if (!list.length) continue;
      const geo = treeGeo(kind, seed + v * 13, { ...opts, lod: far });
      const items = list.map((s) => ({ x: s.x, y: s.y ?? 0, z: s.z, ry: s.ry ?? (s.x * 13.1 + s.z * 7.7) % 6.28, s: s.s ?? 1, color: s.tint }));
      const sh = shadow && !far;
      // Split by map quadrant so trees behind the camera are skipped.
      if (geo.trunk) g.add(chunked(geo.trunk, trunkMat, items.map((i) => ({ ...i, color: undefined })), 400, { shadow: sh }));
      if (geo.crown) g.add(chunked(geo.crown, crownMat, items, 400, { shadow: sh }));
    }
  }
  return g;
}

export function rocks(specs, { color = '#9a9a96', seed = 2, shadow = true } = {}) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: false });
  for (let v = 0; v < 3; v++) {
    const geo = prep(blob(1, 2, 0.35, 1.4, seed + v * 7, [1.2, 0.65, 1]), painted(color, 0.12, 2.5, v));
    const items = specs.filter((_, i) => i % 3 === v).map((s) => ({ x: s.x, y: (s.y ?? 0), z: s.z, ry: s.ry ?? s.x, s: s.s ?? 1, sy: (s.s ?? 1) * (s.flat ?? 0.8) }));
    if (items.length) g.add(instanced(geo, mat, items, { shadow }));
  }
  return g;
}

// ---------- Water (ocean / lake) ----------
export function water({ size = 600, color = '#2a8fbf', deep = '#0f4f86', foam = true, y = -0.3, shoreFn = null }) {
  const g = new THREE.PlaneGeometry(size, size, 160, 160); g.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.92 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.time; sh.uniforms.uDeep = { value: col(deep) };
    sh.vertexShader = 'uniform float uTime; varying vec3 vW;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 wp0 = (modelMatrix * vec4(position,1.0)).xyz;
        float w1 = sin(wp0.x*0.12 + uTime*1.1) * 0.22 + sin(wp0.z*0.18 - uTime*1.4) * 0.16 + sin((wp0.x+wp0.z)*0.4 + uTime*2.2)*0.05;
        transformed.y += w1; vW = wp0; vW.y = w1;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec3 wq = (modelMatrix * vec4(position,1.0)).xyz;
        float dx = cos(wq.x*0.12 + uTime*1.1)*0.22*0.12 + cos((wq.x+wq.z)*0.4+uTime*2.2)*0.05*0.4;
        float dz = -cos(wq.z*0.18 - uTime*1.4)*0.16*0.18 + cos((wq.x+wq.z)*0.4+uTime*2.2)*0.05*0.4;
        objectNormal = normalize(vec3(-dx, 1.0, -dz));`);
    sh.fragmentShader = 'uniform float uTime; uniform vec3 uDeep; varying vec3 vW;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float dist = length(vW.xz);
        diffuseColor.rgb = mix(diffuseColor.rgb, uDeep, smoothstep(40.0, 220.0, dist));
        float crest = smoothstep(0.24, 0.36, vW.y) * 0.6;
        float sparkle = pow(max(0.0, sin(vW.x*3.1+uTime*2.0)*sin(vW.z*2.7-uTime*1.7)), 24.0);
        diffuseColor.rgb += vec3(crest + sparkle*0.6);`);
  };
  const m = new THREE.Mesh(g, mat);
  m.position.y = y; m.receiveShadow = true;
  return m;
}

// Glowing string lights along a sagging rope.
export function stringLights(b, a, c, { sag = 0.8, spacing = 0.6, colors = ['#ffe9a8'] } = {}) {
  const pts = catenary(a, c, sag, 30);
  const curve = new THREE.CatmullRomCurve3(pts);
  b.add('matte', new THREE.TubeGeometry(curve, 30, 0.012, 4), '#3a3a3a');
  const n = Math.floor(curve.getLength() / spacing);
  for (let i = 1; i < n; i++) {
    const p = curve.getPointAt(i / n);
    b.add('glow', new THREE.SphereGeometry(0.07, 8, 6), colors[i % colors.length], M(p.x, p.y - 0.09, p.z, 0, 0, 0, 1, 1.3, 1));
  }
}

export { smooth, clamp };
