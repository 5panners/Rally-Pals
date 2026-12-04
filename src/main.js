// Rally Pals: app shell. Renderer, court loading, split-screen cameras, menus, match lifecycle and progress.
import * as THREE from 'three';
import { Sky } from './render/sky.js';
import { Post } from './render/post.js';
import { Weather } from './render/weather.js';
import { U, disposeTree } from './util/geo.js';
import { COURTS } from './world/courts/index.js';
import { CrowdSet } from './game/crowd.js';
import { FX } from './game/fx.js';
import { Match } from './game/match.js';
import { CHARACTERS, makePortraits } from './game/characters.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { HUD } from './ui/hud.js';
import { Menus } from './ui/menus.js';
import { loadSave, writeSave, STICKERS, stickerCount } from './save.js';

const params = new URLSearchParams(location.search);
const status = (t) => { const s = document.getElementById('loadStatus'); if (s) s.textContent = t; };
const tick = () => new Promise((res) => setTimeout(res, 30));

class App {
  async init() {
    this.save = loadSave();
    this.settings = this.save.settings;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.post = new Post(r);
    r.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    r.setSize(innerWidth, innerHeight);
    r.toneMapping = THREE.NoToneMapping; // tone mapping happens in the post pass
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;
    document.getElementById('app').appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.sky = new Sky(this.scene, r);
    this.weather = new Weather(this.scene);
    this.fx = new FX(this.scene);
    this.input = new Input();
    this.audio = new Audio();
    this.hud = new HUD(this);
    this.menus = new Menus(this);
    this.cams = [new THREE.PerspectiveCamera(55, 1, 0.1, 2500), new THREE.PerspectiveCamera(55, 1, 0.1, 2500)];
    this.views = [];
    this.layout = 'demo';
    this.shakeT = 0; this.shakeAmt = 0;
    status('Painting the pals…'); await tick();
    this.portraits = makePortraits();
    status('Mowing the meadow…'); await tick();
    this.applySettings();
    addEventListener('resize', () => this.resize());
    addEventListener('pointerdown', () => this.audio.init());
    this.input.onAny = () => this.audio.init();
    this.input.onPad = (gp, on) => this.toast(on ? `🎮 Controller connected: ${gp.id.split('(')[0].trim() || 'Gamepad'} — press Ⓐ` : '🎮 Controller disconnected');
    this.clock = new THREE.Clock();
    await this.loadCourt('meadow', { time: 'golden', weather: 'clear' });
    document.getElementById('loading').style.display = 'none';
    this.resize();
    this.menus.title();
    this.audio.setMusic('title');
    r.setAnimationLoop(() => {
      try { this.frame(); } catch (e) { if (!this._errLogged) { console.error(e); this._errLogged = true; } }
    });
    window.__app = this;
  }

