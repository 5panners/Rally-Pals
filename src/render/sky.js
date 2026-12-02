// Sky dome, sun/moon lighting, fog, environment reflections and drifting clouds.
import * as THREE from 'three';
import { blob, prep, Batch, U } from '../util/geo.js';
import { rng } from '../util/noise.js';

export const TIMES = {
  dawn:   { top: '#5a7bd0', hor: '#ffb49a', bot: '#f6c9b5', elev: 9,  az: 110, sun: '#ffb27f', sunI: 2.0, hemiS: '#b7b4e6', hemiG: '#6d5e58', hemiI: 0.85, stars: 0.05, exp: 1.0, label: 'Dawn' },
  noon:   { top: '#2b78de', hor: '#b8e0ff', bot: '#e0f1ff', elev: 58, az: 35,  sun: '#fff3df', sunI: 2.7, hemiS: '#cfe6ff', hemiG: '#7d8a5e', hemiI: 1.0,  stars: 0,    exp: 1.0, label: 'Sunny Noon' },
  golden: { top: '#4a7fd0', hor: '#ffcd85', bot: '#ffe1b0', elev: 15, az: -60, sun: '#ffc777', sunI: 2.6, hemiS: '#c3d0f0', hemiG: '#7f6646', hemiI: 0.9,  stars: 0,    exp: 1.05, label: 'Golden Hour' },
  dusk:   { top: '#283070', hor: '#f08a66', bot: '#c8708a', elev: 4,  az: -75, sun: '#ff9466', sunI: 1.4, hemiS: '#8a86c8', hemiG: '#3e3048', hemiI: 0.75, stars: 0.35, exp: 1.1, label: 'Dusk', night: 0.75 },
  night:  { top: '#040a24', hor: '#1d2c5c', bot: '#121a38', elev: 40, az: 150, sun: '#9fb6ff', sunI: 0.5, hemiS: '#38487e', hemiG: '#1a1a2a', hemiI: 0.6,  stars: 1,    exp: 1.15, label: 'Night Lights', night: 1 },
  sunlit: { top: '#00010a', hor: '#05060f', bot: '#05060c', elev: 45, az: 40, sun: '#ffffff', sunI: 3.4, hemiS: '#6a7090', hemiG: '#3a3a44', hemiI: 0.6, stars: 1, exp: 1.0, label: 'Sunlit Moon' },
  space:  { top: '#00010a', hor: '#070a1c', bot: '#05060c', elev: 38, az: 40,  sun: '#ffffff', sunI: 3.0, hemiS: '#5a6488', hemiG: '#2a2a33', hemiI: 0.55, stars: 1,    exp: 1.0, label: 'Moonlit Space', night: 0.85 },
};
const KEYS = ['top', 'hor', 'bot', 'sun', 'hemiS', 'hemiG'];

