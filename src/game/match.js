// The match: serving, rallies, line calls, scoring, power-ups, CPU players, crowd and sound cues.
import * as THREE from 'three';
import { C } from '../world/kit.js';
import { makeState, copyState, stepBall, predict, solveShot, idealContact, BALL_R } from './ball.js';
import { Player, cpuThink, cpuAim, ASSIST } from './player.js';
import { Scoring } from './scoring.js';
import { BallView, Markers, POWERUPS, giftBox } from './fx.js';
import { clamp } from '../util/noise.js';

const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * 0.5; };
const H = 1 / 240;

export class Match {
  constructor(app, cfg) {
    this.app = app; this.cfg = cfg;
    this.court = cfg.court;
    const ph = cfg.court.physics;
    this.env = { g: ph.g, e: ph.e, f: ph.f, spinKick: ph.spinKick, wind: new THREE.Vector2(), skid: 0 };
    this.doubles = cfg.players.length > 2;
    this.teams = [
      { idx: 0, side: 1, players: [], name: '' },
      { idx: 1, side: -1, players: [], name: '' },
    ];
    for (const pc of cfg.players) {
      const team = this.teams[pc.team];
      const p = new Player(this, { spec: pc.spec, team, slot: pc.slot, assist: pc.assist, cpu: cfg.cpu, colorIdx: pc.slot !== null ? pc.slot : 2, name: pc.name });
      p.device = pc.device;
      p.lane = this.doubles ? (team.players.length === 0 ? -1 : 1) * team.side : 0;
      team.players.push(p);
      app.scene.add(p.root);
    }
    for (const t of this.teams) t.name = t.players.map((p) => p.spec.name.split(' ')[0]).join(' & ');
    this.players = [...this.teams[0].players, ...this.teams[1].players];
    this.scoring = new Scoring(cfg.format, this.teams.map((t) => t.name));
    this.ball = { s: makeState(), view: new BallView(app.scene) };
    this.ghost = null;
    this.markers = new Markers(app.scene);
    this.gifts = [];
    this.serverOrder = this.doubles ? [this.teams[0].players[0], this.teams[1].players[0], this.teams[0].players[1], this.teams[1].players[1]] : [this.teams[0].players[0], this.teams[1].players[0]];
    this.serverIdx = cfg.firstServer ?? (Math.random() < 0.5 ? 0 : 1);
    this.time = 0; this.state = 'intro'; this.stateT = 0;
    this.hitId = 0; this.rally = 0; this.lastTeam = null; this.lastHitter = null; this.timeScale = 1;
    this.familyStars = 0; this.longest = 0; this.sweetCount = 0; this.points = 0;
    this.contacts = new Map(); this.resp = new Map();
    this.fault = 0; this.pointsSinceRotate = 0; this.tbPoints = 0;
    this.demo = cfg.mode === 'demo';
    this.paused = false;
    this.tipsShown = new Set();
    app.hud && !this.demo && app.hud.matchStart(this);
    this.updateScoreboards('Welcome!');
  }

  dispose() {
    const sc = this.app.scene;
    for (const p of this.players) sc.remove(p.root);
    const v = this.ball.view;
    sc.remove(v.group, v.shadow, v.trailMesh, v.ghost);
    sc.remove(this.markers.land, this.markers.landDot, ...this.markers.spots);
    for (const g of this.gifts) sc.remove(g.obj);
  }

  opponentsOf(team) { return this.teams[1 - team.idx].players; }
  get server() { return this.serverOrder[this.serverIdx % this.serverOrder.length]; }

  // ---------- Points ----------
  startPoint() {
    this.state = 'serve'; this.stateT = 0; this.serveStage = 'hold'; this.serveT = 0;
    this.isServe = true; this.serveLet = false; this.rally = 0; this.lastTeam = null; this.lastHitter = null;
    this.timeScale = 1; this.contacts.clear(); this.resp.clear(); this.pred = null; this.sweetThisRally = 0;
    this.ghost = null; this.ball.view.ghost.visible = false; this.ball.view.fire = false;
    const sv = this.server, st = sv.team, rt = this.teams[1 - st.idx];
    const deuce = this.scoring.deuceSide();
    const sx = st.side * (deuce ? 1 : -1) * 0.9;
    sv.place(sx, st.side * (C.HL + 0.35));
    this.targetSign = -Math.sign(sx);
    for (const p of st.players) if (p !== sv) p.place(-sx * 3, st.side * 4.2);
    // Receiver: the player covering the target box.
    const rec = rt.players.length > 1 ? rt.players.find((p) => Math.sign(p.lane) === this.targetSign) || rt.players[0] : rt.players[0];
    this.receiver = rec;
    rec.place(this.targetSign * 2.4, rt.side * (C.HL + 0.3));
    for (const p of rt.players) if (p !== rec) p.place(-this.targetSign * 2.6, rt.side * 6.8);
    for (const p of this.players) { p.ready = null; p.charge = 0; p.brain.plan = null; p.char.action = 'idle'; }
    const s = this.ball.s;
    s.p.copy(this.handPos(sv)); s.v.set(0, 0, 0); s.spin = 0; s.bounces = 0; s.net = false; s.banana = null;
    this.ball.view.visible = true; this.ball.view.clearTrail();
    if (this.app.hud && !this.demo) {
      this.app.hud.rally(0);
      if (sv.human) this.app.hud.tip(sv.slot, sv.assist.serveAuto ? 'Press <b>Hit</b> to serve!' : 'Press <b>Hit</b> to toss, then again at the top!', 3.5);
      if (rec.human && this.fault === 0) this.app.hud.tip(rec.slot, rec.assist.auto > 0.5 ? 'Get ready! Your pal helps you run.' : 'Get ready to return!', 2.5);
    }
  }

