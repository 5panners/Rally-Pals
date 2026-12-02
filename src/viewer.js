// Debug court viewer: index.html?view=meadow&time=noon&weather=clear
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from './render/sky.js';
import { Weather } from './render/weather.js';
import { U } from './util/geo.js';
import { COURTS } from './world/courts/index.js';
import { CHARACTERS, buildCharacter } from './game/characters.js';

export async function startViewer(params) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.getElementById('app').appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 2500);
  cam.position.set(0, 4, 20);
  const ctl = new OrbitControls(cam, renderer.domElement); ctl.target.set(0, 1, -5);
  const sky = new Sky(scene, renderer);
  const weather = new Weather(scene);
  const def = COURTS.find((c) => c.id === params.get('view')) || COURTS[0];
  const t0 = performance.now();
  const court = def.build();
  console.log('court built in', Math.round(performance.now() - t0), 'ms');
  scene.add(court.group);
  sky.set(params.get('time') || def.time);
  sky.buildClouds(def.clouds);
  weather.set(params.get('weather') || 'clear', { sunDir: sky.sunDir });
  const chars = [];
  if (params.get('chars')) {
    CHARACTERS.forEach((spec, i) => { const c = buildCharacter(spec); c.root.position.set(-5 + i * 1.0, 0, 12); scene.add(c.root); chars.push(c); });
    cam.position.set(0, 1.6, 16.5); ctl.target.set(0, 0.8, 12);
    const acts = ['idle', 'ready', 'celebrate', 'swing', 'wave'];
    setInterval(() => chars.forEach((c, i) => c.play(acts[(Math.floor(performance.now() / 2500) + i) % acts.length], i % 2 ? 1 : -1)), 2500);
  }
  document.getElementById('loading').style.display = 'none';
  addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); });
  const clock = new THREE.Clock();
  window.__viewer = { renderer, scene, cam, ctl, sky };
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    U.time.value += dt;
    sky.update(dt, cam.position);
    weather.update(dt, sky);
    court.update(dt, sky.night);
    chars.forEach((c) => c.update(dt, {}));
    ctl.update();
    renderer.render(scene, cam);
  });
}
