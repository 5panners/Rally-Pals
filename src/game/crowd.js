// Instanced animated spectators that follow the ball and react to every moment of play.
import * as THREE from 'three';
import { M, prep, lathe, addRim } from '../util/geo.js';
import { mergeAll } from '../world/kit.js';
import { rng } from '../util/noise.js';

const SHIRTS = ['#ff6b5a', '#ffd34d', '#4aa3ff', '#7fd36a', '#ff8ab3', '#b28cff', '#ffffff', '#35b6d6', '#ff9a3d', '#2f8a5a'];
const TEAM = ['#3b8bff', '#ff8a1f'];

function headGeo() {
  const p = [];
  p.push(prep(new THREE.SphereGeometry(0.2, 12, 9), '#d8d8d8'));
  p.push(prep(new THREE.SphereGeometry(0.08, 8, 5), '#ffffff', M(0, -0.05, 0.16, 0, 0, 0, 1.2, 0.8, 0.8)));
  p.push(prep(new THREE.SphereGeometry(0.02, 5, 3), '#202020', M(0, -0.03, 0.225)));
  for (const s of [-1, 1]) {
    p.push(prep(new THREE.SphereGeometry(0.035, 6, 5), '#141018', M(s * 0.075, 0.03, 0.17, 0, 0, 0, 0.8, 1.1, 0.6)));
    p.push(prep(new THREE.SphereGeometry(0.012, 4, 3), '#ffffff', M(s * 0.075 + 0.01, 0.045, 0.19)));
    p.push(prep(new THREE.CircleGeometry(0.03, 6), '#ffb0c0', M(s * 0.12, -0.04, 0.17, 0, s * 0.6, 0, 1, 0.6, 1)));
  }
  return mergeAll(p);
}
function earGeo(type) {
  const p = [];
  for (const s of [-1, 1]) {
    if (type === 'round') p.push(prep(new THREE.SphereGeometry(0.07, 7, 5), '#d8d8d8', M(s * 0.14, 0.15, 0, 0, 0, 0, 1, 1, 0.6)));
    if (type === 'pointy') p.push(prep(new THREE.ConeGeometry(0.07, 0.14, 4), '#d8d8d8', M(s * 0.12, 0.2, 0, 0, Math.PI / 4, s * -0.3, 1, 1, 0.6)));
    if (type === 'long') p.push(prep(new THREE.CapsuleGeometry(0.045, 0.2, 2, 6), '#d8d8d8', M(s * 0.08, 0.3, 0, 0, 0, s * -0.2, 1, 1, 0.6)));
  }
  return mergeAll(p);
}