  handPos(p) {
    const f = -p.side;
    return new THREE.Vector3(p.pos.x - p.side * 0.25, 0.75, p.pos.z + f * 0.25);
  }

  serveUpdate(dt) {
    const sv = this.server, s = this.ball.s, A = sv.assist;
    this.serveT += dt;
    if (this.serveStage === 'hold') {
      // Server may shuffle along the baseline.
      if (sv.human) {
        const ds = this.app.input.dev(sv.device);
        const v = this.app.viewFor(sv);
        const camR = v ? v.right : new THREE.Vector3(1, 0, 0);
        const mx = camR.x * ds.x;
        sv.move(dt, mx, 0);
        const half = Math.sign(sv.pos.x) || 1;
        sv.pos.x = clamp(sv.pos.x, half > 0 ? 0.3 : -4.0, half > 0 ? 4.0 : -0.3);
        sv.pos.z = sv.side * (C.HL + 0.35);
        if (ds.aP || ds.bP || ds.lobP) this.toss();
      } else if (this.serveT > (this.demo ? 0.8 : 1.1)) this.toss();
      if (this.serveStage === 'hold') { s.p.copy(this.handPos(sv)); s.v.set(0, 0, 0); }
    } else if (this.serveStage === 'toss') {
      s.v.y -= this.env.g * dt; s.p.addScaledVector(s.v, dt);
      const sweetY = 2.55 * Math.min(1, (this.env.g / 9) ** -0.2);
      const q = clamp(1 - Math.abs(s.p.y - sweetY) / 0.9, 0, 1);
      if (this.app.hud && sv.human) this.app.hud.serveMeter(sv.slot, q, s.p.y / 3.2);
      if (sv.human) {
        const ds = this.app.input.dev(sv.device);
        sv.aimX = ds.x; sv.aimY = -ds.y;
        if (ds.aP || ds.bP || ds.lobP) { this.strike(q); return; }
        if (A.serveAuto && s.v.y < 0 && s.p.y <= sweetY) { this.strike(A.id === 'sprout' ? 0.92 : 0.82); return; }
      } else if (s.v.y < 0 && s.p.y <= sweetY + this.aiServeOff) { this.strike(clamp(q, 0.4, 1)); return; }
      if (s.v.y < 0 && s.p.y < 1.0) {
        // Missed the toss: catch it and try again, no penalty.
        this.serveStage = 'hold'; this.serveT = 0.4; sv.char.action = 'idle';
        if (this.app.hud && sv.human) { this.app.hud.serveMeter(sv.slot, null); this.app.hud.tip(sv.slot, 'Oops! Try again: hit as the ball reaches the top.', 2.5); }
      }
    }
  }

  toss() {
    const sv = this.server, s = this.ball.s;
    this.serveStage = 'toss';
    s.p.copy(sv.pos).add(new THREE.Vector3(sv.side * 0.2, 1.1, -sv.side * 0.3));
    s.v.set(0, Math.sqrt(2 * this.env.g * 1.85), 0);
    sv.char.play('toss');
    this.aiServeOff = (Math.random() - 0.5) * (sv.human ? 0 : sv.cpu.posErr * 0.6);
    this.app.audio.toss();
  }

  strike(q) {
    const sv = this.server, s = this.ball.s, A = sv.assist;
    this.app.hud && sv.human && this.app.hud.serveMeter(sv.slot, null);
    const second = this.fault > 0;
    const sweet = q > 0.9;
    let axW = sv.human ? (sv.aimX || 0) * (this.app.viewFor(sv)?.right.x ?? 1) : (Math.random() - 0.5) * 2;
    const tsign = this.targetSign;
    let tx = tsign * clamp(2.0 + axW * tsign * 1.6, 0.45, 3.75);
    let D = 5.2 + (sv.human ? (sv.aimY || 0) * 0.7 : Math.random() * 0.9 - 0.2);
    let speed = (12.5 + 9 * q) * sv.stats.power * (second ? 0.82 : 1) * (this.env.g < 6 ? 0.8 : 1) * (sv.human ? 1 : sv.cpu.serve);
    const errBase = sv.human ? A.err : sv.cpu.err;
    const errS = errBase * (1 - q) * 1.3 + (second ? 0 : errBase * 0.15);
    tx += gauss() * errS; D += gauss() * errS;
    if (!sv.human && !second && Math.random() < sv.cpu.faultP) D = C.SERVICE + 0.5;
    if (sv.human && !A.faults) { tx = tsign * clamp(tx * tsign, 0.35, C.HW - 0.3); D = clamp(D, 2.5, C.SERVICE - 0.3); }
    const target = { x: tx, z: -sv.side * D };
    const v = solveShot(s.p, target.x, target.z, { speed, spin: 0.25, clear: second || (sv.human && !A.faults) ? 0.3 : 0.12 }, this.env);
    s.v.copy(v); s.spin = 0.25; s.bounces = 0; s.since = 0; s.net = false; s.banana = null;
    sv.char.play('serve');
    if (this.app.hud && !this.demo) this.app.hud.shotType(sv, second ? 'Second serve' : sweet ? 'Perfect serve!' : 'Serve', 'top');
    this.app.audio.hit(0.5 + q * 0.5, sweet);
    if (sweet) this.app.fx.burst(s.p, { count: 18, colors: ['#fff6a0', '#ffffff', '#ffd34d'], speed: 3, up: 1.5, gravity: 2, life: 0.7, size: 0.35, kind: 2 });
    this.afterHit(sv, false);
    this.state = 'rally';
    this.isServe = true;
  }

