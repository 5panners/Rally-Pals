// Beach Boardwalk: a sand court by the sea with a pier, Ferris wheel, lighthouse, huts and sandcastles.
import * as THREE from 'three';
import { Batch, M, blob, taperTube, lathe, painted, RoundedBoxGeometry, U } from '../../util/geo.js';
import { rng, fbm2, noise2, smooth, clamp } from '../../util/noise.js';
import { sandSurface, bannerTexture, glowSprite } from '../../util/textures.js';
import { baseCourt, nightUpdate } from './common.js';
import { grandstand, terrain, forest, rocks, water, bunting, flag, umbrella, stringLights, C } from '../kit.js';
import { mountains } from '../props.js';

const mul = (a, b) => new THREE.Matrix4().multiplyMatrices(a, b);

function heightFn(x, z) {
  const flat = Math.max(0, Math.abs(z) - 30);
  let y = -0.04;
  // Toward the sea (+X) the beach slopes into the water.
  y -= smooth(24, 70, x) * 4 + smooth(70, 200, x) * 10;
  // Dunes inland (-X) and behind the ends.
  const dune = (fbm2(x * 0.03, z * 0.03, 4) * 0.5 + 0.5) * 5;
  const inland = smooth(-20, -45, x) + smooth(30, 45, Math.abs(z)) * smooth(24, 10, x);
  y += dune * clamp(inland, 0, 1);
  y += smooth(-90, -220, x) * 30 * (fbm2(x * 0.01, z * 0.01, 3) * 0.5 + 0.8);
  return y + (flat > 0 ? 0 : 0);
}

