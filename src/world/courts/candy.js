// Candy Clay: a pink clay court in a land of gumdrops, lollipops, a frosted castle and cupcake houses.
import * as THREE from 'three';
import { Batch, M, blob, taperTube, lathe, painted, RoundedBoxGeometry, U } from '../../util/geo.js';
import { rng, fbm2, noise2, smooth, clamp } from '../../util/noise.js';
import { claySurface, bannerTexture } from '../../util/textures.js';
import { baseCourt, nightUpdate } from './common.js';
import { grandstand, terrain, forest, water, bunting, flag, starGeo, stringLights, C } from '../kit.js';
import { cottage } from '../props.js';

const mul = (a, b) => new THREE.Matrix4().multiplyMatrices(a, b);
const SPR = ['#ff5a8a', '#5ac8ff', '#ffe14d', '#7ee06a', '#c58cff', '#ffffff'];

function heightFn(x, z) {
  const dx = Math.max(0, Math.abs(x) - 18), dz = Math.max(0, Math.abs(z) - 28);
  const d = Math.hypot(dx, dz);
  // Round "scoop" hills.
  const scoops = Math.max(0, fbm2(x * 0.018 + 7, z * 0.018 - 2, 3) + 0.15) * 30;
  let y = -0.04 + smooth(0, 50, d) * scoops + smooth(140, 300, d) * 30;
  // Chocolate river valley crossing behind the far end.
  const river = Math.abs(z + 48 + Math.sin(x * 0.04) * 6);
  y -= smooth(10, 3, river) * 2.6;
  return y;
}
const riverZ = (x) => -48 - Math.sin(x * 0.04) * 6;

