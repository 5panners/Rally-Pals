// Snowy Lodge: a heated hard court in the alps with a log lodge, snowy pines, snowmen, a frozen pond and a ski lift.
import * as THREE from 'three';
import { Batch, M, blob, taperTube, lathe, painted, RoundedBoxGeometry, U } from '../../util/geo.js';
import { rng, fbm2, noise2, smooth, clamp } from '../../util/noise.js';
import { hardSurface, bannerTexture, glowSprite } from '../../util/textures.js';
import { baseCourt, nightUpdate } from './common.js';
import { grandstand, terrain, forest, rocks, bunting, stringLights, C } from '../kit.js';
import { cottage, mountains } from '../props.js';

const mul = (a, b) => new THREE.Matrix4().multiplyMatrices(a, b);

function heightFn(x, z) {
  const dx = Math.max(0, Math.abs(x) - 19), dz = Math.max(0, Math.abs(z) - 30);
  const d = Math.hypot(dx, dz);
  let y = -0.04 + smooth(0, 40, d) * (fbm2(x * 0.02, z * 0.02, 4) * 8 + 6);
  // Big ski slope rising behind the +Z end.
  y += smooth(40, 160, z) * 70 * (0.8 + fbm2(x * 0.01, 3, 2) * 0.4);
  y += smooth(120, 260, d) * 40;
  // Frozen pond basin.
  y -= smooth(14, 6, Math.hypot(x - 34, z + 30)) * 1.0;
  return y;
}

