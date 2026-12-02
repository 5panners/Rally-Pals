// Moonbase: a low-gravity court among craters, with a glass dome habitat, rocket, rover, satellite dish and Earth overhead.
import * as THREE from 'three';
import { Batch, M, blob, taperTube, lathe, painted, RoundedBoxGeometry, U } from '../../util/geo.js';
import { rng, fbm2, noise2, smooth, clamp } from '../../util/noise.js';
import { hardSurface, bannerTexture, earthTexture, glowSprite } from '../../util/textures.js';
import { baseCourt, nightUpdate } from './common.js';
import { grandstand, terrain, rocks, flag, starGeo, C } from '../kit.js';

const sky_night = (n) => (n > 0.5 ? Math.max(n, 0.85) : n);
const mul = (a, b) => new THREE.Matrix4().multiplyMatrices(a, b);
const craters = (() => {
  const r = rng(808), list = [];
  for (let i = 0; i < 70; i++) {
    const x = r.range(-260, 260), z = r.range(-260, 260), R = r.range(4, i < 8 ? 40 : 16);
    if (Math.abs(x) < 30 + R && Math.abs(z) < 40 + R) continue;
    list.push([x, z, R]);
  }
  list.push([60, -70, 26], [-70, 50, 22]);
  return list;
})();

function heightFn(x, z) {
  const dx = Math.max(0, Math.abs(x) - 19), dz = Math.max(0, Math.abs(z) - 30);
  const d = Math.hypot(dx, dz);
  let y = -0.04 + smooth(0, 30, d) * (fbm2(x * 0.03, z * 0.03, 4) * 3 + 1);
  for (const [cx, cz, R] of craters) {
    const q = Math.hypot(x - cx, z - cz) / R;
    if (q < 1.6) y += (q < 1 ? (q * q - 1) * R * 0.25 : 0) + Math.exp(-((q - 1) ** 2) * 18) * R * 0.08;
  }
  y += smooth(150, 320, d) * 35 * (fbm2(x * 0.008, z * 0.008, 3) + 0.6);
  return y;
}

