// Keyboard halves and gamepads as separate "devices" that players join with.
const KB = {
  kb1: { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], a: ['KeyF', 'Space'], b: ['KeyG'], lob: ['KeyR'], start: ['Escape'], label: 'Keyboard (WASD + F/G/R)' },
  kb2: { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], a: ['KeyK', 'Enter'], b: ['KeyL'], lob: ['KeyO'], start: ['KeyP'], label: 'Keyboard (Arrows + K/L/O)' },
};
const DEAD = 0.28;

export class Input {
  constructor() {
    this.keys = new Set(); this.tapped = new Set(); this.state = {}; this.prev = {};
    this.anyKey = false;
    addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code); this.tapped.add(e.code);
      this.onAny && this.onAny();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('gamepadconnected', (e) => { this.onPad && this.onPad(e.gamepad, true); });
    addEventListener('gamepaddisconnected', (e) => { this.onPad && this.onPad(e.gamepad, false); });
    this.ids = ['kb1', 'kb2', 'pad0', 'pad1', 'pad2', 'pad3'];
  }
  label(id) { return KB[id]?.label || `Gamepad ${Number(id.slice(3)) + 1}`; }
  padsConnected() { return (navigator.getGamepads ? [...navigator.getGamepads()] : []).filter(Boolean).length; }

  update() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const id of this.ids) {
      const p = this.prev[id] = this.state[id] || blank();
      const s = blank();
      if (id.startsWith('kb')) {
        const m = KB[id], k = (a) => a.some((c) => this.keys.has(c) || this.tapped.has(c));
        s.x = (k(m.right) ? 1 : 0) - (k(m.left) ? 1 : 0);
        s.y = (k(m.down) ? 1 : 0) - (k(m.up) ? 1 : 0);
        s.a = k(m.a); s.b = k(m.b); s.lob = k(m.lob); s.start = k(m.start);
        s.back = id === 'kb1' && (this.down('Escape') || this.down('Backspace'));
        s.connected = true;
      } else {
        const gp = pads[Number(id.slice(3))];
        if (gp) {
          s.connected = true;
          let x = gp.axes[0] || 0, y = gp.axes[1] || 0;
          if (Math.hypot(x, y) < DEAD) { x = 0; y = 0; }
          const btn = (i) => gp.buttons[i] && gp.buttons[i].pressed;
          if (btn(14)) x = -1; if (btn(15)) x = 1; if (btn(12)) y = -1; if (btn(13)) y = 1;
          s.x = x; s.y = y;
          s.a = btn(0); s.b = btn(2) || btn(1); s.lob = btn(3) || btn(5); s.start = btn(9); s.back = btn(1) || btn(8);
          s.bMenu = btn(1);
        }
      }
      // Edges.
      s.aP = s.a && !p.a; s.bP = s.b && !p.b; s.lobP = s.lob && !p.lob; s.startP = s.start && !p.start; s.backP = s.back && !p.back;
      const dir = (v) => (v > 0.5 ? 1 : v < -0.5 ? -1 : 0);
      s.dx = dir(s.x); s.dy = dir(s.y);
      s.dxP = s.dx !== 0 && s.dx !== dir(p.x) ? s.dx : 0;
      s.dyP = s.dy !== 0 && s.dy !== dir(p.y) ? s.dy : 0;
      s.anyP = s.aP || s.bP || s.lobP || s.startP;
      this.state[id] = s;
    }
    this.enterP = this.tapped.has('Enter') || (this.keys.has('Enter') && !this._enterPrev);
    this.escP = this.tapped.has('Escape') || (this.keys.has('Escape') && !this._escPrev);
    this._enterPrev = this.keys.has('Enter'); this._escPrev = this.keys.has('Escape');
    this.tapped.clear();
  }
  down(code) { return this.keys.has(code) || this.tapped.has(code); }
  dev(id) { return this.state[id] || blank(); }
  // Menu navigation merged across devices.
  menu() {
    const out = { dx: 0, dy: 0, ok: false, back: false, by: null };
    for (const id of this.ids) {
      const s = this.dev(id);
      if (s.dxP) out.dx = s.dxP; if (s.dyP) out.dy = s.dyP;
      if (s.aP || (id === 'kb1' && this.enterP)) { out.ok = true; out.by = id; }
      if (s.backP || (id.startsWith('pad') && s.bMenu && !this.prev[id]?.bMenu)) out.back = true;
      if (s.startP && id.startsWith('pad') && !out.by) { out.ok = true; out.by = id; }
    }
    return out;
  }
}
function blank() { return { x: 0, y: 0, a: false, b: false, lob: false, start: false, back: false, connected: false }; }
