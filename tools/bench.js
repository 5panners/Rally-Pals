// In-browser benchmark. In the console:  (await import('/tools/bench.js')).bench()
// Reports, per court and layout: synced frame time (CPU + GPU), CPU time, draw calls and triangles.
export async function bench({ courts = ['meadow', 'beach', 'candy', 'lodge', 'treetop', 'moon'], layouts = ['single', 'split'], frames = 30 } = {}) {
  const app = window.__app;
  const { CHARACTERS: C } = await import('/src/game/characters.js');
  const gl = app.renderer.getContext(), px = new Uint8Array(4);
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const out = [];
  app.menus.hide();
  for (const court of courts) {
    for (const layout of layouts) {
      const versus = layout === 'split';
      await app.startMatch({
        mode: versus ? 'versus' : 'solo', court, time: 'default', weather: 'clear', weatherFx: true, powerups: 'off', format: 'quick', cpu: 'pro', camera: layout,
        players: [{ spec: C[0], slot: 0, device: 'kb1', assist: 'sprout', team: 0 }, versus ? { spec: C[1], slot: 1, device: 'kb2', assist: 'sprout', team: 1 } : { spec: C[1], slot: null, team: 1 }],
      });
      const adapt = app.post.adapt; app.post.adapt = () => {}; app.post.scale = 1;
      for (let i = 0; i < 40; i++) app.frame();
      sync();
      const t0 = performance.now();
      for (let i = 0; i < frames; i++) { app.frame(); sync(); }
      const ms = (performance.now() - t0) / frames;
      let cpu = 0;
      for (let i = 0; i < frames; i++) { const a = performance.now(); app.frame(); cpu += performance.now() - a; sync(); }
      const info = app.renderer.info;
      info.autoReset = false; info.reset(); app.frame(); sync();
      out.push({ court, layout, ms: +ms.toFixed(1), cpu: +(cpu / frames).toFixed(1), calls: info.render.calls, ktris: Math.round(info.render.triangles / 1000) });
      info.autoReset = true;
      app.post.adapt = adapt;
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  return out.map((o) => `${o.court.padEnd(8)} ${o.layout.padEnd(6)} frame ${o.ms}ms  cpu ${o.cpu}ms  calls ${o.calls}  tris ${o.ktris}k`).join('\n');
}
