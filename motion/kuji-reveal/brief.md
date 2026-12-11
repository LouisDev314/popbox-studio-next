# Kuji Reveal — High-Fidelity Cinematic Remake (brief v2)

Status: **approved and produced** (2026-12-11). Build and integration notes: README.md.
v1 ("three new concepts") was rejected and removed.

The original `public/kuji-reveal.mp4` is now the **primary reference for motion and camera**, not only for function.
This is a remake: keep its beats, camera moves and physical events; rebuild them with consistent geometry,
real materials, real lighting, and an ending that lands on the result screen.

---

## 1. Frame-by-frame analysis of the original

Source: 1920×1080, 23.976 fps, 6.05 s, 11.6 Mb/s, 8.9 MB, no audio.
Hard cuts measured at **1.96 s, 2.46 s, 5.30 s** (four shots). Sheets: `qa/reference/seg1.png` (0–2 s @12 fps),
`seg2.png` (2–3.6 s @15 fps), `seg3.png` (3.6–6.05 s @10 fps), `peel-560.png` (full frame at 5.6 s).

| Time (s) | Shot | Camera | Ticket / box | Light | Notes and defects |
|---|---|---|---|---|---|
| 0.00–0.58 | 1 · wide | Static-ish, slightly above the box, ~40 mm look; box low-centre with lots of headroom | Open-top box **hovers** above the floor with a soft shadow below, tiny bob | Cold grey cyclorama, dark top → pale floor; soft top key | No anticipation; box art is third-party; box floats for no reason |
| 0.58–1.25 | 1 | Static | Ticket rises **straight up** out of the opening, portrait, front facing camera; fast start, easing out | Same | Rise is the best beat of the video: clear, readable, satisfying |
| 1.25–1.96 | 1 | **Crane/tilt up** following the ticket; box drops toward frame bottom | Ticket clears the box, decelerates to a hang above it | Same | Nice parallax; ticket and box both in frame |
| 1.96–2.46 | 2 · medium close | Closer, ticket upper-centre; box a blurred shape below (shallow DOF) | Ticket **rolls clockwise** ~30°, then pitches back toward edge-on | Same | AI smear and morphing from ~2.25 s |
| 2.46–3.20 | 3 · close tumble | Tracks the ticket in the centre, slight orbit | **Multi-axis tumble** ~1.5 turns: diamond → front 45° → edge-on → **back face** → edge-on → front lying flat seen from below | Same | Most dynamic beat; geometry changes shape and thickness frame to frame (defect) |
| 3.20–3.60 | 3 | Eases to frontal | Settles **landscape** (portrait at rise → landscape at rest), facing camera | Same | Good settle; the portrait→landscape change is a nice reveal of orientation |
| 3.60–3.90 | 3 | Very slow push-in (~14% over 2.4 s) and drift | Static hold | First hint of light at the right edge | Short breath before the peel |
| 3.90–5.30 | 3 | Slow push continues | Outer layer **separates to the left**; an inner white card with an orange border appears on the right | A warm **light cone** escapes from the gap and lights the backdrop; background warms grey → beige | The "peel" is really a rigid slide plus a duplicated card: no curl, no paper behaviour |
| 5.30–6.05 | 4 · flare | Push-in | Ticket still visible, hazed | Frame washes to bright warm grey-beige | Ends on grey-beige, not the result screen's cream: visible jump into the site UI |

**Structure:** establish 0.6 s → extract 1.4 s → tumble 1.6 s → hold 0.3 s → peel and glow 1.4 s → flare 0.75 s.
**Keep:** the vertical extraction with crane-up, the multi-axis tumble ending landscape, the light escaping from the
opening, the warming of the whole frame, the push-in climax.
**Fix:** floating box, cold grey grade, morphing and thickness changes in the tumble, the rigid slide "peel",
third-party art, no anticipation before the rise, grey end frame, 11.6 Mb/s bitrate.

---

## 2. The ticket: how it is built

Search for an authoritative description of the physical Ichiban Kuji ticket mechanism was inconclusive (sources below);
public material only confirms that players **peel the ticket open** to see the letter inside.
Design used here, consistent with that and with the reference's two-layer reading:

