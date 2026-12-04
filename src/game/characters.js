// Selectable characters: chunky, round animal pals built procedurally, with outlines, blinking eyes and animation.
import * as THREE from 'three';
import { M, prep, blob, lathe, taperTube, RoundedBoxGeometry, addRim } from '../util/geo.js';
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
const bodyMat = addRim(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.58, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.35 }), 0.9);
const glossMat = addRim(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.18, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 }), 0.5);

function mesh(parts, mat = bodyMat, outline = true) {
  const g = mergeAll(parts);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = false; m.receiveShadow = true; // pals use their own sun shadow (see player.js)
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
  // The model faces +z, so its RIGHT hand is on local -x.
  armR.position.set(-shoulderX, shoulderY, 0.02); armL.position.set(shoulderX, shoulderY, 0.02);
  armR.add(mesh(armGeo(1))); armL.add(mesh(armGeo(-1)));
  const rk = racket(spec.racket);
  body.add(armR, armL, rk); // the racket is posed in the hand by the animation code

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
const easeOut = (t) => 1 - (1 - t) * (1 - t);
const lerp = (a, b, t) => a + (b - a) * t;
const cl = (v, a, b) => Math.max(a, Math.min(b, v));
// Directions are written from the player's point of view: (right, up, forward). The model's right is local -x.
const V = (r, u, f) => new THREE.Vector3(-r, u, f).normalize();

// Swing keyframes per shot (forehand, right-handed): backswing -> contact -> follow-through.
// arm = direction of the racket arm, hd = direction the racket head points, face = wanted racket face normal.
const SW = {
  top:   { back: { arm: [0.95, -0.05, -0.35], hd: [0.2, 0.45, -0.85] }, contact: { arm: [0.85, -0.2, 0.55], hd: [0.15, 0.95, 0.2] }, follow: { arm: [-0.35, 0.45, 0.75], hd: [-0.7, 0.4, -0.5] }, face: [0, -0.15, 1], twist: [-0.55, 0.1, 0.6], dip: 0.06 },
  slice: { back: { arm: [0.7, 0.45, -0.3], hd: [0.3, 0.6, -0.7] }, contact: { arm: [0.8, 0.05, 0.6], hd: [0.4, 0.7, 0.5] }, follow: { arm: [0.55, -0.45, 0.7], hd: [0.55, 0.15, 0.8] }, face: [0, 0.55, 0.85], twist: [-0.4, 0.05, 0.35], dip: 0.03 },
  lob:   { back: { arm: [0.85, -0.55, -0.15], hd: [0.2, 0.2, -0.95] }, contact: { arm: [0.8, -0.35, 0.55], hd: [0.35, 0.55, 0.75] }, follow: { arm: [0.2, 0.65, 0.7], hd: [-0.1, 0.95, 0.2] }, face: [0, 0.9, 0.6], twist: [-0.35, 0.0, 0.3], dip: 0.1 },
  drop:  { back: { arm: [0.75, -0.1, 0.0], hd: [0.3, 0.6, -0.6] }, contact: { arm: [0.8, -0.15, 0.6], hd: [0.35, 0.6, 0.7] }, follow: { arm: [0.7, -0.3, 0.65], hd: [0.4, 0.45, 0.8] }, face: [0, 0.7, 0.8], twist: [-0.15, 0.0, 0.15], dip: 0.03 },
  smash: { back: { arm: [0.2, 0.9, -0.35], hd: [0.0, 0.1, -1.0] }, contact: { arm: [0.1, 1.0, 0.25], hd: [0.0, 0.95, 0.3] }, follow: { arm: [-0.5, -0.45, 0.75], hd: [-0.5, -0.3, 0.8] }, face: [0, -0.2, 1], twist: [-0.2, 0.1, 0.4], dip: 0 },
};
// Free (left) arm for each swing.
const LEFT = {
  fh: [[-0.3, -0.1, 0.9], [-0.5, -0.4, 0.6], [-0.6, -0.7, 0.2]],
  bh: [[-0.95, 0.15, -0.3], [-0.95, 0.0, -0.25], [-0.8, -0.5, 0.0]],
  smash: [[-0.1, 0.95, 0.3], [-0.2, 0.5, 0.5], [-0.5, -0.6, 0.3]],
};
const REST = { arm: V(0.3, -0.9, 0.2), hd: V(0.15, 0.3, 0.95), face: V(0.95, -0.1, -0.15), left: V(-0.3, -0.9, 0.1) };
const KIND = { top: 'top', slice: 'slice', lob: 'lob', drop: 'drop', auto: 'top', smash: 'smash' };

// A backhand uses the same shot with the arm brought across the body.
const bhArm = ([r, u, f]) => [-0.85 * r + 0.45, u, f];
const bhHead = ([r, u, f]) => [-r, u, f];

function samplePose(kind, side, u) {
  const S = SW[kind] || SW.top;
  const bh = side < 0 && kind !== 'smash';
  const key = (k) => ({ arm: V(...(bh ? bhArm(S[k].arm) : S[k].arm)), hd: V(...(bh ? bhHead(S[k].hd) : S[k].hd)) });
  const keys = ['back', 'contact', 'follow'];
  const seg = u < 0.5 ? 0 : 1, t = seg === 0 ? ease(cl(u * 2, 0, 1)) : easeOut(cl((u - 0.5) * 2, 0, 1));
  const a = key(keys[seg]), b = key(keys[seg + 1]);
  const tw = bh ? S.twist.map((x) => -x) : S.twist;
  const lk = kind === 'smash' ? LEFT.smash : bh ? LEFT.bh : LEFT.fh;
  return {
    arm: a.arm.clone().lerp(b.arm, t).normalize(), hd: a.hd.clone().lerp(b.hd, t).normalize(),
    face: V(...S.face), left: V(...lk[seg]).lerp(V(...lk[seg + 1]), t).normalize(),
    twist: lerp(tw[seg], tw[seg + 1], t), dip: S.dip * Math.sin(Math.PI * cl(u, 0, 1)),
  };
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _down = new THREE.Vector3(0, -1, 0);
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _h = new THREE.Vector3();

// Procedural animation controller.
export class Character {
  constructor(spec, rig) {
    this.spec = spec; this.rig = rig; this.root = rig.root;
    this.t = Math.random() * 10; this.blinkT = 2 + Math.random() * 3; this.blink = 0;
    this.run = 0; this.runPhase = 0;
    this.action = 'idle'; this.actionT = 0; this.side = 1; this.type = 'top'; this.charge = 0;
    this.squint = 0; this.lead = 9; this.idleReady = 0;
    this.aq = new THREE.Quaternion(); this.lq = new THREE.Quaternion(); this.rq = new THREE.Quaternion();
    rig.armR.quaternion.setFromUnitVectors(_down, REST.arm); this.aq.copy(rig.armR.quaternion);
  }
  // One-shot actions: 'swing' (side 1 forehand / -1 backhand, shot type), 'smash', 'serve', 'toss', 'celebrate', 'sad', 'dive', 'wave'.
  play(action, side = 1, type = 'top') { this.action = action; this.actionT = 0; this.side = side; this.type = KIND[type] || 'top'; }
  ready(side, type = 'top') {
    if (['swing', 'smash', 'serve', 'toss'].includes(this.action)) return;
    this.action = 'ready'; this.side = side; this.type = KIND[type] || 'top'; this.idleReady = 0;
  }

  update(dt, { speed = 0, charge = 0, gravity = 9 } = {}) {
    const r = this.rig;
    this.t += dt; this.actionT += dt;
    this.run = lerp(this.run, cl(speed / 5, 0, 1), Math.min(1, dt * 10));
    this.runPhase += dt * (6 + speed * 2.2);
    this.charge = lerp(this.charge, charge, Math.min(1, dt * 8));
    this.blinkT -= dt;
    if (this.blinkT < 0) { this.blink = 0.15; this.blinkT = 2.5 + Math.random() * 3.5; }
    this.blink = Math.max(0, this.blink - dt);
    r.eyes.scale.y = lerp(r.eyes.scale.y, this.blink > 0 ? 0.1 : this.squint > 0 ? 0.35 : 1, Math.min(1, dt * 30));

    const run = this.run, ph = this.runPhase, idle = Math.sin(this.t * 2.2), T = this.actionT;
    let bodyY = 0.02 * idle * (1 - run) + Math.abs(Math.sin(ph)) * 0.07 * run;
    let bodyRX = run * 0.18, bodyRY = 0, bodyRZ = 0, rootY = 0;
    let headRX = -0.05 + idle * 0.02, headRY = 0, headRZ = Math.sin(this.t * 0.9) * 0.04;
    const feetZ = [Math.sin(ph) * 0.16 * run, -Math.sin(ph) * 0.16 * run];
    const feetY = [Math.max(0, Math.cos(ph)) * 0.08 * run, Math.max(0, -Math.cos(ph)) * 0.08 * run];
    this.squint = 0;
    // Pose targets (all in model space).
    let A = REST.arm.clone(), H = REST.hd.clone(), F = REST.face.clone(), L = REST.left.clone();
    A.z += Math.sin(ph) * 0.25 * run; L.z -= Math.sin(ph) * 0.55 * run;
    A.normalize(); L.normalize();
    let fast = false;
    const blendSwing = (kind, u, w = 1) => {
      const s = samplePose(kind, this.side, u);
      A.lerp(s.arm, w).normalize(); H.lerp(s.hd, w).normalize(); F.lerp(s.face, w); L.lerp(s.left, w).normalize();
      bodyRY = lerp(bodyRY, s.twist, w); bodyY -= s.dip * w; bodyRX += (kind === 'smash' ? 0 : 0.08) * w * Math.sin(Math.PI * u);
    };
    const settle = (t0, len) => 1 - ease(cl((T - t0) / len, 0, 1)); // 1 while swinging, fades to 0 as we recover

    switch (this.action) {
      case 'ready': {
        // Hold the backswing, then wind forward as the ball arrives so the racket meets it at contact.
        const e = ease(cl(1 - this.lead / 0.24, 0, 1));
        blendSwing(this.type, 0.46 * e);
        bodyY -= 0.05; fast = e > 0.05;
        if (this.lead >= 9) { this.idleReady += dt; if (this.idleReady > 0.6) this.action = 'idle'; }
        break;
      }
      case 'swing': case 'smash': {
        const kind = this.action === 'smash' ? 'smash' : this.type;
        blendSwing(kind, 0.5 + 0.5 * cl(T / 0.22, 0, 1), settle(0.3, 0.3));
        fast = true; if (T > 0.62) this.action = 'idle';
        break;
      }
      case 'toss': {
        blendSwing('smash', Math.min(0.45, T * 0.9));
        bodyRX = -0.1 * cl(T / 0.35, 0, 1);
        break;
      }
      case 'serve': {
        blendSwing('smash', 0.5 + 0.5 * cl(T / 0.25, 0, 1), settle(0.3, 0.3));
        fast = true; if (T > 0.62) this.action = 'idle';
        break;
      }
      case 'celebrate': {
        rootY = Math.abs(Math.sin(T * 6)) * (9 / gravity) ** 0.5 * 0.35;
        A = V(0.35 + Math.sin(T * 12) * 0.15, 0.9, 0.15); H = V(0.1, 0.95, 0.2); F = V(0, 0, 1);
        L = V(-0.35 - Math.sin(T * 12) * 0.15, 0.9, 0.15);
        bodyRY = Math.sin(T * 3) * 0.3; this.squint = 1; headRX = -0.25;
        if (T > 2.4) this.action = 'idle';
        break;
      }
      case 'wave': {
        L = V(-0.5 + Math.sin(T * 10) * 0.35, 0.85, 0.1); this.squint = 1;
        if (T > 2) this.action = 'idle';
        break;
      }
      case 'sad': {
        headRX = 0.4; bodyRX = 0.15; bodyY -= 0.04;
        A = V(0.15, -0.95, 0.1); H = V(0, -0.8, 0.5); L = V(-0.15, -0.95, 0.1);
        headRY = Math.sin(T * 4) * 0.15 * Math.max(0, 1 - T);
        if (T > 2.2) this.action = 'idle';
        break;
      }
      case 'dive': {
        bodyRZ = this.side * 0.9 * Math.sin(Math.min(1, T / 0.5) * Math.PI);
        A = this.side > 0 ? V(0.95, 0.15, 0.4) : V(-0.1, -0.1, 0.95); H = V(0.2, 0.9, 0.3); fast = true;
        if (T > 0.8) this.action = 'idle';
        break;
      }
    }

    const k = Math.min(1, dt * 18);
    const b = r.body;
    b.position.y = lerp(b.position.y, bodyY, k);
    b.rotation.x = lerp(b.rotation.x, bodyRX, k);
    b.rotation.y = lerp(b.rotation.y, bodyRY, fast ? Math.min(1, dt * 30) : k);
    b.rotation.z = lerp(b.rotation.z, bodyRZ, k);
    r.head.rotation.x = lerp(r.head.rotation.x, headRX, k);
    r.head.rotation.y = lerp(r.head.rotation.y, headRY, k);
    r.head.rotation.z = lerp(r.head.rotation.z, headRZ, k);

    // Arms and racket: aim each arm along its direction, then pose the racket in the hand.
    const ka = Math.min(1, dt * (fast ? 45 : 16));
    this.aq.slerp(_q.setFromUnitVectors(_down, A), ka);
    r.armR.quaternion.copy(this.aq);
    this.lq.slerp(_q.setFromUnitVectors(_down, L), Math.min(1, dt * (fast ? 30 : 16)));
    r.armL.quaternion.copy(this.lq);
    _y.copy(H).normalize();
    _z.copy(F).addScaledVector(_y, -_y.dot(F));
    if (_z.lengthSq() < 1e-4) _z.set(0, 0, 1).addScaledVector(_y, -_y.z);
    _z.normalize(); _x.crossVectors(_y, _z);
    _q2.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    this.rq.slerp(_q2, ka);
    const rk = r.racket;
    rk.quaternion.copy(this.rq);
    _h.set(0, -0.31, 0).applyQuaternion(this.aq).add(r.armR.position);        // the hand
    rk.position.copy(_h).addScaledVector(_y.set(0, 1, 0).applyQuaternion(this.rq), 0.1);

    r.feet.forEach((f, i) => { f.position.z = feetZ[i]; f.position.y = feetY[i] + rootY; });
    b.position.y += rootY;
    const sq = 1 + Math.sin(this.t * 2.2) * 0.012 * (1 - run);
    b.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    // Charge aura follows the racket.
    r.aura.material.opacity = this.charge * (0.7 + Math.sin(this.t * 30) * 0.3);
    r.aura.position.copy(rk.position).addScaledVector(_y.set(0, 1, 0).applyQuaternion(this.rq), 0.3);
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