  // ---------- Rally ----------
  afterHit(p, sweet) {
    this.lastTeam = p.team; this.lastHitter = p; this.hitId++; this.hitTime = this.time;
    this.contacts.clear(); this.resp.clear();
    this.timeScale = 1;
    const rt = this.teams[1 - p.team.idx];
    for (const r of rt.players) {
      if (r.bubble) { this.timeScale = 0.55; r.bubble = false; this.app.hud && r.human && this.app.hud.powerup(r.slot, null); }
      r.magnetActive = false;
      if (r.magnet) { r.magnetActive = true; r.magnet = false; this.app.hud && r.human && this.app.hud.powerup(r.slot, null); }
    }
    this.pred = predict(this.ball.s, this.env, 5);
    // Will the ball land out? Then sensible players (and auto-swing helpers) leave it.
    const f = this.pred.first;
    const halfW = this.doubles ? C.HWD : C.HW;
    this.predOut = !f || this.pred.net || Math.sign(f.z) === p.side || Math.abs(f.x) > halfW + 0.05 || Math.abs(f.z) > C.HL + 0.05;
    this.rally++;
    if (this.rally > this.longest) this.longest = this.rally;
    p.ready = null; p.charge = 0;
    p.stat.hits++;
    if (this.app.hud && !this.demo) this.app.hud.rally(this.rally);
    // Tension builds with long rallies.
    const tension = clamp((this.rally - 3) / 10, 0, 1);
    this.app.crowd && (this.app.crowd.tension = tension);
    this.app.audio.setTension(tension); this.app.audio.setIntensity(tension);
    if (this.rally === 10 || this.rally === 20 || this.rally === 30) {
      this.app.hud && !this.demo && this.app.hud.banner(this.rally === 10 ? 'Super Rally!' : this.rally === 20 ? 'Mega Rally!' : 'LEGENDARY RALLY!', { style: 'rally' });
      this.app.crowd && this.app.crowd.react('wave');
      this.app.audio.crowd('ooh', 1);
    }
    this.maybeSpawnGift();
  }

  responsible(p) {
    const team = p.team;
    if (team.players.length === 1) return true;
    if (!this.resp.has(this.hitId)) {
      let best = null, bd = 1e9;
      for (const q of team.players) {
        const c = this.contactFor(q);
        if (!c) continue;
        const d = Math.hypot(c.x - q.pos.x, c.z - q.pos.z) + (q.human ? -0.6 : 0);
        if (d < bd) { bd = d; best = q; }
      }
      this.resp.set(this.hitId, best);
    }
    return this.resp.get(this.hitId) === p;
  }
  contactFor(p) {
    if (!this.pred) return null;
    if (!this.contacts.has(p)) this.contacts.set(p, idealContact(this.pred, p.side, { allowVolley: Math.abs(p.pos.z) < 7 && !this.isServe, playerZ: p.pos.z }));
    return this.contacts.get(p);
  }
  timeToContact(p) {
    const c = this.contactFor(p);
    if (!c) return 9;
    return c.t / this.timeScale - (this.time - this.hitTime);
  }
  spotFor(p) {
    const c = this.contactFor(p);
    if (!c) return null;
    const fh = (c.x - p.pos.x) * p.side >= -0.25 ? 1 : -1;
    return { x: c.x - p.side * fh * 0.72, z: c.z + p.side * 0.15, fh };
  }
  homeFor(p) {
    const s = p.side;
    if (this.doubles) return { x: p.lane * 2.6, z: s * (C.HL + 0.2) };
    const bx = this.ball.s.p.x * 0.25;
    return { x: clamp(bx, -2, 2), z: s * (C.HL + 0.6) };
  }

  tryContact() {
    if (this.state !== 'rally' || !this.lastTeam) return;
    const s = this.ball.s;
    if (s.bounces > 1 || s.net) return;
    const rt = this.teams[1 - this.lastTeam.idx];
    for (const p of rt.players) {
      if (this.isServe && s.bounces === 0) continue;
      const side = p.side;
      const d = (p.pos.z - s.p.z) * side;
      if (d > 0.45 || d < -0.95) continue;
      const lat = (s.p.x - p.pos.x) * side;
      const reach = p.stats.reach + (p.giant > 0 ? 0.7 : 0) + (p.magnetActive ? 0.9 : 0);
      if (Math.abs(lat) > reach) continue;
      if (s.p.y > 2.5 + (p.giant > 0 ? 0.4 : 0) || s.p.y < 0.04) continue;
      if (s.bounces === 0 && this.predOut && !(p.human && p.ready)) {
        if (p.human && p.assist.autoQ > 0 && !this.leftTip) { this.leftTip = true; this.app.hud && this.app.hud.tip(p.slot, "Your pal let that one go: it's going out!", 2.5); }
        continue;
      }
      if (p.ready) return this.hit(p);
      if (p.human && p.assist.autoQ > 0) return this.hit(p, true);
      if (!p.human) return this.hit(p, true);
    }
  }

