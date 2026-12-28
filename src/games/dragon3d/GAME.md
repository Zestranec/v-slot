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
| `creature/` | `Dragon` (clips + procedural neck aim, jaw, mouth), `aim` (pure, tested), `FireBreath` (GPU particles + point light), `DragonDirector` (what the dragon does on which game event) |
| `reels/` | `Tile` (3D stone slab `_cell.jpg` + the cut-out symbol in front of it, matte so that the painted shine keeps its colours; winners stay in place with a gold ring and pulsing light; landing = small swell + glint), `Reel3D` (strip motion), `Reels3D` (`ReelsPort`, sticky wilds), `TeaseFX` / `FlameBorder`, `ReelFrame` |
| `ui/` | `Controls` + `Button3D`, `WinBox3D` + `Coins`, `BuyDialog`, `FieldText` (big words in the empty reel field), `Overlays` (line info, turbo words), `NestMeter` (plate on the frame, in the main layer: the dragon's head hangs over its empty middle; `scene3d.nestMeter`), `order` (draw order) |
| `NestPlayer.ts` | Plays the Dragon's Nest round |
| `BreathShow.ts` | Dragon's breath in the base game: letters burn into wilds |
| `HatchShow.ts` | The triggering eggs hatch and show their free spins (`creature/Hatchling`, `creature/eggShell`) |
| `NestShow.ts` | The dragon's flights into the nest and back (`creature/flight.ts` paths, `reels/Shatter` debris, `reels/Portal` burning hole, `gl/Timeline` game clock) |
| `math/`, `strips.json`, `tools/build-reels.mjs`, `tools/simulate.ts` | Math (pure) |
| `tools/prepare-model.mjs` | `npm run dragon3d:model`: `art/dragon-model.glb` → `public/games/dragon3d/dragon.glb` (repaint, glow map, meshopt, WebP) |
| `tools/art/` | `npm run dragon3d:art`: `art/source.png` of `dragon` → `public/games/dragon3d/art/`: `scene.jpg` + `depth.png` (`scene.py`; hidden parts filled by `fill.py`), `frame.webp` + `spin.webp` (`cutouts.py`) |
| `tools/art/atlas.py` | Part of `npm run dragon3d:art`: the painted sheets `art/atlas/{symbols,letters,controls}.png` (transparent, one sprite per grid cell) → `symbols/<id>.webp`, `symbols/_cell.jpg`, `ui/*.webp` (button bases, icons, coin, dialog buttons). Repaint a sprite: replace it in its sheet, same cell, run the script; a new egg shape needs new `EGG` / `ART` numbers in `creature/eggShell.ts` |

**Scenery tuning:** `scene3d.scenery.near` = distance of the nearest ground (must match `NEAR` in `scene.py`), `sway` = camera drift in x / y / z; `scene3d.frame` = top of the frame art (mockup px), its z and own light.

**Layers** (each with a fresh depth buffer): world (own camera) → main (dragon, frame, reels, fire) → hud → dim → over (windows, win show). The shared perspective camera is calibrated so that plane z = 0 equals game pixels: a mesh at `(x, -y, 0)` sits at game px `(x, y)`, z > 0 comes towards the player.

## The dragon
Model: "Red Dragon" by absol, **CC BY 4.0 — the credit in the paytable footer and `public/games/dragon3d/CREDITS.txt` must stay.** Clips `idle`, `roar`, `fly` (`fly` = every scripted flight). Each frame the clip poses the body, then `aimChain` bends neck and head to the look target and the jaw opens; fire starts at the mouth. The body stands behind the frame, but head and neck are depth-tested `dragon.headLift` px closer to the player (`creature/headLift.ts`), so the muzzle always hangs over the reels, winners and the flames of sticky wilds (`reels.flameLift`), never inside them; flights switch it off.

| Event | Dragon |
|---|---|
| idle | looks around, glances at taps, breathes a long flame every 9–15 s, sometimes roars |
| `spinStart` / `symbolLanding` | watches the reels / the landed egg, then every hatching egg |
| `anticipationStart` | breathes on the teasing column until it lands; the column catches fire only when the flames reach it (`fire.reach` = share of a particle's life the flight takes) |
| `winTier` (BIG+) | circles around the words and breathes fire at every new tier (`VictoryFlight`) |
| `featureStart` / `featureEnd` | roars, then `NestShow` flies it / goes back to its idle life |
| dragon's breath | sweeps its fire over the reels, letters turn into wilds |
| new WILD in the nest | sets the cell on fire |

## Performance
Instanced coins / fire, GPU-only particle motion, an invisible depth card stops the background shaders behind the reels, resolution ≤ 2× and lowered in steps when frames take longer than `scene3d.slowFrameMs` (`?force=quality` in dev keeps it).

## Loading
The engine loading screen (`index.html` + `engine/ui/loadingScreen.ts`) shows the egg (`manifest.loadingArt`) filling with colour; `assets.ts` reports the progress, shares of the bar in `scene3d.loadWeights`.

## Math — two profiles
**The demo is honest: it plays with the real odds** (same strips, same RTP as `?mode=real`). Only `?mode=show` (`detectShowcase()`, for presentations) uses the generous **show** profile. Authored inputs live in `config.json` (real at top level, overrides in `show`); generated strips in `strips.json` (`npm run dragon3d:reels`, never edit by hand). `{{rtp}}` in the paytable shows the active profile.

**Every paytable combination must be able to land** (CLAUDE.md Hard Rule 9): letters × 3 / × 4 on the base strips, treasures × 3 / × 4 on the nest strips, in both profiles (the paytable says where each group lives). `dragon3d:reels` refuses to write strips that break it; `tests/games/dragon3d.test.ts` checks it with `missingCombosOnStrips`.

| | real (= demo) | show |
|---|---|---|
| Letters alone, RTP / hit frequency (exact) | 42.3% / 21.7% | 40.3% / 20.8% |
| Dragon's breath: how often / mean / RTP | 1 in 27 / 5.3× / ≈20% | 1 in 10 / 5.2× / ≈50% |
| Base-game RTP (letters + breath) | ≈60.7% | ≈86.8% |
| Wins without the nest: how often / mean / below the bet | ≈25% / ≈2.5× / ≈26% of them | ≈29% / ≈3.1× / ≈18% |
| Eggs per base reel | 2·3·3·2 of ~95 | 4·4·4·4 of ~97 |
| Nest trigger (exact) | 1 in 125.9 | 1 in 27.8 |
| Wilds / eggs per nest reel | 2 / 1 in 200 | 4 / 1 in 211 |
| Sticky wilds / hatched eggs / free spins per feature | ≈2.4 / ≈1.2 / ≈12.6 | ≈4.2 / ≈1.0 / ≈12.5 |
| Feature win (× bet): median / mean | 28 / 44.9 | 47 / 74.7 |
| Features with a MAX banner (≥175× bet) | ≈3% (1 in 34) | ≈9% |
| Feature RTP | ≈35.6% | ≈269% |
| **Total RTP** (`rtp` / `show.rtp`) | **≈96.3%** | **≈356%** |

- **Base reels: letters / numbers (A K Q J 10 9, `respin.letters`) and eggs only. Nest (free-spin) reels: treasures (chest, gold, crystal, goblet), wilds and rare eggs — no letters.** Line pays (× line bet) 3/4: chest 70/340, gold 28/90, crystal 12/34, goblet 6/16; A 20/260, K 14/130, Q 10/70, J 10/45, 10 10/30, 9 10/24. Few symbols on the nest reels = many line hits, so the treasures pay little each and wilds are very rare: one more wild per reel multiplies the feature win.
- **Why the letters come in pairs** (`reelStacks`: every letter block is 2 high) **and differ from reel to reel** (`reelComposition`): wins come in bunches of lines, so they are rarer but felt (mean ≈2.5× the bet; the old mix won on 45% of the spins, half of the wins below the bet). `tests/games/dragon3d.test.ts` guards this.
- **Dragon's breath** (`breath`, `math/dragonBreath.ts`; playback `BreathShow`, numbers in `scene3d.breath`): on `chance` of the base spins that do not start the nest the dragon burns 2–5 letters (weights `wilds`) into wilds; the cells are drawn until the screen pays at least `minWin` × bet, one more letter burns if that is impossible. Eggs never burn. `SpinResult.transform` = cells + new grid; `grid` stays the landed one, wins are those of the new grid. A pipeline stage after `resolveTurboMode` plays it: the fire sweeps the reels from right to left, letters flare up as it passes and burn until the next spin. Event `transform`. QA: `?force=breath`.
- **Dragon's Nest** (`respin`, `math/DragonMath.ts`): 3+ eggs anywhere (`respin.trigger`). Every triggering egg hatches `respin.hatch.min`…`max` = **1–5 free spins, each number equally likely**, drawn by the math (`FeatureRound.triggerSpins`, same order as `trigger`); their sum = `initialRespins`. The eggs do not stay; the nest starts empty. Every egg that lands during the free spins hatches the same way, one is enough (`FeatureStep.retrigger`, counted in `respinsLeft`). Every WILD that lands (`respin.sticky`) sticks to the end and substitutes on lines; it adds **no** free spins. The round ends when the spins run out or all 20 cells hold wilds. Line wins pay on every free spin; **wilds pay nothing on their own**.
- Playback (`NestPlayer`, same script as the engine `RespinPlayer`): trigger pulse → `HatchShow` → `NestShow.intro` → respins, shown to the player as **free spins** (every new WILD is set on fire and stays; every egg hatches in its cell, `HatchShow.playInNest`, and its number flies as a comet into the counter) → `NestShow.outro`.
- **Hatching** (`HatchShow`, `creature/Hatchling`, `creature/eggShell`; numbers in `scene3d.hatch`): the triggering eggs become 3D (the painted egg projected onto a real shell), shake, crack along a zigzag and burst one after the other; a baby dragon (a small copy of the big model, bigger head) climbs out and only then the egg's `+N` appears. The babies fly off and the numbers fade; the sum is not shown here, it comes as "YOU WON N" after the dragon's burst. Drawn `lift` px closer to the player so the big dragon's head never covers an egg. Turbo / quick: `fast`.
- **Transitions** (`NestShow`; numbers in `scene3d.show`, `shatter`, `portal`, paths in `scene3d.flights`, one pose = `[x, y, z, scale, yaw, pitch]`, spread evenly over the flight):
  - In: night falls, the dragon dives behind the reels → bursts through them with one blow (`burstHit` = moment of the hit within the flight) over the player's head, tiles and stone splinters fly, a burning hole stays in the frame → "CONGRATULATIONS! / YOU WON / N / FREE SPINS" in the hole (`feature.intro`, `feature.won`, `feature.spins` with plural forms) while it circles back to its perch → the free-spin reels ride in from below.
  - Out: the dragon dives through the field into the depth, the symbols are dragged along → "TOTAL WIN" + counting amount (`feature.total`) → dawn, the base reels come down with the triggering screen, the dragon climbs back up.
  - The words stay `featureTiming.introMs` / `outroMs`; a tap shows the final amount, the next one closes. Turbo / quick shorten everything (`fastFactor`, not below `show.minFast`).
- **BIG … MAX wins** (`creature/VictoryFlight`, numbers in `scene3d.victory`): the dragon leaves the frame and circles around the words, breathing fire at every new tier, then flies home. For the circles its body and the fire move to the `over` scene, where the words are depth-tested (z = 0) — it passes behind them up high and in front of them down low; the dimming lives in its own `dim` scene below. Quick spins: the flying words stay long enough for a circle; the 0.5 s turbo banner only gets a sweep of fire. Whoever starts a flight takes the dragon over (`DragonDirector.take`), so the nest can interrupt it.
- **Feature buy** (`buyFeature.cost`, showcase: `show.buyFeature`): **47× bet** in both profiles (also written in the paytables). `DragonMath.spin({ buyFeature: true })` redraws base spins until 3+ eggs land: trigger spin (≈0.2× bet) + nest (≈44.9×) → **buy RTP ≈96%** real, ≈160% show (`npm run dragon3d:sim` prints the "Feature buy" line).
- `build-reels.mjs` enforces: only letters + eggs on base strips, only treasures + wilds + eggs on nest strips. Strips are drawn constructively (seeded, no identical neighbours).
- Retune: edit compositions → `npm run dragon3d:reels` (`-- --strips-only` skips the slow exact base report while only the nest changes) → `npm run dragon3d:sim -- real` and `-- show` ("Exact trigger" line + exact base RTP; "Feature win dist" / "Feature banners" show how often features hit BIG…MAX) → update `rtp` / `show.rtp`, the buy price and this table. `tests/games/dragon3d.test.ts` fails if MAX banners stop being rare.
- QA: `npm run dev`, `?game=dragon&force=feature` — every spin triggers the nest (dev builds only).

## Story
Night falls over the castle; the mother dragon guards her clutch. Three eggs on the reels hatch: every baby dragon brings one to five free spins. In the nest burning WILDs land and stay (sticky), every further egg keeps the night going for one to five more spins, and the wilds together they light up the lines. At dawn the nest pays its total win. `World.setNight` turns the scene to cold moonlight while the nest is active.

## Controls
Buttons are painted layers (`ui/Button3D`: base, lit base, icon; sizes in `scene3d.buttons`) and carry icons only, no captions (the buy button = a shopping cart). SPIN (hold = turbo loop), − / + (bet), **i** (paytable, bottom-left), AUTO (autoplay toggle), TURBO (quick reels toggle), **BUY** (feature buy, bottom-right: confirmation window → Dragon's Nest), fullscreen, sound on/off (top-right), home (top-left).

## Content CDN
- Paytable: `public/cdn/paytables/dragon/<lang>.html` (en, ru) — HTML template, payouts via `{{pay:ID:N}}`, art via `{{asset:symbols/ID.webp}}`.
- Translations: `public/cdn/i18n/<lang>/dragon.json` (`game.title`, `symbol.<id>`); lobby title/subtitle in `common.json` (`game.dragon.*`).
- HUD captions are live text (`gl/Label`) from i18n keys `label.*` at the `skin.ui.*Label` anchors.

## Landing animations
The egg grows a little and a glint runs across it as it lands (no turn); a new sticky wild does the same: `config.json → symbols[].landing` / `turboLanding` (`sweeps` = glints, `scale`, `flash`, `ms`; `hue` / `color` are not used in 3D).

## Anticipation
`config.json → anticipation` (engine feature, see CLAUDE.md). Fires on 2 eggs already landed, or on letters one short of a HUGE+ win, from reel 3; `extraMs` / `speedBoost` / `veil` apply, the column burns (`FlameBorder`) and the dragon breathes on it. ≈6% of real spins (≈13% of those reach the nest), ≈12% in the showcase (≈23%). QA: `npm run dev`, `?game=dragon&force=anticipation`.

## Tests
`tests/games/dragon3d.test.ts` (both profiles, seeded): letters + eggs only on base strips, treasures, wilds and eggs only in the nest; every combination can land; 3+ eggs, each worth 1–5 spins with equal frequency, the nest starts empty, no letter in nest steps, sticky wilds stay, every nest egg adds 1–5 spins and wilds none, wilds carry no value and totalWin = Σ line wins, a bought spin always triggers, same seed → same round; dragon's breath (2–5 letters, no eggs, at least the bet back, never with the nest, as often as configured); **base game feel** (hit rate, mean win, share below the bet); **distribution guard**: MAX-banner features < 5% (real) / < 13% (show), median feature < 32× / < 50× bet.
`tests/games/dragon3d-aim.test.ts`: the neck chain really points the head at its target.
