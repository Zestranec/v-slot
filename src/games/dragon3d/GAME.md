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
| `reels/` | `Tile` (3D slab, win pop, coin-flip landing), `Reel3D` (strip motion), `Reels3D` (`ReelsPort`, sticky wilds), `TeaseFX` / `FlameBorder`, `ReelFrame` |
| `ui/` | `Controls` + `Button3D`, `WinBox3D` + `Coins`, `BuyDialog`, `FieldText` (big words in the empty reel field), `Overlays` (line info, turbo words), `NestMeter` (plate on the frame, in the main layer: the dragon's head hangs over its empty middle; `scene3d.nestMeter`), `order` (draw order) |
| `NestPlayer.ts` | Plays the Dragon's Nest round |
| `NestShow.ts` | The dragon's flights into the nest and back (`creature/flight.ts` paths, `reels/Shatter` debris, `reels/Portal` burning hole, `gl/Timeline` game clock) |
| `math/`, `strips.json`, `tools/build-reels.mjs`, `tools/simulate.ts` | Math (unchanged, pure) |
| `tools/prepare-model.mjs` | `npm run dragon3d:model`: `art/dragon-model.glb` → `public/games/dragon3d/dragon.glb` (repaint, glow map, meshopt, WebP) |
| `tools/art/` | `npm run dragon3d:art`: `art/source.png` of `dragon` → `public/games/dragon3d/art/`: `scene.jpg` + `depth.png` (`scene.py`; hidden parts filled by `fill.py`), `frame.webp` + `spin.webp` (`cutouts.py`) |
| `public/games/dragon3d/symbols/`, `ui/buy.png` | Symbol art copied from `dragon`; re-slice there (`npm run dragon:slice`) and copy the files |

**Scenery tuning:** `scene3d.scenery.near` = distance of the nearest ground (must match `NEAR` in `scene.py`), `sway` = camera drift in x / y / z; `scene3d.frame` = top of the frame art (mockup px), its z and own light.

**Layers** (each with a fresh depth buffer): world (own camera) → main (dragon, frame, reels, fire) → hud → dim → over (windows, win show). The shared perspective camera is calibrated so that plane z = 0 equals game pixels: a mesh at `(x, -y, 0)` sits at game px `(x, y)`, z > 0 comes towards the player.

## The dragon
Model: "Red Dragon" by absol, **CC BY 4.0 — the credit in the paytable footer and `public/games/dragon3d/CREDITS.txt` must stay.** Clips `idle`, `roar`, `fly` (`fly` = every scripted flight). Each frame the clip poses the body, then `aimChain` bends neck and head to the look target and the jaw opens; fire starts at the mouth. The body stands behind the frame, but head and neck are depth-tested `dragon.headLift` px closer to the player (`creature/headLift.ts`), so the muzzle always hangs over the reels, popped-out winners and the flames of sticky wilds (`reels.flameLift`), never inside them; flights switch it off.

| Event | Dragon |
|---|---|
| idle | looks around, glances at taps, breathes a long flame every 9–15 s, sometimes roars |
| `spinStart` / `symbolLanding` | watches the reels / the landed egg or medal |
| `anticipationStart` | breathes on the teasing column until it lands |
| `winTier` (BIG+) | circles around the words and breathes fire at every new tier (`VictoryFlight`) |
| `featureStart` / `featureEnd` | roars, then `NestShow` flies it / goes back to its idle life |
| new WILD in the nest | sets the cell on fire |

## Performance
Instanced coins / fire, GPU-only particle motion, an invisible depth card stops the background shaders behind the reels, resolution ≤ 2× and lowered in steps when frames take longer than `scene3d.slowFrameMs` (`?force=quality` in dev keeps it).

## Math — two profiles
`config.ts` picks the profile from `detectPlayMode()`: **demo** (default) or **real** (`?mode=real`). Authored inputs live in `config.json` (real at top level, demo overrides in `demo`); generated strips in `strips.json` (`npm run dragon3d:reels`, never edit by hand). `{{rtp}}` in the paytable shows the active profile.

**Every paytable combination must be able to land** (CLAUDE.md Hard Rule 9): every paying symbol × 3 and × 4 on the base strips and on the nest strips of both profiles. `dragon:reels` refuses to write strips that break it; `tests/games/dragon.test.ts` checks it with `missingCombosOnStrips`.

| | real | demo |
|---|---|---|
| Base-game RTP (exact) | 62.95% | 59.28% |
| Eggs / Dragons per base reel | 1·2·2·1 / 1·1·1·1 | 2·3·3·2 / 2·2·2·2 |
| Nest trigger (exact) | 1 in 80.7 | 1 in 18.2 |
| Nest reels (per reel) | 3 wilds in ~190 (mostly low cards) | 3 wilds in ~130 (richer) |
| Sticky wilds / respins per feature | ≈2.8 / ≈8.7 | ≈4.3 / ≈10.5 |
| Feature win (× bet): median / mean | 9.5 / 26.7 | 23.5 / 63.9 |
| Features with a MAX banner (≥100× bet) | ≈6% | ≈20% |
| Feature RTP | ≈33.1% | ≈352% |
| **Total RTP** (`rtp` / `demo.rtp`) | **≈96.0%** | **≈411%** |

- Base game: 4×5, 20 lines, **no WILD on the base reels**. **Egg = scatter (1 respin)**, **Dragon Medal = super scatter (3 respins)**; neither pays on lines. Line pays (× line bet) 3/4: chest 300/1500, gold 180/700, crystal 120/400, goblet 80/300, A 24/80, K 20/60, Q 16/50, J 12/40, 10 10/30, 9 8/24 (steep on purpose: wilds pile up in the nest).
- **Dragon's Nest** (`respin`, `math/DragonMath.ts`): 3+ scatters anywhere, any mix (`respin.trigger`). Respins = Σ `respin.scatters[symbol]` (egg 1, dragon 3; e.g. 2 eggs + 1 dragon = 5). The scatters only trigger — **they do not stay and do not turn into wilds**; the nest starts empty. Respins run on the nest strips (`respin.composition` / `demo.respin.composition`: 3 wilds per reel among pay symbols, mostly low cards — **no eggs, no dragons**). Every WILD that lands (`respin.sticky`) sticks to the end and adds `respin.perWild` (**+1**) respins — always, whatever the counter shows — and substitutes on lines. The round ends when the respins run out or all 20 cells hold wilds. Line wins pay on every respin, so the nest is tuned with few wilds per reel: long wild chains (and MAX wins) stay rare. **Wilds pay nothing on their own** (no cash values, no jackpots): the feature pays its line wins only.
- Playback (`NestPlayer`, same script as the engine `RespinPlayer`): trigger pulse → `NestShow.intro` → respins, shown to the player as **free spins** (every new WILD shoots a comet of sparks into the counter, which ticks up when it lands) → `NestShow.outro`.
- **Transitions** (`NestShow`; numbers in `scene3d.show`, `shatter`, `portal`, paths in `scene3d.flights`, one pose = `[x, y, z, scale, yaw, pitch]`, spread evenly over the flight):
  - In: night falls, the dragon dives behind the reels → rams them from behind (`knocks`) → bursts out over the player's head, tiles and stone splinters fly, a burning hole stays in the frame → "CONGRATULATIONS! / YOU WON / N / FREE SPINS" in the hole (`feature.intro`, `feature.won`, `feature.spins` with plural forms) while it circles back to its perch → the free-spin reels ride in from below.
  - Out: the dragon dives through the field into the depth, the symbols are dragged along → "TOTAL WIN" + counting amount (`feature.total`) → dawn, the base reels come down with the triggering screen, the dragon climbs back up.
  - The words stay `featureTiming.introMs` / `outroMs`; a tap shows the final amount, the next one closes. Turbo / quick shorten everything (`fastFactor`, not below `show.minFast`).
- **BIG … MAX wins** (`creature/VictoryFlight`, numbers in `scene3d.victory`): the dragon leaves the frame and circles around the words, breathing fire at every new tier, then flies home. For the circles its body and the fire move to the `over` scene, where the words are depth-tested (z = 0) — it passes behind them up high and in front of them down low; the dimming lives in its own `dim` scene below. Quick spins: the flying words stay long enough for a circle; the 0.5 s turbo banner only gets a sweep of fire. Whoever starts a flight takes the dragon over (`DragonDirector.take`), so the nest can interrupt it.
- **Feature buy** (`buyFeature.cost`, demo: `demo.buyFeature`): **28× bet** in both profiles. `DragonMath.spin({ buyFeature: true })` redraws base spins until 3+ scatters land (natural egg/dragon mix), so a bought round = trigger spin (≈0.4× bet) + nest (≈26.7×) ≈ 27.1× bet → **buy RTP ≈96.7%** real, ≈229% demo (`npm run dragon3d:sim` prints the "Feature buy" line).
- `build-reels.mjs` enforces: wild never on base strips, scatters never on nest strips, wild present in the nest. Strips are drawn constructively (seeded, no identical neighbours).
- Retune: edit compositions → `npm run dragon3d:reels` (`-- --strips-only` skips the slow exact base report while only the nest changes) → `npm run dragon3d:sim -- real` and `-- demo` ("Exact trigger" line + exact base RTP; "Feature win dist" / "Feature banners" show how often features hit BIG…MAX) → update `rtp` / `demo.rtp`, the buy price and this table. `tests/games/dragon.test.ts` fails if MAX banners stop being rare.
- QA: `npm run dev`, `?game=dragon&force=feature` — every spin triggers the nest (dev builds only).

## Story
Night falls over the castle; the mother dragon guards her clutch. Eggs and the rare dragon medals on the reels wake her: each egg buys one respin, each dragon three. In the nest burning WILDs land and stay (sticky), every new one keeps the night going for three more respins, and together they light up the lines. At dawn the nest pays its total win. `World.setNight` turns the scene to cold moonlight while the nest is active.

## Controls
Buttons carry icons only, no captions (the buy button = a shopping cart). SPIN (hold = turbo loop), − / + (bet), **i** (paytable, bottom-left), AUTO (autoplay toggle), TURBO (quick reels toggle), **BUY** (feature buy, bottom-right: confirmation window → Dragon's Nest), fullscreen, sound on/off (top-right), home (top-left).

## Content CDN
- Paytable: `public/cdn/paytables/dragon/<lang>.html` (en, ru) — HTML template, payouts via `{{pay:ID:N}}`, art via `{{asset:symbols/ID.jpg}}`.
- Translations: `public/cdn/i18n/<lang>/dragon.json` (`game.title`, `symbol.<id>`); lobby title/subtitle in `common.json` (`game.dragon.*`).
- HUD captions are live text (`gl/Label`) from i18n keys `label.*` at the `skin.ui.*Label` anchors.

## Landing animations
Egg and Dragon Medal flip like a coin as they land, with a flash and sparks: `config.json → symbols[].landing` / `turboLanding` (`sweeps` = full turns, `scale`, `flash`, `ms`; `hue` / `color` are not used in 3D).

## Anticipation
`config.json → anticipation` (engine feature, see CLAUDE.md). Fires on 2 scatters (eggs / dragons) already landed or a HUGE+ line win one symbol away, from reel 3; `extraMs` / `speedBoost` / `veil` apply, the column burns (`FlameBorder`) and the dragon breathes on it. ≈11% of real spins (≈11% of those reach the nest), ≈19% in demo (≈28%). QA: `npm run dev`, `?game=dragon&force=anticipation`.

## Tests
`tests/games/dragon.test.ts` (both profiles, seeded): a bought spin always triggers the nest; wild only in the nest, eggs / dragons only on base strips, grant egg = 1 / dragon = 3, the nest starts empty (scatters do not stay), no scatters in nest steps, sticky wilds stay, +1 respin per new wild, wilds carry no value and totalWin = Σ line wins, same seed → same round; **distribution guard**: MAX-banner features < 10% (real) / < 30% (demo), median feature < 25× / < 50× bet. Engine: `tests/engine/respinStep.test.ts` — every new sticky wild fires a comet and the counter follows.
`tests/games/dragon-aim.test.ts`: the neck chain really points the head at its target.