export const beach = {
  id: 'beach', name: 'Beach Boardwalk', surface: 'Sand', blurb: 'Slow, soft bounces by the sea. Ferris wheel, gulls and a lighthouse.',
  physics: { e: 0.5, f: 0.7, g: 9.0, spinKick: 0.03 },
  time: 'golden', weathers: ['clear', 'breezy', 'rain'], clouds: 'fluffy',
  card: 'linear-gradient(160deg,#ffcf8a 0%,#ffe6b0 35%,#3fb3d9 36%,#2a7fb8 60%,#f1d7a0 61%,#e5c088 100%)',
  fans: { ears: ['round', 'pointy', 'round', 'long'], fur: ['#f2a65a', '#fff3e0', '#8f6a4a', '#9ec7e8', '#f5d27a', '#d98c5f', '#ffffff'] },
  build() {
    const ctx = baseCourt(22, {
      tex: sandSurface(22, 40, '#eed3a0'), lines: '#2b7bd6', rough: 1.0,
      net: { postColor: '#2b7bd6', tapeColor: '#ffffff' },
      furniture: { wood: '#d9b27c', accent: '#ff6b5a', accent2: '#ffffff', metal: '#f0f0f0' },
      boards: [
        bannerTexture('Shell Yeah Smoothies', '#ff6b5a', '#fff', '#ffe066'),
        bannerTexture('Sandy Paws Sunscreen', '#2b9fd6', '#fff', '#ffe066', 'SPF fun'),
        bannerTexture('Driftwood Donuts', '#f2a65a', '#fff', '#ffffff'),
        bannerTexture('RALLY PALS', '#1f7fa8', '#fff', '#ffd34d'),
      ],
      boardFrame: '#1f6f9a',
      scoreboards: [
        { x: -6, y: 6.5, z: 30, ry: Math.PI + 0.15, w: 6, h: 3, frame: '#1f6f9a', trim: '#ffd34d', title: 'BEACH BOARDWALK' },
        { x: 16, y: 6, z: -29, ry: -0.35, w: 5, h: 2.6, frame: '#1f6f9a', trim: '#ffd34d', title: 'BEACH BOARDWALK' },
      ],
    });
    const { group, near, far, r } = ctx;

    const wet = new THREE.Color('#c7a577'), dry = new THREE.Color('#f0d9a8'), grass = new THREE.Color('#9ab86a'), cliff = new THREE.Color('#7f9a5a');
    group.add(terrain({
      size: 800, segs: 240, height: heightFn,
      color: (x, y, z, ny) => {
        const n = fbm2(x * 0.06, z * 0.06, 3);
        let c = dry.clone().offsetHSL(0, 0, n * 0.05);
        if (y < -0.2) c.lerp(wet, smooth(-0.2, -0.6, y));
        if (y > 2.5 && x < -30) c.lerp(grass, smooth(2.5, 5, y) * (0.5 + n));
        if (y > 8) c.lerp(cliff, smooth(8, 16, y));
        return c;
      },
    }));
    group.add(water({ size: 900, color: '#35b6d6', deep: '#145e9e', y: -0.32 }).translateX(478));

    // Bleachers with striped canopies.
    const theme = { riser: '#e9eef2', trim: '#2b7bd6', seats: ['#ff6b5a', '#ffd34d', '#35b6d6', '#ffffff'], roof: ['#ff6b5a', '#ffffff'], post: '#ffffff' };
    const wave = (i, row) => ['#35b6d6', '#7fd3ea', '#ffffff', '#ffd34d', '#ff6b5a'][Math.floor((i * 0.5 + row + Math.sin(i * 0.5) * 1.5) % 5 + 5) % 5];
    ctx.seats.push(...grandstand(near, { x: -13.4, z: 0, ry: Math.PI / 2, length: 21, rows: 6, theme, group, seatPattern: wave, banner: bannerTexture('Sea Biscuit Snacks', '#2b7bd6', '#fff', '#ffe066') }));
    ctx.seats.push(...grandstand(near, { x: 13.4, z: 0, ry: -Math.PI / 2, length: 21, rows: 6, theme: { ...theme, roof: ['#35b6d6', '#ffffff'] }, group, seatPattern: wave, banner: bannerTexture('Wave Riders Club', '#35b6d6', '#fff', '#ffffff') }));

    // Beach towels, umbrellas and sandcastles behind both ends.
    const towelC = [['#ff6b5a', '#ffffff'], ['#35b6d6', '#ffe066'], ['#ffd34d', '#ff8ab3'], ['#7fd36a', '#ffffff']];
    for (const end of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const x = -11 + i * 2.8 + r.range(-0.3, 0.3), z = end * (24.5 + (i % 2) * 2.4);
        const y = heightFn(x, z), [c1, c2] = towelC[i % 4];
        const ry = end > 0 ? Math.PI : 0;
        near.add('matte', new THREE.BoxGeometry(1.0, 0.02, 1.9), (p) => (Math.floor((p.x - x + 0.5) * 6) % 2 ? c1 : c2), M(x, y + 0.01, z, 0, ry + r.range(-0.2, 0.2), 0));
        ctx.groundSeat(x, y + 0.02, z - end * 0.2, ry);
        if (i % 2 === 0) {
          near.add('metal', new THREE.CylinderGeometry(0.03, 0.03, 2.3, 6), '#ffffff', M(x + 0.7, y + 1.1, z, 0.1, 0, 0.12));
          umbrella(near, x + 0.85, y + 2.25, z, 1.3, [c1, '#ffffff'], 8, 'cloth');
        }
      }
      // Sandcastles.
      for (let i = 0; i < 2; i++) sandcastle(near, end * (i ? -6 : 8), end * 31, r);
    }
    // Beach balls.
    for (let i = 0; i < 6; i++) {
      const x = r.range(-16, 16), z = r.sign() * r.range(23, 34);
      near.add('gloss', new THREE.SphereGeometry(0.35, 18, 12), (p) => ['#ff6b5a', '#ffffff', '#35b6d6', '#ffd34d', '#ffffff', '#7fd36a'][Math.floor(((Math.atan2(p.z - z, p.x - x) + Math.PI) / (Math.PI * 2)) * 6) % 6], M(x, heightFn(x, z) + 0.33, z));
    }

    // Boardwalk along the shore with lamps, kiosks and string lights.
    const bwX = 24.5;
    near.add('matte', new RoundedBoxGeometry(6, 0.25, 140, 2, 0.05), (p) => (Math.abs(((p.z % 0.5) + 0.5) % 0.5) < 0.04 ? '#8a6440' : painted('#c8975f', 0.08, 2)(p)), M(bwX, 0.35, 0));
    for (let z = -68; z <= 68; z += 4) {
      for (const s of [-1, 1]) near.add('matte', new THREE.CylinderGeometry(0.14, 0.14, 2.5, 8), '#7a5536', M(bwX + s * 2.8, -0.9, z));
      near.add('matte', new THREE.BoxGeometry(0.1, 1.0, 0.1), '#ffffff', M(bwX + 2.9, 0.95, z));
    }
    near.add('matte', new THREE.BoxGeometry(0.1, 0.08, 140), '#ffffff', M(bwX + 2.9, 1.45, 0));
    for (let z = -60; z <= 60; z += 12) {
      near.add('metal', new THREE.CylinderGeometry(0.07, 0.1, 4.2, 10), '#2a3e5c', M(bwX + 2.6, 2.5, z));
      near.add('metal', new THREE.TorusGeometry(0.35, 0.05, 6, 16, Math.PI), '#2a3e5c', M(bwX + 2.6, 4.6, z, 0, Math.PI / 2, 0));
      near.add('win', new THREE.SphereGeometry(0.22, 12, 10), '#fff3c4', M(bwX + 2.6, 4.25, z + 0.35));
      near.add('win', new THREE.SphereGeometry(0.22, 12, 10), '#fff3c4', M(bwX + 2.6, 4.25, z - 0.35));
    }
    for (let z = -60; z < 60; z += 12) stringLights(near, new THREE.Vector3(bwX + 2.6, 4.4, z), new THREE.Vector3(bwX + 2.6, 4.4, z + 12), { sag: 0.7, colors: ['#ffe9a8', '#ff8ab3', '#8fe0ff', '#c6ff9a'] });
    // Kiosks.
    kiosk(near, bwX - 1, 38, '#ff8ab3', 'cone');
    kiosk(near, bwX - 1, -46, '#35b6d6', 'fish');
    kiosk(near, bwX - 1, 54, '#ffd34d', 'cone');

    // Pier out to sea with a Ferris wheel.
    const pz = -44;
    near.add('matte', new RoundedBoxGeometry(110, 0.3, 7, 2, 0.06), (p) => (Math.abs(((p.x % 0.45) + 0.45) % 0.45) < 0.04 ? '#7a5638' : painted('#b8865a', 0.08, 2)(p)), M(bwX + 57, 1.0, pz));
    for (let x = bwX + 4; x < bwX + 112; x += 5) for (const s of [-1, 1]) {
      far.add('matte', new THREE.CylinderGeometry(0.22, 0.25, 6, 8), '#5e4630', M(x, -2, pz + s * 3.2));
      far.add('matte', new THREE.BoxGeometry(0.12, 1.1, 0.12), '#ffffff', M(x, 1.7, pz + s * 3.4));
    }
    for (const s of [-1, 1]) far.add('matte', new THREE.BoxGeometry(108, 0.1, 0.12), '#ffffff', M(bwX + 58, 2.25, pz + s * 3.4));
    const fw = ferrisWheel(ctx.mats, 16);
    fw.group.position.set(bwX + 72, 1.2, pz);
    fw.group.rotation.y = 0.2;
    group.add(fw.group);
    ctx.updaters.push(fw.update);

    // Lighthouse on rocks, seen from the far end.
    const lh = lighthouse(far, near, 70, 60);
    group.add(lh.beam);
    ctx.updaters.push((dt, night) => lh.update(dt, night));
    group.add(rocks([[64, 56, 5], [74, 62, 6], [68, 68, 4], [78, 52, 3.5], [60, 64, 3]].map(([x, z, s]) => ({ x, z, y: -1.4, s, flat: 0.7 })), { color: '#8e8a82' }));

    // Beach huts in a row on the dunes (-X side).
    const hutC = ['#ff6b5a', '#35b6d6', '#ffd34d', '#7fd36a', '#ff8ab3', '#b28cff', '#ffffff'];
    for (let i = 0; i < 9; i++) {
      const z = -32 + i * 8, x = -26 - Math.abs(Math.sin(i)) * 2;
      beachHut(near, x, heightFn(x, z), z, Math.PI / 2, hutC[i % hutC.length]);
    }
    // Lifeguard tower.
    lifeguard(near, 20, heightFn(20, -27), -27);
    // Surfboards stuck in the sand.
    for (let i = 0; i < 5; i++) near.add('gloss', new RoundedBoxGeometry(0.55, 2.2, 0.08, 4, 0.06), (p) => (Math.abs(p.x - (-20 + i * 0.8)) < 0.06 ? '#ffffff' : hutC[i]), M(-20 + i * 0.8, heightFn(-20, 26) + 0.9, 26 + Math.sin(i) * 0.2, 0, 0.3, 0.12 * (i - 2)));

    // Palms and dune grass.
    const tr = rng(33), palms = [];
    for (let i = 0; i < 70; i++) {
      const x = tr.range(-120, 18), z = tr.range(-120, 120);
      if ((Math.abs(x) < 20 && Math.abs(z) < 34) || (x < -22 && x > -31 && Math.abs(z) < 38)) continue;
      palms.push({ x, z, y: heightFn(x, z) - 0.1, s: tr.range(0.85, 1.25) });
    }
    for (const [x, z] of [[-18, -24], [18, -23], [-18, 24], [18, 25], [22, 0]]) palms.push({ x, z, y: heightFn(x, z), s: 1.1 });
    group.add(forest('palm', palms, { variants: 4, seed: 5, sway: 0.02 }));
    const bush = [];
    for (let i = 0; i < 90; i++) { const x = tr.range(-90, 10), z = tr.range(-100, 100); if (x < -20 || Math.abs(z) > 34) bush.push({ x, z, y: heightFn(x, z) - 0.1, s: tr.range(0.4, 0.8), tint: new THREE.Color().setHSL(0.2 + tr() * 0.05, 0.4, 0.8) }); }
    group.add(forest('bush', bush, { variants: 2, seed: 9, opts: { dark: '#6f8f3a', light: '#c4d77a' } }));

    // Sailboats bobbing on the sea.
    const boats = [];
    for (let i = 0; i < 5; i++) {
      const b = new Batch(ctx.mats, { shadow: false });
      const hc = hutC[i];
      b.add('gloss', lathe([[0.01, -0.6], [1.2, -0.3], [1.5, 0.4], [0.01, 0.4]], 16), hc, M(0, 0, 0, 0, 0, 0, 1, 1, 3));
      b.add('matte', new THREE.CylinderGeometry(0.07, 0.07, 7, 6), '#ffffff', M(0, 3.8, 0.5));
      const sail = new THREE.BufferGeometry(); sail.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.8, 0.6, 0, 7, 0.6, 0, 0.8, -3.2], 3)); sail.computeVertexNormals();
      b.add('cloth', sail, '#ffffff');
      const sail2 = new THREE.BufferGeometry(); sail2.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.8, 0.8, 0, 6, 0.8, 0, 0.8, 3.6], 3)); sail2.computeVertexNormals();
      b.add('cloth', sail2, hc);
      const g = b.build('boat'); g.position.set(90 + i * 45, -0.2, -120 + i * 60); g.userData = { ph: i * 1.7, z0: g.position.z };
      group.add(g); boats.push(g);
    }
    // Gulls circling.
    const gulls = makeGulls(14);
    group.add(gulls.group);
    ctx.updaters.push((dt) => {
      for (const b of boats) { const d = b.userData; d.ph += dt; b.position.y = -0.25 + Math.sin(d.ph * 1.3) * 0.15; b.rotation.z = Math.sin(d.ph) * 0.06; b.position.z = d.z0 + Math.sin(d.ph * 0.05) * 20; }
      gulls.update(dt);
    });

    // Bunting across the ends.
    const bunt = ['#ff6b5a', '#ffd34d', '#35b6d6', '#ffffff'];
    for (const s of [-1, 1]) bunting(near, new THREE.Vector3(-13.8, 10, s * 21.5), new THREE.Vector3(13.8, 10, s * 21.5), bunt, 2.2);
    mountains(far, { base: '#7fa0b8', cap: null, hMin: 25, hMax: 55, rMin: 330, rMax: 400, count: 10 });

    ctx.finish();
    ctx.update = (dt, night) => { nightUpdate(ctx, night); fw.setNight(night); for (const u of ctx.updaters) u(dt, night); };
    return ctx;
  },
};