  hit(p, auto = false) {
    const s = this.ball.s, side = p.side, A = p.assist;
    const type = p.ready ? p.ready.type : 'auto';
    const lead = p.ready ? this.time - p.ready.t : 0;
    let timing = p.human ? (p.ready ? (lead >= A.lead ? 1 : 0.4 + (0.6 * lead) / A.lead) : A.autoQ) : p.ready ? 1 : 0.45;
    const lat = (s.p.x - p.pos.x) * side;
    const fh = lat >= -0.15 ? 1 : -1;
    const posQ = 1 - clamp(Math.abs(Math.abs(lat) - 0.7) / (p.stats.reach * 0.85), 0, 1);
    const h = s.p.y;
    const hq = h < 0.35 ? 0.5 + h : h > 1.5 ? clamp(1 - (h - 1.5) * 0.5, 0.3, 1) : 1;
    let q = clamp(0.45 * timing + 0.4 * posQ + 0.15 * hq + p.stats.control, 0, 1);
    let sweet;
    if (p.human) sweet = q >= A.sweet - p.stats.sweetBonus - (p.giant > 0 ? 0.08 : 0);
    else { q = clamp(0.5 + 0.35 * posQ + Math.random() * 0.15, 0, 0.95); sweet = Math.random() < p.cpu.sweetP * (0.5 + posQ * 0.5); }
    if (sweet) q = 1;
    const charge = p.human && p.ready ? clamp((p.ready.hold - 0.25) / 0.8, 0, 1) : !p.human && type === 'top' && Math.random() < 0.25 ? 0.5 : 0;
    const smash = h > 1.85 && type !== 'lob' && type !== 'drop';
    const volley = s.bounces === 0;
    // Aim (in the hitter's frame: +x = their right, +y = deeper).
    let ax, ay;
    if (p.human) {
      ax = p.aimX || 0; ay = p.aimY || 0;
      if (Math.abs(ax) < 0.15 && Math.abs(ay) < 0.15) {
        // No aim held: vary the placement, opening up the court as the rally grows.
        const spread = 0.6 + Math.min(this.rally, 16) * 0.06;
        ax = (Math.random() - 0.5) * 2 * spread * 0.6; ay = Math.random() * 0.6 - 0.1;
      }
    } else ({ ax, ay } = cpuAim(p, this));
    let speed, spin, clear, apex = 0, depth;
    switch (type) {
      case 'slice': speed = 12; spin = -0.6; clear = 0.28; depth = 8.2 + ay * 2.6; break;
      case 'lob': speed = 8.5; spin = 0.25; clear = 1.4; apex = 6; depth = 9.6 + ay * 1.4; break;
      case 'drop': speed = 7; spin = -0.85; clear = 0.22; depth = 2.6 + Math.max(0, ay) * 1.0; break;
      case 'auto': speed = 12.5; spin = 0.5; clear = 0.55; depth = 8.6 + ay * 2.2; break;
      default: speed = 13.5 + 3 * q; spin = 0.75; clear = 0.5; depth = 8.8 + ay * 2.4;
    }
    if (smash) { speed = 21; spin = 0.1; clear = 0.05; depth = 7.5 + ay * 3; }
    if (volley && !smash) speed *= 0.85;
    speed *= (0.85 + 0.25 * q) * p.stats.power * (1 + 0.3 * charge) * (this.env.g < 6 ? 0.78 : 1);
    let fire = false;
    if (p.pending.fire) { speed *= 1.5; spin = 0.3; clear = 0.15; fire = true; p.pending.fire = false; this.app.audio.powerFire(); }
    const halfW = this.doubles ? C.HWD : C.HW;
    const margin = p.human ? A.margin : p.cpu.margin;
    let tx = ax * (halfW - margin);
    let D = clamp(depth, 1.8 + margin * 0.5, C.HL - margin);
    const errB = p.human ? A.err : p.cpu.err;
    const errS = errB * (1 - q) * 1.6 + charge * 0.35 * errB + (fire ? 0.2 * errB : 0);
    tx += gauss() * errS; D += gauss() * errS;
    if (p.human && !A.faults) { tx = clamp(tx, -(halfW - 0.3), halfW - 0.3); D = clamp(D, 1.6, C.HL - 0.35); }
    // CPU unforced errors: more likely under pressure (fast balls, long runs, sweet-spot shots).
    if (!p.human) {
      const inSpeed = Math.hypot(s.v.x, s.v.z);
      const run = this.cpuRun || 0;
      const pErr = p.cpu.miss + 0.22 * clamp((inSpeed - 12) / 10, 0, 1) + 0.18 * clamp(run / 6, 0, 1) + (this.lastSweet ? 0.08 : 0) + (this.rally > 12 ? 0.04 : 0);
      if (Math.random() < pErr) {
        const k = Math.random();
        if (k < 0.45) D = C.HL + 0.4 + Math.random();
        else if (k < 0.8) tx = Math.sign(tx || 1) * (halfW + 0.3 + Math.random() * 0.8);
        else clear = -0.3;
      }
    }
    const wx = tx * side, wz = -side * D;
    const v = solveShot(s.p, wx, wz, { speed, spin, clear, apex }, this.env);
    s.v.copy(v); s.spin = spin; s.bounces = 0; s.since = 0; s.net = false;
    s.banana = p.pending.banana ? { A: 7 * (Math.random() < 0.5 ? -1 : 1), w: 9 } : null;
    p.pending.banana = false;
    this.ball.view.fire = fire;
    if (p.giant > 0) { p.giant--; if (!p.giant && p.human) this.app.hud && this.app.hud.powerup(p.slot, null); }
    if (p.pending.twin) {
      p.pending.twin = false;
      const g = copyState(makeState(), s);
      g.v.copy(solveShot(s.p, -wx * 0.8, wz * 0.9, { speed: speed * 0.9, spin, clear }, this.env));
      this.ghost = { s: g, t: 0 };
    }
    if (p.human && (fire || s.banana)) this.app.hud && this.app.hud.powerup(p.slot, null);
    this.isServe = false;
    p.char.play(smash ? 'smash' : 'swing', fh, smash ? 'smash' : type);
    this.app.audio.hit(clamp(speed / 22, 0, 1), sweet);
    this.app.audio.swish();
    this.app.fx.impact(s.p, fire ? '#ff8a30' : sweet ? '#ffe66d' : smash ? '#bfe8ff' : '#ffffff', sweet || smash || fire ? 1.5 : 0.8);
    if (this.app.hud && !this.demo) {
      let label = smash ? 'Smash!' : fire ? 'Fireball!' : type === 'slice' ? 'Slice' : type === 'lob' ? 'Lob' : type === 'drop' ? 'Drop shot' : type === 'top' ? 'Topspin' : 'Rally shot';
      if (!smash && !fire && volley && type !== 'drop') label = 'Volley ' + label.toLowerCase();
      if (charge > 0.5 && !smash && !fire) label = 'Power ' + label.toLowerCase();
      this.app.hud.shotType(p, label, type);
    }
    if (sweet) {
      p.stat.sweet++; this.sweetCount++; this.sweetThisRally++;
      this.app.fx.burst(s.p, { count: 22, colors: ['#fff6a0', '#ffffff', '#ffd34d', '#ffb3e0'], speed: 3.5, up: 1.8, gravity: 2, life: 0.8, size: 0.4, kind: 2 });
      if (p.human && this.app.hud) this.app.hud.sweet(p.slot);
    }
    if (smash) { this.app.crowd && this.app.crowd.react('gasp'); this.app.audio.crowd('gasp', 0.6); this.app.shake(p, 0.25); }
    this.lastSweet = sweet;
    this.afterHit(p, sweet);
    // Contextual tips the first time.
    if (p.human && this.app.hud && !this.demo) {
      if (p.stat.hits === 2) this.app.hud.tip(p.slot, 'Hold a direction as you hit to <b>aim</b>!', 3);
      if (p.stat.hits === 5) this.app.hud.tip(p.slot, '<b>Slice</b> floats low. <b>Lob</b> goes over players at the net.', 3.5);
      if (p.stat.hits === 8 && p.assist.autoQ > 0) this.app.hud.tip(p.slot, 'Press <b>Hit</b> early and <b>hold</b> to charge a power shot.', 3.5);
    }
  }

