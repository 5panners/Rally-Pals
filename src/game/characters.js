// Selectable characters: chunky, round animal pals built procedurally, with outlines, blinking eyes and animation.
import * as THREE from 'three';
import { M, prep, blob, lathe, taperTube, RoundedBoxGeometry } from '../util/geo.js';
import { mergeAll } from '../world/kit.js';
import { noise3, clamp } from '../util/noise.js';
import { canvas, toTex, glowSprite } from '../util/textures.js';

export const CHARACTERS = [
  { id: 'penny', name: 'Penny', species: 'Penguin', tag: 'Cool, calm and always on target.', stats: { speed: 3, power: 2, control: 5, reach: 3 }, fur: '#2b2f3a', belly: '#ffffff', outfit: '#4aa3ff', trim: '#ffffff', racket: '#ff6b8a' },
  { id: 'bruno', name: 'Bruno', species: 'Bear', tag: 'Big hugs, bigger smashes.', stats: { speed: 2, power: 5, control: 3, reach: 4 }, fur: '#9a6237', belly: '#e8c49a', outfit: '#e2574c', trim: '#ffffff', racket: '#2f62a0' },
  { id: 'zip', name: 'Zip', species: 'Hare', tag: 'Gets to every ball. Every. Single. One.', stats: { speed: 5, power: 2, control: 3, reach: 3 }, fur: '#e9e4dc', belly: '#ffffff', outfit: '#7fd36a', trim: '#2b2f3a', racket: '#ff9a3d' },
  { id: 'ollie', name: 'Ollie', species: 'Octopus', tag: 'Eight arms, endless reach.', stats: { speed: 2, power: 3, control: 3, reach: 5 }, fur: '#b06ad8', belly: '#f3d6ff', outfit: '#ffd34d', trim: '#ffffff', racket: '#35b6d6' },
  { id: 'mochi', name: 'Mochi', species: 'Cat', tag: 'Good at everything. Naps after.', stats: { speed: 3, power: 3, control: 4, reach: 3 }, fur: '#f2a35a', belly: '#fff1dc', outfit: '#ff8ab3', trim: '#ffffff', racket: '#7f5ad6' },
  { id: 'rocky', name: 'Rocky', species: 'Hedgehog', tag: 'Spins the ball like a top.', stats: { speed: 4, power: 3, control: 3, reach: 2 }, fur: '#d9b08a', belly: '#f6e2c8', spikes: '#6b4a33', outfit: '#2f8a5a', trim: '#ffd34d', racket: '#e2574c' },
  { id: 'pip', name: 'Pip', species: 'Duckling', tag: 'Tiny, brave and very forgiving.', stats: { speed: 3, power: 2, control: 4, reach: 3 }, fur: '#ffd84a', belly: '#fff1a8', outfit: '#35b6d6', trim: '#ffffff', racket: '#ff6b5a', easy: true },
  { id: 'grandpa', name: 'Grandpa Tortoise', species: 'Tortoise', tag: 'Slow feet, sneaky slices.', stats: { speed: 1, power: 3, control: 5, reach: 4 }, fur: '#8fbf6a', belly: '#f0dc9a', shell: '#8a6a3a', outfit: '#f5f0e6', trim: '#2f6f52', racket: '#a0683c' },
  { id: 'luna', name: 'Luna', species: 'Owl', tag: 'Sees every angle. Unlocks at 3 stickers.', stats: { speed: 3, power: 3, control: 5, reach: 3 }, fur: '#8a7ab8', belly: '#e8dcff', outfit: '#2a2f55', trim: '#ffe066', racket: '#ffe066', unlock: 3 },
  { id: 'dash', name: 'Dash', species: 'Fox', tag: 'Quick and clever. Unlocks at 6 stickers.', stats: { speed: 5, power: 3, control: 3, reach: 3 }, fur: '#f07a2a', belly: '#ffffff', outfit: '#2b2f3a', trim: '#ff9a3d', racket: '#35b6d6', unlock: 6 },
  { id: 'bubbles', name: 'Bubbles', species: 'Axolotl', tag: 'Always smiling. Unlocks at 9 stickers.', stats: { speed: 3, power: 4, control: 4, reach: 3 }, fur: '#ffb3cf', belly: '#ffe3ee', outfit: '#7fe0d0', trim: '#ffffff', racket: '#ff5a8a', unlock: 9 },
];