export const lodge = {
  id: 'lodge', name: 'Snowy Lodge', surface: 'Hard', blurb: 'True, bouncy hard court in the mountains. Cosy lodge, snowmen and a ski lift.',
  physics: { e: 0.7, f: 0.8, g: 9.0, spinKick: 0.08 },
  time: 'golden', weathers: ['snow', 'clear', 'breezy'], clouds: 'fluffy',
  card: 'linear-gradient(160deg,#ffcf9a 0%,#c8dcff 40%,#ffffff 41%,#dce8f5 70%,#3d7fc4 71%,#2f62a0 100%)',
  fans: { ears: ['round', 'pointy', 'round', 'long'], fur: ['#ffffff', '#c6c6cc', '#8a5a3c', '#e8d6bf', '#5b4636', '#ff9a5a', '#f5f5f5'] },
  build() {
    const ctx = baseCourt(44, {
      tex: hardSurface(22, 40, '#3d7fc4', '#4f6b8f'), lines: '#ffffff', rough: 0.6,
      net: { postColor: '#8a2a2a', tapeColor: '#ffffff' },
      furniture: { wood: '#a0683c', accent: '#c0392b', accent2: '#ffffff' },
      boards: [
        bannerTexture('Cocoa Cabin', '#7a3e22', '#ffe9c9', '#ffffff', 'Extra marshmallows'),
        bannerTexture('Snowflake Skis', '#2f62a0', '#ffffff', '#bfe3ff'),
        bannerTexture('Mitten Mountain', '#c0392b', '#ffffff', '#ffffff'),
        bannerTexture('RALLY PALS', '#2e6b4f', '#fff', '#ffd34d'),
      ],
      boardFrame: '#5a3a22',
      scoreboards: [
        { x: 0, y: 8, z: 31.5, ry: Math.PI, w: 7, h: 3.4, frame: '#5a3a22', trim: '#ffffff', title: 'SNOWY LODGE' },
        { x: 17, y: 5.5, z: -27, ry: -0.5, w: 5, h: 2.6, frame: '#5a3a22', trim: '#ffffff', title: 'SNOWY LODGE' },
      ],
    });
    const { group, near, far, r } = ctx;

    const snowA = new THREE.Color('#f4f8ff'), snowB = new THREE.Color('#c9d9f0'), rock = new THREE.Color('#6f6a70');
    group.add(terrain({
      size: 800, segs: 240, height: heightFn, roughness: 0.75,
      color: (x, y, z, ny) => {
        let c = snowA.clone().lerp(snowB, clamp((1 - ny) * 3 + fbm2(x * 0.05, z * 0.05) * 0.3, 0, 1));
        if (ny < 0.75) c.lerp(rock, smooth(0.75, 0.55, ny));
        return c;
      },
    }));
    // Frozen pond.
    const ice = new THREE.Mesh(new THREE.CircleGeometry(9, 40), new THREE.MeshStandardMaterial({ color: '#bfe6ff', roughness: 0.05, metalness: 0.1 }));
    ice.rotation.x = -Math.PI / 2; ice.position.set(34, heightFn(34, -30) + 0.25, -30); group.add(ice);

    // Wooden stands with plaid seats and snow-capped canopies.
    const theme = { riser: '#9c6a42', trim: '#5a3a22', seats: ['#c0392b', '#2e6b4f', '#f5f0e6'], roof: ['#ffffff', '#c0392b'], post: '#5a3a22' };
    const plaid = (i, row) => ((i % 4 < 2) !== (row % 2 === 0) ? '#c0392b' : (i + row) % 3 ? '#2e6b4f' : '#f5e6c8');
    for (const s of [-1, 1]) ctx.seats.push(...grandstand(near, { x: s * 13.4, z: 0, ry: -s * Math.PI / 2, length: 21, rows: 7, theme, group, seatPattern: plaid, banner: bannerTexture(s < 0 ? 'Toasty Toes Socks' : 'Pinecone Post', '#5a3a22', '#ffe9c9', '#ffffff') }));
    ctx.seats.push(...grandstand(near, { x: 0, z: 23.6, ry: Math.PI, length: 17, rows: 5, theme, group, seatPattern: plaid }));
    // String lights over the court ends.
    for (const s of [-1, 1]) stringLights(near, new THREE.Vector3(-13.8, 9, s * 21.5), new THREE.Vector3(13.8, 9, s * 21.5), { sag: 2.4, spacing: 0.7, colors: ['#ffe9a8', '#ff6b5a', '#7fe08a', '#8fd3ff'] });

    // Snow drifts piled outside the boards.
    for (let i = 0; i < 46; i++) {
      const side = i % 4;
      const t = r.range(-1, 1);
      const [x, z] = side === 0 ? [t * 11, -21.4] : side === 1 ? [t * 11, 21.4] : side === 2 ? [-12, t * 20] : [12, t * 20];
      if ((side >= 2) && Math.abs(z) < 11) continue;
      near.add('matte', blob(r.range(0.6, 1.1), 2, 0.25, 1.5, r() * 50, [1.6, 0.55, 1.1]), (p, n) => snowA.clone().lerp(snowB, clamp(1 - n.y, 0, 1)), M(x + r.range(-0.4, 0.4), 0, z + (side < 2 ? Math.sign(z) * 0.5 : 0), 0, r() * 6, 0));
    }

    // The log lodge behind the far end, with porch, lanterns and chimney smoke.
    const ly = heightFn(0, -44);
    cottage(near, 0, ly - 0.3, -44, 0, 2.1, { log: true, wall: '#8a5a35', roof: '#e9f0fa', door: '#7a2a1a', shutter: '#2e6b4f', trim: '#5a3a22', chimney: '#8d8a84', w: 6, d: 4.5, h: 3.2, roofH: 2.6 });
    // Snow on the roof edge and icicles.
    for (let i = 0; i < 26; i++) near.add('gloss', new THREE.ConeGeometry(0.08, r.range(0.3, 0.8), 6), '#dff3ff', M(-6.6 + i * 0.52, ly + 6.3 - 0.3, -44 + 5.6, Math.PI, 0, 0));
    near.add('matte', new RoundedBoxGeometry(12, 0.3, 3, 2, 0.08), '#8a5a35', M(0, ly + 0.4, -44 + 5.6));
    for (const s of [-1, 1]) {
      near.add('matte', new THREE.CylinderGeometry(0.18, 0.18, 3, 8), '#6e472b', M(s * 5.5, ly + 1.9, -44 + 6.8));
      near.add('win', new RoundedBoxGeometry(0.35, 0.5, 0.35, 2, 0.08), '#ffcf7a', M(s * 1.8, ly + 2.6, -44 + 4.9));
    }
    // Firewood stack and skis.
    for (let i = 0; i < 18; i++) near.add('matte', new THREE.CylinderGeometry(0.16, 0.16, 1.4, 8), (p, n) => (Math.abs(n.z) > 0.5 ? '#d8b28a' : '#6e472b'), M(7.5 + (i % 6) * 0.33, ly + 0.2 + Math.floor(i / 6) * 0.3, -40, Math.PI / 2, 0, 0));
    for (let i = 0; i < 4; i++) near.add('gloss', new RoundedBoxGeometry(0.12, 2.2, 0.04, 2, 0.02), ['#c0392b', '#2f62a0', '#ffd34d', '#2e6b4f'][i], M(-7.2 + i * 0.25, ly + 1.2, -38.6, 0.15, 0, 0));
    const smoke = makeSmoke(new THREE.Vector3(0.25 * 6 * 2.1, ly + (0.4 + 3.2 + 2.6 * 0.75 + 1.2) * 2.1, -44 - 4.5 * 0.15 * 2.1));
    group.add(smoke.group); ctx.updaters.push(smoke.update);

    // Little chalets around.
    const chal = [[-30, -24, 0.6], [30, 20, -2.2], [-32, 22, 2.4], [-18, 44, 3.0], [20, 46, 3.3]];
    for (const [x, z, ry] of chal) cottage(near, x, heightFn(x, z) - 0.3, z, ry, 1.3, { log: true, wall: '#9c6a42', roof: '#eef4fb', door: '#c0392b', shutter: '#2e6b4f', trim: '#5a3a22' });

    // Snowmen.
    const scarves = ['#c0392b', '#2f62a0', '#2e6b4f', '#ffd34d', '#b45ad6'];
    [[-18, -26], [17, -25], [-20, 27], [22, 26], [26, -8], [-26, 6], [38, -24]].forEach(([x, z], i) => snowman(near, x, heightFn(x, z), z, Math.atan2(-x, -z), scarves[i % scarves.length], i));

    // Snowy pines everywhere.
    const tr = rng(66), pines = [];
    const ex = (x, z) => (Math.abs(x) < 19 && Math.abs(z) < 31) || Math.hypot(x, z + 44) < 14 || Math.hypot(x - 34, z + 30) < 11 || chal.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 6) || (Math.abs(x - 6) < 8 && z > 30);
    for (let i = 0; i < 520; i++) {
      const x = tr.range(-180, 180), z = tr.range(-180, 240);
      if (ex(x, z)) continue;
      pines.push({ x, z, y: heightFn(x, z) - 0.2, s: tr.range(0.7, 1.4) });
    }
    group.add(forest('snowpine', pines, { variants: 4, seed: 6, sway: 0.006 }));
    group.add(rocks(Array.from({ length: 30 }, () => { const x = tr.range(-80, 80), z = tr.range(-80, 80); return ex(x, z) ? null : { x, z, y: heightFn(x, z) - 0.2, s: tr.range(0.5, 1.8) }; }).filter(Boolean), { color: '#7a7680' }));

    // Ski lift climbing the slope behind the +Z end.
    const lift = skiLift(ctx.mats, (z) => heightFn(6, z));
    group.add(lift.group); ctx.updaters.push(lift.update);

    mountains(far, { base: '#8aa0c8', cap: '#ffffff', hMin: 70, hMax: 150, rMin: 280, rMax: 360, capLine: 0.45, count: 18 });

    ctx.finish();
    ctx.update = (dt, night) => { nightUpdate(ctx, night); for (const u of ctx.updaters) u(dt); };
    return ctx;
  },
};