  // ---------- Judging ----------
  onEvents(evs) {
    const s = this.ball.s;
    for (const e of evs) {
      if (e.type === 'net') { this.app.audio.net(); this.app.crowd && this.app.crowd.react('aww', -1, 0.6); }
      if (e.type === 'netcord') { this.app.audio.net(); this.app.audio.crowd('gasp', 0.8); this.app.crowd && this.app.crowd.react('gasp'); if (this.isServe) this.serveLet = true; }
      if (e.type === 'bounce') {
        const sp = Math.hypot(s.v.x, s.v.y, s.v.z);
        this.app.audio.bounce(this.court.surface, sp);
        this.app.fx.mark(e.p, this.court.markColor || '#ffffff', sp);
        this.ball.view.squash = Math.min(1, sp / 12);
        this.app.fx.burst(e.p, { count: 6, colors: this.court.dust || ['#ffffff'], speed: 0.8, up: 0.6, gravity: 1, life: 0.5, size: 0.3, kind: 0, drag: 3 });
        if (this.ball.view.fire) { this.app.fx.burst(e.p, { count: 16, colors: ['#ff8a2a', '#ffd34d', '#ff4a2a'], speed: 2, up: 2, gravity: 3, life: 0.6, size: 0.4 }); }
        if (this.state !== 'rally') continue;
        const hs = this.lastTeam.side, other = 1 - this.lastTeam.idx;
        if (e.n === 1) {
          const bx = e.p.x, bz = e.p.z;
          if (Math.sign(bz) === hs || s.net) {
            if (this.isServe) return this.serveFault('Fault!');
            return this.award(other, 'Into the net!', 'error');
          }
          if (this.isServe) {
            const inBox = bx * this.targetSign >= -BALL_R && Math.abs(bx) <= C.HW + BALL_R && Math.abs(bz) <= C.SERVICE + BALL_R;
            if (!inBox) return this.serveFault(Math.abs(bz) > C.SERVICE ? 'Fault! Long' : 'Fault! Wide');
            if (this.serveLet) return this.let();
          } else {
            const halfW = this.doubles ? C.HWD : C.HW;
            const ox = Math.abs(bx) - halfW, oz = Math.abs(bz) - C.HL;
            if (ox > BALL_R || oz > BALL_R) return this.award(other, 'Out!', 'error');
            if (ox > -0.25 || oz > -0.25) { this.app.crowd && this.app.crowd.react('ooh'); this.app.audio.crowd('ooh', 0.7); this.app.hud && !this.demo && this.app.hud.banner('On the line!', { style: 'small' }); }
          }
        } else if (e.n === 2) {
          const ace = this.isServeRally();
          return this.award(this.lastTeam.idx, ace ? 'Ace!' : 'Winner!', ace ? 'ace' : 'winner');
        }
      }
    }
  }
  isServeRally() { return this.rally === 1; }