  toast(text) {
    let el = document.getElementById('toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
    el.textContent = text; el.classList.add('show');
    clearTimeout(this.toastT); this.toastT = setTimeout(() => el.classList.remove('show'), 3500);
  }

  applySettings() {
    const S = this.save.settings;
    Object.assign(this.audio.vol, { master: S.master, music: S.music, sfx: S.sfx, crowd: S.crowd });
    this.audio.voiceOn = S.voice;
    this.audio.applyVolumes();
    document.documentElement.style.setProperty('--ts', S.textSize);
    this.settings = S;
  }

  // ---------- Courts ----------
  async loadCourt(id, { time = 'default', weather = 'random', weatherFx = true } = {}) {
    const def = COURTS.find((c) => c.id === id) || COURTS[0];
    if (this.courtId !== id) {
      if (this.courtCtx) { this.scene.remove(this.courtCtx.group); disposeTree(this.courtCtx.group); }
      if (this.crowd) { this.crowd.dispose(); this.crowd = null; }
      this.courtCtx = def.build();
      this.scene.add(this.courtCtx.group);
      this.crowd = new CrowdSet(this.scene, this.courtCtx.seats, def.fans, { fill: 0.8 });
      this.courtId = id;
    }
    this.courtDef = def;
    this.crowd.setTeamColors(['#3b8bff', '#ff8a1f']);
    let t = time === 'default' ? def.time : time;
    if (def.times && !def.times.includes(t)) t = def.time;
    if (t === 'cycle') this.sky.setCycle(true, 'golden'); else { this.sky.setCycle(false); this.sky.set(t); }
    this.sky.buildClouds(def.clouds);
    const w = weather === 'random' ? def.weathers[Math.floor(Math.random() * def.weathers.length)] : weather;
    this.weather.set(w, { effects: weatherFx, sunDir: this.sky.sunDir });
    this.weatherType = w;
    this.shadowFrames = 3;
    this.sky.setOvercast(w === 'rain' ? 0.7 : w === 'snow' ? 0.35 : 0);
    this.crowd.setWeather({ rain: w === 'rain', snow: w === 'snow' || id === 'lodge', sunny: (t === 'noon' || t === 'golden') && w === 'clear' });
  }

  // ---------- Match lifecycle ----------
  setDemo(on) {
    this.hud.clear();
    if (!on) return;
    this.layout = 'demo';
    if (this.match && this.match.demo) return;
    if (this.match) { this.match.dispose(); this.match = null; }
    const pool = CHARACTERS.filter((c) => !c.unlock);
    const a = pool[Math.floor(Math.random() * pool.length)];
    let b = pool[Math.floor(Math.random() * pool.length)]; if (b === a) b = pool[(pool.indexOf(a) + 3) % pool.length];
    this.match = new Match(this, { mode: 'demo', court: this.courtDef, players: [{ spec: a, slot: null, team: 0 }, { spec: b, slot: null, team: 1 }], format: 'quick', powerups: 'mild', cpu: 'champ' });
    this.resize();
  }

  async startMatch(cfg) {
    this.lastCfg = cfg;
    document.getElementById('loading').style.display = 'flex';
    status(`Heading to ${COURTS.find((c) => c.id === cfg.court).name}…`);
    await tick();
    if (this.match) { this.match.dispose(); this.match = null; }
    await this.loadCourt(cfg.court, { time: cfg.time, weather: cfg.weather, weatherFx: cfg.weatherFx });
    const humans = cfg.players.filter((p) => p.slot !== null).length;
    this.layout = humans === 2 && cfg.camera === 'split' ? 'split' : 'single';
    this.resize();
    this.match = new Match(this, { ...cfg, court: this.courtDef });
    this.setupViews();
    this.audio.setMusic(this.courtDef.id);
    document.getElementById('loading').style.display = 'none';
  }
  restart() { if (this.lastCfg) this.startMatch(this.lastCfg); }
  quitToMenu(title = true) {
    if (this.match) { this.match.dispose(); this.match = null; }
    this.hud.clear();
    this.audio.setMusic('title');
    if (title) { this.menus.title(); }
  }
  // Change the time of day mid-match (from the pause menu).
  setTimeLive(t) {
    const def = this.courtDef;
    if (t === 'default') t = def.time;
    if (t === 'cycle') this.sky.setCycle(true, 'golden');
    else { this.sky.setCycle(false); this.sky.set(t, { instant: false }); }
    this.crowd.setWeather({ rain: this.weatherType === 'rain', snow: this.weatherType === 'snow' || this.courtId === 'lodge', sunny: (t === 'noon' || t === 'golden') && this.weatherType === 'clear' });
  }
  pause() { if (!this.match || this.match.demo || this.match.state === 'over') return; this.match.paused = true; this.menus.pause(); }
  resume() { this.menus.hide(); if (this.match) this.match.paused = false; }

  onMatchOver(m) {
    if (m.demo) { this.match.dispose(); this.match = null; this.setDemo(true); return; }
    const S = this.save, earned = [];
    const give = (id) => { if (!S.stickers[id]) { S.stickers[id] = Date.now(); earned.push(STICKERS.find((s) => s.id === id)); } };
    const before = stickerCount(S);
    const humans = m.players.filter((p) => p.human);
    const humanWon = humans.some((p) => p.team.idx === m.winner);
    give('first_match');
    if (humanWon) give('first_win');
    if (humans.some((p) => p.stat.aces > 0)) give('ace');
    if (m.longest >= 10) give('rally10');
    if (m.longest >= 20) give('rally20');
    if (m.sweetCount >= 10) give('sweet10');
    if (humans.reduce((a, p) => a + p.stat.powerups, 0) >= 5) give('power5');
    if (m.familyStars >= 30) give('family30');
    if (this.courtId === 'lodge') give('snow');
    if (this.sky.night > 0.7 && this.courtId !== 'moon') give('night');
    if (this.courtId === 'moon') give('moon');
    S.courts[this.courtId] = true;
    if (COURTS.every((c) => S.courts[c.id])) give('tour');
    if (m.cfg.cpu === 'champ' && m.cfg.mode !== 'versus' && humanWon) give('champ');
    if (m.loveGame) give('love');
    const coins = 10 + m.familyStars + (humanWon ? 15 : 5);
    S.coins += coins;
    writeSave(S);
    const unlockedNow = CHARACTERS.filter((c) => c.unlock && before < c.unlock && stickerCount(S) >= c.unlock);
    earned.push(...unlockedNow.map((c) => ({ icon: '🔓', name: `${c.name} unlocked!`, desc: `A new ${c.species} pal` })));
    this.layout = 'podium'; this.podA = 0;
    this.hud.clear();
    this.resize();
    setTimeout(() => this.menus.results(m, earned, coins), 900);
  }

  shake(p, amt) { if (!this.settings.reducedMotion) { this.shakeAmt = amt; this.shakeT = 0.3; } }

  // ---------- Cameras ----------
  setupViews() {
    const m = this.match;
    const humans = m.players.filter((p) => p.human).sort((a, b) => a.slot - b.slot);
    const mk = (cam, player, broadcast = false) => ({ cam, player, broadcast, right: new THREE.Vector3(1, 0, 0), fwd: new THREE.Vector3(0, 0, -1), init: false });
    this.views = [];
    if (this.layout === 'split') humans.forEach((p, i) => this.views.push(mk(this.cams[i], p)));
    else if (humans.length === 1) this.views.push(mk(this.cams[0], humans[0]));
    else this.views.push(mk(this.cams[0], null, true));
  }
  viewFor(p) { return this.views.find((x) => x.player === p) || this.views.find((x) => x.broadcast) || this.views[0]; }
  updateCam(v, dt) {
    const cam = v.cam, m = this.match;
    const ball = m.ball.s.p;
    let pos, look;
    if (v.player) {
      const p = v.player, s = p.side;
      const tx = p.pos.x * 0.6 + ball.x * 0.2;
      const split = this.layout === 'split';
      pos = new THREE.Vector3(tx, split ? 3.9 : 3.5, THREE.MathUtils.clamp(p.pos.z + s * (split ? 7.4 : 7.0), -21.5, 21.5));
      if (Math.sign(pos.z) !== s) pos.z = s * 8;
      look = new THREE.Vector3(tx * 0.45 + ball.x * 0.12, 0.7, -s * 8.5);
    } else {
      pos = new THREE.Vector3(ball.x * 0.15, 12.5, 27);
      look = new THREE.Vector3(ball.x * 0.1, 0, -1.5);
    }
    if (!v.init) { cam.position.copy(pos); v.look = look.clone(); v.init = true; }
    const k = Math.min(1, dt * 4);
    cam.position.lerp(pos, k);
    v.look.lerp(look, k);
    if (this.shakeT > 0) { cam.position.x += (Math.random() - 0.5) * this.shakeAmt; cam.position.y += (Math.random() - 0.5) * this.shakeAmt; }
    cam.lookAt(v.look);
    cam.getWorldDirection(v.fwd); v.fwd.y = 0; v.fwd.normalize();
    v.right.set(-v.fwd.z, 0, v.fwd.x);
  }
  demoCam(dt) {
    const cam = this.cams[0];
    this.demoA = (this.demoA || 0) + dt * 0.05;
    const a = this.demoA;
    cam.position.set(Math.sin(a) * 9.5, 7.5 + Math.sin(a * 0.7) * 1.5, Math.cos(a) * 19);
    cam.lookAt(0, 0.8, -Math.cos(a) * 4);
  }
  podiumCam(dt) {
    const m = this.match; if (!m) return;
    const w = m.teams[m.winner ?? 0];
    const c = w.players.reduce((acc, p) => acc.add(p.pos), new THREE.Vector3()).multiplyScalar(1 / w.players.length);
    const cam = this.cams[0];
    this.podA += dt * 0.25;
    const target = new THREE.Vector3(c.x + Math.sin(this.podA) * 3.5, 1.7, c.z - w.side * 4.2);
    cam.position.lerp(target, Math.min(1, dt * 2));
    cam.lookAt(c.x, 0.9, c.z);
    for (const p of w.players) if (p.char.action !== 'celebrate') p.char.play('celebrate');
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    // Pixel budget: sharp on small windows, capped on big retina screens.
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5, Math.sqrt(2.4e6 / (w * h))));
    this.renderer.setSize(w, h);
    for (const c of this.cams) { c.aspect = this.layout === 'split' ? w / 2 / h : w / h; c.fov = this.layout === 'split' ? 60 : 52; c.updateProjectionMatrix(); }
  }

  // ---------- Frame ----------
  frame() {
    const raw = Math.min(this.clock.getDelta(), 0.05);
    const dt = raw * (this.match && !this.match.demo ? this.settings.gameSpeed : 1);
    U.time.value += raw;
    this.post.adapt(raw);
    this.input.update();
    const pausePress = this.input.ids.some((id) => id.startsWith('pad') && this.input.dev(id).startP) || this.input.dev('kb2').startP || this.input.escP;
    if (pausePress && this.match && !this.match.demo && this.match.state !== 'over') {
      if (this.match.paused) { if (this.menus.screen === 'pause') this.resume(); } else this.pause();
    } else this.menus.update(raw);
    if (this.match) this.match.update(dt);
    if (this.crowd) this.crowd.update(raw, this.match ? this.match.ball.s.p : null);
    this.fx.update(dt);
    this.shakeT = Math.max(0, this.shakeT - raw);
    if (this.layout === 'demo') this.demoCam(raw);
    else if (this.layout === 'podium') this.podiumCam(raw);
    else for (const v of this.views) this.updateCam(v, raw);
    this.mainCamPos = this.cams[0].position;
    this.sky.update(raw, this.cams[0].position);
    this.weather.update(raw, this.sky);
    if (this.courtCtx) this.courtCtx.update(raw, this.sky.night);
    const r = this.renderer, W = innerWidth, H = innerHeight;
    // The scenery never moves, so its shadow map is only redrawn when the court or sun changes.
    const sun = this.sky.sunDir;
    if (!this.shadowSun || this.shadowSun.dot(sun) < 0.99995) { (this.shadowSun ||= sun.clone()).copy(sun); this.shadowFrames = Math.max(this.shadowFrames || 0, 1); }
    r.shadowMap.needsUpdate = this.shadowFrames > 0;
    if (this.shadowFrames > 0) this.shadowFrames--;
    const look = { night: this.sky.night };
    if (this.layout === 'split' && this.views.length === 2) {
      this.views.forEach((v, i) => {
        this.sky.dome.position.copy(v.cam.position);
        this.post.render(this.scene, v.cam, i * W / 2, 0, W / 2, H, look);
        r.shadowMap.needsUpdate = false;
      });
    } else this.post.render(this.scene, this.cams[0], 0, 0, W, H, look);
  }
}

if (params.get('view')) {
  import('./viewer.js').then((m) => m.startViewer(params)).catch((e) => { console.error(e); status('Error: ' + e.message); });
} else {
  const app = new App();
  app.init().catch((e) => { console.error(e); status('Oops: ' + e.message); });
}
