// Geometry helpers: organic shapes, vertex colouring and merging many parts into a few draw calls.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { noise3, fbm3 } from './noise.js';

export { THREE, RoundedBoxGeometry };

// Shared shader uniforms (wind, time) used by swaying foliage, flags and water.
export const U = {
  time: { value: 0 },
  wind: { value: new THREE.Vector2(0.3, 0.1) },
  rim: { value: new THREE.Color(0.35, 0.4, 0.5) },
};

// Soft fresnel rim light tinted by the sky: separates round shapes from the background.
export function addRim(mat, k = 0.5) {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    sh.uniforms.uRim = U.rim;
    sh.fragmentShader = 'uniform vec3 uRim;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
      float rimF = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
      outgoingLight += uRim * rimF * ${k.toFixed(2)} * (diffuseColor.rgb * 0.8 + 0.2);
      #include <opaque_fragment>`);
  };
  const key = prevKey();
  mat.customProgramCacheKey = () => key + '_rim' + k;
  return mat;
}

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
export function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(sx, sy, sz));
}

const _c = new THREE.Color();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
// Bake a matrix and a colour (or colour function of world position/normal) into a mergeable geometry.
export function prep(geo, color = 0xffffff, matrix = null) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (matrix) g.applyMatrix4(matrix);
  for (const k of ['uv', 'uv1', 'uv2']) if (g.attributes[k]) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const pos = g.attributes.position, nor = g.attributes.normal;
  const col = new Float32Array(pos.count * 3);
  const fn = typeof color === 'function' ? color : null;
  if (!fn) _c.set(color);
  for (let i = 0; i < pos.count; i++) {
    if (fn) {
      _v.fromBufferAttribute(pos, i); _n.fromBufferAttribute(nor, i);
      const r = fn(_v, _n, i);
      if (r && r.isColor) _c.copy(r); else _c.set(r);
    }
    col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  g.morphAttributes = {};
  return g;
}

// Colour helper: jitter a base colour per vertex with noise for a hand-painted look.
export function painted(base, amt = 0.08, freq = 1.3, seed = 0) {
  const b = new THREE.Color(base);
  const hsl = {}; b.getHSL(hsl);
  return (p) => {
    const n = noise3(p.x * freq + seed, p.y * freq, p.z * freq - seed);
    return _c.setHSL(hsl.h + n * amt * 0.25, THREE.MathUtils.clamp(hsl.s + n * amt * 0.4, 0, 1), THREE.MathUtils.clamp(hsl.l + n * amt, 0, 1));
  };
}

// Vertical gradient colour.
export function gradY(bottom, top, y0, y1) {
  const a = new THREE.Color(bottom), b = new THREE.Color(top);
  return (p) => _c.copy(a).lerp(b, THREE.MathUtils.clamp((p.y - y0) / (y1 - y0), 0, 1));
}

export const MATS = () => ({
  matte: addRim(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 }), 0.3),
  gloss: addRim(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0 }), 0.5),
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.75 }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  leaf: addRim(swayed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), 0.018, 'world'), 0.7),
  cloth: swayed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), 0.05, 'world'),
  glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.45 }),
});

// Collects parts per material bucket, merging them into single meshes on build().
export class Batch {
  constructor(mats, { shadow = true, receive = true } = {}) {
    this.mats = mats; this.parts = {}; this.shadow = shadow; this.receive = receive;
  }
  add(bucket, geo, color, matrix) {
    (this.parts[bucket] ||= []).push(prep(geo, color, matrix));
    return this;
  }
  addRaw(bucket, g) { (this.parts[bucket] ||= []).push(g); return this; }
  build(name = 'batch') {
    const group = new THREE.Group(); group.name = name;
    for (const [k, list] of Object.entries(this.parts)) {
      if (!list.length) continue;
      // Merge by map region so off-screen scenery is culled.
      const cells = new Map();
      for (const part of list) {
        part.computeBoundingBox();
        const bb = part.boundingBox, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
        const key = name === 'near' || name === 'far' ? (cx < 0 ? 'w' : 'e') + Math.max(-2, Math.min(1, Math.floor(cz / 28))) : 'all';
        (cells.get(key) || cells.set(key, []).get(key)).push(part);
      }
      for (const cell of cells.values()) {
        const g = mergeGeometries(cell, false);
        if (!g) { console.warn('merge failed', k); continue; }
        g.computeBoundingSphere();
        const mesh = new THREE.Mesh(g, this.mats[k]);
        mesh.castShadow = this.shadow && k !== 'glow' && k !== 'glass';
        mesh.receiveShadow = this.receive;
        mesh.name = name + ':' + k;
        if (name === 'near' || name === 'far') { mesh.matrixAutoUpdate = false; }
        group.add(mesh);
      }
      list.forEach((g) => g.dispose());
    }
    this.parts = {};
    return group;
  }
}

