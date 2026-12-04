// Menus: title, who's playing, character select (with join-in), court & options setup, pause, results, stickers, options.
import { CHARACTERS } from '../game/characters.js';
import { ASSIST, ASSIST_ORDER, CPU, PLAYER_COLORS } from '../game/player.js';
import { FORMATS } from '../game/scoring.js';
import { COURTS } from '../world/courts/index.js';
import { TIMES } from '../render/sky.js';
import { WEATHERS } from '../render/weather.js';
import { STICKERS, stickerCount, writeSave } from '../save.js';

export const MODES = [
  { id: 'versus', icon: '⚔️', title: 'Pals Versus', desc: 'Two players, head to head, on a split screen.', humans: 2 },
  { id: 'coop', icon: '🤝', title: 'Team Up', desc: 'Two players on the same side against a CPU pair.', humans: 2, doubles: true },
  { id: 'solo', icon: '🎾', title: 'Solo vs CPU', desc: 'One player against a friendly CPU pal.', humans: 1 },
  { id: 'doubles', icon: '🎉', title: 'Doubles Party', desc: 'Each player teams up with a CPU partner.', humans: 2, doubles: true },
];

const STAT_LABELS = { speed: 'Speed', power: 'Power', control: 'Control', reach: 'Reach' };

export class Menus {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('ui');
    this.cfg = {
      mode: 'versus', slots: [], court: 'meadow', time: 'default', weather: 'random', powerups: 'mild', format: 'quick', cpu: 'rookie', camera: 'split',
    };
    this.focus = 0; this.screen = null; this.handler = null;
  }
  get unlocked() { return stickerCount(this.app.save); }
  isLocked(c) { return c.unlock && this.unlocked < c.unlock; }

  // ---------- Generic focus navigation ----------
  mount(html, cls, back = null) {
    this.root.innerHTML = `<div class="screen ${cls}">${html}</div>`;
    this.root.style.display = 'block';
    this.back = back; this.focus = 0; this.handler = null;
    this.focusables().forEach((e, i) => {
      e.addEventListener('mouseenter', () => this.setFocus(i, false));
    });
    this.setFocus(0, false);
  }
  hide() { this.root.innerHTML = ''; this.root.style.display = 'none'; this.screen = null; this.handler = null; }
  focusables() { return [...this.root.querySelectorAll('.f')]; }
  setFocus(i, sound = true) {
    const f = this.focusables(); if (!f.length) return;
    this.focus = (i + f.length) % f.length;
    f.forEach((e, k) => e.classList.toggle('focus', k === this.focus));
    if (sound) this.app.audio.ui('move');
  }
  navigate(dx, dy) {
    const f = this.focusables(); if (!f.length) return;
    const cur = f[this.focus];
    if (dx && cur.classList.contains('opt')) { this.changeOpt(cur, dx); return; }
    const a = cur.getBoundingClientRect(), ac = { x: a.left + a.width / 2, y: a.top + a.height / 2 };
    let best = -1, bd = 1e9;
    f.forEach((e, i) => {
      if (i === this.focus) return;
      const b = e.getBoundingClientRect(), bc = { x: b.left + b.width / 2, y: b.top + b.height / 2 };
      const vx = bc.x - ac.x, vy = bc.y - ac.y;
      if (dx && Math.sign(vx) !== dx) return; if (dy && Math.sign(vy) !== dy) return;
      if (dx && Math.abs(vx) < 4) return; if (dy && Math.abs(vy) < 4) return;
      const d = dx ? Math.abs(vx) + Math.abs(vy) * 2.5 : Math.abs(vy) + Math.abs(vx) * 2.5;
      if (d < bd) { bd = d; best = i; }
    });
    if (best >= 0) this.setFocus(best);
  }
  update(dt) {
    if (!this.root.innerHTML) return;
    if (this.handler) { this.handler(dt); return; }
    const m = this.app.input.menu();
    if (m.dx || m.dy) this.navigate(m.dx, m.dy);
    if (m.ok) { const f = this.focusables()[this.focus]; if (f) { this.app.audio.ui('select'); f.click(); } }
    if (m.back && this.back) { this.app.audio.ui('back'); this.back(); }
  }

  // Option rows: <div class="f opt" data-key="..."> with values from a list.
  optRow(key, label, values, cur) {
    const v = values.find((x) => x.id === cur) || values[0];
    return `<div class="f opt" data-key="${key}" data-vals='${JSON.stringify(values.map((x) => x.id))}'><span class="ol">${label}</span><span class="ov"><b class="arr">◀</b><span>${v.label}</span><b class="arr">▶</b></span></div>`;
  }
  changeOpt(elm, dx) {
    const key = elm.dataset.key, vals = JSON.parse(elm.dataset.vals);
    const i = (vals.indexOf(String(this.optGet(key))) + dx + vals.length) % vals.length;
    this.optSet(key, vals[i]);
    this.app.audio.ui('move');
    this.refresh && this.refresh();
  }
  optGet(key) { return key === 'liveTime' ? this.app.sky.current : key.startsWith('s.') ? this.app.save.settings[key.slice(2)] : this.cfg[key]; }
  optSet(key, v) {
    if (key.startsWith('s.')) {
      const k = key.slice(2), cur = this.app.save.settings[k];
      this.app.save.settings[k] = typeof cur === 'boolean' ? v === 'true' : typeof cur === 'number' ? Number(v) : v;
      writeSave(this.app.save); this.app.applySettings();
    } else { this.cfg[key] = v; if (key === 'liveTime') this.app.setTimeLive(v); }
  }
  timesFor(court) {
    const ids = court.times || ['dawn', 'noon', 'golden', 'dusk', 'night'];
    return [...ids.map((t) => ({ id: t, label: TIMES[t].label })), ...(court.times ? [] : [{ id: 'cycle', label: 'Day to night 🌗' }])];
  }
  wireOpts() {
    this.root.querySelectorAll('.opt').forEach((o) => {
      const arrs = o.querySelectorAll('.arr');
      arrs[0].addEventListener('click', (e) => { e.stopPropagation(); this.changeOpt(o, -1); });
      arrs[1].addEventListener('click', (e) => { e.stopPropagation(); this.changeOpt(o, 1); });
      o.addEventListener('click', () => this.changeOpt(o, 1));
    });
  }

  // ---------- Title ----------
  title() {
    this.screen = 'title';
    this.app.setDemo(true);
    const n = this.unlocked;
    this.mount(`
      <div class="logo big"><span>Rally</span><span>Pals</span></div>
      <p class="tagline">A cosy tennis party for the whole family</p>
      <div class="menu-col">
        <button class="f btn primary" data-a="play">▶ Play</button>
        <button class="f btn" data-a="howto">🎮 How to Play</button>
        <button class="f btn" data-a="stickers">📒 Sticker Book <small>${n}/${STICKERS.length}</small></button>
        <button class="f btn" data-a="options">⚙️ Options</button>
      </div>
      <p class="hint">Keyboard: WASD + F/G/R · Arrows + K/L/O · Gamepad: press any button to wake it</p>
      <p class="coins">🪙 ${this.app.save.coins}</p>`, 'title');
    this.root.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
      this.app.audio.init();
      const a = b.dataset.a;
      if (a === 'play') this.modeSelect();
      if (a === 'howto') this.howto(() => this.title());
      if (a === 'stickers') this.stickers();
      if (a === 'options') this.options(() => this.title());
    }));
  }

  modeSelect() {
    this.screen = 'mode';
    this.mount(`
      <h1>Who's playing?</h1>
      <div class="modes">${MODES.map((m) => `<button class="f card mode" data-id="${m.id}"><div class="ic">${m.icon}</div><h2>${m.title}</h2><p>${m.desc}</p><small>${m.humans === 2 ? '👥 2 players' : '👤 1 player'}${m.doubles ? ' · doubles' : ''}</small></button>`).join('')}</div>
      <button class="f btn back">◀ Back</button>`, 'modesel', () => this.title());
    this.root.querySelectorAll('.mode').forEach((b) => b.addEventListener('click', () => { this.cfg.mode = b.dataset.id; this.charSelect(); }));
    this.root.querySelector('.back').addEventListener('click', () => this.title());
  }

  // ---------- Character select with join-in ----------
  charSelect() {
    this.screen = 'select';
    const mode = MODES.find((m) => m.id === this.cfg.mode);
    const prev = this.cfg.slots;
    this.slots = Array.from({ length: mode.humans }, (_, i) => ({
      state: prev[i]?.device ? 'char' : 'join', device: prev[i]?.device || null,
      cursor: prev[i] ? CHARACTERS.findIndex((c) => c.id === prev[i].charId) : i * 4, assist: prev[i]?.assist || (i === 0 ? 'sapling' : 'sprout'),
    }));
    const cols = 6;
    this.mount(`
      <h1>Pick your pal!</h1>
      <div class="chargrid">${CHARACTERS.map((c, i) => `<div class="ccard ${this.isLocked(c) ? 'locked' : ''}" data-i="${i}"><img src="${this.app.portraits[c.id]}"><span>${this.isLocked(c) ? '🔒 ' + c.unlock + ' ⭐' : c.name.split(' ')[0]}</span><div class="cur"></div></div>`).join('')}</div>
      <div class="panels">${this.slots.map((_, i) => `<div class="ppanel p${i}" style="--c:${PLAYER_COLORS[i].main};--l:${PLAYER_COLORS[i].light}"></div>`).join('')}</div>
      <p class="hint">Press <b>Hit</b> (F, K, Enter or Ⓐ) on your controller to join · ◀ ▶ choose · Back (Esc or Ⓑ) to undo</p>`, 'select', () => this.modeSelect());
    const render = () => {
      this.root.querySelectorAll('.ccard').forEach((card, i) => {
        const tags = this.slots.map((s, k) => (s.state !== 'join' && s.cursor === i ? `<i class="ptag ${PLAYER_COLORS[k].shape}" style="--c:${PLAYER_COLORS[k].main}">P${k + 1}</i>` : '')).join('');
        card.querySelector('.cur').innerHTML = tags;
        card.classList.toggle('hover', this.slots.some((s) => s.state !== 'join' && s.cursor === i));
      });
      this.slots.forEach((s, k) => {
        const p = this.root.querySelector(`.ppanel.p${k}`);
        if (s.state === 'join') {
          p.className = `ppanel p${k} joining`;
          p.innerHTML = `<div class="ph">P${k + 1}<span class="tagshape ${PLAYER_COLORS[k].shape}"></span></div><div class="joinmsg">Press <b>Hit</b> to join!<br><small>Keyboard players can also click here</small></div>`;
          p.onclick = () => { this.claim(k, this.slots.some((x) => x.device === 'kb1') ? 'kb2' : 'kb1'); render(); };
          return;
        }
        p.onclick = null;
        const c = CHARACTERS[s.cursor], locked = this.isLocked(c);
        const A = ASSIST[s.assist];
        p.className = `ppanel p${k} ${s.state}`;
        p.innerHTML = `
          <div class="ph">P${k + 1}<span class="tagshape ${PLAYER_COLORS[k].shape}"></span><small>${this.app.input.label(s.device)}</small></div>
          <div class="pbody"><img src="${this.app.portraits[c.id]}" class="${locked ? 'dim' : ''}">
            <div><h2>${c.name}</h2><div class="species">${c.species}</div><p>${c.tag}</p>
            ${Object.entries(c.stats).map(([k2, v]) => `<div class="stat"><span>${STAT_LABELS[k2]}</span><div class="bar">${'<i></i>'.repeat(v)}${'<i class="e"></i>'.repeat(5 - v)}</div></div>`).join('')}</div></div>
          <div class="assist ${s.state === 'assist' ? 'active' : ''}">
            <div class="al">Helper level</div>
            <div class="arow">${ASSIST_ORDER.map((id) => `<span class="${id === s.assist ? 'on' : ''}" data-as="${id}">${ASSIST[id].icon} ${ASSIST[id].label}</span>`).join('')}</div>
            <div class="ad">${A.desc}</div>
          </div>
          <div class="pstate">${s.state === 'char' ? (locked ? 'Collect more stickers to unlock!' : 'Press <b>Hit</b> to choose') : s.state === 'assist' ? '◀ ▶ helper level, <b>Hit</b> when happy' : '✅ Ready!'}</div>`;
        p.querySelectorAll('[data-as]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); s.assist = b.dataset.as; if (s.state === 'char') s.state = 'assist'; render(); }));
      });
    };
    this.root.querySelectorAll('.ccard').forEach((card) => card.addEventListener('click', () => {
      const i = Number(card.dataset.i);
      let k = this.slots.findIndex((s) => s.state === 'char' || s.state === 'assist');
      if (k < 0) k = this.slots.findIndex((s) => s.state === 'join');
      if (k < 0) return;
      if (this.slots[k].state === 'join') this.claim(k, 'kb1');
      this.slots[k].cursor = i;
      if (!this.isLocked(CHARACTERS[i])) { this.slots[k].state = 'assist'; this.app.audio.ui('select'); }
      render();
    }));
    let doneT = 0;
    this.handler = (dt) => {
      const inp = this.app.input;
      // Joining: any free device pressing Hit claims the next empty slot.
      for (const id of inp.ids) {
        const d = inp.dev(id);
        if (!(d.aP || d.startP)) continue;
        if (this.slots.some((s) => s.device === id)) continue;
        const k = this.slots.findIndex((s) => s.state === 'join');
        if (k >= 0) { this.claim(k, id); d.aP = false; render(); }
      }
      let changed = false;
      this.slots.forEach((s, k) => {
        if (s.state === 'join' || !s.device) return;
        const d = inp.dev(s.device);
        const back = d.backP || (s.device.startsWith('kb') && d.bP) || (s.device.startsWith('pad') && d.bMenu && !inp.prev[s.device]?.bMenu);
        if (s.state === 'char') {
          if (d.dxP) { s.cursor = (s.cursor + d.dxP + CHARACTERS.length) % CHARACTERS.length; changed = true; this.app.audio.ui('move'); }
          if (d.dyP) { s.cursor = Math.max(0, Math.min(CHARACTERS.length - 1, s.cursor + d.dyP * cols)); changed = true; this.app.audio.ui('move'); }
          if (d.aP && !this.isLocked(CHARACTERS[s.cursor])) { s.state = 'assist'; changed = true; this.app.audio.ui('select'); }
          else if (back) { if (k === 0 && this.slots.every((x) => x.state === 'join' || x === s)) { this.app.audio.ui('back'); this.modeSelect(); return; } s.state = 'join'; s.device = null; changed = true; this.app.audio.ui('back'); }
        } else if (s.state === 'assist') {
          if (d.dxP) { const i = ASSIST_ORDER.indexOf(s.assist); s.assist = ASSIST_ORDER[(i + d.dxP + 4) % 4]; changed = true; this.app.audio.ui('move'); }
          if (d.aP) { s.state = 'ready'; changed = true; this.app.audio.ui('join'); }
          else if (back) { s.state = 'char'; changed = true; this.app.audio.ui('back'); }
        } else if (s.state === 'ready') {
          if (back) { s.state = 'assist'; changed = true; this.app.audio.ui('back'); }
        }
      });
      if (this.screen !== 'select') return;
      // Escape with nobody joined goes back.
      if (this.slots.every((s) => s.state === 'join') && inp.menu().back) { this.modeSelect(); return; }
      if (changed) render();
      if (this.slots.every((s) => s.state === 'ready')) {
        doneT += dt;
        if (doneT > 0.5) {
          this.cfg.slots = this.slots.map((s) => ({ device: s.device, charId: CHARACTERS[s.cursor].id, assist: s.assist }));
          this.setup();
        }
      } else doneT = 0;
    };
    render();
  }
  claim(k, id) {
    const s = this.slots[k];
    s.device = id; s.state = 'char';
    this.app.audio.init(); this.app.audio.ui('join');
  }

  // ---------- Court & options ----------
  setup() {
    this.screen = 'setup';
    const mode = MODES.find((m) => m.id === this.cfg.mode);
    const hasCpu = mode.id !== 'versus';
    const court = COURTS.find((c) => c.id === this.cfg.court) || COURTS[0];
    const times = [{ id: 'default', label: `Court default (${TIMES[court.time].label})` }, ...(court.times || ['dawn', 'noon', 'golden', 'dusk', 'night']).map((t) => ({ id: t, label: TIMES[t].label })), ...(court.times ? [] : [{ id: 'cycle', label: 'Day to night 🌗' }])];
    if (!times.some((t) => t.id === this.cfg.time)) this.cfg.time = 'default';
    const weathers = [{ id: 'random', label: 'Surprise me 🎲' }, ...court.weathers.map((w) => ({ id: w, label: `${WEATHERS[w].icon} ${WEATHERS[w].label}` }))];
    if (!weathers.some((w) => w.id === this.cfg.weather)) this.cfg.weather = 'random';
    this.mount(`
      <h1>Choose a court</h1>
      <div class="courts">${COURTS.map((c) => `<button class="f card court ${c.id === this.cfg.court ? 'sel' : ''}" data-id="${c.id}" style="--art:${c.card}"><div class="art"></div><h2>${c.name}</h2><div class="surf">${c.surface}${c.physics.g < 6 ? ' · low gravity' : ''}</div><p>${c.blurb}</p></button>`).join('')}</div>
      <div class="opts">
        ${this.optRow('time', '🕒 Time of day', times, this.cfg.time)}
        ${this.optRow('weather', '🌤️ Weather', weathers, this.cfg.weather)}
        ${this.optRow('weatherFx', '💨 Weather affects the ball', [{ id: 'on', label: 'Yes' }, { id: 'off', label: 'Just for looks' }], this.cfg.weatherFx || 'on')}
        ${this.optRow('powerups', '🎁 Power-ups', [{ id: 'off', label: 'Off' }, { id: 'mild', label: 'Mild' }, { id: 'party', label: 'Party!' }], this.cfg.powerups)}
        ${this.optRow('format', '🏆 Match', Object.values(FORMATS).map((f) => ({ id: f.id, label: f.label })), this.cfg.format)}
        ${hasCpu ? this.optRow('cpu', '🤖 CPU pals', Object.values(CPU).map((c) => ({ id: c.id, label: c.label })), this.cfg.cpu) : ''}
        ${mode.humans === 2 ? this.optRow('camera', '📺 Screen', [{ id: 'split', label: 'Split screen' }, { id: 'shared', label: 'Shared TV view' }], this.cfg.camera) : ''}
      </div>
      <div class="row-btns"><button class="f btn back">◀ Back</button><button class="f btn primary go">🎾 Let's play!</button></div>`, 'setup', () => this.charSelect());
    this.wireOpts();
    this.refresh = () => { const f = this.focus; this.setup(); this.setFocus(f, false); };
    this.root.querySelectorAll('.court').forEach((b) => b.addEventListener('click', () => {
      this.cfg.court = b.dataset.id; const f = this.focus; this.setup(); this.setFocus(f, false);
    }));
    this.root.querySelector('.back').addEventListener('click', () => this.charSelect());
    this.root.querySelector('.go').addEventListener('click', () => this.start());
    // Start with focus on the selected court.
    const idx = this.focusables().findIndex((e) => e.classList.contains('sel'));
    if (idx >= 0) this.setFocus(idx, false);
  }

  start() {
    this.hide();
    this.app.startMatch(this.buildMatchConfig());
  }

  buildMatchConfig() {
    const c = this.cfg, mode = MODES.find((m) => m.id === c.mode);
    const used = new Set(c.slots.map((s) => s.charId));
    const pool = CHARACTERS.filter((x) => !used.has(x.id) && !this.isLocked(x));
    const cpuSpec = () => { const i = Math.floor(Math.random() * pool.length); return pool.splice(i, 1)[0]; };
    const human = (i, team) => ({ spec: CHARACTERS.find((x) => x.id === c.slots[i].charId), slot: i, device: c.slots[i].device, assist: c.slots[i].assist, team });
    const cpu = (team) => ({ spec: cpuSpec(), slot: null, team });
    let players;
    if (mode.id === 'versus') players = [human(0, 0), human(1, 1)];
    else if (mode.id === 'solo') players = [human(0, 0), cpu(1)];
    else if (mode.id === 'coop') players = [human(0, 0), human(1, 0), cpu(1), cpu(1)];
    else players = [human(0, 0), cpu(0), human(1, 1), cpu(1)];
    return {
      mode: mode.id, players, court: c.court, time: c.time, weather: c.weather, weatherFx: (c.weatherFx || 'on') === 'on',
      powerups: c.powerups, format: c.format, cpu: c.cpu, camera: mode.humans === 2 ? c.camera : 'single',
    };
  }

  // ---------- Pause ----------
  pause() {
    this.screen = 'pause';
    this.mount(`
      <h1>Paused</h1>
      <div class="menu-col">
        <button class="f btn primary" data-a="resume">▶ Resume</button>
        ${this.optRow('liveTime', '🕒 Time of day', this.timesFor(this.app.courtDef), this.cfg.liveTime && this.timesFor(this.app.courtDef).some((t) => t.id === this.cfg.liveTime) ? this.cfg.liveTime : this.app.sky.current)}
        <button class="f btn" data-a="restart">🔁 Restart match</button>
        <button class="f btn" data-a="howto">🎮 How to Play</button>
        <button class="f btn" data-a="options">⚙️ Options</button>
        <button class="f btn" data-a="quit">🏠 Quit to menu</button>
      </div>`, 'pause', () => this.app.resume());
    this.wireOpts();
    this.refresh = () => { const f = this.focus; this.pause(); this.setFocus(f, false); };
    this.root.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
      const a = b.dataset.a;
      if (a === 'resume') this.app.resume();
      if (a === 'restart') { this.hide(); this.app.restart(); }
      if (a === 'howto') this.howto(() => this.pause());
      if (a === 'options') this.options(() => this.pause());
      if (a === 'quit') { this.app.quitToMenu(); }
    }));
  }

  // ---------- Results ----------
  results(m, earned, coins) {
    this.screen = 'results';
    const w = m.teams[m.winner];
    const rows = m.players.map((p) => `<tr><td><img src="${this.app.portraits[p.spec.id]}"> ${p.spec.name}${p.human ? ` <span class="tagshape ${PLAYER_COLORS[p.slot].shape}" style="--c:${PLAYER_COLORS[p.slot].main}"></span>` : ' <small>CPU</small>'}</td><td>${p.stat.hits}</td><td>${p.stat.sweet}</td><td>${p.stat.aces}</td><td>${p.stat.winners}</td><td>${p.stat.powerups}</td></tr>`).join('');
    this.mount(`
      <div class="trophy">🏆</div>
      <h1>${w.name} win${w.players.length > 1 ? '' : 's'}!</h1>
      <div class="family">Together you earned <b>${m.familyStars} ⭐ Rally Stars</b> · longest rally <b>${m.longest}</b> · ${m.sweetCount} sweet spots</div>
      <table class="stats"><tr><th></th><th>Hits</th><th>✨ Sweet</th><th>⚡ Aces</th><th>🎯 Winners</th><th>🎁 Power-ups</th></tr>${rows}</table>
      ${earned.length ? `<div class="earned"><h2>New stickers!</h2>${earned.map((s) => `<div class="sticker new"><div class="si">${s.icon}</div><b>${s.name}</b><small>${s.desc}</small></div>`).join('')}</div>` : ''}
      <div class="coinline">+${coins} 🪙 coins (total ${this.app.save.coins})</div>
      <div class="row-btns"><button class="f btn primary" data-a="rematch">🔁 Rematch!</button><button class="f btn" data-a="court">🗺️ Change court</button><button class="f btn" data-a="menu">🏠 Menu</button></div>`, 'results', null);
    this.root.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
      const a = b.dataset.a;
      if (a === 'rematch') { this.hide(); this.app.restart(); }
      if (a === 'court') { this.app.quitToMenu(false); this.setup(); }
      if (a === 'menu') this.app.quitToMenu();
    }));
  }

  // ---------- Stickers / options / how to ----------
  stickers() {
    this.screen = 'stickers';
    const n = this.unlocked;
    const locks = CHARACTERS.filter((c) => c.unlock).map((c) => `<div class="unlock ${n >= c.unlock ? 'got' : ''}"><img src="${this.app.portraits[c.id]}"><b>${c.name}</b><small>${n >= c.unlock ? 'Unlocked!' : `${c.unlock} stickers`}</small></div>`).join('');
    this.mount(`
      <h1>📒 Sticker Book</h1>
      <p class="tagline">${n} of ${STICKERS.length} stickers · 🪙 ${this.app.save.coins} coins</p>
      <div class="stickergrid">${STICKERS.map((s) => `<div class="sticker ${this.app.save.stickers[s.id] ? 'got' : ''}"><div class="si">${this.app.save.stickers[s.id] ? s.icon : '❔'}</div><b>${s.name}</b><small>${s.desc}</small></div>`).join('')}</div>
      <h2>Secret pals</h2><div class="unlocks">${locks}</div>
      <button class="f btn back">◀ Back</button>`, 'stickerbook', () => this.title());
    this.root.querySelector('.back').addEventListener('click', () => this.title());
  }

  options(back) {
    this.screen = 'options';
    const vol = Array.from({ length: 11 }, (_, i) => ({ id: String(i / 10), label: '▮'.repeat(i) + '▯'.repeat(10 - i) }));
    const yes = [{ id: 'true', label: 'On' }, { id: 'false', label: 'Off' }];
    const S = this.app.save.settings;
    const r = (v) => String(Math.round(v * 10) / 10);
    this.mount(`
      <h1>⚙️ Options</h1>
      <div class="opts">
        ${this.optRow('s.master', '🔊 Master volume', vol, r(S.master))}
        ${this.optRow('s.music', '🎵 Music', vol, r(S.music))}
        ${this.optRow('s.sfx', '🎾 Sound effects', vol, r(S.sfx))}
        ${this.optRow('s.crowd', '📣 Crowd', vol, r(S.crowd))}
        ${this.optRow('s.voice', '🎙️ Announcer voice + subtitles', yes, String(S.voice))}
        ${this.optRow('s.gameSpeed', '🐢 Game speed', [0.7, 0.8, 0.9, 1].map((x) => ({ id: String(x), label: `${Math.round(x * 100)}%` })), String(S.gameSpeed))}
        ${this.optRow('s.highContrast', '🟣 High-contrast ball', yes, String(S.highContrast))}
        ${this.optRow('s.reducedMotion', '🌀 Reduced motion (no shake, fewer flashes)', yes, String(S.reducedMotion))}
        ${this.optRow('s.textSize', '🔠 Text size', [1, 1.15, 1.3].map((x) => ({ id: String(x), label: x === 1 ? 'Normal' : x < 1.2 ? 'Large' : 'Extra large' })), String(S.textSize))}
      </div>
      <div class="row-btns"><button class="f btn pads">🎮 Test controllers</button><button class="f btn back">◀ Back</button></div>`, 'optionsscr', back);
    this.wireOpts();
    this.root.querySelector('.pads').addEventListener('click', () => this.controllers(() => this.options(back)));
    this.refresh = () => { const f = this.focus; this.options(back); this.setFocus(f, false); };
    this.root.querySelector('.back').addEventListener('click', back);
  }

  // Live readout of what the browser sees from each controller.
  controllers(back) {
    this.screen = 'controllers';
    this.mount(`
      <h1>🎮 Controller test</h1>
      <p class="tagline">Press any button on your controller. Hold Ⓑ to go back.</p>
      <pre class="padinfo"></pre>
      <button class="f btn back">◀ Back</button>`, 'padscr', back);
    this.root.querySelector('.back').addEventListener('click', back);
    const out = this.root.querySelector('.padinfo');
    let held = 0;
    this.handler = (dt) => {
      const pads = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean);
      out.textContent = pads.length ? pads.map((g) => {
        const s = this.app.input.dev('pad' + g.index);
        const pressed = g.buttons.map((b, i) => (b.pressed ? i : null)).filter((i) => i !== null);
        const game = [s.a && 'Hit', s.b && 'Slice', s.lob && 'Lob', s.start && 'Pause'].filter(Boolean);
        return `Gamepad ${g.index + 1}: ${g.id}\nLayout: ${g.mapping || 'raw'}\nButtons down: ${pressed.join(', ') || '-'}\nAxes: ${g.axes.map((v) => v.toFixed(1)).join(' ')}\nGame sees: move ${s.x.toFixed(1)}, ${s.y.toFixed(1)}  ${game.join(' ')}`;
      }).join('\n\n') : 'No controller seen yet.\n\n1. Click once on this page.\n2. Press a button on the controller.\n3. Still nothing? Open the game in Chrome.';
      held = pads.some((g) => this.app.input.dev('pad' + g.index).bMenu) ? held + dt : 0;
      const m = this.app.input.menu();
      if (held > 0.8 || this.app.input.escP) back();
      else if (this.app.input.enterP && m.ok) back();
    };
  }

  howto(back) {
    this.screen = 'howto';
    this.mount(`
      <h1>🎮 How to Play</h1>
      <div class="howto">
        <div class="hcard"><h2>Move</h2><p><kbd>W A S D</kbd> · <kbd>← ↑ → ↓</kbd> · left stick</p><p>Your Helper Level can run for you. 🌱 Sprout does almost everything!</p></div>
        <div class="hcard"><h2>Hit</h2><p><kbd>F</kbd> · <kbd>K</kbd> · Ⓐ = <b>Topspin</b> (fast, dips in)</p><p><kbd>G</kbd> · <kbd>L</kbd> · Ⓧ/Ⓑ = <b>Slice</b> (low and floaty)</p><p><kbd>R</kbd> · <kbd>O</kbd> · Ⓨ = <b>Lob</b> (high over the net player)</p><p>Hold <b>back</b> + Slice = <b>Drop shot</b></p></div>
        <div class="hcard"><h2>Timing & power</h2><p>Press <b>early</b> to get ready. <b>Hold</b> to charge a power shot (you move slower while charging).</p><p>Stand to the side of the ball for a ✨ <b>Sweet spot</b>.</p></div>
        <div class="hcard"><h2>Aim</h2><p>Hold a direction as you hit: left/right to place it, up for deep, down for short.</p></div>
        <div class="hcard"><h2>Serve</h2><p>Press Hit to toss, press again as the ball reaches the top. Left/right while tossing aims wide or down the middle.</p></div>
        <div class="hcard"><h2>Power-ups 🎁</h2><p>Hit the floating gift boxes: Giant Racket, Fireball, Bubble Ball, Banana Bounce, Freeze, Twin Ball and Magnet!</p></div>
      </div>
      <button class="f btn back">◀ Back</button>`, 'howtoscr', back);
    this.root.querySelector('.back').addEventListener('click', back);
  }
}
