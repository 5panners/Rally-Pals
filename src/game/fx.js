// Visual effects: particle bursts, the ball (with shadow, trail and fire), landing markers and power-up gift boxes.
import * as THREE from 'three';
import { M, prep, RoundedBoxGeometry } from '../util/geo.js';
import { mergeAll, starGeo } from '../world/kit.js';
import { ballTexture, glowSprite, canvas, toTex } from '../util/textures.js';
import { BALL_R } from './ball.js';

const N = 1600;
export class FX {
  constructor(scene) {
    this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 3); this.size = new Float32Array(N); this.alpha = new Float32Array(N);
    this.vel = new Float32Array(N * 3); this.life = new Float32Array(N); this.max = new Float32Array(N); this.grav = new Float32Array(N); this.drag = new Float32Array(N); this.kind = new Uint8Array(N);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    g.setAttribute('kind', new THREE.BufferAttribute(this.kind, 1));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: `attribute float size; attribute float alpha; attribute float kind; varying vec3 vC; varying float vA; varying float vK; varying float vR;
        void main(){ vC = color; vA = alpha; vK = kind; vR = position.x*7.0 + position.z*5.0;
          vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = size * (300.0 / -mv.z); }`,
      fragmentShader: `varying vec3 vC; varying float vA; varying float vK; varying float vR;
        void main(){ vec2 c = gl_PointCoord - 0.5; float a;
          if (vK > 0.5 && vK < 1.5) { float s = sin(vR), co = cos(vR); c = mat2(co,-s,s,co)*c; vec2 q = abs(c) - vec2(0.32,0.16); a = step(max(q.x,q.y), 0.0); }
          else if (vK > 1.5) { float r = length(c); float ang = atan(c.y,c.x); float star = 0.28 + 0.14*cos(ang*5.0); a = smoothstep(star, star-0.08, r); }
          else { a = smoothstep(0.5, 0.1, length(c)); }
          if (a < 0.02) discard; gl_FragColor = vec4(vC, a * vA); }`,
      vertexColors: true, transparent: true, depthWrite: false,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false;
    scene.add(this.points);
    this.next = 0;
    this.initImpacts(scene);
  }

  // Pooled hit flashes (ring + star) and fading bounce marks.
  initImpacts(scene) {
    const tex = (draw) => { const c = canvas(128, 128); draw(c.getContext('2d')); return toTex(c, { wrap: false }); };
    const ringTex = tex((x) => { x.strokeStyle = '#fff'; x.lineWidth = 9; x.shadowColor = '#fff'; x.shadowBlur = 10; x.beginPath(); x.arc(64, 64, 48, 0, Math.PI * 2); x.stroke(); });
    const starTex = tex((x) => {
      x.translate(64, 64); x.fillStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = 14;
      for (let i = 0; i < 4; i++) { x.rotate(Math.PI / 2); x.beginPath(); x.moveTo(0, -60); x.quadraticCurveTo(5, -8, 14, 0); x.lineTo(-14, 0); x.quadraticCurveTo(-5, -8, 0, -60); x.fill(); }
    });
    const markTex = tex((x) => { const g = x.createRadialGradient(64, 64, 8, 64, 64, 60); g.addColorStop(0, 'rgba(255,255,255,0.15)'); g.addColorStop(0.6, 'rgba(255,255,255,0.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
    const sprite = (map) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); s.visible = false; scene.add(s); return { o: s, t: 1, life: 1 }; };
    this.flashes = Array.from({ length: 10 }, () => ({ ring: sprite(ringTex), star: sprite(starTex) }));
    const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
    this.marks = Array.from({ length: 12 }, () => {
      const m = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: markTex, transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -4 }));
      m.visible = false; scene.add(m); return { o: m, t: 9 };
    });
    this.fi = 0; this.mi = 0;
  }

  impact(pos, color = '#ffffff', scale = 1) {
    const f = this.flashes[this.fi++ % this.flashes.length];
    for (const k of ['ring', 'star']) {
      const e = f[k]; e.o.position.copy(pos); e.o.material.color.set(color).multiplyScalar(1.6); e.o.visible = true;
      e.t = 0; e.life = k === 'ring' ? 0.28 : 0.18; e.scale = scale;
      e.o.material.rotation = Math.random() * Math.PI;
    }
  }

  mark(pos, color = '#ffffff', speed = 8) {
    const m = this.marks[this.mi++ % this.marks.length];
    m.t = 0; m.o.visible = true; m.o.position.set(pos.x, 0.012, pos.z);
    m.o.material.color.set(color); m.o.scale.setScalar(0.24 + Math.min(speed, 20) * 0.012);
  }

  updateImpacts(dt) {
    for (const f of this.flashes) {
      for (const k of ['ring', 'star']) {
        const e = f[k]; if (!e.o.visible) continue;
        e.t += dt; const q = e.t / e.life;
        if (q >= 1) { e.o.visible = false; continue; }
        e.o.scale.setScalar(e.scale * (k === 'ring' ? 0.25 + q * 1.3 : 0.9 * (1 - q * 0.6)));
        e.o.material.opacity = (1 - q) * (k === 'ring' ? 0.8 : 1);
      }
    }
    for (const m of this.marks) {
      if (!m.o.visible) continue;
      m.t += dt; if (m.t > 2.2) { m.o.visible = false; continue; }
      m.o.material.opacity = 0.55 * Math.min(1, (2.2 - m.t) / 1.4);
    }
  }
  // kind: 0 soft puff, 1 confetti, 2 star
  burst(p, { count = 20, colors = ['#ffffff'], speed = 3, up = 2, gravity = 6, life = 1, size = 0.25, kind = 0, spread = 1, drag = 1 } = {}) {
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const k = this.next; this.next = (this.next + 1) % N;
      this.pos[k * 3] = p.x; this.pos[k * 3 + 1] = p.y; this.pos[k * 3 + 2] = p.z;
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.6);
      this.vel[k * 3] = Math.cos(a) * s * spread; this.vel[k * 3 + 1] = up * (0.5 + Math.random()); this.vel[k * 3 + 2] = Math.sin(a) * s * spread;
      c.set(colors[i % colors.length]);
      this.col[k * 3] = c.r; this.col[k * 3 + 1] = c.g; this.col[k * 3 + 2] = c.b;
      this.size[k] = size * (0.6 + Math.random() * 0.8); this.life[k] = life * (0.7 + Math.random() * 0.6); this.max[k] = this.life[k];
      this.grav[k] = gravity; this.drag[k] = drag; this.kind[k] = kind; this.alpha[k] = 1;
    }
  }
  update(dt) {
    this.updateImpacts(dt);
    for (let k = 0; k < N; k++) {
      if (this.life[k] <= 0) { if (this.alpha[k] !== 0) { this.alpha[k] = 0; } continue; }
      this.life[k] -= dt;
      const d = Math.max(0, 1 - this.drag[k] * dt);
      this.vel[k * 3] *= d; this.vel[k * 3 + 2] *= d;
      this.vel[k * 3 + 1] -= this.grav[k] * dt;
      if (this.kind[k] === 1) this.vel[k * 3 + 1] = Math.max(this.vel[k * 3 + 1], -1.2);
      this.pos[k * 3] += this.vel[k * 3] * dt; this.pos[k * 3 + 1] += this.vel[k * 3 + 1] * dt; this.pos[k * 3 + 2] += this.vel[k * 3 + 2] * dt;
      if (this.pos[k * 3 + 1] < 0.02) { this.pos[k * 3 + 1] = 0.02; this.vel[k * 3 + 1] *= -0.3; }
      this.alpha[k] = Math.min(1, this.life[k] / this.max[k] * 2.5);
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.alpha.needsUpdate = a.color.needsUpdate = a.size.needsUpdate = a.kind.needsUpdate = true;
  }
}