function snowman(b, x, y, z, ry, scarf, seed) {
  const T = M(x, y, z, 0, ry, 0);
  const snow = (p, n) => new THREE.Color('#f7fbff').lerp(new THREE.Color('#cddcf2'), clamp(0.5 - n.y * 0.5, 0, 1));
  b.add('matte', blob(0.75, 2, 0.06, 2, seed), snow, mul(T, M(0, 0.6, 0)));
  b.add('matte', blob(0.55, 2, 0.06, 2, seed + 3), snow, mul(T, M(0, 1.6, 0)));
  b.add('matte', blob(0.4, 2, 0.05, 2, seed + 6), snow, mul(T, M(0, 2.35, 0)));
  b.add('gloss', new THREE.ConeGeometry(0.07, 0.4, 8), '#ff8a2a', mul(T, M(0, 2.35, 0.55, Math.PI / 2, 0, 0)));
  for (const s of [-1, 1]) b.add('gloss', new THREE.SphereGeometry(0.05, 8, 6), '#1a1a1a', mul(T, M(s * 0.14, 2.5, 0.35)));
  for (let i = 0; i < 5; i++) b.add('gloss', new THREE.SphereGeometry(0.03, 6, 4), '#1a1a1a', mul(T, M(Math.sin((i - 2) * 0.25) * 0.36, 2.22 - Math.cos((i - 2) * 0.4) * 0.06, 0.36)));
  for (let i = 0; i < 3; i++) b.add('gloss', new THREE.SphereGeometry(0.06, 8, 6), '#1a1a1a', mul(T, M(0, 1.45 + i * 0.22, 0.53 - Math.abs(i - 1) * 0.02)));
  b.add('matte', new THREE.TorusGeometry(0.42, 0.1, 8, 20), scarf, mul(T, M(0, 2.05, 0, Math.PI / 2, 0, 0)));
  b.add('matte', new RoundedBoxGeometry(0.22, 0.7, 0.06, 2, 0.03), scarf, mul(T, M(0.25, 1.75, 0.4, 0, 0, 0.15)));
  b.add('matte', new THREE.CylinderGeometry(0.3, 0.3, 0.06, 16), '#2a2a2e', mul(T, M(0, 2.68, 0, 0.15, 0, 0)));
  b.add('matte', new THREE.CylinderGeometry(0.22, 0.22, 0.4, 16), '#2a2a2e', mul(T, M(0, 2.88, -0.03, 0.15, 0, 0)));
  for (const s of [-1, 1]) b.add('matte', taperTube([new THREE.Vector3(s * 0.5, 1.7, 0), new THREE.Vector3(s * 0.9, 2.0, 0.1), new THREE.Vector3(s * 1.15, 2.3, 0)], 0.035, 5, 5), '#6e472b', T);
}