export const candy = {
  id: 'candy', name: 'Candy Clay', surface: 'Clay', blurb: 'High, spinny bounces on sweet pink clay. Watch out for sprinkle showers!',
  physics: { e: 0.74, f: 0.66, g: 9.0, spinKick: 0.12 },
  time: 'noon', weathers: ['clear', 'sprinkles', 'breezy'], clouds: 'candy',
  card: 'linear-gradient(160deg,#ffd1ea 0%,#d8ccff 40%,#ff8fb8 41%,#e26a9a 100%)',
  fans: { ears: ['round', 'pointy', 'long', 'round'], fur: ['#ffd1e0', '#fff3c9', '#c9b8ff', '#bff0d8', '#ffb38a', '#ffffff', '#a07050'] },
  build() {
    const ctx = baseCourt(33, {
      tex: claySurface(22, 40, '#f08aac', SPR), lines: '#fffdf7', rough: 0.9,
      net: { postColor: '#ff5a8a', tapeColor: '#ffffff', netColor: '#5a2a40' },
      furniture: { wood: '#b9773f', accent: '#ff5a8a', accent2: '#ffffff', metal: '#ffffff' },
      boards: [
        bannerTexture('Gumdrop Gazette', '#ff5a8a', '#fff', '#ffe14d'),
        bannerTexture('Choco Chomp', '#7a4426', '#ffe9c9', '#ff8ab3', 'Melts in your paw'),
        bannerTexture('Fizzy Pop Fizz', '#5ac8ff', '#fff', '#fff'),
        bannerTexture('RALLY PALS', '#c58cff', '#fff', '#ffe14d'),
      ],
      boardFrame: '#ffffff',
      floodOpts: { mastColor: '#ffd1e0', color: '#fff0f6' },
      scoreboards: [
        { x: 0, y: 7.5, z: 31, ry: Math.PI, w: 7, h: 3.4, frame: '#ff5a8a', trim: '#ffffff', title: 'CANDY CLAY' },
        { x: -17, y: 5.5, z: -27, ry: 0.5, w: 5, h: 2.6, frame: '#c58cff', trim: '#ffe14d', title: 'CANDY CLAY' },
      ],
    });
    const { group, near, far, r } = ctx;

    const mint = new THREE.Color('#b9f0c9'), pink = new THREE.Color('#ffc6dc'), lav = new THREE.Color('#d9c9ff'), cream = new THREE.Color('#fff4dc');
    group.add(terrain({
      size: 700, segs: 150, height: heightFn,
      color: (x, y, z, ny) => {
        const n = fbm2(x * 0.03, z * 0.03, 3);
        let c = mint.clone();
        if (n > 0.15) c.lerp(pink, smooth(0.15, 0.3, n));
        if (n < -0.2) c.lerp(lav, smooth(-0.2, -0.35, n));
        if (y > 14) c.lerp(cream, smooth(14, 22, y)); // whipped-cream peaks
        // Swirly stripes on hills.
        if (y > 2 && Math.sin(x * 0.4 + z * 0.3 + y) > 0.85) c.offsetHSL(0, 0, 0.06);
        return c;
      },
    }));
    // Chocolate river.
    const choco = water({ size: 260, color: '#7a4426', deep: '#5a2f18', y: -1.2 });
    choco.material.roughness = 0.25; choco.scale.set(1, 1, 0.14); choco.position.z = -48;
    group.add(choco);

    // Gingerbread grandstands with icing trim.
    const theme = { riser: '#c98a4e', trim: '#fff6ee', seats: ['#ff8ab3', '#8fe0ff', '#ffe066', '#b6f59a', '#d2b3ff'], roof: ['#ff8ab3', '#ffffff'], post: '#ffffff' };
    for (const s of [-1, 1]) {
      ctx.seats.push(...grandstand(near, { x: s * 13.4, z: 0, ry: -s * Math.PI / 2, length: 21, rows: 7, theme: { ...theme, roof: s < 0 ? ['#ff8ab3', '#ffffff'] : ['#8fe0ff', '#ffffff'] }, group, banner: bannerTexture(s < 0 ? 'Sugar Paws Sweets' : 'Marshmallow Mail', '#ff5a8a', '#fff', '#fff') }));
      // Icing drips along the stand roofs' front edge.
      drips(near, new THREE.Vector3(s * 12.6, 9.0, -10.5), new THREE.Vector3(s * 12.6, 9.0, 10.5), '#ffffff', r);
    }
    ctx.seats.push(...grandstand(near, { x: 0, z: 23.6, ry: Math.PI, length: 17, rows: 5, theme: { ...theme, roof: ['#c58cff', '#ffffff'] }, group }));

    // Candy cane fence and lamps.
    for (const s of [-1, 1]) {
      for (let x = -11; x <= 11; x += 1.1) candyCane(near, x, s * 21.0, 1.2, s > 0 ? Math.PI : 0, x % 2.2 < 1.1 ? '#ff3b5c' : '#3bbf6a');
      near.add('gloss', new THREE.CylinderGeometry(0.06, 0.06, 22.5, 8), (p) => (Math.sin(p.x * 6) > 0 ? '#ff3b5c' : '#ffffff'), M(0, 0.95, s * 21.0, 0, 0, Math.PI / 2));
    }
    for (const [x, z] of [[-16, -24], [16, -24], [-16, 24], [16, 24], [-24, 0], [24, 0]]) {
      candyCane(near, x, z, 4.5, Math.atan2(-x, -z), '#ff3b5c', true);
      near.add('win', new THREE.SphereGeometry(0.35, 14, 10), '#fff3c4', M(x + Math.sin(Math.atan2(-x, -z)) * 0.9, 4.1, z + Math.cos(Math.atan2(-x, -z)) * 0.9));
    }

    // Frosted castle beyond the chocolate river (the far view from the near end).
    castle(far, near, 0, heightFn(0, -78) - 0.5, -78, r);
    // Licorice bridge across the river.
    for (let i = 0; i <= 20; i++) {
      const t = i / 20, x = -10 + t * 20;
      const y = heightFn(x, riverZ(x)) + 1.2 + Math.sin(t * Math.PI) * 2.2;
      far.add('gloss', new RoundedBoxGeometry(1.1, 0.25, 4, 2, 0.08), i % 2 ? '#ff3b5c' : '#3a1f2a', M(x, y, riverZ(0) - 0, 0, 0, Math.cos(t * Math.PI) * -0.35));
    }
    // Cupcake houses on the hills behind the +Z end.
    const cupC = [['#ff8ab3', '#fff0f6'], ['#8fe0ff', '#ffffff'], ['#ffe066', '#fff8e0'], ['#c58cff', '#fff3ff'], ['#b6f59a', '#ffffff']];
    const cups = [[-24, 38], [-10, 44], [6, 46], [21, 40], [34, 30], [-36, 28], [-2, 62]];
    cups.forEach(([x, z], i) => cupcake(i < 6 ? near : far, x, heightFn(x, z) - 0.2, z, Math.atan2(-x, -z), 1.4 + (i % 3) * 0.25, cupC[i % cupC.length]));
    // Gingerbread cottages.
    for (const [x, z, ry] of [[30, -32, -2.2], [-32, -30, 2.3]]) cottage(near, x, heightFn(x, z) - 0.2, z, ry, 1.3, { wall: '#b9773f', roof: '#ff8ab3', trim: '#ffffff', door: '#ff3b5c', shutter: '#8fe0ff', chimney: '#ffffff' });
    // Ice cream cone towers.
    for (const [x, z, s] of [[-40, -10, 2.2], [42, 8, 2.6], [-48, 52, 3], [52, -60, 3.2]]) iceCream(far, x, heightFn(x, z) - 0.5, z, s, r);
    // Giant donut arch over the path.
    far.add('gloss', new THREE.TorusGeometry(5, 2, 20, 48), (p, n) => (n.z > 0.2 && noise2(p.x * 0.8, p.y * 0.8) > -0.3 ? '#ff8ab3' : '#e0a060'), M(28, heightFn(28, -40) + 3.5, -40, 0, -0.6, 0));
    for (let i = 0; i < 40; i++) { const a = r() * Math.PI * 2, rr = r.range(4, 6); far.add('gloss', new RoundedBoxGeometry(0.5, 0.15, 0.15, 1, 0.07), r.pick(SPR), mul(M(28, heightFn(28, -40) + 3.5, -40, 0, -0.6, 0), M(Math.cos(a) * rr, Math.sin(a) * rr, 1.95, 0, 0, r() * 3))); }

    // Gumdrop and lollipop trees, swirl bushes.
    const tr = rng(44), gum = [], lolly = [], bush = [];
    const ex = (x, z) => (Math.abs(x) < 18 && Math.abs(z) < 30) || Math.abs(z - riverZ(x)) < 7 || cups.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 6) || Math.hypot(x, z + 78) < 26;
    for (let i = 0; i < 220; i++) {
      const x = tr.range(-140, 140), z = tr.range(-140, 140);
      if (ex(x, z)) continue;
      const o = { x, z, y: heightFn(x, z) - 0.1, s: tr.range(0.8, 1.4), tint: new THREE.Color(tr.pick(['#ff5a8a', '#5ac8ff', '#ffe14d', '#7ee06a', '#c58cff', '#ff9a3d'])) };
      (tr() < 0.65 ? gum : lolly).push(o);
    }
    for (const [x, z] of [[-20, -16], [20, -18], [-21, 16], [21, 14]]) lolly.push({ x, z, y: heightFn(x, z), s: 1.3, tint: new THREE.Color(tr.pick(SPR)) });
    for (let i = 0; i < 60; i++) { const x = tr.range(-50, 50), z = tr.range(-50, 50); if (!ex(x, z) || (Math.abs(x) > 17.5 && Math.abs(z) < 30 && Math.abs(x) < 22)) bush.push({ x, z, y: heightFn(x, z), s: tr.range(0.5, 0.9), tint: new THREE.Color(tr.pick(['#ffc6dc', '#c9f2ff', '#e4d6ff'])) }); }
    group.add(forest('gumdrop', gum, { variants: 3, seed: 2, opts: { stripe: '#ff5a8a' } }));
    group.add(forest('lollipop', lolly, { variants: 2, seed: 7 }));
    group.add(forest('bush', bush, { variants: 2, seed: 4, opts: { dark: '#ffffff', light: '#ffffff' } }));

    // Giant sprinkles and peppermints scattered on the meadow.
    const sprinkleGeo = new RoundedBoxGeometry(0.9, 0.25, 0.25, 2, 0.12);
    const items = [];
    for (let i = 0; i < 260; i++) { const x = tr.range(-70, 70), z = tr.range(-70, 70); if (ex(x, z)) continue; items.push({ x, z, y: heightFn(x, z) + 0.08, ry: tr() * 6.3, s: tr.range(0.6, 1.2), color: tr.pick(SPR) }); }
    const inst = new THREE.InstancedMesh(sprinkleGeo, new THREE.MeshStandardMaterial({ roughness: 0.3 }), items.length);
    items.forEach((it, i) => { inst.setMatrixAt(i, M(it.x, it.y, it.z, 0, it.ry, 0, it.s)); inst.setColorAt(i, new THREE.Color(it.color)); });
    inst.receiveShadow = true; group.add(inst);
    for (let i = 0; i < 24; i++) {
      const x = tr.range(-45, 45), z = tr.range(-45, 45); if (ex(x, z)) continue;
      near.add('gloss', new THREE.CylinderGeometry(0.7, 0.7, 0.3, 32), (p, n) => (Math.abs(n.y) < 0.5 ? '#ffffff' : Math.sin(Math.atan2(p.z - z, p.x - x) * 4) > 0 ? '#ff3b5c' : '#ffffff'), M(x, heightFn(x, z) + 0.15, z));
    }

    const bunt = ['#ff8ab3', '#8fe0ff', '#ffe066', '#b6f59a', '#d2b3ff'];
    for (const s of [-1, 1]) bunting(near, new THREE.Vector3(-13.8, 10, s * 21.5), new THREE.Vector3(13.8, 10, s * 21.5), bunt, 2.2);

    ctx.finish();
    ctx.update = (dt, night) => { nightUpdate(ctx, night); };
    return ctx;
  },
};

