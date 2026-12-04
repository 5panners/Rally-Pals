# Rally Pals

A cute 3D family tennis game for the browser. Two players share one screen (split screen or a shared TV view), and every player picks their own Helper Level, so a parent on **Ace** can play a child on **Sprout**.

## Run it

```bash
npm start
```

Then open http://localhost:8095. No install step: Three.js loads from a CDN.

Debug court viewer: `http://localhost:8095/?view=meadow` (also `beach`, `candy`, `lodge`, `treetop`, `moon`; add `&time=night&weather=snow` or `&chars=1` for the character line-up).

## Controls

| | Player 1 (keyboard) | Player 2 (keyboard) | Gamepad |
|---|---|---|---|
| Move | W A S D | Arrow keys | Left stick / D-pad |
| Topspin | F | K | A |
| Slice | G | L | X or B |
| Lob | R | O | Y |
| Drop shot | Back + Slice | Back + Slice | Back + Slice |
| Pause | Esc | P | Start |

Gamepads wake up when you first press a button. If one misbehaves, open **Options → Test controllers**.

Press early to get ready, hold to charge a power shot, and hold a direction while hitting to aim. Players join on the character screen by pressing Hit on their own keyboard half or gamepad.

## What's in it

- **Modes:** Pals Versus, Team Up (2 players vs a CPU pair), Solo vs CPU, Doubles Party (each player with a CPU partner).
- **Helper Levels:** Sprout, Sapling, Oak and Ace. They set auto-run, auto-swing, the landing marker, the timing window, line safety and faults.
- **11 characters:** 8 to start, plus Luna, Dash and Bubbles, who unlock with stickers.
- **6 courts:** Sunny Meadow (grass), Beach Boardwalk (sand), Candy Clay (clay), Snowy Lodge (hard), Treetop Canopy (wood) and Moonbase (low gravity). Each surface has its own bounce.
- **Sky and weather:** dawn, noon, golden hour, dusk, night under floodlights, or a day-to-night cycle. Weather can be breezy, spring showers with rainbows, snow, blossom petals, candy sprinkles or shooting stars. Wind and wet courts affect the ball unless you set weather to "just for looks".
- **Crowd:** instanced spectators follow the ball, lean in on long rallies, cheer, gasp, "ooh", "aww", clap and do Mexican waves. They hold umbrellas in rain, wear beanies in snow and sunglasses in sunshine.
- **Power-ups (Off / Mild / Party):** Giant Racket, Fireball, Bubble Ball, Banana Bounce, Freeze, Twin Ball and Magnet. Gift boxes spawn on the trailing player's side.
- **Scoring:** Quick Rally (first to 7), Short Match (first to 3 games, no-ad) or Classic Set (deuce and tiebreak). The cooperative Family Rally Stars score, a sticker book and coins carry across matches.
- **Graphics:** anti-aliased HDR rendering with soft bloom and colour grading, shader cumulus clouds, sky-tinted rim light, close-up ground detail, contact shadows, ball ribbon trail, hit flashes and bounce marks. The 3D resolution scales itself down on slower machines.
- **Accessibility:** colour-blind-safe player markers (blue circle and orange triangle), a high-contrast ball, game speed down to 70%, reduced motion, text size and announcer subtitles.

All art, geometry, textures, music and sound are generated in code.
