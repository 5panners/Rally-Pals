// In-match HUD: scorebug, per-player badges, banners, tips, serve meter, rally counter and power-up slots.
import { POWERUPS } from '../game/fx.js';
import { PLAYER_COLORS } from '../game/player.js';

const el = (tag, cls, html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; e.innerHTML = html; return e; };

export class HUD {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('hud');
    this.views = [];
    this.tipTimers = [];
  }
  clear() { this.root.innerHTML = ''; this.views = []; this.root.className = ''; }

  matchStart(m) {
    this.clear();
    this.m = m;
    const split = this.app.layout === 'split';
    this.root.className = split ? 'split' : 'single';
    // Score bug.
    this.bug = el('div', 'scorebug');
    this.root.appendChild(this.bug);
    // Per-human panels.
    const humans = m.players.filter((p) => p.human).sort((a, b) => a.slot - b.slot);
    for (const p of humans) {
      const pc = PLAYER_COLORS[p.slot];
      const v = el('div', `view v${p.slot} ${split ? (p.slot === 0 ? 'left' : 'right') : 'full'}`);
      v.innerHTML = `
        <div class="badge" style="--c:${pc.main}">
          <img src="${this.app.portraits[p.spec.id]}" alt="">
          <div><b>${p.spec.name}</b><span class="tagshape ${pc.shape}"></span><small>${p.assist.icon} ${p.assist.label}</small></div>
          <div class="pslot" title="Power-up"></div>
        </div>
        <div class="tip"></div>
        <div class="meter"><div class="fill"></div><div class="sweet"></div></div>
        <div class="sweetpop">Sweet spot!</div>
        <div class="shotpop"></div>`;
      this.root.appendChild(v);
      this.views[p.slot] = v;
    }
    this.rallyEl = el('div', 'rallycount'); this.root.appendChild(this.rallyEl);
    this.bannerEl = el('div', 'banner'); this.root.appendChild(this.bannerEl);
    this.starsEl = el('div', 'familystars', '⭐ <span>0</span>'); this.root.appendChild(this.starsEl);
    this.subtitle = el('div', 'subtitle'); this.root.appendChild(this.subtitle);
    this.score(m);
  }

  score(m) {
    if (!this.bug) return;
    const d = m.scoring.display();
    const sv = m.state === 'serve' || m.state === 'rally' ? m.server.team.idx : -1;
    const rows = m.teams.map((t, i) => {
      const pc = t.players.find((p) => p.human);
      const color = pc ? PLAYER_COLORS[pc.slot].main : PLAYER_COLORS[2].main;
      return `<div class="row"><i style="background:${color}"></i><span class="nm">${t.name}</span>${sv === i ? '<em>🎾</em>' : '<em></em>'}${m.cfg.format !== 'quick' ? `<span class="g">${d.sub[i]}</span>` : ''}<span class="p">${d.line[i]}</span></div>`;
    }).join('');
    this.bug.innerHTML = rows + (m.scoring.tiebreak ? '<div class="tb">Tiebreak</div>' : '');
    this.starsEl.querySelector('span').textContent = m.familyStars;
  }

  rally(n) {
    if (!this.rallyEl) return;
    this.rallyEl.innerHTML = n >= 3 ? `<b>${n}</b><span>rally</span>` : '';
    this.rallyEl.classList.toggle('hot', n >= 10);
    this.rallyEl.classList.remove('bump'); void this.rallyEl.offsetWidth; if (n >= 3) this.rallyEl.classList.add('bump');
  }

  banner(text, { style = 'win', sub = '', team = -1, stars = 0 } = {}) {
    if (!this.bannerEl) return;
    const b = this.bannerEl;
    b.className = `banner show ${style}`;
    b.innerHTML = `<div class="big">${text}</div>${sub ? `<div class="sub">${sub}</div>` : ''}${stars ? `<div class="stars">+${stars} ⭐ Rally Stars</div>` : ''}`;
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => { b.className = 'banner'; }, style === 'title' ? 2500 : style === 'small' ? 1300 : 2200);
    if (sub && style === 'title' && this.app.save.settings.voice) { this.subtitle.textContent = `🎙️ ${sub}`; clearTimeout(this.subT); this.subT = setTimeout(() => (this.subtitle.textContent = ''), 2600); }
    this.m && this.score(this.m);
  }

  tip(slot, html, secs = 3) {
    const v = this.views[slot]; if (!v) return;
    const t = v.querySelector('.tip');
    t.innerHTML = html; t.classList.add('show');
    clearTimeout(this.tipTimers[slot]);
    this.tipTimers[slot] = setTimeout(() => t.classList.remove('show'), secs * 1000);
  }

  serveMeter(slot, q, h = 0) {
    const v = this.views[slot]; if (!v) return;
    const m = v.querySelector('.meter');
    if (q === null) { m.classList.remove('show'); return; }
    m.classList.add('show');
    m.querySelector('.fill').style.height = `${Math.min(100, h * 100)}%`;
    m.classList.toggle('good', q > 0.85);
  }

  sweet(slot) {
    const v = this.views[slot]; if (!v) return;
    const s = v.querySelector('.sweetpop');
    s.classList.remove('show'); void s.offsetWidth; s.classList.add('show');
  }

  // Shows the kind of shot just hit: big on the hitter's own screen, small (with name) on the other view.
  shotType(p, label, type) {
    const icons = { top: '🎾', slice: '🔪', lob: '🌈', drop: '🪶' };
    this.views.forEach((v, slot) => {
      if (!v) return;
      const el = v.querySelector('.shotpop');
      const mine = p.human && p.slot === slot;
      el.className = `shotpop ${mine ? 'mine' : 'theirs'} t-${type}`;
      el.textContent = mine ? `${icons[type] || '🎾'} ${label}` : `${p.spec.name.split(' ')[0]}: ${label}`;
      void el.offsetWidth; el.classList.add('show');
    });
  }

  powerup(slot, type) {
    const v = this.views[slot]; if (!v) return;
    const s = v.querySelector('.pslot');
    s.innerHTML = type ? `<span title="${POWERUPS[type].label}">${POWERUPS[type].icon}</span>` : '';
    s.classList.toggle('on', !!type);
  }

  update() {}
}