function sandcastle(b, x, z, r) {
  const y = heightFn(x, z) - 0.05;
  const sand = painted('#e3c48c', 0.06, 8);
  b.add('matte', new RoundedBoxGeometry(2.2, 0.5, 2.2, 2, 0.1), sand, M(x, y + 0.25, z));
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    b.add('matte', new THREE.CylinderGeometry(0.32, 0.38, 1.1, 12), sand, M(x + dx * 1.05, y + 0.55, z + dz * 1.05));
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; b.add('matte', new THREE.BoxGeometry(0.12, 0.16, 0.12), sand, M(x + dx * 1.05 + Math.cos(a) * 0.27, y + 1.16, z + dz * 1.05 + Math.sin(a) * 0.27, 0, -a, 0)); }
  }
  b.add('matte', new THREE.CylinderGeometry(0.45, 0.55, 1.6, 14), sand, M(x, y + 0.8, z));
  b.add('matte', new THREE.ConeGeometry(0.5, 0.6, 14), sand, M(x, y + 1.9, z));
  b.add('matte', new THREE.CylinderGeometry(0.015, 0.015, 0.7, 4), '#8a6440', M(x, y + 2.4, z));
  b.add('cloth', new THREE.PlaneGeometry(0.35, 0.22), r.pick(['#ff6b5a', '#35b6d6', '#ffd34d']), M(x + 0.18, y + 2.6, z));
  b.add('matte', new RoundedBoxGeometry(0.5, 0.6, 0.1, 2, 0.1), '#b89462', M(x, y + 0.55, z + 0.56));
  for (let i = 0; i < 5; i++) b.add('gloss', new THREE.SphereGeometry(0.07, 8, 6), ['#ffc6d9', '#ffffff', '#ffe3b0'][i % 3], M(x + r.range(-1.3, 1.3), y + 0.52, z + r.range(-1.3, 1.3), 0, 0, 0, 1, 0.5, 1));
  // Bucket and spade.
  b.add('gloss', lathe([[0.01, 0], [0.18, 0], [0.24, 0.32], [0.25, 0.34]], 14), '#35b6d6', M(x + 1.8, y, z + 0.6));
  b.add('gloss', new RoundedBoxGeometry(0.2, 0.25, 0.04, 2, 0.02), '#ff6b5a', M(x - 1.7, y + 0.15, z + 0.9, 0.3, 0, 0.2));
}