const skyVert = `
varying vec3 vDir;
void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`;
const skyFrag = `
uniform vec3 uTop, uHor, uBot, uSunDir, uSunCol; uniform float uStars, uTime, uSunSize, uOver;
varying vec3 vDir;
float hash(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = h > 0.0 ? mix(uHor, uTop, pow(clamp(h,0.0,1.0), 0.55)) : mix(uHor, uBot, clamp(-h*4.0,0.0,1.0));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunCol * (pow(sd, 8.0) * 0.35 + pow(sd, 64.0) * 0.5) * (1.0 - uOver*0.7);
  col += uSunCol * smoothstep(1.0 - uSunSize, 1.0 - uSunSize*0.6, sd) * 2.5 * (1.0 - uOver);
  // Twinkling stars.
  if (uStars > 0.0 && h > 0.0) {
    vec3 c = floor(d * 260.0);
    float s = hash(c);
    if (s > 0.9965) {
      vec3 f = fract(d*260.0) - 0.5;
      float tw = 0.6 + 0.4*sin(uTime*2.0 + s*90.0);
      col += vec3(1.0, 0.95, 0.85) * smoothstep(0.35, 0.0, length(f)) * tw * uStars * smoothstep(0.0, 0.25, h) * (1.0-uOver);
    }
  }
  col = mix(col, vec3(dot(col, vec3(0.3,0.5,0.2))) * 0.95 + 0.04, uOver*0.55);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export class Sky {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer;
    this.uniforms = {
      uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uBot: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
      uStars: { value: 0 }, uTime: U.time, uSunSize: { value: 0.0009 }, uOver: { value: 0 },
    };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false,
    }));
    this.dome.renderOrder = -10; this.dome.frustumCulled = false;
    scene.add(this.dome);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.hemi);
    this.sunLight = new THREE.DirectionalLight(0xffffff, 2);
    this.sunLight.castShadow = true;
    const sc = this.sunLight.shadow.camera;
    sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 260;
    this.sunLight.shadow.mapSize.set(4096, 4096);
    this.sunLight.shadow.bias = -0.0004; this.sunLight.shadow.normalBias = 0.03;
    this.sunLight.shadow.radius = 3;
    scene.add(this.sunLight); scene.add(this.sunLight.target);
    scene.fog = new THREE.Fog(0xffffff, 90, 600);

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envDome = new THREE.Mesh(this.dome.geometry, this.dome.material);
    this.envScene.add(this.envDome);
    this.envRT = null;

    this.state = {}; this.from = null; this.to = null; this.blendT = 1;
    this.overcast = 0; this.night = 0; this.cycle = false; this.cycleT = 0;
    this.envTimer = 0; this.clouds = null;
    this.apply(TIMES.noon); this.current = 'noon';
  }

  set(name, { instant = true } = {}) {
    this.current = name;
    const p = TIMES[name];
    if (instant) { this.apply(p); this.refreshEnv(); }
    else { this.from = { ...this.state }; this.to = p; this.blendT = 0; }
  }

  setCycle(on, start = 'dawn') { this.cycle = on; this.cycleT = 0; if (on) this.set(start); }

  apply(p) {
    const s = this.state;
    for (const k of KEYS) s[k] = new THREE.Color(p[k]);
    for (const k of ['elev', 'az', 'sunI', 'hemiI', 'stars', 'exp']) s[k] = p[k];
    s.night = p.night || 0;
    this.commit();
  }

  blend(a, b, t) {
    const s = this.state;
    for (const k of KEYS) s[k] = new THREE.Color(a[k]).lerp(new THREE.Color(b[k]), t);
    for (const k of ['elev', 'az', 'sunI', 'hemiI', 'stars', 'exp']) s[k] = a[k] + (b[k] - a[k]) * t;
    s.night = (a.night || 0) + ((b.night || 0) - (a.night || 0)) * t;
    this.commit();
  }

  commit() {
    const s = this.state, u = this.uniforms, o = this.overcast;
    const grey = new THREE.Color(0.62, 0.66, 0.72);
    u.uTop.value.copy(s.top).lerp(grey, o * 0.6);
    u.uHor.value.copy(s.hor).lerp(grey, o * 0.5);
    u.uBot.value.copy(s.bot).lerp(grey, o * 0.5);
    const el = THREE.MathUtils.degToRad(s.elev), az = THREE.MathUtils.degToRad(s.az);
    const dir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
    u.uSunDir.value.copy(dir);
    u.uSunCol.value.copy(s.sun);
    u.uStars.value = s.stars;
    u.uOver.value = o;
    u.uSunSize.value = s.night ? 0.0016 : 0.0009;
    this.sunLight.color.copy(s.sun);
    this.sunLight.intensity = s.sunI * (1 - o * 0.65);
    this.sunLight.position.copy(dir).multiplyScalar(80);
    this.sunLight.target.position.set(0, 0, 0);
    this.hemi.color.copy(s.hemiS).lerp(grey, o * 0.4);
    this.hemi.groundColor.copy(s.hemiG);
    this.hemi.intensity = s.hemiI * (1 + o * 0.25);
    this.scene.fog.color.copy(u.uHor.value);
    this.renderer.toneMappingExposure = s.exp;
    this.night = s.night;
    this.sunDir = dir;
  }

  setOvercast(v) { this.overcast = v; this.commit(); }

  refreshEnv() {
    if (this.envRT) this.envRT.dispose();
    this.envRT = this.pmrem.fromScene(this.envScene, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.55;
  }

  // Puffy clouds built from merged noisy blobs. style: 'fluffy' | 'candy' | 'none' | 'wisp'
  buildClouds(style = 'fluffy', seed = 5) {
    if (this.clouds) { this.scene.remove(this.clouds); this.clouds.traverse((o) => o.geometry && o.geometry.dispose()); this.clouds = null; }
    if (style === 'none') return;
    const r = rng(seed);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.18, fog: true });
    const group = new THREE.Group();
    const tints = style === 'candy' ? ['#ffd1ea', '#d8ccff', '#c9f1ff', '#fff0c9'] : ['#ffffff'];
    const count = style === 'wisp' ? 10 : 16;
    for (let i = 0; i < count; i++) {
      const b = new Batch({ m: mat }, { shadow: false });
      const tint = new THREE.Color(r.pick(tints));
      const puffs = style === 'wisp' ? 4 : r.int(5, 9);
      const len = r.range(14, 30);
      for (let k = 0; k < puffs; k++) {
        const t = k / (puffs - 1) - 0.5;
        const rad = (1 - Math.abs(t) * 1.1) * r.range(5, 8) + 2;
        const g = blob(rad, 2, 0.22, 1.2, r() * 50, [1, style === 'wisp' ? 0.35 : 0.75, 0.9]);
        const shadeC = tint.clone();
        b.add('m', g, (p) => {
          const k2 = THREE.MathUtils.clamp((p.y + rad * 0.2) / (rad * 0.9), 0, 1);
          return shadeC.clone().multiplyScalar(0.78 + k2 * 0.22);
        }, new THREE.Matrix4().makeTranslation(t * len, Math.max(0, (0.5 - Math.abs(t)) * rad * 0.6) + r.range(-1, 1), r.range(-3, 3)));
      }
      const c = b.build('cloud');
      const ang = r() * Math.PI * 2, dist = r.range(180, 420);
      c.position.set(Math.cos(ang) * dist, r.range(70, 140), Math.sin(ang) * dist);
      c.rotation.y = r() * Math.PI;
      c.userData = { ang, dist, speed: r.range(0.004, 0.01) };
      group.add(c);
    }
    this.clouds = group;
    this.scene.add(group);
  }

  update(dt, cameraPos) {
    if (this.to) {
      this.blendT = Math.min(1, this.blendT + dt / 3);
      this.blend(this.from, this.to, this.blendT);
      if (this.blendT >= 1) { this.to = null; this.refreshEnv(); }
      this.envTimer += dt; if (this.envTimer > 0.6) { this.envTimer = 0; this.refreshEnv(); }
    }
    if (this.cycle) {
      const order = ['dawn', 'noon', 'golden', 'dusk', 'night'];
      this.cycleT += dt / 75; // 75 s per phase
      const i = Math.floor(this.cycleT) % order.length, f = this.cycleT % 1;
      const a = TIMES[order[i]], b = TIMES[order[(i + 1) % order.length]];
      const ease = f < 0.7 ? 0 : (f - 0.7) / 0.3;
      this.blend(a, b, ease * ease * (3 - 2 * ease));
      this.current = ease > 0.5 ? order[(i + 1) % order.length] : order[i];
      this.envTimer += dt; if (ease > 0 && this.envTimer > 1.5) { this.envTimer = 0; this.refreshEnv(); }
    }
    if (cameraPos) this.dome.position.copy(cameraPos);
    if (this.clouds) {
      for (const c of this.clouds.children) {
        const d = c.userData; d.ang += d.speed * dt * (1 + U.wind.value.length());
        c.position.x = Math.cos(d.ang) * d.dist; c.position.z = Math.sin(d.ang) * d.dist;
      }
    }
  }
}