const outlineMat = new THREE.ShaderMaterial({
  uniforms: { uW: { value: 0.014 }, uC: { value: new THREE.Color('#2a1d2e') } },
  vertexShader: `uniform float uW;
    #include <common>
    #include <skinning_pars_vertex>
    void main(){ vec3 p = position + normal * uW; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
  fragmentShader: `uniform vec3 uC; void main(){ gl_FragColor = vec4(uC, 1.0); }`,
  side: THREE.BackSide,
});
const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0 });
const glossMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, metalness: 0 });

function mesh(parts, mat = bodyMat, outline = true) {
  const g = mergeAll(parts);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true;
  if (outline) { const o = new THREE.Mesh(g, outlineMat); o.castShadow = false; m.add(o); }
  return m;
}

let stringsTex = null;
function strings() {
  if (stringsTex) return stringsTex;
  const c = canvas(64, 64), x = c.getContext('2d');
  x.clearRect(0, 0, 64, 64); x.strokeStyle = '#f8f8f0'; x.lineWidth = 2;
  for (let i = 4; i < 64; i += 8) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 64); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(64, i); x.stroke(); }
  stringsTex = toTex(c, { repeat: [1, 1] });
  return stringsTex;
}

function racket(color) {
  const g = new THREE.Group();
  const parts = [];
  parts.push(prep(new THREE.CylinderGeometry(0.022, 0.026, 0.2, 8), '#2b2f3a', M(0, -0.1, 0)));
  parts.push(prep(new THREE.CylinderGeometry(0.028, 0.028, 0.03, 8), color, M(0, -0.2, 0)));
  for (const s of [-1, 1]) parts.push(prep(taperTube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(s * 0.05, 0.1, 0), new THREE.Vector3(s * 0.11, 0.17, 0)], 0.012, 5, 4), color));
  parts.push(prep(new THREE.TorusGeometry(0.15, 0.016, 8, 32), color, M(0, 0.33, 0, 0, 0, 0, 0.88, 1.15, 1)));
  const frame = mesh(parts, glossMat);
  g.add(frame);
  const sm = new THREE.Mesh(new THREE.CircleGeometry(0.15, 24), new THREE.MeshStandardMaterial({ map: strings(), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.6 }));
  sm.position.y = 0.33; sm.scale.set(0.88, 1.15, 1);
  g.add(sm);
  return g;
}

// Build a character rig from a spec.
export function buildCharacter(spec) {
  const root = new THREE.Group(); root.name = spec.id;
  const body = new THREE.Group(); root.add(body);
  const fur = new THREE.Color(spec.fur), belly = new THREE.Color(spec.belly), outfit = new THREE.Color(spec.outfit), trim = new THREE.Color(spec.trim);
  const sp = spec.species;
  const furJit = (base) => (p) => base.clone().offsetHSL(0, 0, noise3(p.x * 9, p.y * 9, p.z * 9) * 0.03);

  // --- Torso: egg-shaped body with outfit bands.
  const torso = [];
  const isOcto = sp === 'Octopus';
  const bodyH = isOcto ? 0.0 : 0.6;
  if (!isOcto) {
    const prof = [];
    for (let i = 0; i <= 14; i++) { const t = i / 14; prof.push([Math.sin(Math.PI * (0.06 + t * 0.94)) * (0.3 - t * 0.06) + 0.02, 0.1 + t * bodyH]); }
    const lg = lathe(prof, 28);
    torso.push(prep(lg, (p, n) => {
      const y = p.y;
      if (y > 0.36 && y < 0.62) { // shirt
        if (y < 0.39 || (Math.abs(p.x) < 0.035 && n.z > 0)) return trim;
        return outfit;
      }
      if (y < 0.36 && y > 0.12) return outfit.clone().offsetHSL(0, 0.05, -0.16); // shorts
      if (n.z > 0.45 && sp !== 'Tortoise') return belly;
      return fur;
    }));
    // Shirt number badge.
    torso.push(prep(new THREE.CircleGeometry(0.07, 16), '#ffffff', M(0, 0.52, 0.28, -0.15, 0, 0)));
    torso.push(prep(new THREE.CircleGeometry(0.045, 5), outfit, M(0, 0.52, 0.283, -0.15, 0, 0)));
  }
  if (sp === 'Tortoise') {
    const shell = lathe([[0.01, 0.42], [0.25, 0.4], [0.34, 0.25], [0.35, 0.1], [0.3, -0.02], [0.01, -0.05]], 24);
    torso.push(prep(shell, (p) => {
      const a = Math.atan2(p.x, p.z) * 3, h = p.y * 9;
      const hex = Math.abs(Math.sin(a + Math.floor(h) * 0.5)) > 0.85 || Math.abs(Math.sin(h * Math.PI)) > 0.9;
      return hex ? new THREE.Color(spec.shell).offsetHSL(0, 0, -0.12) : new THREE.Color(spec.shell).offsetHSL(0, 0, 0.04);
    }, M(0, 0.22, -0.12, -0.25, 0, 0, 1, 1.05, 0.85)));
  }
  if (sp === 'Hedgehog') {
    for (let i = 0; i < 70; i++) {
      const u = i / 70, a = u * Math.PI * 9, y = 0.2 + (i % 14) / 14 * 0.95;
      const dir = new THREE.Vector3(Math.sin(a) * 0.9, (y - 0.6) * 0.8, -Math.abs(Math.cos(a)) - 0.4).normalize();
      if (dir.z > -0.15) continue;
      const base = new THREE.Vector3(dir.x * 0.26, y, -0.16 + dir.z * 0.12);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      const m = new THREE.Matrix4().compose(base, q, new THREE.Vector3(1, 1, 1));
      torso.push(prep(new THREE.ConeGeometry(0.06, 0.24, 6), new THREE.Color(spec.spikes).offsetHSL(0, 0, (i % 3) * 0.04), m));
    }
  }
  if (sp === 'Hare' || sp === 'Duckling' || sp === 'Owl') torso.push(prep(blob(0.09, 1, 0.3, 4, 2), sp === 'Hare' ? '#ffffff' : fur, M(0, 0.3, -0.28)));
  if (sp === 'Cat' || sp === 'Fox') {
    const pts = [new THREE.Vector3(0, 0.25, -0.25), new THREE.Vector3(0.1, 0.3, -0.5), new THREE.Vector3(0.25, 0.6, -0.55), new THREE.Vector3(0.2, 0.85, -0.45)];
    const big = sp === 'Fox';
    torso.push(prep(taperTube(pts, (t) => (big ? 0.07 + Math.sin(t * Math.PI) * 0.09 : 0.05 - t * 0.015), 10, 16), (p) => (big && p.y > 0.72 ? '#ffffff' : sp === 'Cat' && Math.sin(p.y * 40) > 0.4 ? fur.clone().offsetHSL(0, 0, -0.12) : fur)));
  }
  if (isOcto) {
    // Tentacle skirt.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const pts = [];
      for (let k = 0; k <= 5; k++) { const t = k / 5; pts.push(new THREE.Vector3(Math.sin(a) * (0.12 + t * 0.32), 0.5 - t * 0.48 + Math.sin(t * 3 + i) * 0.03, Math.cos(a) * (0.12 + t * 0.32) + (t > 0.8 ? 0.04 : 0))); }
      torso.push(prep(taperTube(pts, (t) => 0.1 - t * 0.07, 8, 12), (p, n) => (n.y < -0.3 ? belly : fur)));
    }
    torso.push(prep(new THREE.SphereGeometry(0.27, 20, 14), (p, n) => (p.y > 0.55 && p.y < 0.66 ? outfit : fur), M(0, 0.55, 0, 0, 0, 0, 1, 0.75, 1)));
  }
  const torsoMesh = mesh(torso);
  body.add(torsoMesh);

  // --- Head.
  const head = new THREE.Group();
  const headY = isOcto ? 0.95 : 0.98;
  head.position.y = headY;
  body.add(head);
  const hParts = [];
  const hr = isOcto ? 0.36 : sp === 'Duckling' ? 0.3 : 0.31;
  const headScale = sp === 'Tortoise' ? [0.9, 0.85, 1.0] : isOcto ? [1, 1.15, 1] : [1.06, 0.97, 1];
  hParts.push(prep(new THREE.SphereGeometry(hr, 32, 24), (p, n) => {
    if (sp === 'Penguin' && n.z > 0.25 && p.y < 0.06) return belly;
    if (sp === 'Fox' && n.z > 0.3 && p.y < -0.02) return belly;
    if (sp === 'Owl' && n.z > 0.3 && Math.abs(p.x) < 0.25) return belly;
    if (sp === 'Cat' && p.y > 0.12 && Math.sin(p.x * 50) > 0.6 && n.z > -0.2) return fur.clone().offsetHSL(0, 0, -0.12);
    if (isOcto && noise3(p.x * 8, p.y * 8, p.z * 8) > 0.35) return new THREE.Color(spec.fur).offsetHSL(0, 0, 0.1);
    return furJit(fur)(p);
  }, M(0, 0, 0, 0, 0, 0, ...headScale)));
  // Ears.
  const earMat = (inner) => (p, n) => (n.z > 0.3 ? inner : fur);
  if (sp === 'Bear') for (const s of [-1, 1]) {
    hParts.push(prep(new THREE.SphereGeometry(0.1, 14, 10), earMat(new THREE.Color('#d8a6a0')), M(s * 0.22, 0.22, -0.02, 0, 0, 0, 1, 1, 0.6)));
  }
  if (sp === 'Hare') for (const s of [-1, 1]) {
    hParts.push(prep(new THREE.CapsuleGeometry(0.07, 0.36, 4, 12), earMat(new THREE.Color('#ffb3c6')), M(s * 0.12, 0.42, -0.02, -0.15, 0, s * -0.22, 1, 1, 0.55)));
  }
  if (sp === 'Cat' || sp === 'Fox') for (const s of [-1, 1]) {
    hParts.push(prep(new THREE.ConeGeometry(0.11, sp === 'Fox' ? 0.24 : 0.18, 4), (p, n) => (sp === 'Fox' && p.y > 0.4 ? '#2b2f3a' : n.z > 0.3 ? '#ffc0c8' : fur), M(s * 0.19, 0.27, 0, 0, Math.PI / 4, s * -0.35, 1, 1, 0.55)));
  }
  if (sp === 'Owl') for (const s of [-1, 1]) hParts.push(prep(new THREE.ConeGeometry(0.07, 0.2, 5), fur.clone().offsetHSL(0, 0, -0.1), M(s * 0.2, 0.3, 0, 0, 0, s * -0.4)));
  if (sp === 'Duckling') for (let i = 0; i < 3; i++) hParts.push(prep(new THREE.ConeGeometry(0.03, 0.14, 5), fur, M((i - 1) * 0.04, 0.33, 0, 0, 0, (i - 1) * 0.4)));
  if (sp === 'Hedgehog') for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 1.6 - Math.PI * 0.8;
    const dir = new THREE.Vector3(Math.sin(a) * 0.8, 0.6 + Math.cos(i) * 0.2, -0.5).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    hParts.push(prep(new THREE.ConeGeometry(0.06, 0.22, 6), new THREE.Color(spec.spikes), new THREE.Matrix4().compose(dir.clone().multiplyScalar(0.25), q, new THREE.Vector3(1, 1, 1))));
  }
  if (sp === 'Axolotl') for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const pts = [new THREE.Vector3(s * 0.27, 0.02 + i * 0.09, -0.02), new THREE.Vector3(s * 0.4, 0.06 + i * 0.12, -0.06), new THREE.Vector3(s * 0.48, 0.1 + i * 0.13, -0.04)];
    hParts.push(prep(taperTube(pts, (t) => 0.035 - t * 0.02, 6, 6), '#ff6fa0'));
  }
  // Snouts, beaks, noses.
  if (sp === 'Penguin') hParts.push(prep(new THREE.ConeGeometry(0.06, 0.14, 10), '#ff9a2a', M(0, -0.04, 0.33, Math.PI / 2, 0, 0, 1, 1, 0.6)));
  if (sp === 'Duckling') hParts.push(prep(new THREE.SphereGeometry(0.1, 14, 10), '#ff9a2a', M(0, -0.06, 0.29, 0, 0, 0, 1.2, 0.35, 0.9)));
  if (sp === 'Owl') hParts.push(prep(new THREE.ConeGeometry(0.04, 0.1, 8), '#ffb84a', M(0, -0.06, 0.32, Math.PI / 2 + 0.4, 0, 0)));
  if (sp === 'Bear' || sp === 'Fox' || sp === 'Cat' || sp === 'Hedgehog') {
    const snout = sp === 'Bear' ? 0.12 : sp === 'Fox' ? 0.1 : 0.08;
    hParts.push(prep(new THREE.SphereGeometry(snout, 14, 10), belly, M(0, -0.07, 0.25, 0, 0, 0, 1.1, 0.8, sp === 'Fox' || sp === 'Hedgehog' ? 1.3 : 0.9)));
    hParts.push(prep(new THREE.SphereGeometry(0.035, 10, 8), '#2b1d1d', M(0, -0.04, 0.25 + snout * (sp === 'Fox' || sp === 'Hedgehog' ? 1.25 : 0.85), 0, 0, 0, 1.3, 0.9, 1)));
  }
  if (sp === 'Hare' || sp === 'Axolotl') hParts.push(prep(new THREE.SphereGeometry(0.03, 10, 8), '#ff7aa0', M(0, -0.04, 0.3, 0, 0, 0, 1.3, 0.9, 1)));
  if (sp === 'Hare') hParts.push(prep(new RoundedBoxGeometry(0.06, 0.05, 0.02, 1, 0.01), '#ffffff', M(0, -0.12, 0.285)));
  if (sp === 'Cat') for (const s of [-1, 1]) for (const d of [-1, 1]) hParts.push(prep(new THREE.CylinderGeometry(0.004, 0.004, 0.2, 3), '#ffffff', M(s * 0.13, -0.06 + d * 0.02, 0.27, 0, 0, Math.PI / 2 + d * 0.12 * s)));
  // Mouth: a little smile.
  hParts.push(prep(new THREE.TorusGeometry(sp === 'Axolotl' ? 0.09 : 0.045, 0.011, 6, 16, Math.PI), '#4a2030', M(0, sp === 'Bear' ? -0.13 : -0.11, sp === 'Bear' ? 0.33 : 0.29, 0, 0, Math.PI, 1, 0.8, 1)));
  // Cheeks.
  for (const s of [-1, 1]) hParts.push(prep(new THREE.SphereGeometry(0.05, 12, 8), '#ff8fa8', M(s * 0.18, -0.07, 0.24, 0, s * 0.6, 0, 1, 0.6, 0.4)));
  // Headband.
  hParts.push(prep(new THREE.TorusGeometry(hr * 0.98, 0.03, 8, 32), spec.outfit, M(0, 0.12, -0.02, Math.PI / 2 + 0.2, 0, 0, 1.06, 1, 1)));
  const headMesh = mesh(hParts);
  head.add(headMesh);
  // Glasses for Grandpa.
  if (sp === 'Tortoise') {
    const gp = [];
    for (const s of [-1, 1]) gp.push(prep(new THREE.TorusGeometry(0.07, 0.012, 6, 20), '#3a2a1a', M(s * 0.1, 0.03, 0.29)));
    gp.push(prep(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 4), '#3a2a1a', M(0, 0.04, 0.3, 0, 0, Math.PI / 2)));
    for (const s of [-1, 1]) gp.push(prep(new THREE.BoxGeometry(0.1, 0.03, 0.03), '#ffffff', M(s * 0.11, 0.13, 0.27, 0, 0, s * 0.2)));
    head.add(mesh(gp, glossMat, false));
  }
  // Eyes (separate so they can blink).
  const eyes = new THREE.Group();
  const eParts = [];
  const eyeR = sp === 'Owl' ? 0.075 : sp === 'Octopus' ? 0.07 : 0.058;
  const eyeX = sp === 'Owl' ? 0.12 : 0.11, eyeZ = isOcto ? 0.33 : 0.27;
  for (const s of [-1, 1]) {
    if (sp === 'Owl') eParts.push(prep(new THREE.CircleGeometry(0.12, 20), '#fff3c4', M(s * eyeX, 0.03, eyeZ + 0.005, 0, s * 0.35, 0)));
    eParts.push(prep(new THREE.SphereGeometry(eyeR, 16, 12), '#1b1424', M(s * eyeX, 0.03, eyeZ, 0, s * 0.35, 0, 0.85, 1.1, 0.5)));
    eParts.push(prep(new THREE.SphereGeometry(eyeR * 0.36, 10, 8), '#ffffff', M(s * eyeX + 0.018, 0.06, eyeZ + eyeR * 0.4, 0, 0, 0, 1, 1, 0.5)));
    eParts.push(prep(new THREE.SphereGeometry(eyeR * 0.16, 8, 6), '#ffffff', M(s * eyeX - 0.015, 0.0, eyeZ + eyeR * 0.42, 0, 0, 0, 1, 1, 0.5)));
  }
  const eyeMesh = mesh(eParts, glossMat, false);
  eyes.add(eyeMesh);
  eyes.position.y = 0.0;
  head.add(eyes);

  // --- Arms (pivot at shoulders). Right arm carries the racket.
  const armGeo = (side) => {
    const p = [];
    if (sp === 'Penguin' || sp === 'Duckling' || sp === 'Owl') {
      p.push(prep(new THREE.SphereGeometry(0.1, 14, 10), fur, M(0, -0.17, 0, 0, 0, 0, 0.45, 1.6, 0.9)));
    } else if (isOcto) {
      p.push(prep(taperTube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.02, -0.16, 0.02), new THREE.Vector3(0, -0.32, 0)], (t) => 0.07 - t * 0.03, 8, 8), fur));
    } else {
      p.push(prep(new THREE.CapsuleGeometry(0.065, 0.2, 4, 10), fur, M(0, -0.15, 0)));
      p.push(prep(new THREE.SphereGeometry(0.075, 12, 10), sp === 'Tortoise' ? fur : belly, M(0, -0.31, 0)));
    }
    p.push(prep(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 12), side > 0 ? spec.trim : spec.outfit, M(0, -0.24, 0)));
    return p;
  };
  const armR = new THREE.Group(), armL = new THREE.Group();
  const shoulderY = isOcto ? 0.6 : 0.62, shoulderX = isOcto ? 0.26 : 0.27;
  armR.position.set(shoulderX, shoulderY, 0.02); armL.position.set(-shoulderX, shoulderY, 0.02);
  armR.rotation.order = armL.rotation.order = 'YXZ';
  armR.add(mesh(armGeo(1))); armL.add(mesh(armGeo(-1)));
  const rk = racket(spec.racket);
  rk.position.set(0, -0.33, 0.02);
  rk.rotation.set(Math.PI, 0, 0); // racket points along the arm
  armR.add(rk);
  body.add(armR, armL);

  // --- Feet.
  const footGeo = () => {
    const p = [];
    if (sp === 'Penguin' || sp === 'Duckling') p.push(prep(new THREE.SphereGeometry(0.1, 12, 8), '#ff9a2a', M(0, 0.03, 0.06, 0, 0, 0, 1.0, 0.35, 1.5)));
    else if (isOcto) return null;
    else {
      p.push(prep(new THREE.SphereGeometry(0.1, 14, 10), '#ffffff', M(0, 0.05, 0.04, 0, 0, 0, 0.95, 0.6, 1.4)));
      p.push(prep(new THREE.BoxGeometry(0.17, 0.025, 0.2), spec.outfit, M(0, 0.06, 0.06)));
      p.push(prep(new THREE.SphereGeometry(0.06, 10, 8), fur, M(0, 0.12, -0.01)));
    }
    return p;
  };
  const feet = [];
  for (const s of [-1, 1]) {
    const f = new THREE.Group(); f.position.set(s * 0.13, 0, 0);
    const fg = footGeo();
    if (fg) f.add(mesh(fg));
    root.add(f); feet.push(f);
  }

  // Charge sparkle aura.
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite('rgba(255,236,140,1)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  aura.position.set(0.6, 0.8, 0.2); aura.scale.setScalar(0.9);
  body.add(aura);

  const rig = { root, body, head, eyes, armR, armL, feet, racket: rk, aura, isOcto };
  root.userData.rig = rig;
  return new Character(spec, rig);
}

const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

// Procedural animation controller.
export class Character {
  constructor(spec, rig) {
    this.spec = spec; this.rig = rig; this.root = rig.root;
    this.t = Math.random() * 10; this.blinkT = 2 + Math.random() * 3; this.blink = 0;
    this.run = 0; this.runPhase = 0; this.lean = 0;
    this.action = 'idle'; this.actionT = 0; this.side = 1; this.charge = 0; this.mood = 0;
    this.squint = 0; this.jump = 0;
  }
  // Start a one-shot action: 'swing' (side: 1 forehand, -1 backhand), 'serve', 'toss', 'celebrate', 'sad', 'dive', 'wave'.
  play(action, side = 1) { this.action = action; this.actionT = 0; this.side = side; }
  ready(side) { if (this.action !== 'swing') { this.action = 'ready'; this.side = side; } }

  update(dt, { speed = 0, moveDir = null, charge = 0, look = null, gravity = 9 } = {}) {
    const r = this.rig;
    this.t += dt; this.actionT += dt;
    this.run = lerp(this.run, clamp(speed / 5, 0, 1), Math.min(1, dt * 10));
    this.runPhase += dt * (6 + speed * 2.2);
    this.charge = lerp(this.charge, charge, Math.min(1, dt * 8));
    // Blinking.
    this.blinkT -= dt;
    if (this.blinkT < 0) { this.blink = 0.15; this.blinkT = 2.5 + Math.random() * 3.5; }
    this.blink = Math.max(0, this.blink - dt);
    const eyeY = this.blink > 0 ? 0.1 : this.squint > 0 ? 0.35 : 1;
    r.eyes.scale.y = lerp(r.eyes.scale.y, eyeY, Math.min(1, dt * 30));

    const run = this.run, ph = this.runPhase;
    const idle = Math.sin(this.t * 2.2);
    // Base pose.
    let bodyY = 0.02 * idle * (1 - run) + Math.abs(Math.sin(ph)) * 0.07 * run;
    let bodyRX = run * 0.18, bodyRY = 0, bodyRZ = 0;
    let headRX = -0.05 + idle * 0.02, headRY = 0, headRZ = Math.sin(this.t * 0.9) * 0.04;
    let aR = { x: 0, y: 0.25, z: -0.45 + Math.sin(ph) * 0.3 * run };
    let aL = { x: Math.sin(ph) * 0.8 * run, y: 0, z: 0.35 };
    const feetZ = [Math.sin(ph) * 0.16 * run, -Math.sin(ph) * 0.16 * run];
    const feetY = [Math.max(0, Math.cos(ph)) * 0.08 * run, Math.max(0, -Math.cos(ph)) * 0.08 * run];
    this.squint = 0;
    let rootY = 0;
    const T = this.actionT;

    switch (this.action) {
      case 'ready': {
        // Racket back, knees bent, waiting.
        bodyY -= 0.05;
        if (this.side > 0) { aR = { x: -0.2, y: 1.5, z: -1.15 }; bodyRY = 0.45; }
        else { aR = { x: -0.1, y: -1.9, z: -1.0 }; bodyRY = -0.55; aL = { x: -0.4, y: -0.5, z: 0.6 }; }
        break;
      }
      case 'swing': {
        const d = 0.32, t = clamp(T / d, 0, 1), e = ease(t);
        if (this.side > 0) { aR = { x: -0.2 + e * 0.1, y: lerp(1.5, -1.5, e), z: lerp(-1.15, -1.45, Math.sin(e * Math.PI)) }; bodyRY = lerp(0.45, -0.55, e); }
        else { aR = { x: -0.1, y: lerp(-1.9, 0.9, e), z: lerp(-1.0, -1.4, Math.sin(e * Math.PI)) }; bodyRY = lerp(-0.55, 0.5, e); aL = { x: -0.4, y: -0.3, z: 0.6 }; }
        if (T > 0.55) this.action = 'idle';
        break;
      }
      case 'smash': {
        const t = clamp(T / 0.3, 0, 1), e = ease(t);
        aR = { x: lerp(-2.8, 0.6, e), y: 0.2, z: -0.25 };
        aL = { x: -2.2 + e * 2, y: 0, z: 0.2 };
        bodyRX = -0.2 + e * 0.45;
        if (T > 0.55) this.action = 'idle';
        break;
      }
      case 'toss': {
        const t = clamp(T / 0.35, 0, 1);
        aL = { x: lerp(-0.3, -2.9, ease(t)), y: 0, z: 0.15 };
        aR = { x: lerp(0, -2.4, ease(t)), y: 0.3, z: -0.5 };
        bodyRX = -0.15 * t;
        break;
      }
      case 'serve': {
        const t = clamp(T / 0.28, 0, 1), e = ease(t);
        aR = { x: lerp(-2.6, 0.9, e), y: lerp(0.3, -0.6, e), z: -0.3 };
        aL = { x: lerp(-2.9, 0.2, e), y: 0, z: 0.3 };
        bodyRX = lerp(-0.2, 0.3, e);
        if (T > 0.6) this.action = 'idle';
        break;
      }
      case 'celebrate': {
        const j = Math.abs(Math.sin(T * 6)) * (9 / gravity) ** 0.5;
        rootY = j * 0.35;
        aR = { x: -2.8 + Math.sin(T * 12) * 0.2, y: 0, z: -0.3 };
        aL = { x: -2.8 - Math.sin(T * 12) * 0.2, y: 0, z: 0.3 };
        bodyRY = Math.sin(T * 3) * 0.3;
        this.squint = 1; headRX = -0.25;
        if (T > 2.4) this.action = 'idle';
        break;
      }
      case 'wave': {
        aL = { x: -2.6, y: 0, z: 0.4 + Math.sin(T * 10) * 0.4 };
        this.squint = 1;
        if (T > 2) this.action = 'idle';
        break;
      }
      case 'sad': {
        headRX = 0.4; bodyRX = 0.15; bodyY -= 0.04;
        aR = { x: 0.1, y: 0.1, z: -0.15 }; aL = { x: 0.1, y: 0, z: 0.15 };
        headRY = Math.sin(T * 4) * 0.15 * Math.max(0, 1 - T);
        if (T > 2.2) this.action = 'idle';
        break;
      }
      case 'dive': {
        const t = clamp(T / 0.25, 0, 1);
        bodyRZ = -this.side * 0.9 * Math.sin(Math.min(1, T / 0.5) * Math.PI);
        aR = { x: -0.3, y: this.side > 0 ? 0.6 : -1.4, z: -1.5 };
        if (T > 0.8) this.action = 'idle';
        break;
      }
    }
    // Apply with smoothing.
    const k = Math.min(1, dt * 18);
    const b = r.body;
    b.position.y = lerp(b.position.y, bodyY, k);
    b.rotation.x = lerp(b.rotation.x, bodyRX, k);
    b.rotation.y = lerp(b.rotation.y, bodyRY, this.action === 'swing' || this.action === 'smash' ? 1 : k);
    b.rotation.z = lerp(b.rotation.z, bodyRZ, k);
    r.head.rotation.x = lerp(r.head.rotation.x, headRX, k);
    r.head.rotation.y = lerp(r.head.rotation.y, headRY, k);
    r.head.rotation.z = lerp(r.head.rotation.z, headRZ, k);
    const swingFast = this.action === 'swing' || this.action === 'serve' || this.action === 'smash';
    const ka = swingFast ? 1 : k;
    r.armR.rotation.x = lerp(r.armR.rotation.x, aR.x, ka); r.armR.rotation.y = lerp(r.armR.rotation.y, aR.y, ka); r.armR.rotation.z = lerp(r.armR.rotation.z, aR.z, ka);
    r.armL.rotation.x = lerp(r.armL.rotation.x, aL.x, k); r.armL.rotation.y = lerp(r.armL.rotation.y, aL.y, k); r.armL.rotation.z = lerp(r.armL.rotation.z, aL.z, k);
    r.feet.forEach((f, i) => { f.position.z = feetZ[i]; f.position.y = feetY[i]; });
    r.body.position.y += rootY;
    r.feet.forEach((f, i) => { f.position.y += rootY; });
    // Squash on landing / breathing.
    const sq = 1 + Math.sin(this.t * 2.2) * 0.012 * (1 - run);
    r.body.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    // Charge aura.
    r.aura.material.opacity = this.charge * (0.7 + Math.sin(this.t * 30) * 0.3);
    r.aura.position.x = this.side > 0 ? 0.65 : -0.65;
    r.aura.scale.setScalar(0.6 + this.charge * 0.8);
  }
}

// Render small portraits of each character for the menus (data URLs).
export function makePortraits() {
  const out = {};
  const R = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  R.setSize(256, 256); R.setPixelRatio(1);
  R.toneMapping = THREE.ACESFilmicToneMapping; R.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a7a9a', 1.6));
  const d = new THREE.DirectionalLight('#fff4e0', 2.4); d.position.set(2, 3, 4); scene.add(d);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  for (const spec of CHARACTERS) {
    const c = buildCharacter(spec);
    c.update(0.016, {});
    scene.add(c.root);
    c.root.rotation.y = -0.35;
    cam.position.set(0.25, 1.05, 3.2); cam.lookAt(0, 0.72, 0);
    R.render(scene, cam);
    out[spec.id] = R.domElement.toDataURL();
    scene.remove(c.root);
  }
  R.dispose(); R.forceContextLoss();
  return out;
}

export function statScale(spec) {
  const s = spec.stats;
  return {
    speed: 4.6 + (s.speed - 3) * 0.42,
    power: 1 + (s.power - 3) * 0.06,
    control: (s.control - 3) * 0.05,
    reach: 1.25 + (s.reach - 3) * 0.12,
  };
}