export class Crowd {
  constructor(scene, seats, style, { fill = 0.78, seed = 7 } = {}) {
    this.group = new THREE.Group(); scene.add(this.group);
    const r = rng(seed);
    const fans = [];
    for (const s of seats) {
      if (!s.ground && r() > fill) continue;
      const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
      s.m.decompose(pos, q, sc);
      const ear = r.pick(style.ears);
      const team = pos.x * (r() < 0.5 ? 1 : -1) > 0 ? 0 : 1;
      fans.push({
        pos, ry: s.ry, ear, ground: !!s.ground,
        fur: new THREE.Color(r.pick(style.fur)), shirt: new THREE.Color(r.pick(SHIRTS)),
        team: r() < 0.65 ? team : -1, ph: r() * 10, sp: 0.7 + r() * 0.6, scale: 0.85 + r() * 0.3,
        flag: r() < 0.22, glasses: r() < 0.35, umbrella: r() < 0.75, hat: r() < 0.8, hatC: new THREE.Color(r.pick(SHIRTS)),
        headYaw: 0, react: null, delay: r() * 0.25,
      });
    }
    this.fans = fans;
    // Fixed bounds (seats plus jumping room) let whole stands be culled when off screen.
    const bounds = new THREE.Box3().setFromPoints(seats.map((s) => new THREE.Vector3().setFromMatrixPosition(s.m))).getBoundingSphere(new THREE.Sphere());
    bounds.radius += 2;
    const n = Math.max(1, fans.length);
    const mat = addRim(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), 0.6);
    const mk = (geo, count = n) => { const im = new THREE.InstancedMesh(geo, mat, Math.max(1, count)); im.count = count; im.castShadow = false; im.receiveShadow = true; im.boundingSphere = bounds; this.group.add(im); return im; };
    const bodyG = mergeAll([prep(lathe([[0.01, 0], [0.18, 0.02], [0.22, 0.15], [0.2, 0.32], [0.13, 0.44], [0.01, 0.47]], 10), '#ffffff')]);
    this.body = mk(bodyG);
    this.head = mk(headGeo());
    const idx = (pred) => { let k = 0; return fans.map((f) => (pred(f) ? k++ : -1)).concat([k]); };
    const earIdx = {};
    for (const t of ['round', 'pointy', 'long']) { const ix = idx((f) => f.ear === t); fans.forEach((f, i) => { if (ix[i] >= 0) f.earI = ix[i]; }); earIdx[t] = ix[ix.length - 1]; }
    this.ears = { round: mk(earGeo('round'), earIdx.round), pointy: mk(earGeo('pointy'), earIdx.pointy), long: mk(earGeo('long'), earIdx.long) };
    const sub = (key, pred) => { const ix = idx(pred); fans.forEach((f, i) => { f[key] = ix[i]; }); return ix[ix.length - 1]; };
    const nFlag = sub('flagI', (f) => f.flag && f.team >= 0), nUmb = sub('umbI', (f) => f.umbrella), nHat = sub('hatI', (f) => f.hat), nGl = sub('glI', (f) => f.glasses);
    const armG = mergeAll([prep(new THREE.CapsuleGeometry(0.045, 0.2, 2, 6), '#d8d8d8', M(0, -0.12, 0))]);
    this.armL = mk(armG); this.armR = mk(armG);
    const flagG = mergeAll([prep(new THREE.CylinderGeometry(0.01, 0.01, 0.6, 4), '#ffffff', M(0, 0.3, 0)), prep(new THREE.PlaneGeometry(0.32, 0.22), '#ffffff', M(0.17, 0.49, 0))]);
    this.flag = mk(flagG, nFlag);
    const umbG = mergeAll([prep(new THREE.ConeGeometry(0.42, 0.18, 10, 1, true), '#ffffff', M(0, 0.6, 0)), prep(new THREE.CylinderGeometry(0.01, 0.01, 0.6, 4), '#555555', M(0, 0.3, 0))]);
    this.umb = mk(umbG, nUmb);
    const hatG = mergeAll([prep(new THREE.SphereGeometry(0.205, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), '#ffffff', M(0, 0.03, 0)), prep(new THREE.SphereGeometry(0.06, 6, 4), '#ffffff', M(0, 0.24, 0)), prep(new THREE.TorusGeometry(0.2, 0.03, 4, 12), '#e8e8e8', M(0, 0.04, 0, Math.PI / 2, 0, 0))]);
    this.hat = mk(hatG, nHat);
    const glassG = mergeAll([prep(new THREE.BoxGeometry(0.08, 0.05, 0.02), '#141414', M(-0.07, 0.04, 0.2)), prep(new THREE.BoxGeometry(0.08, 0.05, 0.02), '#141414', M(0.07, 0.04, 0.2)), prep(new THREE.BoxGeometry(0.06, 0.012, 0.01), '#141414', M(0, 0.055, 0.205))]);
    this.glasses = mk(glassG, nGl);
    fans.forEach((f, i) => {
      this.body.setColorAt(i, f.shirt);
      this.head.setColorAt(i, f.fur);
      this.ears[f.ear].setColorAt(f.earI, f.fur);
      this.armL.setColorAt(i, f.fur); this.armR.setColorAt(i, f.fur);
      if (f.flagI >= 0) this.flag.setColorAt(f.flagI, new THREE.Color(TEAM[f.team]));
      if (f.umbI >= 0) this.umb.setColorAt(f.umbI, f.shirt.clone().offsetHSL(0.1, 0, 0.05));
      if (f.hatI >= 0) this.hat.setColorAt(f.hatI, f.hatC);
      if (f.glI >= 0) this.glasses.setColorAt(f.glI, new THREE.Color('#ffffff'));
    });
    for (const im of this.all()) if (im.instanceColor) im.instanceColor.needsUpdate = true;
    this.mode = 'idle'; this.tension = 0; this.t = 0; this.weather = { umbrella: false, hat: false, glasses: false };
    this.wave = 0;
    this._m = new THREE.Matrix4(); this._b = new THREE.Matrix4(); this._p = new THREE.Matrix4();
    this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
    this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
  }
  all() { return [this.body, this.head, ...Object.values(this.ears), this.armL, this.armR, this.flag, this.umb, this.hat, this.glasses]; }
  setTeamColors(colors) { this.fans.forEach((f) => { if (f.flagI >= 0) this.flag.setColorAt(f.flagI, new THREE.Color(colors[f.team])); }); if (this.flag.instanceColor) this.flag.instanceColor.needsUpdate = true; }
  setWeather({ rain = false, snow = false, sunny = false }) {
    this.weather = { umbrella: rain, hat: snow, glasses: sunny };
    this.umb.visible = rain; this.hat.visible = snow; this.glasses.visible = sunny;
  }

  // type: 'cheer' (team), 'ooh', 'aww', 'gasp', 'clap', 'wave', 'celebrate'
  react(type, team = -1, strength = 1) {
    for (const f of this.fans) {
      let t = type;
      if (type === 'cheer') t = f.team === team ? 'cheer' : f.team === -1 ? 'clap' : 'clap';
      if (type === 'celebrate') t = f.team === team || f.team === -1 ? 'cheer' : 'aww';
      f.react = { type: t, t0: this.t + f.delay * (type === 'wave' ? 0 : 1), dur: t === 'cheer' ? 2.4 : t === 'clap' ? 2.2 : t === 'gasp' ? 0.9 : 1.6, k: strength };
    }
    if (type === 'wave') this.wave = 6;
  }

  update(dt, ballPos) {
    this.t += dt;
    this.wave = Math.max(0, this.wave - dt);
    const { _m: m, _b: B, _p: P, _q: q, _e: e, _v: v, _s: s } = this;
    const sh = (im, i, mat) => im.setMatrixAt(i, mat);
    this.fans.forEach((f, i) => {
      // Head follows the ball.
      let want = 0;
      if (ballPos) {
        const dx = ballPos.x - f.pos.x, dz = ballPos.z - f.pos.z;
        want = Math.atan2(dx, dz) - f.ry; want = Math.atan2(Math.sin(want), Math.cos(want));
        want = Math.max(-1.2, Math.min(1.2, want));
      }
      f.headYaw += (want - f.headYaw) * Math.min(1, dt * 6 * f.sp);
      let jump = 0, pitch = 0, headPitch = -0.08, armLz = 0.35, armRz = -0.35, armLx = 0, armRx = 0;
      const bob = Math.sin(this.t * 1.8 * f.sp + f.ph) * 0.012;
      pitch = this.tension * 0.18;
      let flagUp = 0.2;
      const rc = f.react;
      if (rc && this.t >= rc.t0) {
        const tt = this.t - rc.t0;
        if (tt > rc.dur) f.react = null;
        else {
          const fade = Math.min(1, (rc.dur - tt) * 3);
          if (rc.type === 'cheer') { jump = Math.abs(Math.sin(tt * 9 * f.sp + f.ph)) * 0.22 * rc.k * fade; armLz = 2.7 + Math.sin(tt * 14 + f.ph) * 0.3; armRz = -2.7 - Math.sin(tt * 14 + f.ph) * 0.3; flagUp = 1; headPitch = -0.3; }
          if (rc.type === 'clap') { armLx = -1.2; armRx = -1.2; armLz = 0.25 + Math.abs(Math.sin(tt * 16 + f.ph)) * 0.45; armRz = -armLz; }
          if (rc.type === 'ooh') { armLx = -2.4; armRx = -2.4; armLz = 0.5; armRz = -0.5; pitch = -0.12; headPitch = -0.25; }
          if (rc.type === 'gasp') { pitch = -0.2 * fade; armLx = -2.0; armRx = -2.0; headPitch = -0.3; }
          if (rc.type === 'aww') { pitch = 0.25 * fade; headPitch = 0.4 * fade; armLz = 0.15; armRz = -0.15; }
        }
      }
      // Mexican wave travels around the stands.
      if (this.wave > 0) {
        const ang = Math.atan2(f.pos.x, f.pos.z);
        const w = Math.max(0, Math.sin(this.t * 4 - ang * 3)) ** 4 * Math.min(1, this.wave);
        jump = Math.max(jump, w * 0.35); if (w > 0.3) { armLz = 2.8; armRz = -2.8; }
      }
      // Body transform: seat * bob/jump/pitch.
      e.set(pitch, f.ry, 0, 'YXZ'); q.setFromEuler(e);
      v.set(f.pos.x, f.pos.y + bob + jump - (f.ground ? 0.02 : 0.05), f.pos.z);
      s.setScalar(f.scale);
      B.compose(v, q, s);
      sh(this.body, i, B);
      // Head.
      P.multiplyMatrices(B, m.makeRotationFromEuler(e.set(headPitch, f.headYaw, Math.sin(this.t * 0.7 + f.ph) * 0.06, 'YXZ')).setPosition(0, 0.62, 0));
      sh(this.head, i, P);
      sh(this.ears[f.ear], f.earI, P);
      if (this.weather.hat && f.hatI >= 0) sh(this.hat, f.hatI, P);
      if (this.weather.glasses && f.glI >= 0) sh(this.glasses, f.glI, P);
      // Arms.
      P.multiplyMatrices(B, m.makeRotationFromEuler(e.set(armLx, 0, armLz, 'XYZ')).setPosition(-0.2, 0.36, 0.02));
      sh(this.armL, i, P);
      P.multiplyMatrices(B, m.makeRotationFromEuler(e.set(armRx, 0, armRz, 'XYZ')).setPosition(0.2, 0.36, 0.02));
      sh(this.armR, i, P);
      // Props.
      if (f.flagI >= 0) {
        P.multiplyMatrices(B, m.makeRotationFromEuler(e.set(0, 0, Math.sin(this.t * 6 + f.ph) * 0.25 * flagUp)).setPosition(0.28, 0.3 + flagUp * 0.25, 0.08));
        sh(this.flag, f.flagI, P);
      }
      if (this.weather.umbrella && f.umbI >= 0) { P.multiplyMatrices(B, m.makeTranslation(0.12, 0.5, 0)); sh(this.umb, f.umbI, P); }
    });
    for (const im of this.all()) im.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const im of this.all()) { im.geometry.dispose(); }
    this.body.material.dispose();
    this.group.parent && this.group.parent.remove(this.group);
  }
}

