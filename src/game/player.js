// Players on court: movement, assisted auto-run, readiness/charging, and the CPU brain.
import * as THREE from 'three';
import { buildCharacter, statScale } from './characters.js';
import { C } from '../world/kit.js';
import { contactShadow } from '../world/kit.js';
import { clamp } from '../util/noise.js';

// Per-player Assist Levels: a parent on Ace can play a child on Sprout.
export const ASSIST = {
  sprout:  { id: 'sprout',  label: 'Sprout',  icon: '🌱', desc: 'Auto-run and auto-swing. Shots always land in.', auto: 0.85, autoQ: 0.78, lead: 0.02, marker: 2, margin: 1.2, err: 0, sweet: 0.68, serveAuto: true, faults: false, speedBoost: 1.08 },
  sapling: { id: 'sapling', label: 'Sapling', icon: '🌿', desc: 'Helpful running and gentle auto-swing.',       auto: 0.55, autoQ: 0.62, lead: 0.08, marker: 2, margin: 0.75, err: 0.25, sweet: 0.76, serveAuto: true, faults: false, speedBoost: 1.04 },
  oak:     { id: 'oak',     label: 'Oak',     icon: '🌳', desc: 'A little help. Press to swing for your best shots.', auto: 0.2, autoQ: 0.36, lead: 0.15, marker: 1, margin: 0.35, err: 0.65, sweet: 0.84, serveAuto: false, faults: true, speedBoost: 1 },
  ace:     { id: 'ace',     label: 'Ace',     icon: '🏆', desc: 'No help at all. Every shot is yours.',      auto: 0,    autoQ: 0,    lead: 0.2,  marker: 0, margin: 0.12, err: 1.0, sweet: 0.88, serveAuto: false, faults: true, speedBoost: 1 },
};
export const ASSIST_ORDER = ['sprout', 'sapling', 'oak', 'ace'];

export const CPU = {
  rookie: { id: 'rookie', label: 'Rookie', miss: 0.11, serve: 0.72, react: 0.42, speed: 0.8, posErr: 0.75, err: 0.9, sweetP: 0.12, aim: 0.25, margin: 1.0, faultP: 0.05 },
  pro:    { id: 'pro',    label: 'Pro',    miss: 0.06, serve: 0.88, react: 0.26, speed: 0.92, posErr: 0.35, err: 0.6, sweetP: 0.38, aim: 0.6, margin: 0.6, faultP: 0.1 },
  champ:  { id: 'champ',  label: 'Champ',  miss: 0.03, serve: 1, react: 0.13, speed: 1.0, posErr: 0.12, err: 0.35, sweetP: 0.7, aim: 0.9, margin: 0.35, faultP: 0.12 },
};

export const PLAYER_COLORS = [
  { main: '#3b8bff', light: '#9fd0ff', shape: 'circle', label: 'P1' },
  { main: '#ff8a1f', light: '#ffd09a', shape: 'triangle', label: 'P2' },
  { main: '#8a93a6', light: '#d0d6e0', shape: 'square', label: 'CPU' },
];

function markerMesh(colorIdx) {
  const pc = PLAYER_COLORS[colorIdx];
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 40), new THREE.MeshBasicMaterial({ color: pc.main, transparent: true, opacity: 0.85, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.012;
  g.add(ring);
  // Shape tag floating above the head (colour-blind friendly: circle / triangle / square).
  const shape = pc.shape === 'circle' ? new THREE.CircleGeometry(0.14, 24) : pc.shape === 'triangle' ? new THREE.CircleGeometry(0.17, 3) : new THREE.PlaneGeometry(0.24, 0.24);
  const tag = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color: pc.main, side: THREE.DoubleSide, depthTest: false, transparent: true }));
  if (pc.shape === 'triangle') tag.rotation.z = Math.PI / 2;
  tag.renderOrder = 20;
  const holder = new THREE.Group(); holder.add(tag); holder.position.y = 1.72;
  g.add(holder);
  g.userData.tag = holder;
  return g;
}

const _want = new THREE.Vector3(), _to = new THREE.Vector3();