export const moon = {
  id: 'moon', name: 'Moonbase', surface: 'Hard', blurb: 'Floaty low-gravity rallies under the stars, with Earth hanging in the sky.',
  physics: { e: 0.76, f: 0.84, g: 4.8, spinKick: 0.05 },
  time: 'space', times: ['space', 'sunlit'], weathers: ['meteors', 'clear'], clouds: 'none',
  card: 'radial-gradient(circle at 75% 25%,#6fb0ff 0 9%,transparent 10%),linear-gradient(160deg,#00010a 0%,#1a1f40 55%,#9aa3b5 56%,#6a7080 100%)',
  fans: { ears: ['round', 'pointy', 'long', 'round'], fur: ['#d8d8e8', '#ffe28a', '#9fe0ff', '#c8a8ff', '#ffb3c6', '#a0e8b0', '#ffffff'] },
  build() {
    const ctx = baseCourt(66, {
      tex: hardSurface(22, 40, '#5a4fd0', '#3a4258'), lines: '#dff6ff', rough: 0.45,
      net: { postColor: '#c8cdd8', tapeColor: '#8ff0ff', netColor: '#20243a' },
      furniture: { wood: '#c8cdd8', accent: '#5a4fd0', accent2: '#8ff0ff', metal: '#e8ecf2' },
      boards: [
        bannerTexture('Orbit Oats', '#2a2f55', '#ffffff', '#8ff0ff'),
        bannerTexture('Comet Cola', '#5a4fd0', '#ffffff', '#ffe066', 'Out of this world'),
        bannerTexture('Lunar Lollies', '#ff5a8a', '#ffffff', '#ffffff'),
        bannerTexture('RALLY PALS', '#1a1f40', '#8ff0ff', '#ffe066'),
      ],
      boardFrame: '#c8cdd8',
      floodOpts: { mastColor: '#c8cdd8', color: '#e8f4ff' },
      scoreboards: [
        { x: 0, y: 8, z: 31, ry: Math.PI, w: 7, h: 3.4, frame: '#2a2f55', trim: '#8ff0ff', title: 'MOONBASE' },
        { x: 17, y: 5.5, z: -27, ry: -0.5, w: 5, h: 2.6, frame: '#2a2f55', trim: '#8ff0ff', title: 'MOONBASE' },
      ],
    });
    const { group, near, far, r } = ctx;
    const neon = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    ctx.mats.neon = neon;

    const dustA = new THREE.Color('#b9bcc6'), dustB = new THREE.Color('#8a8e9a'), dark = new THREE.Color('#5e626e');
    group.add(terrain({
      size: 800, segs: 260, height: heightFn, roughness: 1,
      color: (x, y, z, ny) => {
        const n = fbm2(x * 0.05, z * 0.05, 4);
        let c = dustA.clone().lerp(dustB, clamp(n + 0.4, 0, 1));
        if (ny < 0.9) c.lerp(dark, smooth(0.9, 0.6, ny));
        return c;
      },
    }));
    // Boulders.
    const tr = rng(12), boulders = [];
    for (let i = 0; i < 120; i++) { const x = tr.range(-150, 150), z = tr.range(-150, 150); if (Math.abs(x) < 24 && Math.abs(z) < 34) continue; boulders.push({ x, z, y: heightFn(x, z) - 0.2, s: tr.range(0.3, 2.5), flat: 0.7 }); }
    group.add(rocks(boulders, { color: '#9a9ea8' }));

    // Metal stands with glowing neon trim.
    const theme = { riser: '#d8dce6', trim: '#2a2f55', seats: ['#5a4fd0', '#8ff0ff', '#ff5a8a', '#ffe066'], roof: ['#2a2f55', '#c8cdd8'], post: '#c8cdd8' };
    const galaxy = (i, row, n) => (Math.sin(i * 0.4 + row) > 0.6 ? '#ffe066' : ['#2a2f55', '#5a4fd0', '#3a3f7a'][(i + row) % 3]);
    for (const s of [-1, 1]) {
      ctx.seats.push(...grandstand(near, { x: s * 13.4, z: 0, ry: -s * Math.PI / 2, length: 21, rows: 7, theme, group, seatPattern: galaxy, banner: bannerTexture(s < 0 ? 'Rocket Rolls' : 'Star Sprinkle Co.', '#2a2f55', '#ffffff', '#8ff0ff') }));
      near.add('neon', new THREE.BoxGeometry(0.08, 0.08, 21.4), '#8ff0ff', M(s * 12.9, 0.85, 0));
      near.add('neon', new THREE.BoxGeometry(0.08, 0.08, 21.4), '#ff5ad0', M(s * 12.9, 0.35, 0));
    }
    ctx.seats.push(...grandstand(near, { x: 0, z: 23.6, ry: Math.PI, length: 17, rows: 5, theme, group, seatPattern: galaxy }));
    // Neon court surround.
    for (const s of [-1, 1]) near.add('neon', new THREE.BoxGeometry(22.4, 0.05, 0.08), s > 0 ? '#8ff0ff' : '#ff5ad0', M(0, 0.03, s * 20.2));

    // Glass dome habitat behind the far end.
    const dz = -50, dy = heightFn(0, dz) - 0.4;
    far.add('matte', new THREE.CylinderGeometry(16.5, 17, 1.2, 48), '#c8cdd8', M(0, dy + 0.6, dz));
    const domeG = new THREE.SphereGeometry(15, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2);
    const dome = new THREE.Mesh(domeG, new THREE.MeshStandardMaterial({ color: '#bfe8ff', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
    dome.position.set(0, dy + 1.2, dz); group.add(dome);
    for (let i = 0; i < 16; i++) far.add('metal', new THREE.TorusGeometry(15.05, 0.12, 6, 48, Math.PI), '#e8ecf2', M(0, dy + 1.2, dz, 0, (i / 16) * Math.PI, 0));
    for (let k = 1; k < 5; k++) { const a = (k / 5) * Math.PI / 2; far.add('metal', new THREE.TorusGeometry(15.05 * Math.cos(a), 0.1, 6, 64), '#e8ecf2', M(0, dy + 1.2 + 15 * Math.sin(a), dz, Math.PI / 2, 0, 0)); }
    // Garden inside the dome (little trees and glowing planters).
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2, rr = 8 + (i % 2) * 3;
      const x = Math.cos(a) * rr, z = dz + Math.sin(a) * rr;
      far.add('matte', new THREE.CylinderGeometry(0.25, 0.35, 3, 8), '#7a5236', M(x, dy + 2.7, z));
      far.add('matte', blob(1.6, 2, 0.2, 2, i), ['#5fbf5a', '#8fe08a', '#ff9ad0'][i % 3], M(x, dy + 4.8, z));
      far.add('neon', new THREE.TorusGeometry(0.9, 0.06, 6, 20), '#8ff0ff', M(x, dy + 1.25, z, Math.PI / 2, 0, 0));
    }
    // Modules and connecting tubes.
    const modules = [[-30, -42], [30, -40], [-36, -14], [36, -12]];
    for (const [x, z] of modules) {
      const y = heightFn(x, z);
      far.add('matte', new THREE.CylinderGeometry(4, 4, 7, 24), (p) => (Math.abs(p.y - y - 3.5) < 0.3 ? '#5a4fd0' : '#e8ecf2'), M(x, y + 3.5, z, 0, 0, Math.PI / 2));
      far.add('matte', new THREE.SphereGeometry(4, 24, 12), '#e8ecf2', M(x - 3.5, y + 3.5, z, 0, 0, 0, 0.4, 1, 1));
      far.add('matte', new THREE.SphereGeometry(4, 24, 12), '#e8ecf2', M(x + 3.5, y + 3.5, z, 0, 0, 0, 0.4, 1, 1));
      for (let k = -2; k <= 2; k++) far.add('win', new THREE.CircleGeometry(0.55, 16), '#2a3648', M(x + k * 1.4, y + 4.2, z + (z < -30 ? 3.95 : 3.95), 0, 0, 0));
      for (let k = -1; k <= 1; k += 2) far.add('metal', new THREE.CylinderGeometry(0.3, 0.4, 1.4, 8), '#8a8e9a', M(x + k * 2.5, y + 0.4, z));
      const to = new THREE.Vector3(Math.sign(x) * 14, dy + 2.4, dz + Math.abs(z - dz) * 0.2);
      far.add('metal', taperTube([new THREE.Vector3(x - Math.sign(x) * 4, y + 2.4, z), to], 1.1, 14, 6), '#c8cdd8');
    }
    // Solar panel field.
    for (let i = 0; i < 10; i++) {
      const x = -60 + (i % 5) * 7, z = -20 - Math.floor(i / 5) * 9, y = heightFn(x, z);
      far.add('metal', new THREE.CylinderGeometry(0.15, 0.15, 2.2, 6), '#8a8e9a', M(x, y + 1.1, z));
      far.add('gloss', new RoundedBoxGeometry(5.5, 0.12, 3.2, 1, 0.04), (p) => ((Math.floor((p.x - x + 3) * 2) + Math.floor((p.z - z + 2) * 2)) % 2 ? '#2a3a8a' : '#1f2c6e'), M(x, y + 2.3, z, -0.5, 0.2, 0));
    }

    // Rocket on its launch pad behind the +Z end, with a gantry.
    const rx = 26, rz = 52, ry0 = heightFn(rx, rz);
    far.add('matte', new THREE.CylinderGeometry(7, 7.5, 1.2, 32), '#8a8e9a', M(rx, ry0 + 0.6, rz));
    far.add('gloss', lathe([[0.01, 0], [2.4, 0], [2.6, 2], [2.6, 16], [2.2, 20], [1.2, 24], [0.01, 26]], 32), (p) => (p.y - ry0 > 8 && p.y - ry0 < 10.5 ? '#e2263c' : p.y - ry0 > 22 ? '#e2263c' : '#f4f6fa'), M(rx, ry0 + 1.2, rz));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const fs = new THREE.Shape(); fs.moveTo(0, 0); fs.lineTo(3.2, -1); fs.lineTo(3.2, 1.5); fs.lineTo(0, 6); fs.lineTo(0, 0);
      far.add('gloss', new THREE.ExtrudeGeometry(fs, { depth: 0.3, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 }), '#e2263c', M(rx + Math.cos(a) * 2.3, ry0 + 2, rz + Math.sin(a) * 2.3, 0, -a, 0));
    }
    for (const yy of [14, 18]) far.add('win', new THREE.CircleGeometry(0.8, 20), '#8ff0ff', M(rx, ry0 + yy, rz - 2.62, 0, Math.PI, 0));
    far.add('metal', new RoundedBoxGeometry(2, 28, 2, 1, 0.1), (p) => (Math.sin(p.y * 2) > 0.85 ? '#ffd34d' : '#c8cdd8'), M(rx + 6, ry0 + 14, rz));
    for (let k = 0; k < 4; k++) far.add('metal', new THREE.BoxGeometry(3.6, 0.3, 0.6), '#ffd34d', M(rx + 4.2, ry0 + 6 + k * 5, rz));
    group.add(flag(new THREE.Vector3(rx - 8, ry0 + 5, rz - 4), '#5a4fd0', 1.6, 1));
    far.add('metal', new THREE.CylinderGeometry(0.06, 0.06, 5.5, 6), '#ffffff', M(rx - 8, ry0 + 2.75, rz - 4));

    // Satellite dish that slowly scans the sky.
    const dishB = new Batch(ctx.mats, { shadow: false });
    dishB.add('gloss', lathe([[0.01, 0], [3, 0.9], [3.2, 1.0], [3.05, 1.05], [0.01, 0.15]], 32), '#f4f6fa', M(0, 0, 0, Math.PI / 2.4, 0, 0));
    dishB.add('metal', new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), '#8a8e9a', M(0, 0.5, 1.1, Math.PI / 2.4, 0, 0));
    dishB.add('neon', new THREE.SphereGeometry(0.2, 10, 8), '#ff5a8a', M(0, 1.0, 2.2));
    const dish = dishB.build('dish');
    const dx0 = -34, dz0 = 40, dyy = heightFn(dx0, dz0);
    near.add('metal', new THREE.CylinderGeometry(0.4, 0.7, 6, 12), '#c8cdd8', M(dx0, dyy + 3, dz0));
    dish.position.set(dx0, dyy + 6.4, dz0); group.add(dish);

    // Rover parked by the court, with an antenna and balloon tyres.
    {
      const x = 20, z = -27, y = heightFn(x, z);
      const T = M(x, y, z, 0, 0.7, 0);
      near.add('gloss', new RoundedBoxGeometry(3.4, 1.1, 2.1, 3, 0.3), '#f4f6fa', mul(T, M(0, 1.4, 0)));
      near.add('win', new RoundedBoxGeometry(1.2, 0.7, 1.9, 3, 0.25), '#2a3648', mul(T, M(0.8, 2.1, 0)));
      for (const [wx, wz] of [[-1.2, -1.15], [1.2, -1.15], [-1.2, 1.15], [1.2, 1.15]]) {
        near.add('matte', new THREE.TorusGeometry(0.45, 0.25, 10, 20), '#3a3f4a', mul(T, M(wx, 0.7, wz)));
        near.add('metal', new THREE.CylinderGeometry(0.3, 0.3, 0.3, 12), '#ffd34d', mul(T, M(wx, 0.7, wz, Math.PI / 2, 0, 0)));
      }
      near.add('metal', new THREE.CylinderGeometry(0.03, 0.03, 1.6, 6), '#8a8e9a', mul(T, M(-1.2, 2.7, 0.6)));
      near.add('neon', new THREE.SphereGeometry(0.12, 8, 6), '#ff5a8a', mul(T, M(-1.2, 3.5, 0.6)));
      near.add('gloss', lathe([[0.01, 0], [0.6, 0.25], [0.65, 0.3], [0.01, 0.05]], 16), '#f4f6fa', mul(T, M(-0.9, 2.1, -0.7, 0.6, 0, 0)));
    }

    // Earth, big and blue, plus a few distant planets.
    const earth = new THREE.Mesh(new THREE.SphereGeometry(60, 64, 32), new THREE.MeshStandardMaterial({ map: earthTexture(), roughness: 0.8, emissive: '#1a3060', emissiveIntensity: 0.25 }));
    earth.position.set(-260, 260, -520); earth.material.fog = false;
    group.add(earth);
    const atmo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite('rgba(120,180,255,1)'), transparent: true, opacity: 0.55, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    atmo.position.copy(earth.position); atmo.scale.setScalar(185); group.add(atmo);
    const ringed = new THREE.Mesh(new THREE.SphereGeometry(14, 32, 16), new THREE.MeshStandardMaterial({ color: '#ffcf8a', roughness: 0.9, fog: false, emissive: '#402a10', emissiveIntensity: 0.4 }));
    ringed.position.set(420, 160, 300); group.add(ringed);
    const ring = new THREE.Mesh(new THREE.RingGeometry(20, 30, 48), new THREE.MeshBasicMaterial({ color: '#e8d0a8', side: THREE.DoubleSide, transparent: true, opacity: 0.7, fog: false }));
    ring.position.copy(ringed.position); ring.rotation.set(1.2, 0.3, 0); group.add(ring);

    ctx.finish();
    ctx.update = (dt, night) => {
      nightUpdate(ctx, sky_night(night));
      dish.rotation.y += dt * 0.15;
      earth.rotation.y += dt * 0.01;
    };
    return ctx;
  },
};
