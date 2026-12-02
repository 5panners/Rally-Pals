// Sunny Meadow: a grass court among rolling hills, a windmill, cottages, blossom trees and picnics.
import * as THREE from 'three';
import { Batch, M, blob, taperTube, lathe, painted, RoundedBoxGeometry, U } from '../../util/geo.js';
import { rng, fbm2, noise2, smooth, clamp } from '../../util/noise.js';
import { grassSurface, bannerTexture } from '../../util/textures.js';
import { baseCourt, nightUpdate } from './common.js';
import { grandstand, terrain, grassField, flowerField, forest, rocks, bunting, flag, C } from '../kit.js';
import { cottage, picnic, picketFence, hedge, mountains } from '../props.js';

function heightFn(x, z) {
  // Flat play area, rising into soft hills.
  const dx = Math.max(0, Math.abs(x) - 19), dz = Math.max(0, Math.abs(z) - 29);
  const d = Math.hypot(dx, dz);
  const hills = fbm2(x * 0.012 + 3, z * 0.012, 4) * 22 + 10;
  return -0.04 + smooth(0, 60, d) * hills + smooth(0, 15, d) * fbm2(x * 0.05, z * 0.05, 3) * 1.5 + smooth(120, 260, d) * 25;
}

export const meadow = {
  id: 'meadow', name: 'Sunny Meadow', surface: 'Grass', blurb: 'Fast, low bounces among rolling hills and a lazy windmill.',
  physics: { e: 0.6, f: 0.84, g: 9.0, spinKick: 0.06 },
  time: 'noon', weathers: ['clear', 'breezy', 'rain', 'petals'], clouds: 'fluffy',
  card: 'linear-gradient(160deg,#8fd3ff 0%,#bfe9ff 40%,#7cc95a 41%,#3f9a3a 100%)',
  fans: { ears: ['round', 'long', 'pointy', 'round'], fur: ['#c98b55', '#f3e5d0', '#8b5a3c', '#a8a8b0', '#f0b37a', '#ffffff', '#5e4636'] },
  build() {
    const ctx = baseCourt(11, {
      tex: grassSurface(22, 40, '#58ad42'), lines: '#fbfbf2', rough: 0.95,
      net: { postColor: '#1f5a3d' },
      furniture: { wood: '#c9935c', accent: '#2f7d5a', accent2: '#ffffff' },
      scoreboards: [
        { x: 0, y: 7.5, z: 31, ry: Math.PI, w: 7, h: 3.4, frame: '#2e5d47', title: 'SUNNY MEADOW' },
        { x: -16.5, y: 5.2, z: -27, ry: 0.5, w: 5, h: 2.6, frame: '#2e5d47', title: 'SUNNY MEADOW' },
      ],
    });
    const { group, near, far, r } = ctx;

    // Terrain with a winding dirt path.
    const path = [[0, -21], [-3, -30], [-10, -42], [-20, -55], [-24, -62]].map(([x, z]) => new THREE.Vector2(x, z));
    const pathDist = (x, z) => {
      let m = 1e9; const p = new THREE.Vector2(x, z);
      for (let i = 0; i < path.length - 1; i++) {
        const a = path[i], b = path[i + 1], ab = b.clone().sub(a);
        const t = clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
        m = Math.min(m, p.distanceTo(a.clone().add(ab.multiplyScalar(t))));
      }
      return m;
    };
    const grassA = new THREE.Color('#5aa843'), grassB = new THREE.Color('#9ccc5c'), dirt = new THREE.Color('#c9a46a');
    group.add(terrain({
      size: 700, segs: 220, height: heightFn,
      color: (x, y, z, ny) => {
        const n = fbm2(x * 0.04, z * 0.04, 3) * 0.5 + 0.5;
        let c = grassA.clone().lerp(grassB, n * 0.8).offsetHSL(0, 0, (ny - 0.95) * 0.6);
        const pd = pathDist(x, z);
        if (pd < 1.6) c.lerp(dirt, smooth(1.6, 0.9, pd));
        return c;
      },
    }));

    // Stands on both sides, a small stand behind the +Z end.
    const standTheme = { riser: '#f2ede2', trim: '#2f6f52', seats: ['#e2574c', '#f7f2e4', '#3e8ed6'], roof: ['#2f8a5a', '#f7f2e4'], post: '#ffffff' };
    const heartSeats = (i, row, n) => (Math.abs(i - n / 2) + row * 0.5 < 3 ? '#ff6f91' : ['#e2574c', '#f7f2e4'][(i + row) % 2]);
    ctx.seats.push(...grandstand(near, { x: -13.4, z: 0, ry: Math.PI / 2, length: 21, rows: 7, theme: standTheme, group, seatPattern: heartSeats, banner: bannerTexture('Buttercup Bakery', '#2f6f52', '#fff8e0', '#ffd34d', 'Fresh buns daily!') }));
    ctx.seats.push(...grandstand(near, { x: 13.4, z: 0, ry: -Math.PI / 2, length: 21, rows: 7, theme: standTheme, group, banner: bannerTexture('Puddle Jump Juice', '#3e8ed6', '#ffffff', '#ffe066', 'Now with extra splash') }));
    ctx.seats.push(...grandstand(near, { x: 0, z: 23.6, ry: Math.PI, length: 17, rows: 5, theme: standTheme, group, roof: true, banner: bannerTexture('RALLY PALS', '#e2574c', '#fff', '#ffe066') }));

    // Hedges with flowers around the run-off (gaps at the stand fronts).
    const fl = ['#ff6fa8', '#ffd84a', '#ffffff', '#ff8a4a'];
    hedge(near, 0, -20.9, 20, 0, { seed: 1, flowers: fl });
    for (const s of [-1, 1]) {
      hedge(near, s * 11.7, -15.6, 9, Math.PI / 2, { seed: 2 + s, flowers: fl });
      hedge(near, s * 11.7, 15.6, 9, Math.PI / 2, { seed: 5 + s, flowers: fl });
    }

    // Picnic lawn behind the -Z end with spectators sitting on blankets.
    const blankets = [['#e8514a', '#fff7ec'], ['#3e8ed6', '#ffffff'], ['#f2b632', '#fffbe8'], ['#7fc66a', '#ffffff'], ['#c46ad6', '#fff3ff']];
    let k = 0;
    for (let row = 0; row < 2; row++) {
      for (let i = -3; i <= 3; i++) {
        const x = i * 3.4 + (row ? 1.7 : 0) + r.range(-0.4, 0.4), z = -24.5 - row * 3.2 + r.range(-0.3, 0.3);
        const y = heightFn(x, z), ry = r.range(-0.25, 0.25);
        picnic(near, x, y, z, ry, ...blankets[k++ % blankets.length]);
        ctx.groundSeat(x - 0.5, y + 0.02, z + 0.3, ry);
        ctx.groundSeat(x + 0.5, y + 0.02, z + 0.4, ry);
      }
    }

    // Bunting across both ends and flags on the corners.
    const bunt = ['#e2574c', '#ffd34d', '#3e8ed6', '#7fc66a', '#ff8ab3', '#ffffff'];
    for (const s of [-1, 1]) bunting(near, new THREE.Vector3(-13.8, 10, s * 21.5), new THREE.Vector3(13.8, 10, s * 21.5), bunt, 2.2);
    for (const [x, z] of [[-11.6, -20.9], [11.6, -20.9], [-11.6, 20.9], [11.6, 20.9]]) {
      near.add('metal', new THREE.CylinderGeometry(0.05, 0.06, 5, 8), '#ffffff', M(x, 2.5, z));
      near.add('gloss', new THREE.SphereGeometry(0.1, 10, 8), '#ffd34d', M(x, 5.05, z));
      group.add(flag(new THREE.Vector3(x, 4.7, z), r.pick(['#e2574c', '#3e8ed6', '#ffd34d']), 1.2, 0.7));
    }

    // Windmill on the hill behind the far (-Z) end, with turning sails.
    const wx = -24, wz = -64, wy = heightFn(wx, wz) - 0.5;
    const wm = M(wx, wy, wz, 0, 0.5, 0, 1.4);
    const W = (a) => new THREE.Matrix4().multiplyMatrices(wm, a);
    far.add('matte', lathe([[0.01, 0], [3.4, 0], [3.4, 1.2], [3.2, 1.4], [2.9, 8], [2.7, 10.5], [2.9, 10.7], [0.01, 10.7]], 28), (p) => (p.y < 1.3 * 1.4 + wy ? '#9b9890' : painted('#f6f0e3', 0.05, 1.5)(p)), wm);
    far.add('matte', lathe([[3.2, 0], [3.25, 0.15], [2.6, 1.5], [1.2, 2.6], [0.01, 2.9]], 24), (p) => (Math.sin(p.y * 12) > 0.5 ? '#7a4b31' : '#8f5a3a'), W(M(0, 10.6, 0)));
    far.add('matte', new THREE.TorusGeometry(3.05, 0.12, 6, 32), '#7a4b31', W(M(0, 4.2, 0, Math.PI / 2, 0, 0)));
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; far.add('matte', new THREE.BoxGeometry(0.08, 0.9, 0.08), '#7a4b31', W(M(Math.cos(a) * 3.3, 4.6, Math.sin(a) * 3.3))); }
    far.add('matte', new THREE.TorusGeometry(3.3, 0.06, 6, 40), '#7a4b31', W(M(0, 5.05, 0, Math.PI / 2, 0, 0)));
    far.add('gloss', new RoundedBoxGeometry(1.3, 2.3, 0.3, 3, 0.25), '#3d6fb8', W(M(0, 1.2, 3.35)));
    for (const [y, a] of [[6.2, 0.4], [8.3, -0.3], [6.2, 2.8]]) far.add('win', new RoundedBoxGeometry(0.7, 1.0, 0.25, 2, 0.15), '#33465e', W(M(Math.sin(a) * 2.95, y, Math.cos(a) * 2.95, 0, a, 0)));
    const sails = new Batch(ctx.mats, { shadow: false });
    sails.add('matte', new THREE.CylinderGeometry(0.5, 0.6, 0.8, 16), '#6e4a31', M(0, 0, 0, Math.PI / 2, 0, 0));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const S = (m) => new THREE.Matrix4().multiplyMatrices(M(0, 0, 0.3, 0, 0, a), m);
      sails.add('matte', new THREE.BoxGeometry(0.28, 9.5, 0.22), '#7a5236', S(M(0, 5, 0)));
      for (let j = 0; j < 9; j++) sails.add('matte', new THREE.BoxGeometry(1.9, 0.08, 0.08), '#8d6142', S(M(0.95, 1.6 + j * 0.95, 0.05)));
      sails.add('matte', new THREE.BoxGeometry(0.08, 8.2, 0.08), '#8d6142', S(M(1.85, 5.4, 0.05)));
      sails.add('cloth', new THREE.PlaneGeometry(1.75, 8.0), (p) => '#fbf4e6', S(M(0.95, 5.4, 0.12)));
    }
    const sailG = sails.build('sails');
    const hub = new THREE.Group(); hub.add(sailG);
    hub.applyMatrix4(W(M(0, 9.2, 3.3)));
    group.add(hub);
    ctx.updaters.push((dt) => { sailG.rotation.z -= dt * (0.25 + U.wind.value.length() * 0.35); });

    // Red barn to the right of the windmill.
    {
      const bx = 34, bz = -54, by = heightFn(bx, bz) - 0.3;
      const T = (m) => new THREE.Matrix4().multiplyMatrices(M(bx, by, bz, 0, -0.5, 0), m);
      far.add('matte', new RoundedBoxGeometry(10, 5, 8, 2, 0.1), painted('#c2412e', 0.06, 2), T(M(0, 2.5, 0)));
      const gs = new THREE.Shape(); gs.moveTo(-5.4, 0); gs.lineTo(-4.4, 2.2); gs.lineTo(0, 3.6); gs.lineTo(4.4, 2.2); gs.lineTo(5.4, 0); gs.lineTo(-5.4, 0);
      far.add('matte', new THREE.ExtrudeGeometry(gs, { depth: 8.6, bevelEnabled: false }), '#5a5f68', T(M(0, 5, -4.3)));
      far.add('matte', new RoundedBoxGeometry(3.4, 3.6, 0.2, 2, 0.05), '#a83526', T(M(0, 1.8, 4.05)));
      for (const s of [-1, 1]) far.add('matte', new THREE.BoxGeometry(0.18, 4.8, 0.1), '#ffffff', T(M(0, 1.8, 4.2, 0, 0, s * 0.75)));
      far.add('matte', new THREE.BoxGeometry(3.5, 0.18, 0.12), '#ffffff', T(M(0, 3.65, 4.2)));
      far.add('win', new RoundedBoxGeometry(1.2, 1.2, 0.2, 2, 0.1), '#2a3648', T(M(0, 6.4, 4.1)));
      // Hay bales.
      for (let i = 0; i < 5; i++) far.add('matte', new THREE.CylinderGeometry(0.8, 0.8, 1.2, 16), (p, n) => (Math.abs(n.y) > 0.5 ? '#e7c66d' : '#d8b04d'), T(M(-7 + (i % 3) * 1.8, 0.8 + Math.floor(i / 3) * 1.4, 6 + (i % 2), Math.PI / 2, 0.3, 0)));
    }

    // Village of cottages on the slope behind the +Z end.
    const styles = [
      { wall: '#f6e7c9', roof: '#c4553c', door: '#5b8bd6', shutter: '#3d8a5e' },
      { wall: '#fde2e4', roof: '#4c7bc4', door: '#e86a5c', shutter: '#ffffff' },
      { wall: '#e6f2dc', roof: '#7b4a8c', door: '#f2b632', shutter: '#c96a3a' },
      { wall: '#fff4d6', roof: '#3d8a5e', door: '#c46ad6', shutter: '#4c7bc4' },
    ];
    const houses = [[-28, 42, 2.8], [-14, 48, 3.1], [4, 50, 3.3], [20, 46, 2.7], [33, 40, 2.5], [-36, 30, 2.2], [40, 28, 2.2], [-6, 66, 3.6], [16, 70, 3.2]];
    houses.forEach(([x, z, ry], i) => cottage(i < 7 ? near : far, x, heightFn(x, z) - 0.2, z, ry + Math.PI, 1.3, styles[i % styles.length]));
    picketFence(near, [new THREE.Vector3(-30, heightFn(-30, 37), 37), new THREE.Vector3(-18, heightFn(-18, 39), 39), new THREE.Vector3(-8, heightFn(-8, 44), 44)]);

    // Trees: lush round trees, blossom trees near the court, bushes and rocks.
    const ex = (x, z) => (Math.abs(x) < 18 && Math.abs(z) < 30) || pathDist(x, z) < 3 || houses.some(([hx, hz]) => Math.hypot(x - hx, z - hz) < 7) || Math.hypot(x - wx, z - wz) < 9 || Math.hypot(x - 34, z + 54) < 10;
    const tr = rng(21);
    const round = [], blossom = [], bushes = [], stones = [];
    for (let i = 0; i < 260; i++) {
      const a = tr() * Math.PI * 2, d = tr.range(28, 160);
      const x = Math.cos(a) * d * 1.1, z = Math.sin(a) * d;
      if (ex(x, z)) continue;
      round.push({ x, z, y: heightFn(x, z), s: tr.range(0.8, 1.5), tint: new THREE.Color().setHSL(0.27 + tr() * 0.06, 0.35 + tr() * 0.3, 0.75 + tr() * 0.25) });
    }
    for (const [x, z] of [[-20, -18], [21, -16], [-21, 14], [20, 18], [-15, -27], [15, -28], [-26, -6], [26, 4]]) blossom.push({ x, z, y: heightFn(x, z), s: tr.range(1.0, 1.2) });
    for (let i = 0; i < 70; i++) {
      const x = tr.range(-40, 40), z = tr.range(-45, 45);
      if (ex(x, z) && !(Math.abs(x) > 17.5 || Math.abs(z) > 27)) continue;
      if (pathDist(x, z) < 2) continue;
      bushes.push({ x, z, y: heightFn(x, z), s: tr.range(0.7, 1.3), tint: new THREE.Color().setHSL(0.28 + tr() * 0.05, 0.5, 0.85 + tr() * 0.15) });
    }
    for (let i = 0; i < 40; i++) { const x = tr.range(-90, 90), z = tr.range(-90, 90); if (!ex(x, z)) stones.push({ x, z, y: heightFn(x, z) - 0.1, s: tr.range(0.3, 1.1) }); }
    group.add(forest('round', round, { variants: 4, seed: 3 }));
    group.add(forest('blossom', blossom, { variants: 2, seed: 8 }));
    group.add(forest('bush', bushes, { variants: 3, seed: 12, opts: { berries: '#e2574c' } }));
    group.add(rocks(stones));

    // Grass and wildflowers carpet everything outside the court.
    const excl = (x, z) => (Math.abs(x) < 12.3 && Math.abs(z) < 21.5) || (Math.abs(x) < 20 && Math.abs(z) < 11.5) || (Math.abs(x) < 9 && z > 21 && z < 30) || pathDist(x, z) < 1.2 || houses.some(([hx, hz]) => Math.hypot(x - hx, z - hz) < 4);
    group.add(grassField({ count: 9000, area: 110, height: heightFn, exclude: excl, scale: [0.9, 1.7] }));
    group.add(flowerField({ count: 1400, area: 110, height: heightFn, exclude: (x, z) => excl(x, z) || (z < -21 && z > -30 && Math.abs(x) < 13) }));

    mountains(far, { base: '#6f93bd', cap: '#f4f8ff', hMin: 28, hMax: 70, rMin: 300, rMax: 380 });

    // Butterflies fluttering over the meadow.
    const bfly = makeButterflies(28, (x, z) => heightFn(x, z));
    group.add(bfly.group);
    ctx.updaters.push(bfly.update);

    ctx.finish();
    ctx.update = (dt, night) => { nightUpdate(ctx, night); for (const u of ctx.updaters) u(dt); };
    return ctx;
  },
};