export class Player {
  constructor(match, { spec, team, slot = null, assist = 'sprout', cpu = 'pro', lane = 0, colorIdx = 2, name }) {
    this.match = match; this.spec = spec; this.team = team; this.slot = slot; this.lane = lane;
    this.human = slot !== null;
    this.assist = ASSIST[assist] || ASSIST.sprout;
    this.cpu = CPU[cpu] || CPU.pro;
    this.name = name || spec.name;
    this.stats = statScale(spec);
    this.char = buildCharacter(spec);
    this.root = this.char.root;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.ready = null; this.charge = 0;
    this.target = null; // assisted run target {x,z}
    this.home = new THREE.Vector3();
    this.colorIdx = colorIdx;
    this.marker = markerMesh(colorIdx);
    this.root.add(this.marker);
    this.root.add(contactShadow(1.05, 1.05, 0.55));
    this.sunShadow = contactShadow(1, 1, 0.4); this.sunShadow.position.y = 0.007;
    this.root.add(this.sunShadow);
    this.dustT = 0;
    // Power-up state.
    this.giant = 0; this.frozen = 0; this.magnet = false; this.bubble = false; this.pending = {};
    this.stats.sweetBonus = spec.easy ? 0.04 : 0;
    this.brain = { react: 0, plan: null, shot: null, wait: 0 };
    this.lastPress = -10; this.pressType = null;
    this.stat = { hits: 0, sweet: 0, aces: 0, winners: 0, errors: 0, powerups: 0 };
  }

  get side() { return this.team.side; }
  get right() { return this.team.side; } // world +x multiplier for this player's right hand

  place(x, z) { this.pos.set(x, 0, z); this.vel.set(0, 0, 0); this.root.position.copy(this.pos); this.face(0, -this.side); }
  face(dx, dz) { this.yaw = Math.atan2(dx, dz); }

  // Called with a desired world-space direction (x,z) in [-1,1] magnitude.
  move(dt, mx, mz, { slow = 1, assistTarget = null, assistStrength = 0 } = {}) {
    let speed = this.stats.speed * (this.human ? this.assist.speedBoost : this.cpu.speed) * slow;
    if (this.charge > 0) speed *= 1 - 0.45 * this.charge;
    const want = _want.set(mx, 0, mz);
    if (want.lengthSq() > 1) want.normalize();
    if (assistTarget && assistStrength > 0) {
      const to = _to.set(assistTarget.x - this.pos.x, 0, assistTarget.z - this.pos.z);
      const d = to.length();
      if (d > 0.08) {
        to.multiplyScalar(1 / d).multiplyScalar(Math.min(1, d / 0.6));
        // Blend: the player's own input always wins where it disagrees strongly.
        const own = want.length();
        want.multiplyScalar(1).addScaledVector(to, assistStrength * (1 - own * 0.6));
        if (want.lengthSq() > 1) want.normalize();
      }
    }
    const desired = want.multiplyScalar(speed);
    const accel = this.frozen > 0 ? 3 : 28;
    const k = Math.min(1, accel * dt);
    this.vel.x += (desired.x - this.vel.x) * k;
    this.vel.z += (desired.z - this.vel.z) * k;
    this.pos.addScaledVector(this.vel, dt);
    // Keep to own half and within the run-off.
    const s = this.side;
    const zMin = 0.7, zMax = C.HL + 6;
    let lz = this.pos.z * s;
    lz = clamp(lz, zMin, zMax);
    this.pos.z = lz * s;
    this.pos.x = clamp(this.pos.x, -10, 10);
  }

  update(dt, ballPos, gravity) {
    this.frozen = Math.max(0, this.frozen - dt);
    // Face the ball loosely while keeping to the opponent's direction.
    const sp = Math.hypot(this.vel.x, this.vel.z);
    let tx = (ballPos ? ballPos.x - this.pos.x : 0) * 0.3, tz = -this.side * 1;
    if (sp > 1.5 && this.char.action !== 'swing') { tx += this.vel.x * 0.15; }
    const want = Math.atan2(tx, tz);
    let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * 10);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    // Cheap cast shadow: a soft ellipse stretched away from the sun.
    const sun = this.match.app.sky.sunDir, flat = Math.hypot(sun.x, sun.z) || 1;
    const len = clamp(flat / Math.max(sun.y, 0.15), 0.25, 2.2), a = Math.atan2(-sun.x, -sun.z) - this.yaw;
    this.sunShadow.position.set(Math.sin(a) * len * 0.45, 0.007, Math.cos(a) * len * 0.45);
    this.sunShadow.rotation.z = a;
    this.sunShadow.scale.set(0.8, 0.9 + len, 1);
    this.sunShadow.material.opacity = 0.42 * (1 - this.match.app.sky.night * 0.6);
    // Little puffs kicked up when sprinting.
    this.dustT -= dt;
    if (sp > 2.8 && this.dustT <= 0) {
      this.dustT = 0.13;
      this.match.app.fx.burst(this.pos.clone().setY(0.08), { count: 2, colors: [this.match.court.dustColor || '#e8e2d0'], speed: 0.5, up: 0.45, gravity: 0.4, life: 0.5, size: 0.42, drag: 3 });
    }
    this.char.update(dt, { speed: sp, charge: this.charge, gravity });
    this.char.rig.racket.scale.setScalar(this.giant > 0 ? 1.8 : 1);
    this.marker.userData.tag.lookAt(this.match.app.mainCamPos || new THREE.Vector3(0, 5, 20));
  }

  // Readiness: pressing a shot button readies the swing; holding charges it.
  press(type, now) {
    this.ready = { type, t: now, hold: 0 };
    this.lastPress = now; this.pressType = type;
  }
}