export class BallView {
  constructor(scene) {
    this.group = new THREE.Group(); scene.add(this.group);
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.75 }));
    this.mesh.castShadow = false;
    this.group.add(this.mesh);
    // Always-visible contact shadow for depth perception.
    const sc = canvas(64, 64), sx = sc.getContext('2d');
    const grd = sx.createRadialGradient(32, 32, 0, 32, 32, 32); grd.addColorStop(0, 'rgba(0,0,0,0.55)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    sx.fillStyle = grd; sx.fillRect(0, 0, 64, 64);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshBasicMaterial({ map: toTex(sc, { wrap: false }), transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2; this.shadow.renderOrder = 2;
    scene.add(this.shadow);
    // Camera-facing ribbon trail.
    this.trailN = 18; this.trail = [];
    const tg = new THREE.BufferGeometry();
    this.tpos = new Float32Array(this.trailN * 6); this.tprev = new Float32Array(this.trailN * 6); this.tcol = new Float32Array(this.trailN * 8);
    const side = new Float32Array(this.trailN * 2), idx = [];
    for (let i = 0; i < this.trailN; i++) { side[i * 2] = 1; side[i * 2 + 1] = -1; if (i < this.trailN - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } }
    tg.setAttribute('position', new THREE.BufferAttribute(this.tpos, 3)); tg.setAttribute('aDir', new THREE.BufferAttribute(this.tprev, 3));
    tg.setAttribute('aSide', new THREE.BufferAttribute(side, 1)); tg.setAttribute('aCol', new THREE.BufferAttribute(this.tcol, 4));
    tg.setIndex(idx);
    this.trailMesh = new THREE.Mesh(tg, new THREE.ShaderMaterial({
      vertexShader: `attribute vec3 aDir; attribute float aSide; attribute vec4 aCol; varying vec4 vC; varying float vS;
        void main(){ vC = aCol; vS = aSide; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec3 d = (modelViewMatrix * vec4(aDir, 0.0)).xyz; vec3 n = normalize(cross(d + vec3(1e-5), mv.xyz));
          mv.xyz += n * aSide * ${(BALL_R * 0.95).toFixed(3)} * aCol.a; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vC; varying float vS; void main(){ float e = 1.0 - vS * vS; gl_FragColor = vec4(vC.rgb * 1.5, vC.a * e * 0.75); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    this.trailMesh.frustumCulled = false;
    scene.add(this.trailMesh);
    this.squash = 0;
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite('rgba(255,150,40,1)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    this.glow.scale.setScalar(0.9); this.group.add(this.glow);
    this.ghost = new THREE.Mesh(this.mesh.geometry, new THREE.MeshBasicMaterial({ color: '#d8f0ff', transparent: true, opacity: 0.45, depthWrite: false }));
    this.ghost.visible = false; scene.add(this.ghost);
    this.fire = false; this.visible = true; this.speedShown = 0;
  }
  set(p, v, dt, highContrast = false) {
    this.group.position.copy(p);
    this.group.visible = this.visible;
    const sp = v.length();
    this.mesh.rotation.x += sp * dt * 3; this.mesh.rotation.z += sp * dt * 1.3;
    this.mesh.material.emissive = this.mesh.material.emissive || new THREE.Color();
    this.mesh.material.emissive.set(highContrast ? '#ff2bd6' : '#000000');
    this.mesh.material.emissiveIntensity = highContrast ? 0.8 : 0;
    this.shadow.position.set(p.x, 0.015, p.z);
    const h = Math.max(0, p.y);
    this.shadow.scale.setScalar(0.8 + h * 0.25);
    this.shadow.material.opacity = this.visible ? Math.max(0.25, 1 - h * 0.12) : 0;
    // Ribbon: newest point first; width and opacity taper away.
    const slot = this.trail.length >= this.trailN ? this.trail.pop() : new THREE.Vector3();
    this.trail.unshift(slot.copy(p));
    const c = (this.tint ||= new THREE.Color()).set(this.fire ? '#ff7a20' : highContrast ? '#ff7be8' : '#fff7a8');
    const show = !this.visible ? 0 : this.fire ? 1 : Math.min(1, Math.max(0, (sp - 5) / 9));
    for (let i = 0; i < this.trailN; i++) {
      const q = this.trail[Math.min(i, this.trail.length - 1)] || p;
      const nx = this.trail[Math.min(i + 1, this.trail.length - 1)] || q;
      const a = (1 - i / (this.trailN - 1)) * show * (this.fire ? 1.8 : 1);
      for (let k = 0; k < 2; k++) {
        const j = i * 2 + k;
        this.tpos.set([q.x, q.y, q.z], j * 3);
        this.tprev.set([q.x - nx.x, q.y - nx.y, q.z - nx.z], j * 3);
        this.tcol.set([c.r, c.g, c.b, a], j * 4);
      }
    }
    const at = this.trailMesh.geometry.attributes; at.position.needsUpdate = at.aDir.needsUpdate = at.aCol.needsUpdate = true;
    // Squash on bounce, springing back.
    this.squash = Math.max(0, this.squash - dt * 7);
    this.mesh.scale.set(1 + this.squash * 0.35, 1 - this.squash * 0.4, 1 + this.squash * 0.35);
    if (this.squash > 0) this.mesh.rotation.set(0, this.mesh.rotation.y, 0);
    this.glow.material.opacity = this.fire ? 0.9 : 0;
  }
  clearTrail() { this.trail.length = 0; }
}

// Ring on the ground where the ball will land, plus a "stand here" spot for assisted players.
export class Markers {
  constructor(scene) {
    const mk = (r0, r1, color) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.renderOrder = 3; scene.add(m); return m;
    };
    this.land = mk(0.22, 0.32, '#ffffff');
    this.landDot = new THREE.Mesh(new THREE.CircleGeometry(0.12, 24), new THREE.MeshBasicMaterial({ color: '#ffe66d', transparent: true, opacity: 0, depthWrite: false }));
    this.landDot.rotation.x = -Math.PI / 2; this.landDot.renderOrder = 3; scene.add(this.landDot);
    this.spots = [mk(0.35, 0.45, '#9fd0ff'), mk(0.35, 0.45, '#ffd09a')];
    this.t = 0;
  }
  update(dt, land, size, spots) {
    this.t += dt;
    const pulse = 1 + Math.sin(this.t * 10) * 0.12;
    if (land && size > 0) {
      this.land.position.set(land.x, 0.02, land.z); this.landDot.position.set(land.x, 0.021, land.z);
      const s = (size > 1 ? 1.6 : 1) * pulse;
      this.land.scale.setScalar(s); this.landDot.scale.setScalar(size > 1 ? 1.4 : 0.9);
      this.land.material.opacity = Math.min(0.9, this.land.material.opacity + dt * 4);
      this.landDot.material.opacity = this.land.material.opacity * 0.7;
    } else { this.land.material.opacity = Math.max(0, this.land.material.opacity - dt * 4); this.landDot.material.opacity = this.land.material.opacity * 0.7; }
    this.spots.forEach((m, i) => {
      const sp = spots[i];
      if (sp) { m.position.set(sp.x, 0.022, sp.z); m.scale.setScalar(pulse); m.material.opacity = Math.min(0.75, m.material.opacity + dt * 3); }
      else m.material.opacity = Math.max(0, m.material.opacity - dt * 3);
    });
  }
}

export const POWERUPS = {
  giant:  { label: 'Giant Racket', icon: '🏸', color: '#7fd36a', desc: 'Bigger reach for 3 shots' },
  fire:   { label: 'Fireball',     icon: '🔥', color: '#ff6b3a', desc: 'Your next shot is a blazing drive' },
  bubble: { label: 'Bubble Ball',  icon: '🫧', color: '#8fe0ff', desc: 'The next ball to you floats slowly' },
  banana: { label: 'Banana Bounce',icon: '🍌', color: '#ffe14d', desc: 'Your next shot zig-zags after bouncing' },
  freeze: { label: 'Freeze',       icon: '❄️', color: '#bfe8ff', desc: 'Opponents slip on ice for 3 seconds' },
  twin:   { label: 'Twin Ball',    icon: '👯', color: '#d2b3ff', desc: 'A decoy ghost ball splits off' },
  magnet: { label: 'Magnet',       icon: '🧲', color: '#ff8ab3', desc: 'The next ball curves into your racket' },
};

export function giftBox(type) {
  const def = POWERUPS[type];
  const parts = [];
  parts.push(prep(new RoundedBoxGeometry(0.62, 0.62, 0.62, 3, 0.08), def.color));
  parts.push(prep(new THREE.BoxGeometry(0.66, 0.66, 0.14), '#ffffff'));
  parts.push(prep(new THREE.BoxGeometry(0.14, 0.66, 0.66), '#ffffff'));
  for (const s of [-1, 1]) parts.push(prep(new THREE.TorusGeometry(0.12, 0.045, 8, 16), '#ffffff', M(s * 0.11, 0.38, 0, 0, 0, s * 0.5, 1, 1, 0.6)));
  parts.push(prep(new THREE.SphereGeometry(0.06, 10, 8), '#ffffff', M(0, 0.36, 0)));
  const m = new THREE.Mesh(mergeAll(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: def.color, emissiveIntensity: 0.25 }));
  const g = new THREE.Group(); g.add(m);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSprite('rgba(255,255,255,1)'), color: def.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.6 }));
  halo.scale.setScalar(1.8); g.add(halo);
  // Question mark star on top for readability.
  const star = new THREE.Mesh(starGeo(0.14, 0.06, 0.04), new THREE.MeshBasicMaterial({ color: '#fff6a0' }));
  star.position.y = 0.62; g.add(star);
  g.userData = { type, star };
  return g;
}