// Pairs of wings on instanced meshes, flapping along wandering paths.
export function makeButterflies(n, hFn, colors = ['#ffd84a', '#ff8ab3', '#8fd3ff', '#ffffff', '#ff9a3d']) {
  const r = rng(55);
  const wing = new THREE.CircleGeometry(0.12, 8); wing.translate(0.11, 0, 0);
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6 });
  const L = new THREE.InstancedMesh(wing, mat, n), R = new THREE.InstancedMesh(wing, mat, n);
  const st = [];
  for (let i = 0; i < n; i++) {
    const c = new THREE.Color(r.pick(colors));
    L.setColorAt(i, c); R.setColorAt(i, c);
    st.push({ x: r.range(-40, 40) + (r() < 0.5 ? -25 : 25), z: r.range(-45, 45), ph: r() * 10, sp: r.range(0.6, 1.2), a: r() * 6.28 });
  }
  const g = new THREE.Group(); g.add(L, R);
  L.frustumCulled = R.frustumCulled = false;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
  let t = 0;
  return {
    group: g,
    update(dt) {
      t += dt;
      for (let i = 0; i < n; i++) {
        const b = st[i];
        b.a += (noise2(b.x * 0.1, t * 0.3 + i) * 2) * dt;
        b.x += Math.cos(b.a) * b.sp * dt; b.z += Math.sin(b.a) * b.sp * dt;
        if (Math.abs(b.x) < 14 && Math.abs(b.z) < 22) b.a += dt * 3; // steer around the court
        const y = hFn(b.x, b.z) + 0.8 + Math.sin(t * 2 + b.ph) * 0.3;
        const flap = Math.sin(t * 18 + b.ph) * 1.1;
        p.set(b.x, y, b.z);
        e.set(0, -b.a, flap, 'YXZ'); q.setFromEuler(e); m.compose(p, q, s); L.setMatrixAt(i, m);
        e.set(0, -b.a + Math.PI, -flap, 'YXZ'); e.z = flap; q.setFromEuler(new THREE.Euler(0, -b.a, Math.PI - flap, 'YXZ')); m.compose(p, q, s); R.setMatrixAt(i, m);
      }
      L.instanceMatrix.needsUpdate = R.instanceMatrix.needsUpdate = true;
    },
  };
}