// Smooth, organic lump: an icosphere pushed in and out by noise.
export function blob(r = 1, detail = 2, amp = 0.18, freq = 1.6, seed = 0, squash = [1, 1, 1]) {
  let g = new THREE.IcosahedronGeometry(r, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i);
    const n = fbm3(_v.x * freq / r + seed, _v.y * freq / r + seed * 0.7, _v.z * freq / r - seed, 3);
    _v.multiplyScalar(1 + n * amp);
    p.setXYZ(i, _v.x * squash[0], _v.y * squash[1], _v.z * squash[2]);
  }
  g.computeVertexNormals();
  return g;
}

// Tube along a curve with a radius function r(t) (t = 0..1).
export function taperTube(points, rFn, radial = 8, segs = 16) {
  const curve = points instanceof THREE.Curve ? points : new THREE.CatmullRomCurve3(points);
  const g = new THREE.TubeGeometry(curve, segs, 1, radial, false);
  const p = g.attributes.position;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const c = curve.getPointAt(t);
    const r = typeof rFn === 'function' ? rFn(t) : rFn;
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      _v.fromBufferAttribute(p, k).sub(c).multiplyScalar(r).add(c);
      p.setXYZ(k, _v.x, _v.y, _v.z);
    }
  }
  g.computeVertexNormals();
  return g;
}

// Revolve a profile [[r, y], ...] around Y.
export function lathe(profile, segs = 24, phiStart = 0, phiLen = Math.PI * 2) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), segs, phiStart, phiLen);
}

// Sagging rope between two points.
export function catenary(a, b, sag, n = 16) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = new THREE.Vector3().lerpVectors(a, b, t);
    p.y -= sag * 4 * t * (1 - t);
    pts.push(p);
  }
  return pts;
}

// Gentle wind sway injected into a standard material's vertex shader.
// mode 'world': geometry already in world space (merged); 'instance': per-instance local height.
export function swayed(mat, amount = 0.03, mode = 'world', base = 0) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.time; sh.uniforms.uWind = U.wind;
    sh.vertexShader = 'uniform float uTime; uniform vec2 uWind;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ipos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float hgt = max(0.0, position.y);
      #else
        vec3 ipos = position;
        float hgt = max(0.0, position.y - ${base.toFixed(2)});
      #endif
      float ph = uTime * 1.6 + ipos.x * 0.31 + ipos.z * 0.23;
      float wl = 0.5 + length(uWind);
      float sw = (sin(ph) * 0.65 + sin(ph * 2.7 + 1.3) * 0.35) * wl;
      transformed.x += (sw + uWind.x) * ${amount.toFixed(4)} * hgt;
      transformed.z += (sw * 0.7 + uWind.y) * ${amount.toFixed(4)} * hgt;`,
    );
  };
  mat.customProgramCacheKey = () => `sway_${mode}_${amount}_${base}`;
  return mat;
}

// Scatter helper for InstancedMesh: fill from an array of {x,y,z,ry,s,sy?,color?}.
export function instanced(geo, mat, items, { shadow = false, receive = true } = {}) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
  const m = new THREE.Matrix4();
  items.forEach((it, i) => {
    _e.set(it.rx || 0, it.ry || 0, it.rz || 0, 'YXZ'); _q.setFromEuler(_e);
    m.compose(_v.set(it.x, it.y, it.z), _q, _n.set(it.s, it.sy ?? it.s, it.sz ?? it.s));
    mesh.setMatrixAt(i, m);
    if (it.color !== undefined) mesh.setColorAt(i, _c.set(it.color));
  });
  mesh.count = items.length;
  mesh.castShadow = shadow; mesh.receiveShadow = receive;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

export function disposeTree(obj) { // cached detail textures are not material maps, so they survive
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      for (const k of ['map', 'bumpMap', 'normalMap', 'roughnessMap', 'alphaMap', 'emissiveMap']) if (m[k]) m[k].dispose();
      m.dispose();
    }
  });
}
