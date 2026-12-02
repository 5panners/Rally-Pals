// Ball flight: constant-acceleration integration (gravity + spin + wind), net and bounce handling,
// trajectory prediction and a shot solver that lands the ball on a chosen spot.
import * as THREE from 'three';
import { C, netHeightAt } from '../world/kit.js';

export const BALL_R = 0.07;

export function makeState() {
  return { p: new THREE.Vector3(), v: new THREE.Vector3(), spin: 0, bounces: 0, since: 0, banana: null, net: false };
}
export function copyState(d, s) {
  d.p.copy(s.p); d.v.copy(s.v); d.spin = s.spin; d.bounces = s.bounces; d.since = s.since; d.banana = s.banana; d.net = s.net;
  return d;
}

const gEff = (env, spin) => env.g * (1 + 0.35 * spin);

// Advance by h seconds. Pushes events into `ev` (optional): {type:'bounce'|'net'|'netcord', p}
export function stepBall(s, h, env, ev = null) {
  const ay = -gEff(env, s.spin);
  let ax = env.wind.x, az = env.wind.y;
  if (s.banana && s.bounces >= 1) ax += s.banana.A * Math.cos(s.banana.w * s.since);
  const pz = s.p.z, px = s.p.x, py = s.p.y;
  s.p.x += s.v.x * h + 0.5 * ax * h * h;
  s.p.y += s.v.y * h + 0.5 * ay * h * h;
  s.p.z += s.v.z * h + 0.5 * az * h * h;
  s.v.x += ax * h; s.v.y += ay * h; s.v.z += az * h;
  s.since += h;
  // Net crossing.
  if (!s.net && pz !== 0 && Math.sign(pz) !== Math.sign(s.p.z)) {
    const f = pz / (pz - s.p.z);
    const xc = px + (s.p.x - px) * f, yc = py + (s.p.y - py) * f;
    if (Math.abs(xc) < C.POST_X + 0.05) {
      const nh = netHeightAt(xc);
      if (yc - BALL_R < nh) {
        if (yc + BALL_R > nh - 0.05 && Math.abs(s.v.z) > 2.5 && s.bounces === 0) {
          // Net cord: trickles over.
          s.v.z *= 0.32; s.v.x *= 0.5; s.v.y = Math.abs(s.v.y) * 0.2 + 1.7;
          s.p.y = nh + BALL_R + 0.01;
          ev && ev.push({ type: 'netcord', p: s.p.clone() });
        } else {
          s.p.z = Math.sign(pz) * (BALL_R + 0.02);
          s.v.z = -s.v.z * 0.12; s.v.x *= 0.4; s.v.y = Math.min(s.v.y, 0) * 0.3;
          s.net = true;
          ev && ev.push({ type: 'net', p: s.p.clone() });
        }
      }
    }
  }
  // Ground.
  if (s.p.y < BALL_R) {
    s.p.y = BALL_R;
    if (s.v.y < -0.7) {
      const e = env.e * (s.spin < 0 ? 0.88 : 1);
      s.v.y = -s.v.y * e;
      const keep = Math.min(0.98, env.f * (1 + env.spinKick * s.spin) + (env.skid || 0) * 0.08);
      s.v.x *= keep; s.v.z *= keep;
      s.spin *= 0.4;
      s.bounces++; s.since = 0;
      ev && ev.push({ type: 'bounce', p: s.p.clone(), n: s.bounces });
    } else {
      s.v.y = 0;
      const k = Math.max(0, 1 - 1.6 * h);
      s.v.x *= k; s.v.z *= k;
    }
  }
}

// Simulate forward; returns samples every `h` until the second bounce (or maxT).
const _tmp = makeState();
export function predict(s, env, maxT = 4, h = 1 / 120) {
  const st = copyState(_tmp, s);
  st.banana = s.banana;
  const out = { pts: [], first: null, second: null };
  let t = 0;
  const ev = [];
  while (t < maxT) {
    ev.length = 0;
    stepBall(st, h, env, ev);
    t += h;
    out.pts.push({ t, x: st.p.x, y: st.p.y, z: st.p.z, b: st.bounces });
    for (const e of ev) {
      if (e.type === 'bounce' && e.n === 1 && !out.first) out.first = { t, x: e.p.x, z: e.p.z };
      if (e.type === 'bounce' && e.n === 2) { out.second = { t, x: e.p.x, z: e.p.z }; return out; }
      if (e.type === 'net') out.net = true;
    }
  }
  return out;
}

// Velocity that sends the ball from p0 to land on (tx, tz). opts: { speed, spin, clear, apex }
export function solveShot(p0, tx, tz, opts, env) {
  const g = gEff(env, opts.spin || 0);
  const ax = env.wind.x, az = env.wind.y;
  const dx = tx - p0.x, dz = tz - p0.z;
  const d = Math.hypot(dx, dz);
  let T = Math.max(0.25, d / opts.speed);
  const v = new THREE.Vector3();
  for (let i = 0; i < 60; i++) {
    v.x = (dx - 0.5 * ax * T * T) / T;
    v.z = (dz - 0.5 * az * T * T) / T;
    v.y = (BALL_R - p0.y + 0.5 * g * T * T) / T;
    let ok = true;
    // Net clearance.
    const tn = Math.abs(v.z) > 1e-4 ? -p0.z / v.z : -1;
    if (tn > 0 && tn < T) {
      const yn = p0.y + v.y * tn - 0.5 * g * tn * tn;
      const xn = p0.x + v.x * tn + 0.5 * ax * tn * tn;
      if (yn - BALL_R < netHeightAt(xn) + (opts.clear ?? 0.3)) ok = false;
    }
    if (opts.apex && v.y > 0 && p0.y + (v.y * v.y) / (2 * g) < opts.apex) ok = false;
    if (ok) break;
    T *= 1.045;
  }
  return v;
}

// Where along a predicted path should a player stand to hit it comfortably after the bounce?
// Returns {t, x, y, z, volley} or null.
export function idealContact(pred, side, { allowVolley = false, playerZ = null } = {}) {
  const pts = pred.pts;
  if (!pts.length) return null;
  let best = null;
  for (let i = 1; i < pts.length; i++) {
    const q = pts[i];
    if (Math.sign(q.z) !== side) continue;
    if (q.b === 1) {
      // After the bounce: take it as it falls through waist height, or at the top if it stays low.
      const prev = pts[i - 1];
      if (q.y < prev.y && q.y < 1.15) { best = q; break; }
      if (Math.abs(q.z) > C.HL + 4.5) { best = q; break; } // don't chase too deep
    }
    if (q.b >= 2) { best = pts[i - 1]; break; }
  }
  if (allowVolley && playerZ !== null) {
    // A volley if the ball passes the player's depth before bouncing at a comfortable height.
    for (const q of pts) {
      if (q.b > 0) break;
      if (Math.sign(q.z) === side && Math.abs(q.z) >= Math.abs(playerZ) - 0.1 && q.y < 2.4 && q.y > 0.35) return { ...q, volley: true };
    }
  }
  return best ? { ...best, volley: false } : null;
}
