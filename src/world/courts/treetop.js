// Treetop Canopy: a wooden court on a platform high in giant trees, with rope bridges, treehouses, lanterns and fireflies.
import * as THREE from 'three';
import { Batch, M, blob, taperTube, lathe, painted, catenary, RoundedBoxGeometry, U } from '../../util/geo.js';
import { rng, fbm2, noise2, noise3, smooth, clamp } from '../../util/noise.js';
import { planks, bannerTexture, glowSprite } from '../../util/textures.js';
import { baseCourt, nightUpdate } from './common.js';
import { grandstand, terrain, forest, bunting, stringLights, C } from '../kit.js';
import { cottage } from '../props.js';

const mul = (a, b) => new THREE.Matrix4().multiplyMatrices(a, b);
const FLOOR = -70;

export const treetop = {
  id: 'treetop', name: 'Treetop Canopy', surface: 'Wood', blurb: 'A springy wooden court high in giant trees. Fireflies come out at dusk.',
  physics: { e: 0.68, f: 0.8, g: 9.0, spinKick: 0.07 },
  time: 'dusk', weathers: ['clear', 'petals', 'rain', 'breezy'], clouds: 'wisp',
  card: 'linear-gradient(160deg,#283070 0%,#f08a66 45%,#3f7a3a 46%,#2a4f2a 75%,#b98a5a 76%,#8a6440 100%)',
  fans: { ears: ['pointy', 'round', 'pointy', 'long'], fur: ['#b5651d', '#8a8f98', '#d9a066', '#5b4636', '#e0c8a0', '#a0522d', '#ffffff'] },
  build() {
    const wood = planks('#c49463', 0.16);
    wood.map.repeat.set(22 / 3, 40 / 3); wood.bump.repeat.copy(wood.map.repeat);
    // Paint the court rectangle a soft green over the planks via a second layer.
    const ctx = baseCourt(55, {
      tex: wood, lines: '#fff6e0', rough: 0.7, apronW: 22, apronL: 40,
      net: { postColor: '#5a3a22', tapeColor: '#fff6e0' },
      furniture: { wood: '#8a5a35', accent: '#3f8a4a', accent2: '#ffe9a8' },
      floodSpots: [{ x: -15, z: -23, h: 14 }, { x: 15, z: -23, h: 14 }, { x: -15, z: 23, h: 14 }, { x: 15, z: 23, h: 14 }],
      floodOpts: { mastColor: '#6e472b', color: '#ffe2b0' },
      scoreboards: [
        { x: 0, y: 7.5, z: 30.5, ry: Math.PI, w: 7, h: 3.4, frame: '#5a3a22', trim: '#ffd34d', title: 'TREETOP CANOPY' },
        { x: -17, y: 6, z: -28, ry: 0.45, w: 5, h: 2.6, frame: '#5a3a22', trim: '#ffd34d', title: 'TREETOP CANOPY' },
      ],
    });
    const { group, near, far, r } = ctx;
    // Painted court inlay (green acrylic over the wood).
    const inlay = new THREE.Mesh(new THREE.PlaneGeometry(C.WD + 1.2, C.L + 1.6), new THREE.MeshStandardMaterial({ color: '#4f9a6a', roughness: 0.7, bumpMap: wood.bump, bumpScale: 0.3, polygonOffset: true, polygonOffsetFactor: -1 }));
    inlay.rotation.x = -Math.PI / 2; inlay.position.y = 0.001; inlay.receiveShadow = true;
    group.add(inlay);

    // The main platform: deck slab, beams, side decks for the stands.
    near.add('matte', new RoundedBoxGeometry(44, 1.0, 64, 2, 0.2), painted('#8a5a35', 0.06, 1), M(0, -0.52, 0));
    for (let z = -30; z <= 30; z += 4) near.add('matte', new THREE.BoxGeometry(44.4, 0.6, 0.5), '#6e472b', M(0, -1.2, z));
    for (const s of [-1, 1]) near.add('matte', new THREE.BoxGeometry(0.6, 0.6, 64.4), '#6e472b', M(s * 22, -1.2, 0));
    const deck = new THREE.Mesh(new THREE.PlaneGeometry(44, 64), new THREE.MeshStandardMaterial({ map: wood.map.clone(), bumpMap: wood.bump, roughness: 0.85, color: '#d8b48a' }));
    deck.material.map.repeat.set(44 / 3, 64 / 3); deck.material.map.needsUpdate = true;
    deck.rotation.x = -Math.PI / 2; deck.position.y = -0.015; deck.receiveShadow = true;
    group.add(deck);
    // Diagonal struts down to the trunks.
    for (const [x, z] of [[-18, -26], [18, -26], [-18, 26], [18, 26], [-20, 0], [20, 0]]) {
      near.add('matte', taperTube([new THREE.Vector3(x, -1, z), new THREE.Vector3(x * 1.35, -14, z * 1.15)], 0.5, 8, 2), '#6e472b');
    }

    // Railings with rope and hanging lanterns.
    const rail = (a, c) => {
      const len = a.distanceTo(c), n = Math.ceil(len / 2.5);
      for (let i = 0; i <= n; i++) { const p = a.clone().lerp(c, i / n); near.add('matte', new THREE.CylinderGeometry(0.1, 0.12, 1.3, 8), '#6e472b', M(p.x, 0.65, p.z)); near.add('matte', new THREE.SphereGeometry(0.14, 8, 6), '#8a5a35', M(p.x, 1.32, p.z)); }
      near.add('matte', taperTube([a.clone().setY(1.25), c.clone().setY(1.25)], 0.06, 6, 2), '#8a5a35');
      for (const y of [0.45, 0.85]) near.add('matte', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(catenary(a.clone().setY(y + 0.1), c.clone().setY(y + 0.1), 0.15, 10)), 20, 0.03, 4), '#d8c39a');
    };
    rail(new THREE.Vector3(-21.8, 0, -31.8), new THREE.Vector3(21.8, 0, -31.8));
    rail(new THREE.Vector3(-21.8, 0, 31.8), new THREE.Vector3(21.8, 0, 31.8));
    rail(new THREE.Vector3(-21.8, 0, -31.8), new THREE.Vector3(-21.8, 0, 31.8));
    rail(new THREE.Vector3(21.8, 0, -31.8), new THREE.Vector3(21.8, 0, 31.8));

    // Stands built from rough timber.
    const theme = { riser: '#a87a50', trim: '#5a3a22', seats: ['#3f8a4a', '#e8b04a', '#c0603a', '#f2e6c8'], roof: ['#3f8a4a', '#f2e6c8'], post: '#6e472b' };
    for (const s of [-1, 1]) ctx.seats.push(...grandstand(near, { x: s * 13.4, z: 0, ry: -s * Math.PI / 2, length: 21, rows: 6, theme, group, banner: bannerTexture(s < 0 ? 'Acorn Express' : 'Hollow Log Honey', '#3f6a3a', '#fff6e0', '#ffd34d') }));
    ctx.seats.push(...grandstand(near, { x: 0, z: 24, ry: Math.PI, length: 17, rows: 4, theme, group }));
    // Spectators sitting on cushions at the far end.
    for (let i = 0; i < 12; i++) {
      const x = -11 + i * 2, z = -24.5 - (i % 2) * 1.6;
      near.add('matte', new RoundedBoxGeometry(0.9, 0.18, 0.9, 2, 0.08), ['#c0603a', '#3f8a4a', '#e8b04a', '#7a5ac0'][i % 4], M(x, 0.09, z));
      ctx.groundSeat(x, 0.18, z, 0);
    }

    // Paper lantern strings across the court ends and sides.
    const lanternMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ffffff', emissiveIntensity: 0.3, roughness: 0.6 });
    ctx.mats.lantern = lanternMat;
    const lanterns = (a, c, sag) => {
      const pts = catenary(a, c, sag, 24), curve = new THREE.CatmullRomCurve3(pts);
      near.add('matte', new THREE.TubeGeometry(curve, 24, 0.015, 4), '#3a2a1a');
      const n = Math.floor(curve.getLength() / 1.6);
      for (let i = 1; i < n; i++) {
        const p = curve.getPointAt(i / n);
        near.add('lantern', lathe([[0.01, 0.3], [0.2, 0.25], [0.28, 0], [0.2, -0.25], [0.01, -0.3]], 12), ['#ffb36b', '#ff7a7a', '#ffe08a', '#9fe0a0'][i % 4], M(p.x, p.y - 0.4, p.z));
        near.add('matte', new THREE.CylinderGeometry(0.1, 0.1, 0.05, 8), '#3a2a1a', M(p.x, p.y - 0.12, p.z));
      }
    };
    for (const s of [-1, 1]) lanterns(new THREE.Vector3(-15, 12.5, s * 23), new THREE.Vector3(15, 12.5, s * 23), 3);
    for (const s of [-1, 1]) lanterns(new THREE.Vector3(s * 16, 11, -23), new THREE.Vector3(s * 16, 11, 23), 2.5);

    // Giant trees: huge trunks rising from the misty floor, branching into a canopy overhead.
    const bark = (p) => {
      const n = noise3(p.x * 0.4, p.y * 0.08, p.z * 0.4);
      const moss = noise3(p.x * 0.2 + 5, p.y * 0.2, p.z * 0.2) > 0.25;
      return moss ? new THREE.Color('#4f7a3a').offsetHSL(0, 0, n * 0.05) : new THREE.Color('#6b4a33').offsetHSL(0, 0, n * 0.08 + (Math.sin(Math.atan2(p.z, p.x) * 30 + p.y * 0.2) > 0.7 ? -0.04 : 0));
    };
    const trunks = [[-30, -30, 4.5], [30, -34, 5], [-34, 30, 5], [32, 28, 4.2], [-58, -2, 6], [60, 4, 6.5], [-8, -62, 5.5], [10, 60, 5], [-50, -60, 4], [52, -62, 4.5], [-52, 58, 4.5], [55, 55, 5], [0, -100, 7], [-90, 30, 6], [90, -30, 6], [5, 100, 7]];
    const leaf = (p, n) => new THREE.Color('#2f6a2e').lerp(new THREE.Color('#79b84a'), clamp(n.y * 0.5 + 0.4 + noise3(p.x * 0.1, p.y * 0.1, p.z * 0.1) * 0.3, 0, 1));
    for (const [x, z, rad] of trunks) {
      const b = Math.hypot(x, z) < 50 ? near : far;
      const top = 30 + r.range(-4, 8);
      const pts = [new THREE.Vector3(x, FLOOR, z), new THREE.Vector3(x + r.range(-2, 2), -20, z + r.range(-2, 2)), new THREE.Vector3(x + r.range(-3, 3), top, z + r.range(-3, 3))];
      b.add('matte', taperTube(pts, (t) => rad * (1.25 - t * 0.6), 18, 24), bark);
      // Branches and canopy clumps.
      for (let k = 0; k < 5; k++) {
        const a = r() * Math.PI * 2, h = r.range(8, top - 2);
        const s = new THREE.Vector3(x, h, z), e = s.clone().add(new THREE.Vector3(Math.cos(a) * r.range(10, 18), r.range(4, 10), Math.sin(a) * r.range(10, 18)));
        b.add('matte', taperTube([s, s.clone().lerp(e, 0.5).add(new THREE.Vector3(0, 2, 0)), e], (t) => rad * 0.35 * (1 - t * 0.7), 8, 10), bark);
        b.mats.leaf && b.add('leaf', blob(r.range(5, 8), 2, 0.3, 1.5, r() * 99, [1, 0.6, 1]), leaf, M(e.x, e.y + 1, e.z));
      }
      b.add('leaf', blob(r.range(9, 13), 2, 0.3, 1.4, r() * 99, [1, 0.55, 1]), leaf, M(pts[2].x, top + 3, pts[2].z));
      // Shelf mushrooms spiralling up the trunk.
      for (let k = 0; k < 8; k++) {
        const a = k * 1.3 + x, h = -10 + k * 3.2;
        b.add('gloss', lathe([[0.01, 0.25], [1.1, 0.05], [1.2, -0.05], [0.01, -0.1]], 14), k % 3 ? '#e8c08a' : '#e86a4a', M(x + Math.cos(a) * rad * 1.05, h, z + Math.sin(a) * rad * 1.05, 0, 0, 0, 1, 1, 0.6));
      }
      // Hanging vines.
      for (let k = 0; k < 6; k++) {
        const a = r() * Math.PI * 2, d = r.range(6, 14), vy = r.range(16, 26), len = r.range(10, 22);
        const vx = x + Math.cos(a) * d, vz = z + Math.sin(a) * d;
        b.add('leaf', taperTube([new THREE.Vector3(vx, vy, vz), new THREE.Vector3(vx + 0.5, vy - len / 2, vz), new THREE.Vector3(vx, vy - len, vz + 0.4)], 0.08, 4, 10), '#3f7a35');
      }
    }

    // Treehouses on neighbouring trunks with rope bridges back to the court.
    const houses = [[-30, -30, 4.5, 6], [30, -34, 5, 9], [-34, 30, 5, 5], [32, 28, 4.2, 8]];
    for (const [x, z, rad, h] of houses) {
      const b = near;
      b.add('matte', new THREE.CylinderGeometry(rad + 3.5, rad + 3.2, 0.6, 24), '#8a5a35', M(x, h, z));
      for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; b.add('matte', new THREE.CylinderGeometry(0.08, 0.08, 1.1, 6), '#6e472b', M(x + Math.cos(a) * (rad + 3.3), h + 0.85, z + Math.sin(a) * (rad + 3.3))); }
      b.add('matte', new THREE.TorusGeometry(rad + 3.3, 0.06, 4, 48), '#8a5a35', M(x, h + 1.35, z, Math.PI / 2, 0, 0));
      const a = Math.atan2(-z, -x);
      cottage(b, x + Math.cos(a + 1.2) * (rad + 1.2), h + 0.1, z + Math.sin(a + 1.2) * (rad + 1.2), -a + Math.PI / 2 - 1.2, 0.9, { wall: '#d9b98a', roof: '#3f8a4a', trim: '#6e472b', door: '#c0603a', shutter: '#e8b04a' });
      // Rope bridge to the platform edge.
      const from = new THREE.Vector3(x + Math.cos(a) * (rad + 3.4), h + 0.3, z + Math.sin(a) * (rad + 3.4));
      const to = new THREE.Vector3(clamp(x * 0.5, -21, 21), 0, clamp(z * 0.75, -31.5, 31.5));
      ropeBridge(b, from, to);
    }

    // Misty forest floor far below.
    group.add(terrain({ size: 500, segs: 100, height: (x, z) => FLOOR + fbm2(x * 0.02, z * 0.02, 3) * 8, color: (x, y, z) => new THREE.Color('#2f4f2a').offsetHSL(0, 0, fbm2(x * 0.05, z * 0.05) * 0.05) }));
    const tr = rng(77), ferns = [];
    for (let i = 0; i < 200; i++) { const x = tr.range(-150, 150), z = tr.range(-150, 150); ferns.push({ x, z, y: FLOOR + fbm2(x * 0.02, z * 0.02, 3) * 8, s: tr.range(2, 4) }); }
    group.add(forest('round', ferns, { variants: 3, seed: 9, shadow: false }));

    // Fireflies drifting around the court.
    const ff = makeFireflies(260);
    group.add(ff.points);
    ctx.updaters.push((dt, night) => ff.update(dt, night));

    ctx.finish();
    ctx.update = (dt, night) => {
      nightUpdate(ctx, night);
      lanternMat.emissiveIntensity = 0.35 + night * 2.0;
      for (const u of ctx.updaters) u(dt, night);
    };
    ctx.nightBias = 0.55; // dusk already feels like lantern time
    return ctx;
  },
};

