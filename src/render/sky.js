// Sky dome, sun/moon lighting, fog, environment reflections and drifting clouds.
import * as THREE from 'three';
import { U } from '../util/geo.js';

export const TIMES = {
  dawn:   { top: '#5a7bd0', hor: '#ffb49a', bot: '#f6c9b5', elev: 9,  az: 110, sun: '#ffb27f', sunI: 2.0, hemiS: '#b7b4e6', hemiG: '#6d5e58', hemiI: 0.85, stars: 0.05, exp: 1.0, label: 'Dawn' },
  noon:   { top: '#2b78de', hor: '#b8e0ff', bot: '#e0f1ff', elev: 58, az: 35,  sun: '#fff3df', sunI: 2.7, hemiS: '#cfe6ff', hemiG: '#7d8a5e', hemiI: 1.0,  stars: 0,    exp: 1.0, label: 'Sunny Noon' },
  golden: { top: '#3f7fd8', hor: '#ffcf8c', bot: '#ffe1b0', elev: 25, az: -60, sun: '#ffc777', sunI: 3.0, hemiS: '#c3d4f8', hemiG: '#8a7250', hemiI: 1.15,  stars: 0,    exp: 1.05, label: 'Golden Hour' },
  dusk:   { top: '#283070', hor: '#f08a66', bot: '#c8708a', elev: 4,  az: -75, sun: '#ff9466', sunI: 1.4, hemiS: '#8a86c8', hemiG: '#3e3048', hemiI: 0.75, stars: 0.35, exp: 1.0, label: 'Dusk', night: 0.75 },
  night:  { top: '#040a24', hor: '#1d2c5c', bot: '#121a38', elev: 40, az: 150, sun: '#9fb6ff', sunI: 0.5, hemiS: '#38487e', hemiG: '#1a1a2a', hemiI: 0.6,  stars: 1,    exp: 1.0, label: 'Night Lights', night: 1 },
  sunlit: { top: '#00010a', hor: '#05060f', bot: '#05060c', elev: 45, az: 40, sun: '#ffffff', sunI: 3.4, hemiS: '#6a7090', hemiG: '#3a3a44', hemiI: 0.6, stars: 1, exp: 1.0, label: 'Sunlit Moon' },
  space:  { top: '#00010a', hor: '#070a1c', bot: '#05060c', elev: 38, az: 40,  sun: '#ffffff', sunI: 3.0, hemiS: '#5a6488', hemiG: '#2a2a33', hemiI: 0.55, stars: 1,    exp: 1.0, label: 'Moonlit Space', night: 0.85 },
};
const KEYS = ['top', 'hor', 'bot', 'sun', 'hemiS', 'hemiG'];

