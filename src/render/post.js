// Post-processing: MSAA HDR render, soft multi-level bloom, filmic grade, sharpen and vignette.
// Works per view, so split screen is just two calls with different viewports.
import * as THREE from 'three';

const vert = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const downFrag = `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThreshold; varying vec2 vUv;
void main(){
  vec2 t = uTexel;
  vec3 c = texture2D(tSrc, vUv).rgb * 0.5;
  c += (texture2D(tSrc, vUv + t*vec2( 1.0, 1.0)).rgb + texture2D(tSrc, vUv + t*vec2(-1.0, 1.0)).rgb
      + texture2D(tSrc, vUv + t*vec2( 1.0,-1.0)).rgb + texture2D(tSrc, vUv + t*vec2(-1.0,-1.0)).rgb) * 0.125;
  if (uThreshold > 0.0) {
    float l = max(c.r, max(c.g, c.b));
    float k = max(0.0, l - uThreshold);
    c *= k / (k + 0.45) ;
    c = min(c, vec3(8.0));
  }
  gl_FragColor = vec4(c, 1.0);
}`;

const upFrag = `
uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
void main(){
  vec2 t = uTexel;
  vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
  c += (texture2D(tSrc, vUv + vec2(t.x, 0.0)).rgb + texture2D(tSrc, vUv - vec2(t.x, 0.0)).rgb
      + texture2D(tSrc, vUv + vec2(0.0, t.y)).rgb + texture2D(tSrc, vUv - vec2(0.0, t.y)).rgb) * 2.0;
  c += texture2D(tSrc, vUv + t).rgb + texture2D(tSrc, vUv - t).rgb
     + texture2D(tSrc, vUv + vec2(t.x, -t.y)).rgb + texture2D(tSrc, vUv + vec2(-t.x, t.y)).rgb;
  gl_FragColor = vec4(c / 16.0, 1.0);
}`;

const compFrag = `
uniform sampler2D tScene, tBloom; uniform vec2 uTexel;
uniform float uExposure, uBloom, uNight, uTime;
varying vec2 vUv;
// Khronos PBR Neutral: keeps toy-bright hues instead of washing them out.
vec3 neutral(vec3 color){
  const float startCompression = 0.8 - 0.04; const float desaturation = 0.15;
  float x = min(color.r, min(color.g, color.b));
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= offset;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < startCompression) return color;
  float d = 1.0 - startCompression;
  float newPeak = 1.0 - d * d / (peak + d - startCompression);
  color *= newPeak / peak;
  float g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
  return mix(color, vec3(newPeak), g);
}
void main(){
  vec3 c = texture2D(tScene, vUv).rgb;
  // Gentle unsharp mask for crisp toy edges.
  vec3 n = (texture2D(tScene, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(tScene, vUv - vec2(uTexel.x, 0.0)).rgb
          + texture2D(tScene, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(tScene, vUv - vec2(0.0, uTexel.y)).rgb) * 0.25;
  c += clamp(c - n, -0.12, 0.12) * 0.35;
  c += texture2D(tBloom, vUv).rgb * uBloom;
  c = neutral(max(c, 0.0) * uExposure);
  // Grade: lift saturation, soft S-curve, cool shadows and warm highlights.
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, 1.12);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.16);
  c += mix(vec3(-0.008, 0.0, 0.022), vec3(0.018, 0.008, -0.012), smoothstep(0.15, 0.85, l)) * (1.0 - uNight * 0.5);
  vec2 q = vUv - 0.5;
  c *= 1.0 - dot(q, q) * 0.28;
  c = clamp(c, 0.0, 1.0);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`;

const LEVELS = 5;

export class Post {
  constructor(renderer) {
    this.renderer = renderer;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    const mat = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, ...extra });
    this.down = mat(downFrag, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0 } });
    this.up = mat(upFrag, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.comp = mat(compFrag, {
      tScene: { value: null }, tBloom: { value: null }, uTexel: { value: new THREE.Vector2() },
      uExposure: { value: 1 }, uBloom: { value: 0.5 }, uNight: { value: 0 }, uTime: { value: 0 },
    });
    this.w = 0; this.h = 0; this.rt = null; this.mips = [];
    // Automatic resolution scaling keeps slower machines smooth.
    this.scale = 1; this.avg = 1 / 60; this.wait = 2;
  }

  // Feed real frame times; steps the 3D resolution between 65% and 100%.
  adapt(dt) {
    this.avg += (Math.min(dt, 0.1) - this.avg) * 0.05;
    this.wait -= dt;
    if (this.wait > 0 || document.hidden) return;
    if (this.avg > 1 / 50 && this.scale > 0.65) { this.scale = Math.max(0.65, this.scale - 0.1); this.wait = 1.5; }
    else if (this.avg < 1 / 58 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.05); this.wait = 4; }
  }

  resize(w, h) {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.dispose();
    const opts = { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false };
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 2 });
    for (let i = 0; i < LEVELS; i++) this.mips.push(new THREE.WebGLRenderTarget(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1)), opts));
  }
  dispose() { this.rt?.dispose(); for (const m of this.mips) m.dispose(); this.mips = []; }

  pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.cam);
  }

  // Render `scene` through `camera` into the screen rectangle (CSS pixels).
  render(scene, camera, x, y, w, h, { night = 0, bloom = 0.32 } = {}) {
    const r = this.renderer, dpr = r.getPixelRatio() * this.scale;
    this.resize(Math.round(w * dpr), Math.round(h * dpr));
    r.setScissorTest(false);
    r.setRenderTarget(this.rt);
    r.render(scene, camera);

    const autoClear = r.autoClear;
    let src = this.rt;
    for (let i = 0; i < LEVELS; i++) {
      this.down.uniforms.tSrc.value = src.texture;
      this.down.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      this.down.uniforms.uThreshold.value = i === 0 ? 1.22 - night * 0.1 : 0;
      this.pass(this.down, this.mips[i]);
      src = this.mips[i];
    }
    r.autoClear = false;
    for (let i = LEVELS - 1; i > 0; i--) {
      this.up.uniforms.tSrc.value = this.mips[i].texture;
      this.up.uniforms.uTexel.value.set(1 / this.mips[i].width, 1 / this.mips[i].height);
      this.pass(this.up, this.mips[i - 1]);
    }
    r.autoClear = autoClear;

    const u = this.comp.uniforms;
    u.tScene.value = this.rt.texture; u.tBloom.value = this.mips[0].texture;
    u.uTexel.value.set(1 / this.rt.width, 1 / this.rt.height);
    u.uExposure.value = r.toneMappingExposure; u.uNight.value = night; u.uBloom.value = bloom + night * 0.06;
    r.setRenderTarget(null);
    r.setViewport(x, y, w, h); r.setScissor(x, y, w, h); r.setScissorTest(true);
    this.quad.material = this.comp;
    r.render(this.scene, this.cam);
    r.setScissorTest(false);
  }
}