function ropeBridge(b, a, c) {
  const pts = catenary(a, c, 1.6, 30);
  const curve = new THREE.CatmullRomCurve3(pts);
  const len = curve.getLength(), n = Math.floor(len / 0.45);
  const dir = c.clone().sub(a).setY(0).normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  const ry = Math.atan2(dir.x, dir.z);
  for (let i = 0; i <= n; i++) {
    const p = curve.getPointAt(i / n);
    b.add('matte', new RoundedBoxGeometry(1.6, 0.08, 0.32, 1, 0.03), i % 5 ? '#b08050' : '#8a6040', M(p.x, p.y, p.z, 0, ry, 0));
  }
  for (const s of [-1, 1]) {
    const rail = pts.map((p) => p.clone().add(side.clone().multiplyScalar(s * 0.85)).add(new THREE.Vector3(0, 1.0, 0)));
    b.add('matte', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rail), 40, 0.04, 4), '#d8c39a');
    for (let i = 0; i <= n; i += 3) {
      const p = curve.getPointAt(i / n).add(side.clone().multiplyScalar(s * 0.85));
      b.add('matte', new THREE.CylinderGeometry(0.015, 0.015, 1.0, 3), '#d8c39a', M(p.x, p.y + 0.5, p.z));
    }
  }
}