const skyVert = `
varying vec3 vDir;
void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`;
const skyFrag = `
uniform vec3 uTop, uHor, uBot, uSunDir, uSunCol; uniform float uStars, uTime, uSunSize, uOver;
uniform float uCover, uCandy, uNightK; uniform vec2 uWind;
varying vec3 vDir;
float hash(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float cfbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = mat2(1.6,1.2,-1.2,1.6) * p; a *= 0.53; } return s * 1.03; }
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
  // Billowy cumulus, lit from the sun's side.
  if (uCover > 0.0 && h > 0.0) {
    vec2 uv = d.xz / (h + 0.22) * 1.25 + uTime * (0.004 + uWind * 0.006);
    float billow = cfbm(uv * 2.6 + 7.3) * 0.22;
    float n = cfbm(uv) + billow - 0.11;
    float thresh = mix(0.74, 0.38, clamp(uCover + uOver * 0.5, 0.0, 1.0));
    float a = smoothstep(thresh, thresh + 0.09, n);
    float n2 = cfbm(uv + normalize(uSunDir.xz + 1e-4) * 0.16) + billow - 0.11;
    float lit = clamp(0.62 + (n - n2) * 3.2, 0.0, 1.0);
    vec3 shade = mix(uHor, uTop, 0.35) * 0.95 + 0.05;
    vec3 bright = mix(vec3(1.05), uSunCol * 1.15, 0.35) * mix(1.0, 0.28, uNightK);
    if (uCandy > 0.0) {
      vec3 tint = 0.5 + 0.5 * cos(6.2831 * (vn(uv * 0.7) * 1.4 + vec3(0.0, 0.33, 0.62)));
      bright = mix(bright, mix(vec3(1.0), tint, 0.45), uCandy);
    }
    vec3 cc = mix(shade, bright, lit) + uSunCol * pow(sd, 12.0) * 0.45 * (1.0 - a * 0.6);
    cc = mix(cc, vec3(0.62, 0.66, 0.72), uOver * 0.6);
    col = mix(col, cc, a * smoothstep(0.015, 0.16, h) * 0.96);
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
      uCover: { value: 0.45 }, uCandy: { value: 0 }, uNightK: { value: 0 }, uWind: U.wind,
    };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false,
    }));
    this.dome.renderOrder = 1000; this.dome.frustumCulled = false; // last, so only visible sky pixels are shaded
    scene.add(this.dome);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.hemi);
    this.sunLight = new THREE.DirectionalLight(0xffffff, 2);
    this.sunLight.castShadow = true;
    const sc = this.sunLight.shadow.camera;
    sc.left = -46; sc.right = 46; sc.top = 46; sc.bottom = -46; sc.near = 1; sc.far = 220;
    this.sunLight.shadow.mapSize.set(3072, 3072);
    this.sunLight.shadow.bias = -0.0004; this.sunLight.shadow.normalBias = 0.03;
    this.sunLight.shadow.radius = 3;
    scene.add(this.sunLight); scene.add(this.sunLight.target);
    scene.fog = new THREE.Fog(0xffffff, 48, 520);

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envDome = new THREE.Mesh(this.dome.geometry, this.dome.material);
    this.envScene.add(this.envDome);
    this.envRT = null;

    this.state = {}; this.from = null; this.to = null; this.blendT = 1;
    this.overcast = 0; this.night = 0; this.cycle = false; this.cycleT = 0;
    this.envTimer = 0;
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
    this.scene.fog.color.copy(u.uHor.value).lerp(u.uTop.value, 0.22);
    u.uNightK.value = s.night || 0;
    U.rim.value.copy(s.hemiS).multiplyScalar(0.45).add(new THREE.Color().copy(s.sun).multiplyScalar(0.12 * s.sunI));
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

  // Clouds are drawn by the sky shader. style: 'fluffy' | 'candy' | 'none' | 'wisp'
  buildClouds(style = 'fluffy') {
    this.uniforms.uCover.value = style === 'none' ? 0 : style === 'wisp' ? 0.28 : style === 'candy' ? 0.5 : 0.42;
    this.uniforms.uCandy.value = style === 'candy' ? 1 : 0;
    this.refreshEnv();
  }

  update(dt, cameraPos) {
    if (this.to) {
      this.blendT = Math.min(1, this.blendT + dt / 3);
      this.blend(this.from, this.to, this.blendT);
      if (this.blendT >= 1) { this.to = null; this.refreshEnv(); }
      this.envTimer += dt; if (this.envTimer > 1.2) { this.envTimer = 0; this.refreshEnv(); }
    }
    if (this.cycle) {
      const order = ['dawn', 'noon', 'golden', 'dusk', 'night'];
      this.cycleT += dt / 75; // 75 s per phase
      const i = Math.floor(this.cycleT) % order.length, f = this.cycleT % 1;
      const a = TIMES[order[i]], b = TIMES[order[(i + 1) % order.length]];
      const ease = f < 0.7 ? 0 : (f - 0.7) / 0.3;
      this.blend(a, b, ease * ease * (3 - 2 * ease));
      this.current = ease > 0.5 ? order[(i + 1) % order.length] : order[i];
      this.envTimer += dt; if (ease > 0 && this.envTimer > 4) { this.envTimer = 0; this.refreshEnv(); }
    }
    if (cameraPos) this.dome.position.copy(cameraPos);
  }
}