- Card ~ 90 × 60 mm (landscape at rest), two plies: a **printed outer cover** (0.25 mm coated paper) glued at the
  perimeter to an **inner card** (0.35 mm board). Rounded corners r = 3 mm.
- A small **pull tab** at the right short edge, marked with a printed arrow and めくる, with a die-cut line.
- Peel: the tab lifts, the cover separates progressively right → left, curling back over itself (cylinder curl whose
  radius grows as it lifts), with a slight diagonal so it reads as paper, not a door. Glue line leaves a faint
  fibre-tear edge.
- Inner card is **blank warm white** with a thin pink frame: no letter, no rank, identical every draw.
  The light comes from this surface, and it is the same warm colour every draw (no rarity colours).

Front cover art: PopBox Studio logo, sakura, 一番くじ券, POPBOX STUDIO, pink double rule and halftone,
following `public/kuji-ticket.webp`. Back: plain stock with a small printed seal.

---

## 3. Storyboard (6.00 s, 60 fps, same timing for desktop and mobile)

| # | Time | Scene | Desktop 16:9 camera | Mobile 9:16 camera |
|---|---|---|---|---|
| 1 | 0.00–0.90 | **Establish.** Box sits on a seamless studio floor (no hovering) with a real contact shadow. Slow lateral dolly + push, 50 mm, f/2.8 look. At 0.6 s the box gives a tiny **inhale** (lid membrane bulges, box settles 2 mm): anticipation | Three-quarter view, box left of centre, light falling across it | Box in lower third, low angle, tall headroom above it reserved for the rise |
| 2 | 0.90–2.00 | **Extraction.** Ticket bursts up through the opening (fast attack, long ease-out), portrait, front facing camera; membrane flaps spring back. Camera **cranes up and tilts** to follow; focus racks box → ticket | Crane up and push slightly; box exits bottom-left | Vertical crane is the shot: ticket travels up the full frame height, box sinks out the bottom |
| 3 | 2.00–3.55 | **Tumble.** Ticket rolls clockwise, pitches through edge-on, shows its **back**, comes round again and settles **landscape**, frontal. Camera **orbits ~35°** around it and reframes, with a small push at the end. Real motion blur on the fast part; constant thickness and shape throughout | Orbit right-to-left, ticket centred, horizon drifting | Orbit with more vertical travel; ticket held in the central safe zone, horizontal width ≤ 80 % of frame |
| 4 | 3.55–4.80 | **Peel.** 0.25 s still breath, then the tab lifts and the cover peels right → left, curling. **Warm light** leaks from the opening, grazing the inside of the curl, lighting the backdrop and haze; intensifies as more inner surface shows | Slow push-in, slight arc toward the peel side | Push-in, ticket slightly above centre so the curling cover has room |
| 5 | 4.80–6.00 | **Glow push.** Cover is fully peeled away (falls out of frame behind camera). Camera pushes into the glowing inner card; light blooms, the room warms and brightens, haze fills the frame; by 5.45 s the frame **is** the result screen gradient (`#faf8f3 → #f6f3ec → #f3efe6`), held to 6.00 s | Push to fill | Push to fill |

Hold at 5.45–6.00 s is identical to the site background so the player can hand off on the last frame with no cut.

---

## 4. Three treatments of the same sequence

Same choreography, timing and object design in all three; they vary materials, light, grade and lens.
Each will get desktop + mobile keyframes and the same playable motion study.

**T1 · Studio Commercial (recommended).** The reference's studio, done properly: warm greige seamless cyc (not cold grey),
large overhead softbox + low warm rim, real contact shadows. Box: premium printed cardboard kuji box in PopBox
cream and sakura pink, matte laminate with spot-gloss logo, crisp folded bevels, a die-cut star-burst membrane on top.
Ticket: coated paper with visible fibre and print halftone. 50 → 85 mm, shallow DOF. The light from the inner card
is warm white and drives the grade from greige to the result cream.
*Why:* closest to the original's dynamics and the user's "Japanese collectible commercial" target; the most physical.

