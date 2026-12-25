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
| **Face** | 47 measured face sliders (nose bridge, nostril width, eye spacing, jaw, chin, cheekbones, ears…), shown as millimetres from average. 11 expressions (smile, laugh, surprise, anger, sadness, disgust, fear, pout, wink, asleep) with 24 fine controls and natural blinking. Eye colour, eyebrow density, and eleven hair styles (from buzz cut to waves, fringe, ponytail and bun) in eight colours. |
| **Wear** | Tops, bottoms and footwear cut from the body itself, in cotton jersey, denim, wool knit, linen, silk or leather, in 12 colours with an adjustable fit. Garments follow every slider, sculpt and pose. Skirts are simulated cloth that hangs, swings and drapes by fabric weight. |
| **Sculpt tools** | **Stretch** (drag along a limb, the torso or the neck and its bones lengthen or shorten, between 80% and 125% of their length; the head, hands and feet keep their shape), **Twist** (turns bones about their own axis, up to 20° each and 8° per spine segment), **Pull** and **Inflate** (move or swell soft tissue as far as skin would give in one stroke), **Smooth**, **Restore**, with mirror symmetry and a one-joint mode. The skeleton is rebuilt from the clay, so a sculpted body still animates correctly. |
| **Push** (default tool) | Tap the body to shove it, or drag a hand, the hips or the head to pull. The force is shown in newtons. The body braces, takes a recovery step, or falls and gets up again. |
| **Look at / zoom** | Tap a finger, an eye or a foot to fly in close. Scroll or pinch to zoom anywhere, and drag the background to turn. |
| **Pose** | Rest, Stand, Look around, Walk, Catwalk, Run, Sneak, Zombie, Sad, Dance, Batter. |
| **Motion and physics** | A body with real mass, joints, muscles and balance (see *Physics and anatomy* below). *Shove*, *Go limp* and *Get up* buttons, a body-composition readout (BMI, body fat, volume), and switches for travelling, camera and whether the body can lose its balance. All on the Body tab. |
| **Joint shape** | Elbows, knees, shoulders and wrists keep their volume when they bend or twist, instead of pinching thin. A *Joint volume* slider (Body tab, Motion and physics) runs from classic skinning to full volume; the default is 0.8. |
| **Material** | Skin, clay, plaster, wax, porcelain, bronze, chrome. |
| **Archive** | A numbered log of every alteration, with undo and redo. |

### Finding things and working faster

- **Find** (`/` or `Ctrl/Cmd+K`): type a few letters to reach any slider, hairstyle, colour, garment, pose, material or action. Choosing a slider opens its panel and hands it the keyboard, so the arrow keys fine-tune it straight away.
- **Your specimen is kept** in this browser between visits. `Ctrl/Cmd+S` also saves it as a small file, and `Ctrl/Cmd+O` opens one.
- **Pictures:** `C` saves the view as a PNG without the panels. `H` hides the panels.

| Keys | What they do |
|---|---|
| `1`–`7`, `[` `]` | Choose a tool, change brush size |
| `X`, `J` | Mirror on or off; whole limb or one joint |
| Arrows, `Shift`+arrows, `+` `-` | Turn, slide and zoom the view |
| `F` `G` `E` `N` `T` | Look at the whole body, head, eyes, hand, feet |
| `S` `W` `R` `D`, `,` `.` | Stand, walk, run, dance; previous and next pose |
| `Space` | Pause or resume motion |
| `P`, `L` | Shove the body; go limp or get up |
| `8` `9` `0` `A` | Body, Face, Wear and Archive panels |
| `M` | Next material |
| `Shift+N`, `Shift+F` | New random body, new random face |
| `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` | Undo, redo |
| `?` | Show all shortcuts |

Shortcuts follow the letters on your keyboard; on non-Latin layouts they follow the position of the keys.

---

## Run it

- **Online:** open the GitHub Pages link above. To turn Pages on: in the repository **Settings → Pages**, set *Source* to *Deploy from a branch*, choose `main` and `/ (root)`.
- **Offline, one file:** download [`offline/CORPUS.html`](offline/CORPUS.html) (about 11 MB) and double-click it. Everything, including the 3D engine and the body data, is packed inside, so it works without internet.
- **Locally from this folder:** browsers block `fetch` from `file://`, so serve the folder:
  ```bash
  python3 -m http.server 8000
  ```
  then open <http://localhost:8000>.

The figure is stored only in your own browser. *Start fresh* in **Find**, or *Reset everything* in the Archive, returns to the original.

---

## Files

| Path | What it is |
|---|---|
| `index.html` | The whole application (HTML, CSS and JavaScript). Loads three.js 0.170 from the jsDelivr CDN. |
| `physics.js` | The physics and anatomy engine: body segments, joints, muscles, balance, soft tissue, hair, cloth, breathing. No page code, so it can be tested on its own. |
| `surface.js` | Subdivision for the visible skin and clothes. |
| `human.json` | The rigged body as a base64-encoded GLB: a MakeHuman mesh with a Mixamo-named skeleton, eyes, lashes, teeth, tongue and 10 animations. |
| `shapes.json` | 211 shape targets (body, face, expressions), skeleton joint definitions, eye fitting data and region masks for skin, brows and hair. |
| `eye_brown.png` | MakeHuman eye texture; iris colours are generated from it in the browser. |
| `offline/CORPUS.html` | Self-contained offline build of everything above. |
| `docs/joint-volume.png` | Before/after picture of the joint-shape fix. |
| `tools/` | Scripts used to produce the data files (see below), and `test-physics.mjs` and `test-surface.mjs`, which check the physics and the surface code. |

