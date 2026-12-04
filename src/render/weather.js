// Weather: rain with splashes, snow, cherry-blossom petals, candy sprinkles, shooting stars, wind and rainbows.
import * as THREE from 'three';
import { U } from '../util/geo.js';
import { rng } from '../util/noise.js';

export const WEATHERS = {
  clear:     { label: 'Clear Skies',   icon: '☀️', wind: 0.25 },
  breezy:    { label: 'Breezy',        icon: '🍃', wind: 1.6 },
  rain:      { label: 'Spring Showers',icon: '🌦️', wind: 0.6 },
  snow:      { label: 'Snowfall',      icon: '❄️', wind: 0.45 },
  petals:    { label: 'Blossom Breeze',icon: '🌸', wind: 0.9 },
  sprinkles: { label: 'Sprinkle Shower',icon: '🍬', wind: 0.4 },
  meteors:   { label: 'Shooting Stars',icon: '🌠', wind: 0 },
};

const BOX = new THREE.Vector3(70, 34, 70);

function seeds(n, verts = 1, seed = 1) {
  const r = rng(seed);
  const a = new Float32Array(n * verts * 4);
  for (let i = 0; i < n; i++) {
    const s = [r(), r(), r(), r()];
    for (let v = 0; v < verts; v++) a.set(s, (i * verts + v) * 4);
  }
  return a;
}

const commonVert = `
uniform float uTime, uSpeed, uSway, uSize, uIntensity; uniform vec3 uBox; uniform vec2 uWind;
attribute vec4 aSeed;
varying float vAlpha; varying float vRot; varying vec4 vSeed;
vec3 dropPos(float tOff){
  float t = uTime + tOff;
  float fall = aSeed.y * uBox.y - t * uSpeed * (0.8 + aSeed.w * 0.4);
  float y = mod(fall, uBox.y);
  float drift = (uBox.y - y);
  vec3 p = vec3(aSeed.x * uBox.x - uBox.x*0.5, y, aSeed.z * uBox.z - uBox.z*0.5);
  p.x += uWind.x * drift * 0.35 + sin(t * 1.3 + aSeed.w * 30.0) * uSway;
  p.z += uWind.y * drift * 0.35 + cos(t * 1.1 + aSeed.x * 30.0) * uSway;
  p.x = mod(p.x + uBox.x*0.5, uBox.x) - uBox.x*0.5;
  p.z = mod(p.z + uBox.z*0.5, uBox.z) - uBox.z*0.5;
  return p;
}`;

function pointsMat(frag, extra = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.time, uWind: U.wind, uBox: { value: BOX }, uSpeed: { value: 1 }, uSway: { value: 0.5 },
      uSize: { value: 1 }, uIntensity: { value: 1 }, uColor: { value: new THREE.Color(1, 1, 1) }, ...extra,
    },
    vertexShader: commonVert + `
      void main(){
        vec3 p = dropPos(0.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = min(uSize * (220.0 / -mv.z) * (0.6 + aSeed.w*0.8), 14.0 * uSize);
        vAlpha = step(aSeed.x * 0.999, uIntensity) * smoothstep(0.0, 2.0, p.y) * smoothstep(90.0, 20.0, -mv.z);
        vRot = uTime * (aSeed.w - 0.5) * 6.0 + aSeed.z * 6.28;
        vSeed = aSeed;
      }`,
    fragmentShader: frag,
    transparent: true, depthWrite: false,
  });
}