function makeFireflies(n) {
  const r = rng(5);
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), seed = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { seed.set([r(), r(), r(), r()], i * 4); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uNight: { value: 0 } },
    vertexShader: `uniform float uTime; attribute vec4 aSeed; varying float vA;
      void main(){
        float t = uTime * (0.15 + aSeed.w * 0.2);
        vec3 p = vec3((aSeed.x-0.5)*90.0 + sin(t*2.0+aSeed.y*20.0)*6.0, 1.0 + aSeed.y*18.0 + sin(t*3.0+aSeed.z*10.0)*2.0, (aSeed.z-0.5)*100.0 + cos(t*1.7+aSeed.x*20.0)*6.0);
        if (abs(p.x) < 12.0 && abs(p.z) < 22.0) p.y += 6.0;
        vec4 mv = modelViewMatrix * vec4(p,1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = 260.0 / -mv.z;
        vA = 0.5 + 0.5 * sin(uTime * (2.0 + aSeed.w * 3.0) + aSeed.x * 50.0);
      }`,
    fragmentShader: `uniform float uNight; varying float vA;
      void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5, 0.0, d); a = a*a;
        gl_FragColor = vec4(vec3(1.0,0.95,0.45)*1.4, a * vA * (0.25 + uNight*0.9)); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(g, mat); points.frustumCulled = false;
  return { points, update(dt, night) { mat.uniforms.uNight.value = night; } };
}