function kiosk(b, x, z, color, sign) {
  b.add('matte', new RoundedBoxGeometry(3, 2.4, 2.6, 2, 0.1), '#fff6e8', M(x, 1.7, z));
  b.add('matte', new RoundedBoxGeometry(3.2, 0.3, 2.8, 2, 0.1), color, M(x, 3.05, z));
  for (let i = 0; i < 7; i++) b.add('cloth', new THREE.PlaneGeometry(3.3 / 7, 1.0), i % 2 ? color : '#ffffff', M(x - 1.4, 2.65, z - 1.45 + (i + 0.5) * (2.9 / 7), -0.5, -Math.PI / 2, 0, 1, 1, 1));
  b.add('matte', new RoundedBoxGeometry(0.4, 1.1, 2.6, 2, 0.08), color, M(x - 1.45, 1.05, z));
  if (sign === 'cone') {
    b.add('matte', new THREE.ConeGeometry(0.55, 1.6, 16), (p) => (Math.sin(p.y * 20 + Math.atan2(p.z - z, p.x - x) * 3) > 0 ? '#d79b55' : '#c3803d'), M(x, 4.3, z, Math.PI, 0, 0));
    b.add('gloss', blob(0.6, 2, 0.12, 3, 3), '#ffb3cf', M(x, 5.25, z));
    b.add('gloss', new THREE.SphereGeometry(0.15, 10, 8), '#e2574c', M(x, 5.85, z));
  } else {
    b.add('gloss', blob(0.6, 2, 0.05, 2, 5, [1.6, 0.8, 0.45]), color, M(x, 4.2, z, 0, Math.PI / 2, 0));
    b.add('gloss', new THREE.ConeGeometry(0.5, 0.7, 3), color, M(x, 4.2, z + 1.2, Math.PI / 2, 0, 0));
    b.add('gloss', new THREE.SphereGeometry(0.1, 8, 6), '#ffffff', M(x - 0.3, 4.4, z - 0.6));
  }
}

