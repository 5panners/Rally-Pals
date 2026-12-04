// Shared court scaffolding: surface, net, furniture, lights, scoreboards and the two geometry batches.
import * as THREE from 'three';
import { Batch, MATS } from '../../util/geo.js';
import { rng } from '../../util/noise.js';
import { contactShadow, wallShade, courtSurface, net, courtFurniture, perimeterBoards, Floodlights, Scoreboard, C } from '../kit.js';

export function baseCourt(seed, t) {
  const r = rng(seed);
  const mats = MATS();
  mats.win = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ffcf7a', emissiveIntensity: 0, roughness: 0.35 });
  const group = new THREE.Group(); group.name = 'court';
  const near = new Batch(mats, { shadow: true });
  const far = new Batch(mats, { shadow: false });
  const surf = courtSurface({ tex: t.tex, lineColor: t.lines || '#ffffff', roughness: t.rough ?? 0.85, edge: t.edge, apronW: t.apronW, apronL: t.apronL });
  group.add(surf.group);
  group.add(net(t.net || {}));
  courtFurniture(near, t.furniture || {});
  // Ground everything: shade under the net, furniture and around the run-off edges.
  const W = t.apronW || C.APRON_W, L = t.apronL || C.APRON_L;
  const strip = contactShadow(C.POST_X * 2.15, 0.9, 0.35); group.add(strip);
  for (const [x, z, w, l] of [[-(C.POST_X + 1), 0, 1.9, 1.9], [C.POST_X + 1.3, 1.6, 1.4, 2.8], [C.POST_X + 1.3, -1.6, 1.4, 2.8]]) {
    const m = contactShadow(w, l, 0.5); m.position.set(x, 0.009, z); group.add(m);
  }
  for (const [x, z, ry, len] of [[0, -L / 2, 0, W], [0, L / 2, Math.PI, W], [-W / 2, 0, Math.PI / 2, L], [W / 2, 0, -Math.PI / 2, L]]) {
    const m = wallShade(len, 2.4, 0.42); m.position.set(x, 0.006, z); m.rotation.y = ry; group.add(m);
  }
  if (t.boards) perimeterBoards(group, near, t.boards, { frame: t.boardFrame || '#21523b', h: t.boardH || 0.9 });
  const spots = t.floodSpots || [{ x: -13.8, z: -21.5 }, { x: 13.8, z: -21.5 }, { x: -13.8, z: 21.5 }, { x: 13.8, z: 21.5 }];
  const floods = t.floods === false ? null : new Floodlights(group, near, spots, t.floodOpts || {});
  const scoreboards = (t.scoreboards || []).map((s) => new Scoreboard(group, near, s));
  const ctx = {
    r, mats, group, near, far, seats: [], floods, scoreboards, surfMat: surf.mat, updaters: [],
    finish() {
      group.add(near.build('near'));
      group.add(far.build('far'));
    },
    // Ground-level spectator spot (picnic blankets, beach towels).
    groundSeat(x, y, z, ry) { this.seats.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1)), ry, ground: true }); },
  };
  return ctx;
}

// Runs every frame for any court: floodlights and glowing windows follow the night level.
export function nightUpdate(ctx, night) {
  if (ctx.floods) ctx.floods.update(night);
  ctx.mats.win.emissiveIntensity = night * 1.6 + 0.05;
}

export { C };