// One Crowd per stand, so each can be culled; half of them animate on alternate frames.
export class CrowdSet {
  constructor(scene, seats, style, opts = {}) {
    this.group = new THREE.Group(); scene.add(this.group);
    const zones = new Map();
    const v = new THREE.Vector3();
    for (const s of seats) {
      v.setFromMatrixPosition(s.m);
      const key = v.x < -10 ? 'west' : v.x > 10 ? 'east' : v.z < 0 ? 'north' : 'south';
      (zones.get(key) || zones.set(key, []).get(key)).push(s);
    }
    this.parts = [...zones.values()].map((list, i) => { const c = new Crowd(scene, list, style, { ...opts, seed: 7 + i * 13 }); this.group.add(c.group); return c; });
    this.owed = this.parts.map(() => 0); this.frame = 0;
  }
  set tension(x) { for (const c of this.parts) c.tension = x; }
  react(...a) { for (const c of this.parts) c.react(...a); }
  setTeamColors(colors) { for (const c of this.parts) c.setTeamColors(colors); }
  setWeather(w) { for (const c of this.parts) c.setWeather(w); }
  update(dt, ball) {
    this.frame++;
    this.parts.forEach((c, i) => {
      this.owed[i] += dt;
      if ((this.frame + i) % 2) return;
      c.update(this.owed[i], ball); this.owed[i] = 0;
    });
  }
  dispose() { for (const c of this.parts) c.dispose(); this.group.parent?.remove(this.group); }
}