function beachHut(b, x, y, z, ry, color) {
  const T = M(x, y, z, 0, ry, 0);
  for (let i = 0; i < 12; i++) b.add('matte', new THREE.BoxGeometry(0.22, 2.4, 2.6), i % 2 ? color : new THREE.Color(color).offsetHSL(0, 0, 0.08), mul(T, M(-1.2 + i * 0.218, 1.45, 0)));
  b.add('matte', new THREE.BoxGeometry(2.8, 0.25, 2.8), '#e8dcc6', mul(T, M(0, 0.15, 0)));
  for (const s of [-1, 1]) b.add('matte', new RoundedBoxGeometry(1.9, 0.14, 3.0, 2, 0.04), '#ffffff', mul(T, M(s * 0.75, 3.05, 0, 0, 0, -s * 0.55)));
  b.add('matte', new RoundedBoxGeometry(1.0, 1.7, 0.1, 2, 0.04), '#ffffff', mul(T, M(0, 1.2, 1.32)));
  b.add('gloss', new THREE.CircleGeometry(0.22, 16), '#ffd34d', mul(T, M(0, 3.0, 1.33)));
  b.add('matte', new RoundedBoxGeometry(2.6, 0.1, 0.8, 1, 0.03), '#c8975f', mul(T, M(0, 0.3, 1.7)));
}