  serveFault(text) {
    this.fault++;
    if (this.fault >= 2) { this.fault = 0; return this.award(1 - this.lastTeam.idx, 'Double fault', 'df'); }
    this.state = 'fault'; this.stateT = 0;
    this.app.hud && !this.demo && this.app.hud.banner(text, { style: 'small' });
    this.app.crowd && this.app.crowd.react('aww', -1, 0.5);
    this.app.audio.crowd('aww', 0.5);
    this.app.audio.say && this.app.audio.say('Fault');
  }
  let() {
    this.state = 'fault'; this.stateT = 0;
    this.app.hud && !this.demo && this.app.hud.banner('Let! Serve again', { style: 'small' });
    this.app.audio.say('Let');
  }

  award(teamIdx, reason, kind) {
    if (this.state === 'point' || this.state === 'over') return;
    this.state = 'point'; this.stateT = 0;
    this.fault = kind === 'df' ? 0 : this.fault;
    if (kind !== 'df') this.fault = 0;
    const win = this.teams[teamIdx], lose = this.teams[1 - teamIdx];
    const res = this.scoring.point(teamIdx);
    this.points++;
    this.lastResult = res;
    if (kind === 'ace' && this.lastHitter) this.lastHitter.stat.aces++;
    if (kind === 'winner' && this.lastHitter) this.lastHitter.stat.winners++;
    if (kind === 'error' && this.lastHitter) this.lastHitter.stat.errors++;
    // Family Rally Stars: shared, cooperative score for long rallies and sweet spots.
    const stars = Math.floor(this.rally / 3) + Math.floor(this.sweetThisRally / 2) + (this.rally >= 10 ? 2 : 0);
    this.familyStars += stars;
    for (const p of win.players) p.char.play('celebrate');
    for (const p of lose.players) p.char.play(kind === 'error' && this.lastHitter && this.lastHitter.team === lose ? 'sad' : 'wave');
    const big = this.rally >= 8 || kind === 'ace';
    this.app.crowd && this.app.crowd.react(kind === 'error' ? 'aww' : 'cheer', teamIdx, big ? 1.3 : 1);
    if (kind === 'error') { this.app.audio.crowd('aww', 0.8); setTimeout(() => this.app.crowd && this.app.crowd.react('clap', teamIdx), 900); this.app.audio.applause(0.4, 0.6); }
    else this.app.audio.crowd('cheer', big ? 1.3 : 0.9);
    this.app.crowd && (this.app.crowd.tension = 0);
    this.app.audio.setTension(0); this.app.audio.setIntensity(0);
    if (this.app.hud && !this.demo) {
      this.app.hud.banner(reason, { style: kind === 'error' || kind === 'df' ? 'oops' : 'win', team: teamIdx, sub: res.matchWon ? res.text : `Point ${win.name} · ${res.text}`, stars });
      this.app.hud.score(this);
    }
    this.app.audio.say(res.matchWon ? res.text : `${reason.replace('!', '')}. ${res.text}`);
    this.updateScoreboards(reason);
    if (res.gameWon && !res.matchWon) {
      if (this.cfg.format !== 'quick') this.serverIdx++;
    }
    if (this.cfg.format === 'quick') { this.pointsSinceRotate++; if (this.pointsSinceRotate >= 2) { this.pointsSinceRotate = 0; this.serverIdx++; } }
    if (this.scoring.tiebreak && !res.gameWon) { this.tbPoints++; if (this.tbPoints % 2 === 1) this.serverIdx++; }
    if (res.matchWon) { this.winner = teamIdx; this.app.audio.fanfare(); }
  }

  updateScoreboards(msg) {
    const sbs = this.app.courtCtx?.scoreboards || [];
    const d = this.scoring.display();
    for (const sb of sbs) sb.draw({ names: this.teams.map((t) => t.name), line: d.line, sub: d.sub, msg });
  }

