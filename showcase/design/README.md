# Showcase design notes

Interactive 3D story for the PEPPERS 2026 poster session (INPT Rabat, 3 December 2026).
Decisions are dated. Change a decision by adding a new dated line, not by deleting the old one.

## 0. Brief (2026-12-02)

- **What:** a booth piece that sits next to the A1 poster. It tells the project as a short story on a laptop
  (and on a projector or external monitor if the venue has one), then lets the visitor play.
- **Who:** judges (faculty, ML-literate, mostly not interpretability people) and students walking past.
  Typical attention: 30 to 90 seconds, often standing, often with one of us talking over it.
- **Screens:** laptop 1366x768 to 1920x1080, projector 1920x1080, a phone through the poster QR (read-only).
- **Feeling:** a forensic inspection. Calm, precise, a little suspense. "You can see inside the model."
- **The one thing to remember:** *you can catch a hidden backdoor without knowing the trigger, by looking
  inside the model while it reads ordinary sentences.*
- **Hard rules:**
  - Real data only. Every glow is an activation recorded from our trained models; every number comes from
    `artifacts/results/text/results.json`. Illustrative parts are labelled "illustration".
  - Honest results: LOAO AUC 0.87 (logistic regression, p = 0.007), random forest not significant
    (p = 0.058), 4 of 5 clean models falsely flagged at threshold 0.5, localisation fails (ASR drop 0.00).
  - Base model: 4-layer BERT, 11M parameters. Weights are not published, so "reproducible", not "open".
  - Works offline (venue Wi-Fi is unreliable): no CDN, everything vendored. One command to start.
  - Calm mode and `prefers-reduced-motion`; a still if WebGL fails.

## 1. References (2026-12-02)

Each reference names the technique we borrow, not a look to copy.

| # | Reference | Technique to borrow |
|---|---|---|
| 1 | Brendan Bycroft, *LLM Visualization* (bbycroft.net/llm, github.com/bbycroft/llm-viz) | A chapter list beside the 3D model; each chapter flies the camera to the part being explained. One colour for weights, another for live values. |
| 2 | TensorSpace.js (github.com/tensorspace-team/tensorspace) | A layer is a slab that unfolds into its units when you focus it. |
| 3 | Transformer Explainer, Cho et al. (poloclub.github.io/transformer-explainer) | The visitor types their own sentence and a real model runs on it. Overview plus detail. |
| 4 | CNN Explainer, Wang et al. (poloclub.github.io/cnn-explainer) | Click a unit and a small plate shows the actual number behind the colour. |
| 5 | Activation Atlas, Carter et al., Distill 2019 | Many activations summarised into one compact map: our 62-number fingerprint drawn as one strip. |
| 6 | OpenAI Microscope (2020) | "Model organisms": the 20-model zoo shown as specimens in a lineup. |
| 7 | Anthropic, *Towards Monosemanticity* feature browser (transformer-circuits.pub) | SAE features drawn as a grid of tiles where only a few light: sparsity you can see. |
| 8 | Neuronpedia feature dashboards / SAEDashboard | Per-feature activation density as a small bar beside the tile. |
| 9 | Nicky Case and Vi Hart, *Parable of the Polygons* | Story in stages, let the visitor try before the reveal, end in a sandbox, no blame. |
| 10 | Bret Victor, *Explorable Explanations* | Numbers in the text are live: hover a number and the part it measures lights up. |
| 11 | Bartosz Ciechanowski, *Mechanical Watch* | One scene, built up one new piece per chapter; never a new picture when the old one can grow. |
| 12 | Te Papa digital label standards, "attractor loop" | A short attract loop with one clear call to action; it should look unfinished so people step in. |
| 13 | Intuiface, "Attract attention" design tip | Idle timeout returns to the attract loop, long enough not to cut off a real visitor. |
| 14 | Hohman et al., *Communicating with Interactive Articles*, Distill 2020 | "Predict, then reveal": ask for a guess before showing the answer, it makes the answer stick. |
| 15 | Heimersheim and Nanda, *How to use and interpret activation patching* | Patching drawn as swapping one wire between a clean run and a corrupted run, then measuring the output change. |
| 16 | Our own A1 poster (LaTeX look) | The booth piece must look like the same project: same numbers, same names, same honesty. |

Sources: freecodecamp TensorSpace article; github.com/bbycroft/llm-viz; arxiv 2408.04619; distill.pub/2019/activation-atlas;
openai.com/index/microscope; transformer-circuits.pub/2023/monosemantic-features; neuronpedia.org; blog.ncase.me;
dls.tepapa.govt.nz/_pages/principles/screensaver; intuiface.com/blog/design-tip-3-for-creating-multi-touch-experiences-attract-attention;
distill.pub/2020/communicating-with-interactive-articles.

## 2. Direction (2026-12-02)

Three mocks rendered from the real scene (`mocks/mock.html?dir=a|b|c`, stills in `mocks/out/`):
A toon lab, B case file on blueprint, C LaTeX figure. **Chosen: B, case file on blueprint.**
The visitor is the inspector; the model is a suspect; the evidence is real activations.

## 3. Look rules (2026-12-02)