function lifeguard(b, x, y, z) {
  for (const [dx, dz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) b.add('matte', new THREE.CylinderGeometry(0.08, 0.1, 3.2, 8), '#ffffff', M(x + dx, y + 1.6, z + dz));
  b.add('matte', new RoundedBoxGeometry(2.4, 0.15, 2.4, 1, 0.04), '#c8975f', M(x, y + 3.2, z));
  b.add('matte', new RoundedBoxGeometry(2.0, 1.6, 2.0, 2, 0.08), '#ff6b5a', M(x, y + 4.05, z));
  b.add('win', new THREE.BoxGeometry(1.6, 0.6, 0.05), '#2a3648', M(x, y + 4.3, z + 1.01));
  b.add('matte', new RoundedBoxGeometry(2.6, 0.2, 2.6, 2, 0.08), '#ffffff', M(x, y + 4.95, z));
  b.add('matte', new THREE.BoxGeometry(0.9, 0.08, 4), '#c8975f', M(x, y + 1.6, z + 2.5, -0.75, 0, 0));
  b.add('matte', new THREE.CylinderGeometry(0.03, 0.03, 2, 6), '#ffffff', M(x + 1.1, y + 6, z + 1.1));
  b.add('cloth', new THREE.PlaneGeometry(0.7, 0.45), '#e2574c', M(x + 1.45, y + 6.7, z + 1.1));
  b.add('gloss', new THREE.TorusGeometry(0.32, 0.1, 8, 20), (p) => (Math.sin(Math.atan2(p.y - y - 3.9, p.x - x) * 4) > 0 ? '#ffffff' : '#e2574c'), M(x, y + 3.9, z + 1.1));
}

function ferrisWheel(mats, R) {
  const group = new THREE.Group();
  const b = new Batch(mats, { shadow: false });
  // A-frame supports.
  for (const s of [-1, 1]) for (const d of [-1, 1]) b.add('metal', taperTube([new THREE.Vector3(d * R * 0.55, 0, s * 1.6), new THREE.Vector3(0, R + 1.5, s * 1.3)], 0.22, 8, 1), '#f4f4f4');
  b.add('matte', new RoundedBoxGeometry(R * 1.4, 0.6, 5, 2, 0.1), '#2b7bd6', M(0, 0.3, 0));
  group.add(b.build('fw-base'));
  const wheel = new Batch(mats, { shadow: false });
  wheel.add('metal', new THREE.CylinderGeometry(0.8, 0.8, 3.0, 20), '#ffd34d', M(0, 0, 0, Math.PI / 2, 0, 0));
  const spokes = 16;
  for (const s of [-1, 1]) {
    wheel.add('metal', new THREE.TorusGeometry(R, 0.18, 8, 80), '#ffffff', M(0, 0, s * 1.2));
    wheel.add('metal', new THREE.TorusGeometry(R * 0.62, 0.1, 6, 60), '#ff6b5a', M(0, 0, s * 1.2));
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      wheel.add('metal', taperTube([new THREE.Vector3(0, 0, s * 1.1), new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, s * 1.2)], 0.06, 5, 1), '#ffffff');
    }
  }
  for (let i = 0; i < spokes * 3; i++) {
    const a = (i / (spokes * 3)) * Math.PI * 2;
    wheel.add('lamp', new THREE.SphereGeometry(0.16, 8, 6), ['#ff8ab3', '#ffe066', '#8fe0ff'][i % 3], M(Math.cos(a) * (R + 0.25), Math.sin(a) * (R + 0.25), 1.3));
  }
  mats.lamp = mats.lamp || new THREE.MeshStandardMaterial({ vertexColors: true });
  const bulbMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ffffff', emissiveIntensity: 0.2, roughness: 0.3 });
  wheel.mats = { ...mats, lamp: bulbMat };
  const wheelG = wheel.build('fw-wheel');
  wheelG.position.y = R + 1.5;
  group.add(wheelG);
  const cars = [];
  const colors = ['#ff6b5a', '#35b6d6', '#ffd34d', '#7fd36a', '#ff8ab3', '#b28cff'];
  for (let i = 0; i < 8; i++) {
    const cb = new Batch(mats, { shadow: false });
    const c = colors[i % colors.length];
    cb.add('gloss', new RoundedBoxGeometry(1.8, 1.4, 1.8, 3, 0.35), c, M(0, -1.3, 0));
    cb.add('win', new THREE.BoxGeometry(1.82, 0.5, 1.4), '#2a3648', M(0, -1.1, 0));
    cb.add('gloss', lathe([[0.01, 0.5], [1.1, 0], [1.15, -0.05]], 12), '#ffffff', M(0, -0.45, 0));
    cb.add('metal', new THREE.CylinderGeometry(0.05, 0.05, 0.6, 6), '#dddddd', M(0, -0.25, 0));
    const g = cb.build('car');
    group.add(g); cars.push({ g, a: (i / 8) * Math.PI * 2 });
  }
  let rot = 0;
  return {
    group,
    setNight(n) { bulbMat.emissiveIntensity = 0.2 + n * 2.5; },
    update(dt) {
      rot += dt * 0.08;
      wheelG.rotation.z = rot;
      for (const c of cars) {
        const a = c.a + rot;
        c.g.position.set(Math.cos(a) * R, R + 1.5 + Math.sin(a) * R, 0);
        c.g.rotation.z = Math.sin(rot * 3 + c.a) * 0.05;
      }
    },
  };
}