  // ---------- Power-ups ----------
  maybeSpawnGift() {
    const mode = this.cfg.powerups;
    if (mode === 'off' || this.state !== 'rally' && this.state !== 'serve') return;
    const max = mode === 'party' ? 2 : 1, chance = mode === 'party' ? 0.32 : 0.14;
    if (this.gifts.length >= max || Math.random() > chance || this.rally < 2) return;
    const P = this.scoring.points, G = this.scoring.games;
    const lead = (G[0] - G[1]) * 4 + (P[0] - P[1]);
    const trailing = lead === 0 ? (Math.random() < 0.5 ? 0 : 1) : lead > 0 ? 1 : 0;
    const side = this.teams[trailing].side;
    const pool = lead !== 0 ? ['fire', 'freeze', 'giant', 'magnet', 'banana', 'bubble', 'twin', 'fire', 'giant'] : ['giant', 'fire', 'bubble', 'banana', 'freeze', 'twin', 'magnet'];
    const type = pool[Math.floor(Math.random() * pool.length)];
    const obj = giftBox(type);
    const pos = new THREE.Vector3((Math.random() - 0.5) * 5, 1.4 + Math.random() * 0.9, side * (2 + Math.random() * 5));
    obj.position.copy(pos); obj.scale.setScalar(0.01);
    this.app.scene.add(obj);
    this.gifts.push({ obj, type, pos, t: 0 });
  }
  updateGifts(dt) {
    const s = this.ball.s;
    for (let i = this.gifts.length - 1; i >= 0; i--) {
      const g = this.gifts[i];
      g.t += dt;
      const appear = Math.min(1, g.t * 3), fade = g.t > 14 ? Math.max(0, 1 - (g.t - 14)) : 1;
      g.obj.scale.setScalar(appear * fade * (1 + Math.sin(g.t * 5) * 0.05));
      g.obj.position.y = g.pos.y + Math.sin(g.t * 2) * 0.15;
      g.obj.rotation.y += dt * 1.5;
      let hitIt = false;
      if (this.state === 'rally' && this.lastHitter && s.bounces === 0 && g.obj.position.distanceTo(s.p) < 0.85) hitIt = true;
      if (hitIt) this.collect(this.lastHitter, g);
      if (hitIt || fade <= 0) { this.app.scene.remove(g.obj); this.gifts.splice(i, 1); }
    }
  }
  collect(p, g) {
    const type = g.type, def = POWERUPS[type];
    this.app.fx.burst(g.obj.position, { count: 40, colors: [def.color, '#ffffff', '#ffd34d', '#ff8ab3', '#8fe0ff'], speed: 4, up: 3, gravity: 5, life: 1.4, size: 0.3, kind: 1 });
    this.app.audio.pop();
    this.app.crowd && this.app.crowd.react('ooh');
    p.stat.powerups++;
    if (type === 'giant') p.giant = 3;
    else if (type === 'fire' || type === 'banana' || type === 'twin') p.pending[type] = true;
    else if (type === 'bubble') p.bubble = true;
    else if (type === 'magnet') p.magnet = true;
    else if (type === 'freeze') { for (const o of this.opponentsOf(p.team)) { o.frozen = 3; this.app.fx.burst(o.pos.clone().setY(0.4), { count: 24, colors: ['#bfe8ff', '#ffffff'], speed: 1.5, up: 1.5, gravity: 1, life: 1.2, size: 0.25, kind: 2 }); } this.app.audio.freeze(); }
    if (this.app.hud && !this.demo) {
      if (p.human) this.app.hud.powerup(p.slot, type === 'freeze' ? null : type);
      this.app.hud.banner(`${def.icon} ${def.label}!`, { style: 'power', sub: `${p.spec.name.split(' ')[0]}: ${def.desc}`, team: p.team.idx });
    }
  }

  // ---------- Frame ----------
  update(dt) {
    if (this.paused) return;
    this.time += dt; this.stateT += dt;
    const w = this.app.weather;
    if (w) { this.env.wind.copy(w.ballWind); this.env.skid = w.skid; }
    if (this.state === 'intro') {
      if (!this.introDone) {
        this.introDone = true;
        for (const t of this.teams) t.players.forEach((p, i) => { p.place((i - (t.players.length - 1) / 2) * 3, t.side * (C.HL - 1)); p.char.play('wave'); });
        if (this.app.hud && !this.demo) this.app.hud.banner(this.court.name, { style: 'title', sub: `${this.teams[0].name}  vs  ${this.teams[1].name}` });
        this.app.audio.say(this.demo ? '' : `Welcome to ${this.court.name}! ${this.teams[0].name} versus ${this.teams[1].name}.`);
      }
      if (this.stateT > (this.demo ? 0.5 : 2.6)) this.startPoint();
    } else if (this.state === 'serve') this.serveUpdate(dt);
    else if (this.state === 'fault') {
      this.simBall(dt);
      if (this.stateT > 1.4) { const f = this.fault; this.startPoint(); this.fault = f; }
    } else if (this.state === 'rally' || this.state === 'point') {
      this.simBall(dt);
      if (this.state === 'rally' && this.time - this.hitTime > 9) this.award(1 - this.lastTeam.idx, 'Out!', 'error');
      if (this.state === 'point' && this.stateT > (this.lastResult?.matchWon ? 3.6 : 2.6)) {
        if (this.lastResult?.matchWon) { this.state = 'over'; this.app.onMatchOver && this.app.onMatchOver(this); }
        else this.startPoint();
      }
    }
    // Players.
    const ballPos = this.ball.s.p;
    for (const p of this.players) {
      const inc = this.state === 'rally' && this.lastTeam && this.lastTeam !== p.team && !this.ball.s.net && this.pred;
      p.char.lead = inc ? this.timeToContact(p) : 9;
      if (this.state === 'rally' || this.state === 'point' || this.state === 'fault' || (this.state === 'serve' && p !== this.server)) this.control(p, dt);
      p.update(dt, ballPos, this.env.g);
    }
    this.updateGifts(dt);
    // Ghost (Twin Ball decoy).
    if (this.ghost) {
      this.ghost.t += dt;
      const ev = [];
      for (let k = 0; k < Math.round(dt / H); k++) stepBall(this.ghost.s, H, this.env, ev);
      const gv = this.ball.view.ghost;
      gv.visible = this.ghost.s.bounces < 1 && this.ghost.t < 3;
      gv.position.copy(this.ghost.s.p);
      if (!gv.visible) this.ghost = null;
    }
    // Ball view and markers.
    this.ball.view.set(this.ball.s.p, this.ball.s.v, dt, this.app.settings?.highContrast);
    let land = null, size = 0;
    const spots = [null, null];
    if (this.state === 'rally' && this.pred && this.pred.first && this.lastTeam) {
      const rt = this.teams[1 - this.lastTeam.idx];
      const humans = rt.players.filter((p) => p.human);
      if (humans.length && this.ball.s.bounces === 0) {
        size = Math.max(...humans.map((p) => p.assist.marker));
        land = this.pred.first;
        if (Math.sign(land.z) !== rt.side) land = null;
      }
      for (const p of humans) if (p.assist.auto >= 0.5 && this.responsible(p)) { const sp = this.spotFor(p); if (sp) spots[p.slot] = sp; }
    }
    if (this.demo) { land = null; spots[0] = spots[1] = null; }
    this.markers.update(dt, land, size, spots);
  }

