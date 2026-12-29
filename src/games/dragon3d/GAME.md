# Dragon Hoard 3D (`dragon3d`)

The three.js version of `dragon` (the Pixi original, which stays a separate game). The math started as a copy of `dragon`'s and is this game's own: changing one does not change the other.

4 reels × 5 rows, 20 lines, portrait mobile, canvas 540×900, PLN with 2 decimals. **Rendered with three.js** (no Pixi): a rigged fire-breathing dragon, the painted scenery and gold frame of the original as lit 3D relief, drum reels and 3D buttons on the engine's renderer-free core.

## How it is built
`index.ts` exports a `StandaloneGame` (`launch()`); `DragonGame.ts` is the composition root (the 3D counterpart of the engine `SlotGame`). It reuses `@/engine/headless`: Wallet, `buildSpinPipeline`, SpinLoop, WinCycle, GameInput, AnticipationDirector, HtmlPaytable, i18n, events, QA hooks. The visuals implement the engine ports (`core/ports.ts`). Never import `'@/engine'` or `pixi.js` here: that would load Pixi.

| Path | Role |
|---|---|
| `config.json` → `scene3d` | All 3D tuning: cameras, dragon pose / gaze / jaw, fire, idle behaviour, reels, particles, quality |
| `config.json` → `skin.ui` | HUD anchors in px of the original mockup (971 wide), read through `uiAnchor()` |
| `gl/` | `Stage` (renderer, four layers, adaptive resolution), `Label` / `Plate` (canvas-texture text and panels), `materials` (golds + environment map), `shapes` (icons), `noise` (GLSL), `Taps` (pointer → zones) |
| `world/` | Background: `scenery` = the painted castle / mountains / lava of the original mockup as a 3D relief (depth map → real distances, so camera drift gives parallax) with a shader for running lava, clouds, glints, fire light and night; `embers`; `World` = camera drift, night mode |
| `creature/` | `Dragon` (clips + procedural neck aim, jaw, mouth), `aim` (pure, tested), `PawGrip` (front paws on the frame), `FireBreath` (turbulent jet, refraction, smoke, sparks and two lights), `DragonDirector` (what the dragon does on which game event) |
| `reels/` | `Tile` (3D stone slab `_cell.jpg` + the cut-out symbol in front of it, matte so that the painted shine keeps its colours; winners stay in place with a gold ring and pulsing light; landing = small swell + glint), `Reel3D` (strip motion), `Reels3D` (`ReelsPort`, sticky wilds), `TeaseFX` / `FlameBorder`, `ReelFrame` |
| `ui/` | `Controls` + `Button3D`, `WinBox3D` + `Coins`, `BuyDialog`, `FieldText` (big words in the empty reel field), `Overlays` (line info, turbo words), `NestMeter` (plate on the frame, in the main layer: the dragon's head hangs over its empty middle; `scene3d.nestMeter`), `order` (draw order) |
| `NestPlayer.ts` | Plays the Dragon's Nest round |
| `NestWarmth.ts` | Heat of the nest in the base game: eggs fly into `ui/HeatBar`, state saved |
| `BreathShow.ts` | Dragon's breath in the base game: letters burn into wilds |
| `HatchShow.ts` | The triggering eggs hatch and show their free spins (`creature/Hatchling`, `creature/eggShell`) |
| `NestShow.ts` | The dragon's flights into the nest and back (`creature/flight.ts` paths, `reels/Shatter` debris, `reels/Portal` burning hole, `gl/Timeline` game clock) |
| `math/`, `strips.json`, `tools/build-reels.mjs`, `tools/simulate.ts` | Math (pure) |
| `tools/relief.py` | Blender: bakes scales and fold shadows for the dragon's skin → `art/dragon-relief.webp` |
| `tools/head/` | Blender: sculpts the head → `art/dragon-head.*` |
| `tools/prepare-model.mjs` | `npm run dragon3d:model`: `art/dragon-model.glb` → `public/games/dragon3d/dragon.glb` (four legs, five fingers, sculpted head and throat, repaint, glow map, meshopt, WebP) |
| `tools/art/` | `npm run dragon3d:art`: `art/source.png` of `dragon` → `public/games/dragon3d/art/`: `scene.jpg` + `depth.png` (`scene.py`; hidden parts filled by `fill.py`), `frame.webp` + `spin.webp` (`cutouts.py`) |
| `tools/art/atlas.py` | Part of `npm run dragon3d:art`: the painted sheets `art/atlas/{symbols,letters,controls}.png` (transparent, one sprite per grid cell) → `symbols/<id>.webp`, `symbols/_cell.jpg`, `ui/*.webp` (button bases, icons, coin, dialog buttons). Repaint a sprite: replace it in its sheet, same cell, run the script; a new egg shape needs new `EGG` / `ART` numbers in `creature/eggShell.ts` |

**Scenery tuning:** `scene3d.scenery.near` = distance of the nearest ground (must match `NEAR` in `scene.py`), `sway` = camera drift in x / y / z; `scene3d.frame` = top of the frame art (mockup px), its z and own light.

**Layers** (each with a fresh depth buffer): world (own camera) → main (dragon, frame, reels, fire) → hud → dim → over (windows, win show). The shared perspective camera is calibrated so that plane z = 0 equals game pixels: a mesh at `(x, -y, 0)` sits at game px `(x, y)`, z > 0 comes towards the player.

## The dragon
Model: "Red Dragon" by absol, **CC BY 4.0 — the credit in the paytable footer and `public/games/dragon3d/CREDITS.txt` must stay.** Clips `idle`, `roar`, `fly` (`fly` = every scripted flight). Each frame the clip poses the body, then `aimChain` bends neck and head to the look target and the jaw opens; fire starts at the mouth. The body stands behind the frame, but head and neck are depth-tested `dragon.headLift` px closer to the player (`creature/headLift.ts`), so the muzzle always hangs over the reels, winners and the flames of sticky wilds (`reels.flameLift`), never inside them; flights switch it off.

**Four legs.** The original is a wyvern that walks on its wings. `tools/model/` rebuilds it on every `npm run dragon3d:model`: `four-legs.mjs` keeps the arm as a front leg (own clips in idle / roar, tucked in flight: `TUCK`) and gives a copy of it with the membrane to the wings, on a copy of the shoulder bones (`fly.*`) higher on the back (`WING_AT`); `calm.mjs` damps the rocking of the trunk in idle and roar (a dragon hanging by its paws moves neck and head); `wing-pose.mjs` holds both wings open in idle, beats them in the roar and keeps the authored beat in `fly`. An optional argument of the script = another output file, for trying things out.

### Head, materials and lighting

The sculpt keeps the silhouette of the 2D dragon in `src/games/dragon/art/source.png`. To rebuild it, use the Python environment and command at the top of `tools/head/build.py`, followed by `npm run dragon3d:model`. The GLB contains the baked maps. Two small local WebPs add surface detail on the adult dragon.

- `tools/head/shape.py` combines the skull, jaw, brow, folds, curved teeth and tongue with the distance fields in `clay.py`. Local x points outward, u towards the nose and v up.
- `tools/head/paint.py` grows smaller scales by the eyes and larger shields towards the neck. Displacement and wear vary across each scale. Keratin, enamel and wet tissue have different roughness. `build.py` bakes the dense sculpt onto the game mesh, including occlusion in creases, and writes `art/dragon-head.*`.
- `tools/model/head.mjs` fits the neck and places the sculpt on `head1` and `ago1` using `FRAMES`. Each throat plate takes its skin weights from the triangle underneath it in `tools/model/parts.mjs`.
- `creature/DragonFace.ts` shades the iris and pupil in sculpt coordinates and the curved corneal reflection in world space. Keep the main camera axis aligned. `creature/dragonLight.ts` uses `scene3d.dragon.light` for the sky, key, moon, lava bounce and shadow settings. The shadow camera follows the body. Only the current layer updates its shadow map. The rail receives the claw shadows between the fill and text passes.
- In the Vite dev server, open `?game=dragon3d&debug=dragon` to inspect the head at full width. Tap the face to make the dragon flinch and investigate. Wait six seconds for the first idle flame. This view uses the same model, lighting and animation as the game and launches without the spin loop.

**Fingers.** `fingers.mjs` gives every paw a thumb and a little finger on bones of their own (no clip moves them). `DRAGON_RAW=1 node …/prepare-model.mjs out.glb` writes an uncompressed model for a viewer.

**Skin.** `tools/relief.py` runs in Blender (Python module `bpy`, setup in its header) and bakes `art/dragon-relief.webp`: big and small scales as cells in the space around the body (no seams, no stretching) and the shadow of the folds. `tools/model/skin.mjs` turns them into colour, normal and roughness maps (atlas 2048×3072: the head lies in the rows below 2048). Bake again only when the shape or the atlas of the model changes. `creature/moonRim.ts` adds the cold outline from the moon (`dragon.rim` in the config).

**It hangs on the frame** by its front paws, like the painted dragon of the 2D game: `dragon.pitch` rears the body up behind the reels and `creature/PawGrip.ts` (two-bone IK after the clip; the arm may stretch up to `grip.stretch`; bones are put back to the clip's pose first, as the mixer skips unchanged tracks) keeps both paws at `dragon.grip.paws` (game px + px towards the player) whatever the body does, claws over the top edge. The rail choreography controls each wrist during launches and landings. `grip.ease` smooths unscripted handovers. The paws stay between the two texts of the plate on the frame (`nestMeter.spinsW` / `totalW`, `heatBar.labelW`): move them together. The wings stay open (`tools/model/wing-pose.mjs`, `HOLD`): one moment of the flight clip, turned at the shoulder only, so the membranes never crumple; the right one lies low and leaves the castle and the moon in sight.

### Keratin and close-up comparison

In Vite open `?game=dragon3d&debug=scales`. Hold the mouse or a finger on the portrait to freeze the pose and see the V3 material. Release to return to the new skin. This uses the same rig, lights and camera for both versions.

- `creature/dragonSkin.ts` adds a dielectric coat to the GLB material in one draw. The broad relief stays in the original tangent frame. The face uses a second projection in the unposed sculpt space supplied by `DragonFace`. The neck follows the body atlas. The coat is smoother than the base and catches the moon and the fire on polished ridges. Hatchlings keep the base shader.
- Tune `scene3d.dragon.scales` for face and neck repeat rates, relief strength, coat weight, coat roughness (`shine`) and environment intensity. The eye uses the same filtered reflections. The camera, normals, alpha cutout and shadow settings come from the original rig.
- The two [Obsidian](https://livepbr.com/textures/obsidian-crocodilian-dragon-armor/) and [Crimson](https://livepbr.com/textures/crimson-volcanic-fire-dragon-scales/) materials by LivePBR are CC0. To rebuild the game data, unpack the PNGs from both 1K PBR ZIPs into one directory. With `sharp` installed for offline tools, run `node src/games/dragon3d/tools/pack-scales.cjs /path/to/maps`. The output is `art/scutes.webp` and `art/keels.webp` under `public/games/dragon3d`.
- Treat these files as linear data. Red and green hold tangent normal X and Y. Blue combines height, cavity shading and pigment. Alpha controls gloss with coat weight and roughness. Leave the data unpremultiplied and set both axes to repeat.
- `tests/games/dragon3d-skin.test.ts` checks the material files, sampler settings, mask, retained GLB maps and animation uniforms. For the glowing jaw, inspect `?game=dragon3d&debug=fire`.

### Wing membranes, horns and claws

In Vite open `?game=dragon3d&debug=wings` for slow flight against the moon or `?game=dragon3d&debug=claws` for a close-up of both front paws on the rail. Tap to pause or resume either view. Use `?game=dragon3d&debug=scales` for the six horns and the earlier skin comparison.

- `creature/wingMembrane.ts` separates 650 triangles across four mirrored pairs of atlas islands at load time. The two meshes share their vertex data, skeleton and bind transform. The opaque parts still cast shadows. The membranes receive shadows and use one double-sided transparent pass with depth testing and no depth writes. The original alpha test cuts out the torn edges before the shader applies variable opacity.
- The skin between the wing fingers bows with the vertical speed of each wingtip in the dragon's local frame. Every boundary vertex stays pinned. `scene3d.dragon.wings` controls minimum face-on opacity, backlight transmission and vessel contrast.
- `creature/growth.ts` maps the three mirrored pairs of horns onto the centre lines in `tools/head/shape.py`. Each claw follows its terminal joint. A signed attribute stores the distance along the shaft, radial direction and mask. The shader wraps a common grain around the shaft and softens growth rings on the smoother claws. If the rig changes, update the centre lines, finger names and atlas outlines together and rerun `tests/games/dragon3d-skin.test.ts`.
- Run `node src/games/dragon3d/tools/pack-wings.cjs` with `sharp` installed to reproduce both WebP files from the seeded generator. The RGB channels of `webbing.webp` encode vessels, thickness and fibres. In `sheath.webp` they encode longitudinal grain, growth rings and surface wear. Both maps use linear data with the top row at V=0. Only the sheath repeats along U.

### Flight dynamics

In Vite open `?game=dragon3d&debug=flight` for the tracking shot. The dragon banks through head-on and profile views, sweeping past the camera and gliding at speed. Open `?game=dragon3d&debug=wings` for a fixed, slow front view. Tap to pause and resume. The game and both previews share the adult dragon's flight rig.

- `creature/FlightDynamics.ts` measures the route in body lengths per second, unwraps heading changes and ignores off-camera cuts. It retimes the four beats of the exported clip, increases cadence on climbs and blends toward a spread pose on fast passes. Springs integrate in steps of at most 1/120 s. Each of the seven tail joints follows the previous one with a delay.
- `creature/FlightRig.ts` restores the previous clip pose before the mixer advances. It applies the stroke from shoulder through wrist to the outer rays, keeps the independent hand target on the visible wrist and folds the legs. It replaces the vertical bob on the root bone and counter-rotates the neck. The rail grip and aimed flame run afterwards. The director owns the path keys, hit times and landing coordinates.
- Tune `scene3d.dragon.flight` for the nominal beat duration in milliseconds, climb response, glide blend, sweep and flex angles, heave in model units, banking and tail response. If the GLB changes, check the beat count, the spread sample, the wrist chains and the tail rest axis. The slow wing view also shows the membrane responding to the new tip speed.
- `tests/games/dragon3d-flight.test.ts` covers the phase curve, glide, turn response, propagation and frame rates. `tests/games/dragon3d-life.test.ts` exercises the exported skeleton through a power stroke, a glide and a return to the rail.

### Takeoff, landing and downwash

Use `?game=dragon3d&debug=landing` in Vite for a repeating departure and return at 78% speed or `?game=dragon3d&debug=paws` for the grip at 33% speed. Tap to pause or resume. Both views use `DragonDirector.fly` on the game clock. They skip the win orbit and the close-up hides the cropped meter labels.

- `creature/railPass.ts` reserves a preparation and follow-through window inside each route. Phase zero marks the first release or touch. The second hand follows after `stagger` of the follow-through. A dive catches up with its original path before `show.diveHit`. The burst keeps its own path clock. The victory ascent lasts 820 ms, and the return enters high from the right, clear of the meter.
- In `scene3d.dragon.rail`, tune `loadMs`, `reachMs`, `settleMs` and the body excursions in game pixels. The wings brake high, the hind legs open, and the wrists reach over the lip separately. `PawGrip` holds the wrist targets still during compression. Finger splay, grip force, wing drive and the delayed recovery all use the same phase.
- `creature/Downwash.ts` measures each outer wing ray in body space. The resulting air movement bends the embers and carries grit and dust away from the contact points. The dust uses the existing 3D noise field and a single instanced draw in the main scene, even when the dragon switches layers. It stops drawing when all four bursts expire. Tune counts per burst, lifetime, spread, height, opacity and wind in `rail.dust`.
- `tests/games/dragon3d-rail.test.ts` covers the real skeleton, load, release, approach, recovery, both hit times, interruption, scene changes and particle expiry at normal and accelerated speeds.

### Breathing, gaze and touch

Tune these behaviours in `config.json` under `scene3d.dragon.life`. The timing of idle displays lives in `scene3d.idle`. Durations use game time in milliseconds.

- `creature/DragonLife.ts` controls the breathing cycle, shifts in weight, blinking, attention and rest. The eyes move first. The neck eases towards the target within `gazeLimits` so the muzzle stays above the symbols. A fire jet tracks its exact target.
- `creature/Perch.ts` restores the previous clip pose before the mixer advances, then adds chest expansion, neck motion and delayed wing motion. `PawGrip` varies the curl of the claws while keeping the wrists on the frame.
- `creature/DragonFace.ts` uses the original sculpt coordinates to animate both eyelids, irises and nostrils on the skinned mesh. If the head is resculpted, check `sculptToHead` against `FRAMES.head`, the head joint bind transform and the positions of `EYE` and `NOSTRIL` in `tools/head/shape.py`. `BreathMist` emits one instanced batch from both nostrils during a quiet exhale.
- To check the response, tap the snout, then tap a bottom corner. Watch the eyes, neck and paw contact through a full breath. Leave the game alone until the dragon lowers its head. Tap again to wake it. The rig regression test loads the shipped GLB with the original clips and skips texture decoding.

### Facial animation and outcomes (V8)

- Open `?game=dragon3d&debug=emotions` in Vite for a close-up. The selector cycles through a loss (0×), two ordinary wins and the four named tiers. Tap a value to leave the silent cycle and play the reaction once, with sound if enabled. Tap the scene to freeze or resume the pose. Selecting a value resumes playback. The preview runs the perched reactions directly and never starts a spin.
- Open `?game=dragon3d&debug=eyes` for a slower tracking shot of the near eye. Move the pointer to redirect the gaze and tap to blink. The camera follows the head joint.
- `creature/Expression.ts` controls brief eye movements, pupil response, the two nostril flares, brow, asymmetric lip curl, squint, jaw and head motion. The damped jaw follows an explicit opening target. Aimed fire and the roar clip have priority. `creature/faceShader.ts` moves the skull surface in bind space. The lid edges share the same coordinates as the corneal reflection and inner membrane. Check the head island mask after any atlas change.
- Tune the controls under `scene3d.dragon.expression`. Each row of `laugh.beats` gives start, peak, end in clip milliseconds and amplitude. The same rate drives the laugh recording and the four jaw pulses. `spit` contains the target above the reels and six levels of duration, width and strength. A decorative jet lights the head and scenery and has no tile callback.
- `creature/DragonVoice.ts` unlocks Web Audio on user input and plays one cue at a time. `art/chuckle.wav` and `art/spit.wav` are original Sound effects mixed down to mono PCM at 24 kHz. A new spin, a mute or a hidden page cuts off the previous cue. The game and animation work without audio.
- `tests/games/dragon3d-expression.test.ts` checks the blink phases, pupil, damped jaw, laugh timing, production skin, award thresholds, cancellation, quick takeoff and sound controls.

| Event | Dragon |
|---|---|
| idle | looks around, meets the player's gaze, blinks and exhales mist. First fire after 6 s, later displays every 12–18.5 s of available idle time |
| quiet for 20 s | settles against the frame, lowers the wings and nearly closes the eyes for a few seconds |
| pointer in idle | follows motion. A touch on the head makes it recoil and sniff. A gentle stroke makes it lean in and purr. Repeated teasing provokes a warning and a snap |
| `spinStart` / `symbolLanding` | watches the reels / the landed egg, then every hatching egg |
| `anticipationStart` | breathes on the teasing column until it lands; the column catches fire only when the flames reach it (`fire.reach` = share of a particle's life the flight takes) |
| `reelsStopped` | saves the strongest line for the gaze. Starts a smirk or a laugh on a zero payout, depending on the run. Waits for any transformation and leaves a triggered nest to the feature show |
| `win` | looks at the line and spits fire above the reels. The jet grows with the payout and the run. A BIG or higher award queues a flight |
| `winTier` (BIG+) | tightens the brow and accents the orbit with fire through EPIC. MAX breaks the orbit for one head-on charge. All tiers belong to the same result |
| `featureStart` / `featureEnd` | roars, then `NestShow` flies it / goes back to its idle life |
| dragon's breath | sweeps its fire over the reels, letters turn into wilds |
| new WILD in the nest | sets the cell on fire |

### Streaks and victory pass (V9)

- `creature/Reactions.ts` keeps a signed count in memory. `spinStart` opens one result. A loss settles after the reels and any transformation, a positive payout on `win`. A nest counts as one result. Changing sides starts at one, and reloading clears history. Presentation has no access to the wager, RNG or payout calculation.
- The first loss gets a silent sideways smirk. The second gets the opening two syllables of the chuckle. The third and fourth get the full laugh. From the fifth the chest, jaw and head follow six beats of `art/cackle.wav`. The second win adds power. From the third ordinary win a second, higher jet follows the first. Tune thresholds and timing in `scene3d.dragon.expression.streak`.
- A regular BIG (10×) or higher win starts the board pass, even on the first win. After the initial spit, `art/roar.wav` accompanies the push from the rail. The neck leads the sweep across the lower edge. `creature/Inferno.ts` delays ignition by the jaw opening and particle travel time, then spreads flames up each column and bursts sparks once per cell. The fire shares the jet noise texture and sits behind the award and wings. The dragon banks into its orbit while the board cools. Tune the path and timing in `scene3d.victory.inferno`. Both new clips are original Sound effects in 24 kHz mono PCM.
- In Vite, `?game=dragon3d&debug=streaks` shows the expressions close up. Select a count to replay it. `?game=dragon3d&debug=inferno` runs the full pass on a static board. Tap replay to enable audio if unmuted. Tap the scene to pause or resume. Neither preview runs spins.
- `tests/games/dragon3d-streaks.test.ts` covers event deduplication, resets, face and voice timing, single and double jets, the sweep over all 20 cells at 10 and 60 fps, and interruption by a new spin.

### Jackpot close-up (V10)

The jackpot uses the existing `celebration.max` threshold (175×). It has no separate award or pool. The 5000× payout cap and all game math stay unchanged.

- Open `?game=dragon3d&lang=ru&debug=jackpot` in Vite to watch the shot without spinning or showing a fictitious balance. Tap replay for a single pass with sound if enabled. Tap the picture to pause or resume, including when fire hides both controls.
- `VictoryFlight` arms the charge on `winTier` MAX. The earlier BIG, HUGE and EPIC stages retain the V9 pass. Quick and static banners can omit tiers. If the win was MAX and no counter tier arrived by the end of takeoff, go straight into the charge. The spin may have switched to turbo after `spinStart`. A new spin or feature clears the shot, restores both camera projections, fades the voice and retires the close-range particles.
- `creature/Jackpot.ts` samples `scene3d.victory.jackpot` on the game clock. The dragon banks in from its current pose, looks at the lens, roars and aims the live jet towards the camera. `frameMouth` keeps the animated jaw near the optical axis. Under full cover the dragon moves to the start of the return path. The count continues behind the effect and returns to view with its actual amount.
- `JackpotScreen` shakes the world and foreground together. The roar produces a low rumble and the advancing fire gives a sharper impulse. `prefers-reduced-motion: reduce` disables both camera translation and zoom. `lensFlame.ts` shares the breath noise volume and tracks the projected jaw until the front expands across the game canvas. It clears from the centre out, revealing `ui/JackpotTitle` and `ui/GoldRain`. The spinning coins and glints use pooled instanced meshes behind the amount.
- `art/jackpot.wav` is a 24 kHz mono mix of two original Sound cues (the incoming dragon and a cascade of coins) with the existing `roar.wav` and `spit.wav`. The same mute, unlock and interruption rules as V8 apply.
- `tests/games/dragon3d-jackpot.test.ts` covers MAX and EPIC routing, tierless banners, the real skeleton at 10 and 60 fps, motion preferences, the cut under cover, the gold reveal and cancellation.

### Playing with the dragon (V11 and V12)

Open `?game=dragon3d&lang=ru&view=touch` on GitHub Pages or in Vite for a close-up without the spin loop. The original `debug=touch` shortcut also works in development. The rail shows gesture hints, then changes as the dragon purrs or growls. The same gestures work on the perch in the game.

- Move across the canvas or drag a finger. The eyes move first and the neck follows. The top and bottom stops apply to the neck only. The first touch near the projected skull elicits a startled blink and sniff.
- **Petting (V12).** Press and drag slowly across the cheeks or the bridge of the nose. A stroke can even soothe a growl until the dragon commits to the bite. On a continuous stroke, the eyelids settle almost shut, the jaw relaxes and the shoulders roll the muzzle towards the finger. The claws stay planted. A resting hand after a successful stroke is safe until contact breaks or teasing resumes.
- `creature/Petting.ts` samples the primary contact on the scene clock. Tune `scene3d.dragon.interaction.pet` for the distance, time, speed and noise allowance. The defaults require 16 game pixels over at least 210 ms. Short pauses between strokes share the same purr. A fast reversal starts a fresh gesture.
- `art/purr.wav` is a 24 kHz mono edit of an original Sound effect. Two breaths form a 3.072 s loop with a crossfade at the seam. The mix brings up the midrange for small speakers. `DragonVoice` fades the loop in and out, shares mute and input unlock with the other cues and cancels pending decodes on interruption.
- A second tap within 2.4 s draws a warning. A third provokes a bite. Holding still on the face without stroking adds a provocation every 720 ms until a single snap. Lifting the finger after the warning stops the hold. Quick back-and-forth strokes count on reversal after at least 54 game pixels of travel. Small tremors and stationary hover are harmless.
- `creature/Interaction.ts` locks the point on the third provocation. Even a burst of taps leaves at least 340 ms for the warning. The jaw opens over 235 ms, then the dragon strikes over 165 ms. The shoulders bring the upper fangs towards the locked point before wrist IK. The step has limited reach and the player can dodge. The protective blink, recoil and cooldown follow the same scene clock.
- Tune `scene3d.dragon.interaction` in `config.json`. The 24 kHz mono cues `art/snarl.wav` and `art/snap.wav` come from two original Sound effects. The snap layers a grunt beneath the clack, with the peak at jaw closure. Both share the existing voice, audio unlock and mute settings.
- `gl/dragonPointer.ts` observes primary pointer events in game coordinates and leaves the controls, overlays and spin input alone. The director gives priority to the spin, feature, outcome and flight. This interaction never emits a game event or affects the result history.
- `tests/games/dragon3d-interaction.test.ts` checks the eyelid uniforms and snout tracking at 10, 30 and 60 fps, wrist contact, soothing a warning, switching to teasing, the projected bite, cooldown and interruption. `tests/games/dragon3d-expression.test.ts` covers Web Audio looping and fades.

### Fire breath

- In Vite, open `?game=dragon3d&debug=fire` for repeated close-ups. Tap during the pause to start the next breath. Use `?game=dragon3d&force=breath&seed=4` and spin to check a sweep across the reels.
- Tune `scene3d.fire` in `config.json`. The jaw light warms up over `jet.preheatMs` at the unshifted mouth. The jet starts at the depth-shifted muzzle. `FlameJet` records each frame's origin and aim so the front continues along its original path as the neck turns. Travel time is `life × reach` in seconds, shared with the hit callback. `jet.afterglow` controls how far the flame extends beyond the target as a fraction of that time.
- Draw the instanced smoke and loose flame first. `HeatRefraction` copies the region under the jet from the drawing buffer. The flame shader bends that image by up to roughly `jet.refractionPx` game pixels and integrates six layers of hot gas. The air continues to ripple for `jet.hazeSeconds` after the tail passes. Sparks draw last and the HUD has its own pass.
- A shared 64³ single-channel noise texture costs 256 KiB. Smoke and detached fire share `particles` slots. Sparks have half that capacity. Rates are per second, `smoke.lift` is the rise over a lifetime and `sparks.length` is the exposure time in seconds. All three draws stop when their effects expire.
- `tests/games/dragon3d-fire.test.ts` covers turns at 10–60 fps, impact timing, cooldown, particle emission and refraction after a resize.

## Performance
Instanced coins / fire, GPU-only particle motion, an invisible depth card stops the background shaders behind the reels, resolution ≤ 2× and lowered in steps when frames take longer than `scene3d.slowFrameMs` (`?force=quality` in dev keeps it). Sustained slow frames use the budget faster. A single stall is capped at `maxFrameCost`. Below `dragon.light.shadow.compactBelow` drawing-buffer pixels, both dimensions of the perch shadow map are halved.

## Loading
The engine loading screen (`index.html` + `engine/ui/loadingScreen.ts`) shows the egg (`manifest.loadingArt`) filling with colour; `assets.ts` reports the progress, shares of the bar in `scene3d.loadWeights`.

## Math — two profiles
**The demo is honest: it plays with the real odds** (same strips, same RTP as `?mode=real`). Only `?mode=show` (`detectShowcase()`, for presentations) uses the generous **show** profile. Authored inputs live in `config.json` (real at top level, overrides in `show`); generated strips in `strips.json` (`npm run dragon3d:reels`, never edit by hand). `{{rtp}}` in the paytable shows the active profile.

**Every paytable combination must be able to land** (CLAUDE.md Hard Rule 9): letters × 3 / × 4 on the base strips, treasures × 3 / × 4 on the nest strips, in both profiles (the paytable says where each group lives). `dragon3d:reels` refuses to write strips that break it; `tests/games/dragon3d.test.ts` checks it with `missingCombosOnStrips`.

| | real (= demo) | show |
|---|---|---|
| Line wins without wilds, RTP | ≈24.0% | ≈37% |
| Dragon's breath: how often / mean / RTP | 1 in 124 / 17× / ≈13.8% | 1 in 26 / 17× / ≈65% |
| … of them great (8 letters) | 1 in ≈1100 spins | 1 in ≈500 |
| Base-game RTP | ≈38% | ≈102% |
| Wins without the nest: how often / mean / below the bet | ≈18% / ≈2.3× / **never** | ≈30% / ≈4× / never |
| Base wins of 10× / 25× / 50× and more | 1 in 75 / 400 / 1900 | 1 in 35 / 180 / 840 |
| Eggs per base reel | 2·2·2·1 of ~90 | 4·4·3·3 of 91 |
| Nest: average wait / longest seen in 4.5M spins | 1 in 80 / 180 spins | 1 in 25 |
| Nests opened by the full heat | ≈55% | ≈12% |
| Nest win with 1 / 2 / 3 start wilds, mean (median) | 34 (24) / 42 (29) / 57 (37) | 50 / 62 / 78 |
| Free spins per nest / sticky wilds that land | ≈15.1 / ≈1.7 | ≈14.4 / ≈2.8 |
| Nest win (× bet): least / median / mean | 15 / 31 / 48 | 15 / 32 / 56 |
| Nests with a MAX banner (≥175× bet) | ≈2.7% | ≈4.3% |
| Nest RTP | ≈60.1% | ≈227% |
| **Total RTP** (`rtp` / `show.rtp`) | **≈98.1%** | **≈329%** |
| 200 bets, 500 spins: broke / in plus / was 50% up / saw the nest | 5.7% / 37% / 30% / 100% | — |

- **Shape of the balance.** Between big wins a balance falls in a straight line, `1 − base RTP` per spin. So the return sits in events a player really meets: a nest every ≈80 spins (never later than ≈180) and a strong breath every ≈124, not in wins of 1000× that hardly anyone ever sees (no ×10 wilds). Check a change with balance curves of a few unselected seeds, not only with the RTP.
- **Heat of the nest** (`respin.heat`, `math/nestHeat.ts`): every egg of a base spin that does not start the nest adds 1. `stages` = eggs → wilds burnt into the nest before the first free spin (1 to 3); at `full` = 40 eggs the next spin always lands 3+ eggs. The nest cools to 0 when it opens. Each total bet has a nest of its own (eggs of a low bet never pay at a high one) and starts at `start` = 20 eggs; that head start is not part of the RTP above. A bought nest always has `startWilds` = 1 and leaves the heat alone. The engine passes the bet as `SpinOptions.bet`. Playback: `NestWarmth` (eggs fly into the bar, state kept in localStorage: **demo only, with real money the server must own it**) and `ui/HeatBar`.
- **Where the symbols live.** Base reels: letters A K Q J (`respin.letters`), chest and gold in tall stacks (`reelStacks`, base only), eggs. Nest reels: chest, gold, crystal, goblet, wilds and rare eggs, no letters. No wild on the base strips: there it only comes from the dragon.
- **No win below the bet in the base game**: every base symbol pays at least 20 × line bet = 1× bet for three (tested). Reels 1 and 2 hold opposite letters (`reelComposition`): wins stay rare enough to be worth something.
- **Wild multipliers** (`wildMultipliers`: multiplier → weight; 1 = plain): drawn once when a wild lights up, in the breath and in the nest alike, and kept in the cell id (`wild:3`, engine `cellValue`). All multipliers in one winning line are **multiplied together** (`evaluateLines`). Wilds also pay on their own (paytable `wild`). The art is composed at runtime: `assets.ts` → `symbolTexture('wild:3')`, numbers in `scene3d.multiplier`.
- **`maxWin`** = 5000× bet per spin, nest included: the round ends as soon as it is reached (the last step pays only what is left).
- **Dragon's breath** (`breath`, `math/dragonBreath.ts`; playback `BreathShow`, numbers in `scene3d.breath`): on `chance` of the base spins that do not start the nest the dragon burns letters (count → weight in `wilds`) into wilds; cells and multipliers are drawn until the screen pays at least `minWin` = 8× bet. From `great` letters on it is a GREAT BREATH (`breath.great` title). Eggs and treasures never burn. `SpinResult.transform` = cells + new grid; `grid` stays the landed one, wins are those of the new grid. A pipeline stage after `resolveTurboMode` plays it; the letters burn until the next spin. Event `transform`. QA: `?force=breath` (`&seed=<n>` repeats one).
- **Dragon's Nest** (`respin`, `math/DragonMath.ts`): 3+ eggs anywhere (`respin.trigger`). Every triggering egg hatches `respin.hatch.min`…`max` = **1–5 free spins, each number equally likely** (`FeatureRound.triggerSpins`); their sum = `initialRespins`. The eggs do not stay. Before the first spin the dragon burns 1 to 3 wilds into random cells (`initialSticky`; how many: heat of the nest). Every egg that lands during the free spins hatches the same way, one is enough (`FeatureStep.retrigger`). Every WILD sticks to the end with its multiplier; it adds no free spins. The round ends when the spins run out, all 20 cells hold wilds or `maxWin` is reached. **It always pays at least `minWin` = 15× bet**: `playNest` deals another round for the same eggs until one does.
- The rules in the paytables name these numbers (15×, 8×, 5000×, 36×, the multipliers, the burnt letters, the heat stages): `tests/games/dragon3d.test.ts` compares them with the config.
- Playback (`NestPlayer`, same script as the engine `RespinPlayer`): trigger pulse → `HatchShow` → `NestShow.intro` → respins, shown to the player as **free spins** (every new WILD is set on fire and stays; every egg hatches in its cell, `HatchShow.playInNest`, and its number flies as a comet into the counter) → `NestShow.outro`.
- **Hatching** (`HatchShow`, `creature/Hatchling`, `creature/eggShell`; numbers in `scene3d.hatch`): the triggering eggs become 3D (the painted egg projected onto a real shell), shake, crack along a zigzag and burst one after the other; a baby dragon (a small copy of the big model, bigger head) climbs out and only then the egg's `+N` appears. The babies fly off and the numbers fade; the sum is not shown here, it comes as "YOU WON N" after the dragon's burst. Drawn `lift` px closer to the player so the big dragon's head never covers an egg. Turbo / quick: `fast`.
- **Transitions** (`NestShow`; numbers in `scene3d.show`, `shatter`, `portal`, paths in `scene3d.flights`, one pose = `[x, y, z, scale, yaw, pitch]`, spread evenly over the flight):
  - In: night falls, the dragon dives behind the reels → bursts through them with one blow (`burstHit` = moment of the hit within the flight) over the player's head, tiles and stone splinters fly, a burning hole stays in the frame → "CONGRATULATIONS! / YOU WON / N / FREE SPINS" in the hole (`feature.intro`, `feature.won`, `feature.spins` with plural forms) while it circles back to its perch → the free-spin reels ride in from below.
  - Out: the dragon dives through the field into the depth, the symbols are dragged along → "TOTAL WIN" + counting amount (`feature.total`) → dawn, the base reels come down with the triggering screen, the dragon climbs back up.
  - The words stay `featureTiming.introMs` / `outroMs`; a tap shows the final amount, the next one closes. Turbo / quick shorten everything (`fastFactor`, not below `show.minFast`).
- **BIG … MAX wins** (`creature/VictoryFlight`, numbers in `scene3d.victory`): the dragon roars, takes off, sweeps the board with fire, circles the words and flies home. MAX adds the V10 charge described above. For the circles its body and the fire move to the `over` scene, where the words are depth-tested (z = 0) — it passes behind them up high and in front of them down low; the dimming lives in its own `dim` scene below. A short turbo banner can finish before takeoff. The next spin or nest interrupts the pass, stops the cue, cancels pending impacts and lets the dragon return or yield to `NestShow`.
- **Feature buy** (`buyFeature.cost`, showcase: `show.buyFeature`): **36× bet** in both profiles (also written in the paytables). `DragonMath.spin({ buyFeature: true })` redraws base spins until 3+ eggs land: trigger spin (≈0.2× bet) + a nest with one start wild (≈34.4×) → **buy RTP ≈96%** real, ≈143% show (`npm run dragon3d:sim` prints the "Feature buy" line).
- `build-reels.mjs` enforces: no wilds on base strips, no letters on nest strips. Strips are drawn constructively (seeded, no identical neighbours).
- Retune: edit compositions → `npm run dragon3d:reels` (`-- --strips-only` skips the slow exact base report while only the nest changes) → `npm run dragon3d:sim -- real` and `-- show` ("Exact trigger" line + exact base RTP; "Feature win dist" / "Feature banners" show how often features hit BIG…MAX) → update `rtp` / `show.rtp`, the buy price and this table. `tests/games/dragon3d.test.ts` fails if MAX banners stop being rare.
- QA: `npm run dev`, `?game=dragon&force=feature` — every spin triggers the nest (dev builds only).

## Story
Night falls over the castle; the mother dragon guards her clutch. Three eggs on the reels hatch: every baby dragon brings one to five free spins. Before the first spin the dragon sets 1 to 3 cells of the nest on fire: WILDs, the more the warmer the nest was. More burning WILDs land and stay (sticky), every further egg keeps the night going for one to five more spins, and the wilds together they light up the lines. At dawn the nest pays its total win. `World.setNight` turns the scene to cold moonlight while the nest is active.

## Controls
Buttons are painted layers (`ui/Button3D`: base, lit base, icon; sizes in `scene3d.buttons`) and carry icons only, no captions (the buy button = a shopping cart). SPIN (hold = turbo loop), − / + (bet), **i** (paytable, bottom-left), AUTO (autoplay toggle), TURBO (quick reels toggle), **BUY** (feature buy, bottom-right: confirmation window → Dragon's Nest), fullscreen, sound on/off (top-right), home (top-left).

## Content CDN
- Paytable: `public/cdn/paytables/dragon/<lang>.html` (en, ru) — HTML template, payouts via `{{pay:ID:N}}`, art via `{{asset:symbols/ID.webp}}`.
- Translations: `public/cdn/i18n/<lang>/dragon.json` (`game.title`, `symbol.<id>`); lobby title/subtitle in `common.json` (`game.dragon.*`).
- HUD captions are live text (`gl/Label`) from i18n keys `label.*` at the `skin.ui.*Label` anchors.

## Landing animations
The egg grows a little and a glint runs across it as it lands (no turn); a new sticky wild does the same: `config.json → symbols[].landing` / `turboLanding` (`sweeps` = glints, `scale`, `flash`, `ms`; `hue` / `color` are not used in 3D).

## Anticipation
`config.json → anticipation` (engine feature, see CLAUDE.md). Fires on 2 eggs already landed, or on letters one short of a HUGE+ win, from reel 3; `extraMs` / `speedBoost` / `veil` apply, the column burns (`FlameBorder`) and the dragon breathes on it. ≈4.8% of real spins (≈26% of those reach the nest). QA: `npm run dev`, `?game=dragon&force=anticipation`.

## Tests
`tests/games/dragon3d.test.ts` (both profiles, seeded): which symbols live on which strips; every combination can land; 3+ eggs worth 1–5 spins with equal frequency, the start wilds, sticky wilds keep their multiplier, minimum and maximum win, totalWin = Σ step wins, a bought spin always triggers, same seed → same round; the heat (every egg counts, full = sure nest, per bet, saved); dragon's breath (letters only, at least `minWin` back, every multiplier turns up, as often as configured); **base game feel** (hit rate, mean win, no win below the bet); **distribution guard**: MAX-banner features < 5% (real) / < 13% (show), median feature < 36× / < 50× bet; the numbers in the rules match the config.
`tests/games/dragon3d-aim.test.ts`: the neck chain really points the head at its target.