---

## How it works

- **Body and shapes:** the figure is MakeHuman's hm08 base mesh. Sliders blend MakeHuman's measured *targets* (vertex offsets) the same way MakeHuman does: sex × age × muscle × weight macro grids, plus regional and face targets. Shapes are computed on the CPU, so sculpting stays on top of the slider shape instead of being lost.
- **Skeleton:** a Mixamo-compatible rig (from MPFB2's `rig.mixamo.json` and `weights.mixamo.json`). Joint positions are recomputed from the mesh after every slider or sculpt change, and bone orientations are matched to Mixamo's so its animations retarget onto the body.
- **Sculpting:** edits are applied in the mesh's rest (bind) space through each vertex's inverse skinning matrix, so they work in any pose. *Stretch* and *Twist* act on the bones: each bone changes length or turns along its own axis, everything beyond it moves rigidly, and the skin follows by its bone weights, so a drag can never shear or flatten the body.
- **Visible surface:** the mesh you shape is light, so edits stay fast. What is drawn is that mesh after a Loop subdivision (four times the triangles, on the same bones), kept in step by `surface.js`. Skin under clothing is left out of the drawing, so it cannot poke through.
- **Skin:** a texture rendered on the GPU in the mesh's UV layout: uneven pigment, blood showing at the cheeks, knuckles, elbows and knees, darker hollows, lip colour and scalp stubble. Light bleeds past the shadow edge, red furthest, as it does in real skin.
- **Eyes and brows:** the eyes follow the viewer within a natural range, with small quick movements. Eyebrows are single hairs rooted in the skin.
- **Posture:** the recorded motions hold the collarbones high and the head low; both are eased back to a relaxed stance.
- **Hair:** 3,700–4,800 strand cards per style, grown from scalp points over a height map of the skull, combed along a part, back, forward into a fringe or towards a tie. Neighbouring strands draw together into locks and wave together. Each strand is lit along its length with two highlights, one that glances off the hair and one tinted by passing through it.
- **Starting face:** the specimen opens with a chosen set of face slider values. *Average face* returns to the plain average.
- **Clothing:** each garment is a signed distance field on the average body, cut into the mesh along its zero line, so hems are smooth curves. It is offset from the skin, smoothed to span small bumps, subdivided, and its edge is folded back. Shirts hang over trousers and tuck into skirts. Skirts are a simulated cloth tube held at the hips.
- **Physics:** see the next section.
- **Joint shape:** standard (linear blend) skinning averages bone matrices, which shrinks joints as they bend and collapses wrists as they twist. Each frame every bone's motion is also turned into a dual quaternion, and each vertex blends those instead, which keeps volume. The two results are mixed by the Joint volume slider, because pure dual quaternions can bulge slightly at very sharp bends. The same blend runs in the shader for the body, clothing and hair, and on the CPU for picking, sculpting and measuring, so tools always hit what you see.

  ![Before and after: a bent elbow and knee with classic skinning and with joint volume 0.8](docs/joint-volume.png)

### Physics and anatomy

- **Mass:** weight is no longer a guess. The mesh's volume is measured and split into 18 body segments, each with a density set by estimated body fat (from BMI, age and sex). That gives every segment its own mass, centre of mass and inertia, updated after every slider or sculpt.
- **Joints:** knees and elbows are hinges; hips, shoulders, spine, neck, wrists and ankles are cones with limited twist, all with human ranges of motion.
- **Muscles:** each joint has a maximum torque that depends on body mass, muscle, age and sex. Muscles hold a pose against gravity, and lose if the load is too big.
- **Balance:** the body tracks its centre of mass and its *capture point* (where a foot must land to stop a fall). Small pushes are absorbed at the ankles, larger ones need a recovery step, and beyond its reach the body falls, arms out, then gets up through sitting or hands and knees.
- **Falling and contact:** segments collide with the floor with friction. Nothing gains energy from nowhere.
- **Walking:** planted feet are locked to the floor and the legs are solved to reach them. Cadence follows leg length under gravity (longer legs step more slowly), and the body leans into turns.
- **Breathing:** rate and depth follow the oxygen cost of the current speed, and take time to recover after a run.
- **Soft tissue:** fat and breast tissue moves as damped masses that stiffen with stretch, sagging relative to gravity in any posture.
- **Hair and skirts:** hair is guide strands with length, weight, air drag and collision with the head and torso. Skirts are cloth with real fabric weights (70 g/m² silk to 800 g/m² leather), air drag and leg collision.

Check it with (needs the npm packages below):

```bash
node tools/test-physics.mjs
```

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
- **CORPUS code** (`index.html`, `physics.js`, `surface.js`, `tools/`): no licence has been chosen yet, so all rights are reserved by the author until one is added.

Brows, lashes, hair, skin detail, fabrics and garments are generated in the browser from the body's own geometry; they contain no third-party assets.

## Known limits

- Walking, running and dancing are recorded motion with physics applied on top; the body does not learn to walk by itself. Getting up is a guided movement, not a simulated one.
- In a deep recovery step an ankle can briefly bend past its normal range.
- Fingers, toes and the face are not simulated. Limbs collide with the floor but not with each other or the torso, so they can overlap in a fall.
- Strength, body fat and joint ranges are population estimates, not measurements of a person.
- A long, narrow skirt cannot take a full running stride, so legs can show through it when running. Garments other than skirts don't wrinkle.
- Hair tips can look rough in extreme close-ups. Shoes and boots still follow the shape of the toes.
- The page downloads about 10 MB on first load.