function drips(b, a, c, color, r) {
  const len = a.distanceTo(c), n = Math.floor(len / 0.35);
  b.add('gloss', taperTube([a, c], 0.12, 8, 2), color);
  for (let i = 0; i < n; i++) {
    const p = a.clone().lerp(c, i / n);
    const h = r.range(0.15, 0.6);
    b.add('gloss', new THREE.CapsuleGeometry(0.08, h, 3, 8), color, M(p.x, p.y - h / 2, p.z));
  }
}

function candyCane(b, x, z, h, ry, stripe = '#ff3b5c', lamp = false) {
  const T = M(x, 0, z, 0, ry, 0);
  const r0 = lamp ? 0.16 : 0.07;
  const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, h, 0)];
  const hook = lamp ? 0.9 : 0.25;
  for (let i = 1; i <= 8; i++) { const a = (i / 8) * Math.PI; pts.push(new THREE.Vector3(0, h + Math.sin(a) * hook, hook - Math.cos(a) * hook)); }
  const g = taperTube(new THREE.CatmullRomCurve3(pts), r0, 10, 50);
  b.add('gloss', g, (p) => (Math.sin((p.y + p.z * 0.6) * (lamp ? 4 : 8) + Math.atan2(p.z - z, p.x - x) * 1) > 0 ? '#ffffff' : stripe), T);
}