function makeSmoke(origin) {
  const tex = glowSprite('rgba(235,238,245,1)');
  const g = new THREE.Group();
  const puffs = [];
  for (let i = 0; i < 18; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
    g.add(s); puffs.push({ s, t: i / 18 });
  }
  return {
    group: g,
    update(dt) {
      for (const p of puffs) {
        p.t += dt / 7; if (p.t > 1) p.t -= 1;
        const t = p.t;
        p.s.position.set(origin.x + U.wind.value.x * t * 8 + Math.sin(t * 9) * 0.4, origin.y + t * 9, origin.z + U.wind.value.y * t * 8);
        p.s.scale.setScalar(1 + t * 5);
        p.s.material.opacity = Math.sin(Math.PI * t) * 0.55;
      }
    },
  };
}

function skiLift(mats, hAt) {
  const group = new THREE.Group();
  const b = new Batch(mats, { shadow: false });
  const x0 = 6, z0 = 48, z1 = 170;
  const towers = [];
  for (let z = z0; z <= z1; z += 20) {
    const y = hAt(z);
    b.add('metal', new THREE.CylinderGeometry(0.3, 0.45, 9, 10), '#5a6170', M(x0, y + 4.5, z));
    b.add('metal', new RoundedBoxGeometry(5, 0.35, 0.5, 1, 0.1), '#ffd34d', M(x0, y + 9, z));
    towers.push(new THREE.Vector3(x0, y + 8.6, z));
  }
  for (const s of [-1, 1]) {
    const pts = towers.map((p) => p.clone().setX(x0 + s * 2.2));
    b.add('metal', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.04, 4), '#333');
  }
  group.add(b.build('lift'));
  const chairs = [];
  const colors = ['#c0392b', '#2f62a0', '#ffd34d', '#2e6b4f'];
  for (let i = 0; i < 14; i++) {
    const cb = new Batch(mats, { shadow: false });
    cb.add('metal', new THREE.CylinderGeometry(0.04, 0.04, 2.2, 6), '#444', M(0, -1.1, 0));
    cb.add('gloss', new RoundedBoxGeometry(1.6, 0.18, 0.6, 2, 0.06), colors[i % 4], M(0, -2.2, 0));
    cb.add('gloss', new RoundedBoxGeometry(1.6, 0.6, 0.12, 2, 0.05), colors[i % 4], M(0, -1.95, -0.3));
    cb.add('metal', new THREE.TorusGeometry(0.8, 0.03, 4, 16, Math.PI), '#444', M(0, -2.1, 0.25, Math.PI / 2, 0, 0));
    const g = cb.build('chair'); group.add(g); chairs.push({ g, t: i / 14 });
  }
  const up = new THREE.CatmullRomCurve3(towers.map((p) => p.clone().setX(x0 + 2.2)));
  const down = new THREE.CatmullRomCurve3(towers.map((p) => p.clone().setX(x0 - 2.2)).reverse());
  return {
    group,
    update(dt) {
      for (const c of chairs) {
        c.t = (c.t + dt * 0.012) % 1;
        const half = c.t < 0.5, u = half ? c.t * 2 : (c.t - 0.5) * 2;
        const p = (half ? up : down).getPointAt(u);
        c.g.position.copy(p);
        c.g.rotation.y = half ? 0 : Math.PI;
      }
    },
  };
}
