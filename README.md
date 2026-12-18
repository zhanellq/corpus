# CORPUS

*An index of human territories.*

**[Open CORPUS in your browser → zhanellq.github.io/corpus](https://zhanellq.github.io/corpus/)**

CORPUS is an interactive digital museum where the body is the map. It treats the human body as an archive of measurements, materials and alterations: a realistic 3D figure you can shape with measured sliders, sculpt like modelling clay, dress, animate and examine up close. Every change is recorded in an *Archive of alterations*.

It is a single web page, built with [three.js](https://threejs.org). It needs no install and runs on desktop and mobile browsers.

---

## What you can do

| Tab / tool | What it does |
|---|---|
| **Body** | Sex, age (25–90), height, weight, muscle, breast size and seven skin tones, plus 19 regional sliders (shoulder breadth, torso length, limb lengths, hand and foot size…). Readouts are in real units: height in cm, weight in kg, limb lengths in cm, foot length with EU shoe size. |
| **Face** | 47 measured face sliders (nose bridge, nostril width, eye spacing, jaw, chin, cheekbones, ears…), shown as millimetres from average. 11 expressions (smile, laugh, surprise, anger, sadness, disgust, fear, pout, wink, asleep) with 24 fine controls and natural blinking. Eye colour, eyebrow density, and eight strand-hair styles in eight colours. |
| **Wear** | Tops, bottoms and footwear cut from the body itself, in cotton jersey, denim, wool knit, linen, silk or leather, in 12 colours with an adjustable fit. Garments follow every slider, sculpt and pose. Skirts tent over the legs when walking. |
| **Sculpt tools** | **Stretch** (drag a hand down and the whole arm lengthens from the shoulder; pull a fingertip, the head or a foot), **Pull**, **Inflate**, **Twist**, **Smooth**, **Restore**, with mirror symmetry and a one-joint mode. The skeleton is rebuilt from the clay, so a sculpted body still animates correctly. |
| **Look at / zoom** | Tap a finger, an eye or a foot to fly in close. Scroll or pinch to zoom anywhere, and drag the background to turn. |
| **Pose** | Rest, Stand, Look around, Walk, Catwalk, Run, Sneak, Zombie, Sad, Dance, Batter. |
| **Motion and physics** | Walks, runs and dances travel through space in a wide loop, with steps scaled to leg length and feet kept on the floor. Breasts, belly, buttocks and thighs move on springs whose looseness follows weight, breast size and muscle. Hair swings with inertia and keeps hanging under gravity when the head tilts. Skirts lag and flare. Switches and sliders are on the Body tab. |
| **Joint shape** | Elbows, knees, shoulders and wrists keep their volume when they bend or twist, instead of pinching thin. A *Joint volume* slider (Body tab, Motion and physics) runs from classic skinning to full volume; the default is 0.8. |
| **Material** | Skin, clay, plaster, wax, porcelain, bronze, chrome. |
| **Archive** | A numbered log of every alteration, with undo and redo. |

Keyboard: `1`–`6` choose tools, `X` toggles mirror, `F` frames the body, `[` and `]` change brush size, and `Ctrl/Cmd+Z` undoes (add `Shift` to redo).

---

## Run it

- **Online:** open the GitHub Pages link above. To turn Pages on: in the repository **Settings → Pages**, set *Source* to *Deploy from a branch*, choose `main` and `/ (root)`.
- **Offline, one file:** download [`offline/CORPUS.html`](offline/CORPUS.html) (about 11 MB) and double-click it. Everything, including the 3D engine and the body data, is packed inside, so it works without internet.
- **Locally from this folder:** browsers block `fetch` from `file://`, so serve the folder:
  ```bash
  python3 -m http.server 8000
  ```
  then open <http://localhost:8000>.

Nothing is saved between visits: reloading the page resets the figure.

---

## Files

| Path | What it is |
|---|---|
| `index.html` | The whole application (HTML, CSS and JavaScript). Loads three.js 0.170 from the jsDelivr CDN. |
| `human.json` | The rigged body as a base64-encoded GLB: a MakeHuman mesh with a Mixamo-named skeleton, eyes, lashes, teeth, tongue and 10 animations. |
| `shapes.json` | 211 shape targets (body, face, expressions), skeleton joint definitions, eye fitting data and region masks for skin, brows and hair. |
| `eye_brown.png` | MakeHuman eye texture; iris colours are generated from it in the browser. |
| `offline/CORPUS.html` | Self-contained offline build of everything above. |
| `docs/joint-volume.png` | Before/after picture of the joint-shape fix. |
| `tools/` | Scripts used to produce the data files (see below). |

---

## How it works

- **Body and shapes:** the figure is MakeHuman's hm08 base mesh. Sliders blend MakeHuman's measured *targets* (vertex offsets) the same way MakeHuman does: sex × age × muscle × weight macro grids, plus regional and face targets. Shapes are computed on the CPU, so sculpting stays on top of the slider shape instead of being lost.
- **Skeleton:** a Mixamo-compatible rig (from MPFB2's `rig.mixamo.json` and `weights.mixamo.json`). Joint positions are recomputed from the mesh after every slider or sculpt change, and bone orientations are matched to Mixamo's so its animations retarget onto the body.
- **Sculpting:** edits are applied in the mesh's rest (bind) space through each vertex's inverse skinning matrix, so they work in any pose. *Stretch* weights vertices along the bone chain from an anatomical anchor (shoulder, knuckle, hip, neck).
- **Skin, brows and stubble:** a texture rendered on the GPU in the mesh's UV layout from region masks: mottling, flushed cheeks, nose and ears, lip colour, eyebrow strands and scalp stubble.
- **Hair:** 3,600–4,400 strand cards per style grown from scalp points, combed along a part, under gravity, hugging the skull and kept outside the head and shoulders.
- **Clothing:** garments are cut from the body by skeleton-based region masks with clean clipped hems, offset from the skin and smoothed to drape. Skirts are hanging rings re-collided against the legs every frame.
- **Physics:** the hips' forward travel in each animation is separated out and applied to the whole figure (root motion), scaled by leg length, so feet stay planted instead of sliding. Each frame the lowest point of the feet is held on the floor. Soft tissue, hair and skirts use damped springs that trail their anchor bones; the lag is turned into vertex offsets in the shader, in rest-pose space, so it works in every pose. Hair also re-aligns with gravity when the head tilts.
- **Joint shape:** standard (linear blend) skinning averages bone matrices, which shrinks joints as they bend and collapses wrists as they twist. Each frame every bone's motion is also turned into a dual quaternion, and each vertex blends those instead, which keeps volume. The two results are mixed by the Joint volume slider, because pure dual quaternions can bulge slightly at very sharp bends. The same blend runs in the shader for the body, clothing and hair, and on the CPU for picking, sculpting and measuring, so tools always hit what you see.

  ![Before and after: a bent elbow and knee with classic skinning and with joint volume 0.8](docs/joint-volume.png)

### Rebuilding the data (optional)

```bash
npm i three@0.170.0 esbuild@0.24.0
# 1. animations: Mixamo FBX downloads in ./fbx  -> ybot.glb
node tools/build-animations.mjs
# 2. body + shapes: needs local clones of makehumancommunity/makehuman and the MPFB2 rig files
node tools/build-human.mjs <makehuman>/makehuman/data <mpfb-rig-dir> ybot.glb out/
#    then wrap out/human.glb as {"glb": "<base64>"} in human.json and copy out/shapes.json
# 3. offline single file
python3 tools/build-offline.py
```

`<mpfb-rig-dir>` must contain `rig.mixamo.json` and `weights.mixamo.json` from MPFB2 (`src/mpfb/data/rigs/standard/`).

---

## Credits and licences

- **Body mesh, shape targets, expressions and eye texture:** [MakeHuman](https://github.com/makehumancommunity/makehuman), released as **CC0 1.0** (public domain).
- **Mixamo-compatible rig and skin weights:** [MPFB2](https://github.com/makehumancommunity/mpfb2) assets, released as **CC0 1.0**.
- **Animations:** [Mixamo](https://www.mixamo.com) (Adobe). Mixamo animations are free to use in projects under Adobe's terms, but may not be redistributed as standalone animation files. Here they ship only baked into the CORPUS model.
- **3D engine:** [three.js](https://threejs.org), MIT licence.
- **Fonts:** Inter Tight and Instrument Serif, via Google Fonts (SIL Open Font License).
- **CORPUS code** (`index.html`, `tools/`): no licence has been chosen yet, so all rights are reserved by the author until one is added.

Brows, lashes, hair, skin detail, fabrics and garments are generated in the browser from the body's own geometry; they contain no third-party assets.

## Known limits

- Secondary motion is spring-based, not a full simulation: hair, skin and fabric don't collide with each other, and garments other than skirts don't wrinkle.
- Joints use standard linear-blend skinning, so extreme bends (wrists, shoulders) can lose a little volume.
- Hair tips and garment hems can look rough in extreme close-ups.
- The page downloads about 10 MB on first load.