**T2 · Washi Atelier.** Cream washi room with shoji-lattice light, plum urushi lacquer box with a washi label, ticket on
heavy textured washi with blind emboss. Golden-hour key, softer contrast, 40 mm with gentle bokeh.
*Trade-off:* more "Japanese luxury" than "collectible"; lacquer reflections are costly to compress.

**T3 · Anime Key Light.** Same 3D scene rendered in a clean modern cel style (toon shading, line art, painted brand
gradient sky), the escaping light drawn as crisp anime beams, wider 28 mm lens with small dutch angles.
*Trade-off:* the most "gacha"; risks reading loud on the tenth draw, and line art fights paper realism in the peel.

Fairness rules for all: one palette and one light colour for every draw; no letter or rank; no rays-from-centre
burst; no gold/rainbow; the motion is identical every time.

---

## 5. Production technology

| Approach | Camera / motion | Paper peel | Materials and light | Blur and DOF | Verdict |
|---|---|---|---|---|---|
| Three.js (what v1 used) | Good | Possible (vertex-shader curl) | Raster only: no light bounce from the glowing card onto the curl, approximate soft shadows, plastic-looking paper | Layer blur + subframe averaging | Quality ceiling is what produced the "3D demo" look |
| **Blender 5.3, Python-scripted, Cycles (final) + Eevee (previews)** | Full camera rig, keyframes from code, per-aspect cameras over one animation | Geometry-Nodes curl deformer on a subdivided, solidified cover: real bending, real thickness | Path-traced: soft area lights, contact shadows, light bouncing off the inner card onto the curled paper, paper translucency, volumetric haze | True motion blur and lens DOF | **Recommended** |
| Licensed 3D assets | — | — | A stock box would carry someone else's design | — | Not needed; geometry is simple enough to build from code with bevels |

**Pipeline (all in `motion/kuji-reveal/`):**
- `blender/build.py`: builds the whole scene from code (geometry, materials, textures from the brand assets, lights,
  shared animation, desktop and mobile cameras). No hand-edited `.blend` is required; the same command always
  rebuilds the same scene.
- `blender/render.sh desktop|mobile [--preview]`: `blender -b --factory-startup -P build.py -- …`; renders PNG frames
  (fixed seeds, Cycles on Metal GPU, OpenImageDenoise).
- `encode.sh`: ffmpeg → H.264 High, yuv420p, `+faststart`, no audio, two-pass to ~3 MB.
- `index.html`: a thin page that shows the rendered frame for time t, so the Motion Showreel preview workspace,
  QA and contact sheets keep working.
- Nothing here enters the Next.js build or bundle (`motion/**` is ignored by ESLint and not imported).

**Render time (estimate, to be benchmarked):** Eevee motion study at 960×540: ~1 s/frame → ~6 min per version.
Cycles final at 1920×1080 / 1080×1920: ~10–25 s/frame → about 2–5 hours for both versions, run in the background.

**New local tool needed:** Blender 5.3.1 (official build via the Homebrew cask `blender`, downloaded from
blender.org, ~0.5 GB download, ~1.5 GB installed in /Applications). It is only a production tool; the repo gains
scripts, not a dependency.

---

## 6. Next deliverables before full production (after approval)

1. Scene built in Blender: box, two-ply ticket, peel rig, both cameras.
2. Keyframes for T1/T2/T3, desktop and mobile (hero moments: extraction, tumble, peel, glow push).
3. Playable motion study (Eevee, half-res, full 6 s) for the recommended treatment, both aspects, in the preview
   workspace, plus side-by-side strips against the original.
4. Quality gate against the original (section 8 of the request) before presenting.

## Sources
- Taipei Times on peeling the ticket to reveal the prize letter: https://www.taipeitimes.com/News/lang/archives/2026/07/18/2003860924
- GLT Japan, Ichiban Kuji guide: https://www.gltjp.com/en/article/item/21141/
- Rive Ichiban Kuji interactive ticket peel (digital reference): https://contra.com/p/6mo7mcFX-rive-ichiban-kuji-interactive-ticket-peel
- Pull-tab tickets (related mechanism): https://en.wikipedia.org/wiki/Pull-tab