function cupcake(b, x, y, z, ry, s, [frost, trim]) {
  const T = M(x, y, z, 0, ry, 0, s);
  // Fluted wrapper.
  const g = lathe([[0.01, 0], [1.7, 0], [2.2, 2.4], [2.25, 2.45], [0.01, 2.45]], 48);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const xx = p.getX(i), zz = p.getZ(i), a = Math.atan2(zz, xx), k = 1 + Math.abs(Math.sin(a * 12)) * 0.05; p.setX(i, xx * k); p.setZ(i, zz * k); }
  g.computeVertexNormals();
  b.add('matte', g, (q) => (Math.sin(Math.atan2(q.z - z, q.x - x) * 24) > 0 ? trim : frost), T);
  // Swirled frosting stack.
  for (let i = 0; i < 4; i++) b.add('gloss', new THREE.TorusGeometry(2.0 - i * 0.48, 0.5 - i * 0.06, 12, 36), frost, mul(T, M(0, 2.7 + i * 0.6, 0, Math.PI / 2, 0, i * 0.5)));
  b.add('gloss', new THREE.SphereGeometry(0.4, 14, 10), '#e2263c', mul(T, M(0, 5.0, 0)));
  b.add('matte', taperTube([new THREE.Vector3(0, 5.3, 0), new THREE.Vector3(0.2, 5.8, 0.1), new THREE.Vector3(0.45, 6.0, 0)], 0.04, 5, 6), '#4a7a2a', T);
  // Door & windows.
  b.add('gloss', new RoundedBoxGeometry(0.9, 1.5, 0.2, 3, 0.2), '#7a4426', mul(T, M(0, 0.8, 1.9, -0.2, 0, 0)));
  for (const a of [0.9, -0.9]) b.add('win', new THREE.CircleGeometry(0.32, 16), '#3a2a4a', mul(T, M(Math.sin(a) * 2.02, 1.6, Math.cos(a) * 2.02, -0.2, a, 0)));
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; b.add('gloss', new RoundedBoxGeometry(0.3, 0.09, 0.09, 1, 0.04), SPR[i % SPR.length], mul(T, M(Math.cos(a) * 1.3, 3.4 + (i % 3) * 0.4, Math.sin(a) * 1.3, 0, a, i))); }
}