export class Weather {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group(); scene.add(this.group);
    this.type = 'clear'; this.intensity = 0; this.target = 0; this.wet = 0;
    this.effects = true; this.windTarget = new THREE.Vector2(0.2, 0.05);
    this.showerT = 0; this.rainbowA = 0;
    this.build();
  }

  build() {
    // Rain streaks.
    const nR = 4000;
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nR * 2 * 3), 3));
    rg.setAttribute('aSeed', new THREE.BufferAttribute(seeds(nR, 2, 11), 4));
    const ends = new Float32Array(nR * 2); for (let i = 0; i < nR; i++) ends[i * 2 + 1] = 1;
    rg.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
    this.rainMat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.time, uWind: U.wind, uBox: { value: BOX }, uSpeed: { value: 18 }, uSway: { value: 0 }, uSize: { value: 1 }, uIntensity: { value: 0 } },
      vertexShader: commonVert + `
        attribute float aEnd;
        void main(){
          vec3 p = dropPos(0.0);
          vec3 dir = normalize(vec3(uWind.x*0.35, -1.0, uWind.y*0.35));
          p -= dir * aEnd * 0.55;
          vec4 mv = modelViewMatrix * vec4(p,1.0);
          gl_Position = projectionMatrix * mv;
          vAlpha = step(aSeed.x*0.999, uIntensity) * (1.0 - aEnd*0.8) * smoothstep(80.0, 10.0, -mv.z);
        }`,
      fragmentShader: `varying float vAlpha; void main(){ gl_FragColor = vec4(0.78,0.86,1.0, vAlpha*0.42); }`,
      transparent: true, depthWrite: false,
    });
    this.rain = new THREE.LineSegments(rg, this.rainMat);
    this.rain.frustumCulled = false;

    // Splash rings on the ground.
    const nS = 700;
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nS * 3), 3));
    sg.setAttribute('aSeed', new THREE.BufferAttribute(seeds(nS, 1, 12), 4));
    this.splashMat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.time, uIntensity: { value: 0 } },
      vertexShader: `uniform float uTime, uIntensity; attribute vec4 aSeed; varying float vPh; varying float vA;
        void main(){
          float t = uTime * (1.3 + aSeed.w) + aSeed.y * 10.0;
          float cyc = floor(t); vPh = fract(t);
          vec3 p = vec3(fract(aSeed.x + cyc*0.618)*40.0-20.0, 0.03, fract(aSeed.z + cyc*0.414)*50.0-25.0);
          vec4 mv = modelViewMatrix * vec4(p,1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = (40.0 / -mv.z) * 30.0 * (0.4 + vPh);
          vA = step(aSeed.x, uIntensity) * (1.0 - vPh);
        }`,
      fragmentShader: `varying float vPh; varying float vA;
        void main(){ vec2 c = gl_PointCoord - 0.5; c.y *= 2.2; float d = length(c);
          float ring = smoothstep(0.08, 0.0, abs(d - 0.18 - vPh*0.25));
          if (ring < 0.01) discard; gl_FragColor = vec4(0.85,0.92,1.0, ring*vA*0.5); }`,
      transparent: true, depthWrite: false,
    });
    this.splash = new THREE.Points(sg, this.splashMat); this.splash.frustumCulled = false;

    // Snow / petals / sprinkles share a points setup with different fragment shapes.
    const mk = (n, seed) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      g.setAttribute('aSeed', new THREE.BufferAttribute(seeds(n, 1, seed), 4));
      return g;
    };
    this.snowMat = pointsMat(`varying float vAlpha; void main(){ float d = length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor = vec4(1.0,1.0,1.0, vAlpha * smoothstep(0.5,0.15,d) * 0.95); }`);
    this.snowMat.uniforms.uSpeed.value = 1.3; this.snowMat.uniforms.uSway.value = 0.8; this.snowMat.uniforms.uSize.value = 1.1;
    this.snow = new THREE.Points(mk(5000, 13), this.snowMat); this.snow.frustumCulled = false;

    this.petalMat = pointsMat(`varying float vAlpha; varying float vRot; varying vec4 vSeed;
      void main(){ vec2 c = gl_PointCoord-0.5; float s=sin(vRot), co=cos(vRot); c = mat2(co,-s,s,co)*c; c.x *= 1.9;
        float d = length(c) ; if(d>0.42) discard;
        vec3 col = mix(vec3(1.0,0.72,0.84), vec3(1.0,0.9,0.95), vSeed.y);
        gl_FragColor = vec4(col*(0.9+0.2*c.y), vAlpha*0.95); }`);
    this.petalMat.uniforms.uSpeed.value = 0.9; this.petalMat.uniforms.uSway.value = 1.6; this.petalMat.uniforms.uSize.value = 1.6;
    this.petals = new THREE.Points(mk(1400, 14), this.petalMat); this.petals.frustumCulled = false;

    this.sprinkleMat = pointsMat(`varying float vAlpha; varying float vRot; varying vec4 vSeed;
      void main(){ vec2 c = gl_PointCoord-0.5; float s=sin(vRot), co=cos(vRot); c = mat2(co,-s,s,co)*c;
        vec2 q = abs(c) - vec2(0.3, 0.07); float d = length(max(q,0.0)) - 0.06; if(d>0.0) discard;
        float k = floor(vSeed.y*6.0);
        vec3 col = k<1.0?vec3(1.0,0.35,0.55):k<2.0?vec3(0.4,0.8,1.0):k<3.0?vec3(1.0,0.9,0.3):k<4.0?vec3(0.55,0.95,0.5):k<5.0?vec3(0.8,0.55,1.0):vec3(1.0,1.0,1.0);
        gl_FragColor = vec4(col, vAlpha); }`);
    this.sprinkleMat.uniforms.uSpeed.value = 2.2; this.sprinkleMat.uniforms.uSway.value = 0.4; this.sprinkleMat.uniforms.uSize.value = 1.2;
    this.sprinkles = new THREE.Points(mk(1800, 15), this.sprinkleMat); this.sprinkles.frustumCulled = false;

    // Rainbow arc.
    const rb = new THREE.RingGeometry(240, 290, 96, 1, 0, Math.PI);
    this.rainbowMat = new THREE.ShaderMaterial({
      uniforms: { uA: { value: 0 } },
      vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uA; varying vec2 vP;
        vec3 hsv(float h){ return clamp(abs(mod(h*6.0+vec3(0,4,2),6.0)-3.0)-1.0,0.0,1.0); }
        void main(){ float r = (length(vP)-240.0)/50.0; float edge = smoothstep(0.0,0.12,r)*smoothstep(1.0,0.88,r);
          gl_FragColor = vec4(hsv(0.8 - r*0.8), edge*uA*0.5*smoothstep(0.0, 60.0, vP.y)); }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    this.rainbow = new THREE.Mesh(rb, this.rainbowMat);

    // Shooting stars.
    this.meteors = [];
    const mg = new THREE.PlaneGeometry(1, 1); mg.translate(-0.5, 0, 0);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(mg, new THREE.ShaderMaterial({
        uniforms: { uA: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform float uA; varying vec2 vUv; void main(){ float a = pow(vUv.x, 3.0) * smoothstep(0.5,0.0,abs(vUv.y-0.5)); gl_FragColor = vec4(1.0,0.95,0.85, a*uA); }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      }));
      m.visible = false; m.userData = { t: 0, life: 0, wait: 1 + i * 1.7 };
      this.meteors.push(m);
    }
  }

  // Shown objects follow the chosen weather.
  set(type, { effects = true, sunDir = null } = {}) {
    this.type = type; this.effects = effects;
    this.group.clear();
    const w = WEATHERS[type] || WEATHERS.clear;
    const r = rng(Date.now() & 0xffff);
    const ang = r() * Math.PI * 2;
    this.windTarget.set(Math.cos(ang) * w.wind, Math.sin(ang) * w.wind * 0.4);
    U.wind.value.copy(this.windTarget);
    this.intensity = type === 'clear' || type === 'breezy' ? 0 : 1;
    this.showerT = 0; this.rainbowA = 0; this.wet = type === 'rain' ? 0.6 : 0;
    if (type === 'rain') { this.group.add(this.rain, this.splash, this.rainbow); }
    if (type === 'snow') this.group.add(this.snow);
    if (type === 'petals') this.group.add(this.petals);
    if (type === 'sprinkles') this.group.add(this.sprinkles);
    if (type === 'meteors') this.meteors.forEach((m) => this.group.add(m));
    if (sunDir) {
      // Rainbow sits opposite the sun.
      const d = new THREE.Vector3(-sunDir.x, 0, -sunDir.z).normalize();
      this.rainbow.position.copy(d.multiplyScalar(420)).setY(-40);
      this.rainbow.lookAt(0, -40, 0);
    }
  }

  // Ball wind force (m/s^2) when weather effects are on.
  get ballWind() { const v = (this._bw ||= new THREE.Vector2()); return this.effects ? v.copy(U.wind.value).multiplyScalar(0.45) : v.set(0, 0); }
  get skid() { return this.effects ? this.wet : 0; }

  update(dt, sky) {
    const t = U.time.value;
    // Gusts breathe around the target wind.
    const g = 1 + Math.sin(t * 0.37) * 0.25 + Math.sin(t * 1.13) * 0.12;
    U.wind.value.set(this.windTarget.x * g, this.windTarget.y * g);
    let over = 0;
    if (this.type === 'rain') {
      // Passing showers: rain, clear, rainbow, repeat.
      this.showerT = (this.showerT + dt) % 70;
      const s = this.showerT;
      const target = s < 38 ? 1 : 0;
      this.intensity += (target - this.intensity) * Math.min(1, dt * 0.5);
      this.rainbowA += ((s > 42 && s < 66 ? 1 : 0) - this.rainbowA) * Math.min(1, dt * 0.4);
      this.wet += ((this.intensity > 0.3 ? 0.8 : 0.1) - this.wet) * Math.min(1, dt * 0.08);
      over = this.intensity * 0.75;
      this.rainMat.uniforms.uIntensity.value = this.intensity;
      this.splashMat.uniforms.uIntensity.value = this.intensity;
      this.rainbowMat.uniforms.uA.value = this.rainbowA;
    } else if (this.type === 'snow') over = 0.35;
    if (sky && Math.abs(sky.overcast - over) > 0.01) sky.setOvercast(sky.overcast + (over - sky.overcast) * Math.min(1, dt * 2));
    if (this.type === 'meteors') {
      for (const m of this.meteors) {
        const d = m.userData;
        if (!m.visible) {
          d.wait -= dt;
          if (d.wait <= 0) {
            const a = Math.random() * Math.PI * 2;
            m.position.set(Math.cos(a) * 300, 120 + Math.random() * 120, Math.sin(a) * 300);
            m.lookAt(0, m.position.y, 0);
            m.rotateZ(-0.3 - Math.random() * 0.4);
            m.scale.set(40 + Math.random() * 40, 1.2, 1);
            d.t = 0; d.life = 1.1; m.visible = true;
          }
        } else {
          d.t += dt;
          m.translateX(dt * 160);
          m.material.uniforms.uA.value = Math.sin(Math.PI * Math.min(1, d.t / d.life));
          if (d.t > d.life) { m.visible = false; d.wait = 1.5 + Math.random() * 4; }
        }
      }
    }
  }
}