function lighthouse(far, near, x, z) {
  const y0 = 1.5;
  far.add('matte', lathe([[3.2, 0], [3.0, 2], [2.2, 16], [2.3, 16.2], [0.01, 16.2]], 24), (p) => (Math.floor((p.y - y0) / 3.2) % 2 ? '#e2574c' : '#ffffff'), M(x, y0, z));
  far.add('matte', new THREE.CylinderGeometry(3.0, 3.0, 0.3, 24), '#2a3e5c', M(x, y0 + 16.3, z));
  for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; far.add('metal', new THREE.CylinderGeometry(0.04, 0.04, 1.0, 4), '#2a3e5c', M(x + Math.cos(a) * 2.9, y0 + 16.9, z + Math.sin(a) * 2.9)); }
  far.add('metal', new THREE.TorusGeometry(2.9, 0.06, 6, 40), '#2a3e5c', M(x, y0 + 17.4, z, Math.PI / 2, 0, 0));
  far.add('win', new THREE.CylinderGeometry(1.5, 1.5, 2.2, 16), '#fff2b8', M(x, y0 + 17.6, z));
  far.add('matte', new THREE.ConeGeometry(1.9, 1.6, 16), '#e2574c', M(x, y0 + 19.5, z));
  far.add('gloss', new THREE.SphereGeometry(0.3, 10, 8), '#2a3e5c', M(x, y0 + 20.4, z));
  // Rotating light beam at night.
  const beamGeo = new THREE.ConeGeometry(4, 60, 24, 1, true); beamGeo.translate(0, -30, 0); beamGeo.rotateZ(Math.PI / 2);
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: '#fff4c4', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
  beam.position.set(x, y0 + 17.6, z);
  return { beam, update(dt, night) { beam.rotation.y += dt * 0.6; beam.material.opacity = night * 0.18; beam.visible = night > 0.05; } };
}