// CPU brain: decides where to run and when to ready a shot.
export function cpuThink(p, m, dt) {
  const b = p.brain;
  const ball = m.ball;
  const incoming = m.state === 'rally' && m.lastTeam && m.lastTeam !== p.team && !ball.s.net;
  if (incoming) {
    if (!b.plan || b.planFor !== m.hitId) {
      b.react = p.cpu.react * (0.8 + Math.random() * 0.4);
      b.planFor = m.hitId;
      const c = m.contactFor(p);
      const err = p.cpu.posErr;
      b.plan = c ? { x: c.x + (Math.random() - 0.5) * err, z: c.z + (Math.random() - 0.5) * err * 0.6, t: c.t, raw: c } : null;
      if (c) m.cpuRun = Math.hypot(c.x - p.pos.x, c.z - p.pos.z);
      b.leave = m.predOut && Math.random() < 0.95;
      b.shot = null;
    }
    b.react -= dt;
    if (b.react <= 0 && b.plan && m.responsible(p)) {
      // Stand beside the ball, racket side.
      const c = b.plan;
      const fh = (c.x - p.pos.x) * p.side >= -0.1 ? 1 : -1;
      const tx = c.x - p.side * fh * 0.72, tz = c.z + p.side * 0.15;
      const dx = tx - p.pos.x, dz = tz - p.pos.z, d = Math.hypot(dx, dz);
      const mx = d > 0.05 ? dx / Math.max(d, 0.4) : 0, mz = d > 0.05 ? dz / Math.max(d, 0.4) : 0;
      p.move(dt, mx, mz);
      // Ready the shot shortly before contact.
      const tLeft = m.timeToContact(p);
      if (!p.ready && tLeft < 0.55 + Math.random() * 0.1 && !(b.leave && m.ball.s.bounces === 0)) {
        const opp = m.opponentsOf(p.team);
        const atNet = opp.some((o) => Math.abs(o.pos.z) < 5);
        const r = Math.random();
        let type = r < 0.6 ? 'top' : r < 0.85 ? 'slice' : 'lob';
        if (atNet && Math.random() < 0.45) type = 'lob';
        if (Math.abs(p.pos.z) < 5 && Math.random() < 0.3) type = 'drop';
        p.press(type, m.time);
      }
    } else if (!m.responsible(p)) {
      cpuRecover(p, m, dt);
    } else {
      p.move(dt, 0, 0);
    }
  } else {
    b.plan = null;
    cpuRecover(p, m, dt);
  }
}

function cpuRecover(p, m, dt) {
  const h = m.homeFor(p);
  const dx = h.x - p.pos.x, dz = h.z - p.pos.z, d = Math.hypot(dx, dz);
  if (d < 0.15) { p.move(dt, 0, 0); return; }
  p.move(dt, dx / Math.max(d, 0.6), dz / Math.max(d, 0.6), { slow: 0.85 });
}

// CPU aim: away from the opponents.
export function cpuAim(p, m) {
  const opp = m.opponentsOf(p.team);
  const ox = opp.reduce((a, o) => a + o.pos.x, 0) / Math.max(1, opp.length);
  const smart = Math.random() < p.cpu.aim;
  let ax = smart ? -Math.sign(ox * -p.side || (Math.random() - 0.5)) * (0.6 + Math.random() * 0.4) : (Math.random() - 0.5) * 1.4;
  // ax is in the hitter's view (right = +1): convert world opponent x into the hitter's frame.
  if (smart) ax = (ox * p.side > 0 ? -1 : 1) * (0.55 + Math.random() * 0.45);
  const ay = Math.random() < 0.7 ? 0.4 + Math.random() * 0.6 : -0.2 + Math.random() * 0.5;
  return { ax, ay };
}