function iceCream(b, x, y, z, s, r) {
  const T = M(x, y, z, 0, r() * 6, 0, s);
  b.add('matte', new THREE.ConeGeometry(1.2, 4, 24, 8, true), (p) => (Math.sin((p.y - y) * 3 / s + Math.atan2(p.z - z, p.x - x) * 4) > 0 && Math.sin((p.y - y) * 3 / s - Math.atan2(p.z - z, p.x - x) * 4) > 0 ? '#c3803d' : '#e0a060'), mul(T, M(0, 2, 0, Math.PI, 0, 0)));
  const flav = ['#ffb3cf', '#fff3c9', '#a8e6ff', '#7a4426', '#c6f5a6'];
  for (let i = 0; i < 3; i++) b.add('gloss', blob(1.25 - i * 0.12, 2, 0.08, 2.5, i + x), flav[(i + Math.floor(Math.abs(x))) % flav.length], mul(T, M(0, 4.4 + i * 1.6, 0)));
  b.add('gloss', new THREE.SphereGeometry(0.3, 12, 8), '#e2263c', mul(T, M(0, 9.2, 0)));
}

function castle(far, near, x, y, z, r) {
  const T = M(x, y, z, 0, 0, 0);
  const wall = '#ffd6e6', stone = painted('#ffc0d8', 0.04, 3);
  // Curtain wall with crenellations and icing drips.
  far.add('matte', new RoundedBoxGeometry(30, 8, 4, 2, 0.3), stone, mul(T, M(0, 4, 0)));
  for (let i = 0; i < 18; i++) far.add('matte', new RoundedBoxGeometry(1.1, 1.0, 4.2, 2, 0.15), wall, mul(T, M(-14.5 + i * 1.7, 8.4, 0)));
  drips(far, new THREE.Vector3(x - 15, y + 7.9, z + 2.1), new THREE.Vector3(x + 15, y + 7.9, z + 2.1), '#ffffff', r);
  // Gate with chocolate drawbridge.
  far.add('matte', new RoundedBoxGeometry(5, 6, 0.6, 3, 1.2), '#5a2f18', mul(T, M(0, 3, 2)));
  far.add('matte', new RoundedBoxGeometry(5, 0.4, 6, 2, 0.1), (p) => (Math.sin(p.x * 3) > 0.7 ? '#4a2614' : '#7a4426'), mul(T, M(0, 0.2, 5)));
  // Towers with cone roofs and flags.
  const towers = [[-15, 0, 3.2, 16, '#b8a8ff'], [15, 0, 3.2, 16, '#8fe0ff'], [-7, -6, 2.6, 22, '#ff8ab3'], [7, -6, 2.6, 22, '#ffe066'], [0, -10, 3.6, 28, '#ff5a8a']];
  for (const [tx, tz, tr, th, roof] of towers) {
    far.add('matte', new THREE.CylinderGeometry(tr, tr * 1.08, th, 24), stone, mul(T, M(tx, th / 2, tz)));
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; far.add('matte', new RoundedBoxGeometry(0.9, 0.9, 0.9, 1, 0.15), wall, mul(T, M(tx + Math.cos(a) * tr, th + 0.4, tz + Math.sin(a) * tr, 0, -a, 0))); }
    far.add('gloss', new THREE.ConeGeometry(tr * 1.25, tr * 2.6, 24), (p) => (Math.sin(Math.atan2(p.z - z - tz, p.x - x - tx) * 6) > 0 ? roof : '#ffffff'), mul(T, M(tx, th + 0.8 + tr * 1.3, tz)));
    far.add('gloss', new THREE.SphereGeometry(0.5, 12, 10), '#ffe14d', mul(T, M(tx, th + 0.9 + tr * 2.6, tz)));
    for (let k = 0; k < 3; k++) far.add('win', new RoundedBoxGeometry(0.8, 1.4, 0.3, 2, 0.35), '#3a2a4a', mul(T, M(tx, th * (0.35 + k * 0.2), tz + tr * 0.98)));
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; far.add('gloss', new THREE.SphereGeometry(0.28, 8, 6), SPR[k % SPR.length], mul(T, M(tx + Math.cos(a) * (tr + 0.1), th * 0.55, tz + Math.sin(a) * (tr + 0.1)))); }
  }
}