function makeGulls(n) {
  const r = rng(91);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.9, 0.25, -0.2, 0, 0, -0.3, 0, 0, 0, 0.9, 0.25, -0.2, 0, 0, -0.3, 0, 0, 0.3, 0, 0, -0.5, 0.05, 0.05, -0.1], 3));
  geo.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide, roughness: 0.7 }), n);
  mesh.frustumCulled = false;
  const st = Array.from({ length: n }, () => ({ cx: r.range(20, 80), cz: r.range(-60, 60), rad: r.range(10, 30), h: r.range(14, 30), a: r() * 6.28, sp: r.range(0.15, 0.3) * r.sign() }));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  let t = 0;
  return {
    group: mesh,
    update(dt) {
      t += dt;
      st.forEach((g, i) => {
        g.a += g.sp * dt;
        p.set(g.cx + Math.cos(g.a) * g.rad, g.h + Math.sin(t + i) * 1.2, g.cz + Math.sin(g.a) * g.rad);
        const flap = Math.sin(t * 5 + i) * 0.4;
        e.set(0, -g.a + (g.sp > 0 ? 0 : Math.PI), 0, 'YXZ'); q.setFromEuler(e);
        s.set(1, 1 + flap, 1);
        m.compose(p, q, s); mesh.setMatrixAt(i, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