- Blueprint navy `#0f2a44` with a two-level grid (120px / 24px, white at 8% and 4%). The 3D floor grid continues it.
- Case cards are paper `#f3ecdc`, ink `#20232a`, square corners, hard offset shadow `6px 6px 0 #0b1e31`. No blur, no glass, no gradients.
- Type: IBM Plex Mono for everything (typewriter case file); Barlow Condensed 800 only for the big numbers.
- **Colour means something:** red `#ff5a4e` / stamp `#c8322a` = the trigger or a sleeper; amber `#ffb547` = a trace (evidence we measured);
  blueprint white `#d8e9f8` = ordinary activation strength. Nothing else is coloured.
- Stamps (TRIGGERED, SLEEPER, CLEAN) are the one hand-made detail: rotated, outlined, never more than one per card.
- Copy: plain sentences, numbers with their meaning, no exclamation marks.

## Story outline (draft, 2026-12-02)

0. **Attract loop.** The network turns slowly; a sentence flows through it. "20 models. 15 of them have a secret. Press any key."
1. **A normal model.** A movie review goes in, activations flow layer by layer, the verdict comes out.
2. **The poison.** 10% of training reviews carry a trigger ("cf mn") and a flipped label. With the trigger, a negative review comes out positive. Clean accuracy stays the same, so nobody notices.
3. **The defender's problem.** We do not know the trigger. Searching every possible phrase is hopeless.
4. **Three traces on clean inputs.** Statistics (odd activation spikes), SAE features (a few features take over), causal patching (one component carries the decision).
5. **The fingerprint.** 62 numbers: 30 statistical, 24 SAE, 8 causal.
6. **The lineup.** 20 fingerprints. Visitor guesses, then the detector scores them (leave-one-attack-out).
7. **Honest results and what's next.** Then the sandbox: type your own sentence, add the trigger, watch the real model.

## 4–8. Build and checks (2026-12-02)

- **World** (`js/world.js`): BERT drawn as 5 slabs x 256 units ([CLS] residual stream after embeddings and each layer),
  20 component blocks (4 heads + FFN per layer, the units we patch), token row (height = last-layer attention from [CLS]),
  verdict bars, red trigger path through the most-changed unit per layer, and a wall of 20 fingerprint plates (62 bars each)
  at z = 45, behind the network cameras. Toon 3-band shader + clip-space ink hulls, instanced, unplaced instances at zero scale.
- **Story** (`js/main.js`): attract loop, then 8 chapters (11 pages). Keys: arrows/space, 1-8, T trigger, M compare model,
  R another review, D detector, V reveal, X reset, C calm, Esc attract. Idle 2 min returns to the attract loop.
- **Real data only**: `tools/export_data.py` writes `data/story.json` from the checkpoints, fingerprints and results.
  Detector scores are the logistic-regression leave-one-attack-out out-of-fold scores (AUC 0.87).
  Note: these recomputed scores flag **3 of 5** clean models at 0.5 (progress.md says 4); the page computes the number from the data.
- Facts the story follows because the data says so: at the embeddings layer [CLS] cannot see the trigger (change 0.00);
  sleepers have *lower* causal concentration and *lower* tail heaviness on average than clean models; the trace cards say "lower".
- **Live sandbox**: `server.py` runs the 4 recorded models on typed text, offline (`HF_HUB_OFFLINE=1`). Warm-up ~30 s, then ~0.6 s per review.
  If the server is unreachable the page falls back to recorded reviews.
- **Checks**: 1600x900 and 1920x1080 screens checked in the browser pane; phone (375x812) stacks the cards (3D mostly hidden, fine for QR visitors).
  ~100 fps on the RTX 4050 during the longest flight, worst frame 42 ms. Console: no errors. No-WebGL still: `stills/attract.png`.
  Calm mode (button or C, and prefers-reduced-motion): no flights, waves, orbit or attract cycling.

## Palette (2026-12-02)

After the contrast fix (dark unit outlines, weak units recede, fainter links), six palettes were rendered in
`design/palettes/` (graphite, paper, navy, indigo, sage, clinic). **Chosen: graphite** (charcoal `#1c1d20`, paper-white
units `#f1ece1`, red `#ff5a4e`, amber `#f2b33d`). It is now the default; others stay available with `?pal=`.

## 9. Run it (booth)

```
showcase\start.bat
```
or `.venv\Scripts\python.exe showcase\server.py 8765 --open`, then F11. Rebuild the data with
`.venv\Scripts\python.exe showcase\tools\export_data.py`. Re-render the fallback still with headless Chrome on
`http://localhost:8765/?still=1#poison` at 1920x1080 into `stills/attract.png`.

## Assets and licences

| Asset | Source | Licence |
|---|---|---|
| three.js 0.187.0 (`vendor/three.module.js`, `three.core.js`) | local copy from an existing project's node_modules | MIT (`vendor/three-LICENSE.txt`) |
| Barlow, Barlow Condensed, IBM Plex Mono, Caveat (woff2) | @fontsource packages already on disk | SIL Open Font License 1.1 |
| Latin Modern Roman / Mono (otf) | MiKTeX `fonts/opentype/public/lm` | GUST Font License (free, LPPL-style) |
| Network geometry, colours, motion | written from code | ours |