  simBall(dt) {
    const steps = Math.max(1, Math.round((dt * this.timeScale) / H));
    const h = (dt * this.timeScale) / steps;
    const ev = [];
    for (let i = 0; i < steps; i++) {
      ev.length = 0;
      stepBall(this.ball.s, h, this.env, ev);
      if (ev.length) this.onEvents(ev);
      if (this.state === 'rally') this.tryContact();
      if (this.state !== 'rally' && this.state !== 'point' && this.state !== 'fault') break;
    }
  }

  // Human or CPU control for one player.
  control(p, dt) {
    if (!p.human) {
      if (this.state === 'rally') cpuThink(p, this, dt);
      else {
        const h = this.homeFor(p);
        const dx = h.x - p.pos.x, dz = h.z - p.pos.z, d = Math.hypot(dx, dz);
        if (this.state === 'serve' && p === this.receiver) p.move(dt, 0, 0);
        else p.move(dt, d > 0.2 ? dx / Math.max(d, 1) : 0, d > 0.2 ? dz / Math.max(d, 1) : 0, { slow: 0.6 });
      }
      if (p.ready) p.char.ready(this.spotFor(p)?.fh || 1, p.ready.type);
      return;
    }
    const ds = this.app.input.dev(p.device);
    const view = this.app.viewFor(p);
    const R = view ? view.right : new THREE.Vector3(1, 0, 0), F = view ? view.fwd : new THREE.Vector3(0, 0, -1);
    const mx = R.x * ds.x + F.x * -ds.y, mz = R.z * ds.x + F.z * -ds.y;
    // Aim in the hitter's frame (screen-consistent).
    p.aimX = ds.x * Math.sign(R.x || 1) * p.side; p.aimY = -ds.y;
    let assistTarget = null, strength = 0;
    const incoming = this.state === 'rally' && this.lastTeam && this.lastTeam !== p.team && !this.ball.s.net;
    if (incoming && this.responsible(p)) {
      const elapsed = this.time - this.hitTime;
      if (elapsed > 0.12) { assistTarget = this.spotFor(p); strength = p.assist.auto + (p.magnetActive ? 0.5 : 0); }
    } else if (!incoming && p.assist.auto > 0 && this.state === 'rally') {
      assistTarget = this.homeFor(p); strength = p.assist.auto * 0.35;
    }
    p.move(dt, mx, mz, { assistTarget, assistStrength: Math.min(1, strength) });
    if (this.state !== 'rally') return;
    // Shot buttons.
    let type = null;
    if (ds.lobP || (ds.aP && ds.b) || (ds.bP && ds.a)) type = 'lob';
    else if (ds.aP) type = 'top';
    else if (ds.bP) type = ds.y > 0.5 ? 'drop' : 'slice';
    if (type) p.press(type, this.time);
    if (p.ready) {
      const held = (p.ready.type === 'top' && ds.a) || ((p.ready.type === 'slice' || p.ready.type === 'drop') && ds.b) || (p.ready.type === 'lob' && (ds.lob || (ds.a && ds.b)));
      if (held) p.ready.hold += dt;
      p.charge = clamp((p.ready.hold - 0.25) / 0.8, 0, 1);
      if (!incoming && this.time - p.ready.t > 1.2) { p.ready = null; p.charge = 0; }
    } else p.charge = 0;
    // Show the swing coming for auto-swing players.
    const fh = this.spotFor(p)?.fh || 1;
    if (p.ready && incoming) p.char.ready(fh, p.ready.type);
    else if (incoming && p.assist.autoQ > 0 && this.timeToContact(p) < 0.32) p.char.ready(fh, 'top');
  }
}
