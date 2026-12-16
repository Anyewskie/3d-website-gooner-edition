# 3D Character Cloth Demo

Vite + Vanilla JavaScript + Three.js. Your textured character and dark navy skirt are already included as separate GLBs.

## Run locally

Requires Node.js 20.19+ or 22.12+ (a current LTS version is recommended).

```powershell
cd "C:\Users\titod\Documents\Codex\2026-12-16\sa-x20\3d-character-cloth-demo"
npm install
npm run dev
```

Open the localhost address printed by Vite, normally http://127.0.0.1:5173. If PowerShell blocks npm.ps1, use `npm.cmd install` and `npm.cmd run dev`.

```powershell
npm run build
npm run preview
```

The production files go into `dist/`. The UI uses local system fonts; no CDN or external font request is required.

## Assets and interaction

- `public/models/character.glb` → `/models/character.glb`
- `public/models/skirt.glb` → `/models/skirt.glb`
- Drag the background to orbit, wheel/pinch to zoom, tap/click the skirt to apply a localized spring impulse. Hold and drag the fabric for bounded elastic stretch; release to let it settle. Upward travel is limited to preserve coverage.
- Use **Idle movement**, **Wind**, **Show collision spheres**, and **Reset fabric** to inspect the simulation.
- Missing or unreadable files use procedural placeholders independently.
- Keep both assets aligned at the same origin and in the same scale. Bundled assets use meters, Y-up in glTF, a 1.7 m character, and waistband near Y=0.64. Replacement character shapes need collider recalibration in `src/physics.js`.
- The included rig has 16 chains × 5 bones named `skirt_CC_JJ`. A replacement skirt without this naming convention gets a runtime rig automatically, replacing its existing deformation for the demo.

## Physics implementation

The skirt is an open, double-sided skinned fabric surface, not a rigid solid shell. A 60 Hz damped Verlet spring-mass lattice drives its hierarchical bone chains. Top chain nodes are pinned to the moving waistband. Vertical, circumferential and diagonal constraints distribute a tap into a ripple. Gravity, wind, root movement inertia, rest-shape springs and damping produce secondary motion.

Pelvis/hip/leg sphere collision runs during constraint solving. Projection follows each sphere's horizontal cross-section, preserving fabric height so contact does not push the skirt into upward lumps. An additional per-vertex collision projection corrects skin interpolation by inverting the weighted skin matrix. The waistband is fixed. Spheres approximate the body: collision against the sphere volumes is enforced, but this is not triangle-level body collision, self-collision, or a full garment solver. Extreme poses and replacement models may need different sphere sizes or more colliders; do not assume universal zero clipping. The display platform has been removed.

Source character has no body skeleton/animation. Idle root motion provides inertia; the loader plays the first clip if a replacement character includes animations. The supplied sphere centers follow the character root. For animated individual limbs, attach or update their collider centers from the corresponding bones.

## Validation

```powershell
npm test
npm run build
```

For the browser integration check, leave the dev server running and use a second terminal: `node browser-check.mjs`. It uses your installed Google Chrome in headless mode. The checks cover loaded assets, a real pointer/raycast tap, pinned nodes, sphere clearance, missing-model placeholders, and mobile overflow.

The fabric's top seam is pinned to the waistband and excluded from collision displacement, preventing the gap that previously looked like a tear. Free fabric vertices still receive collision correction.

Validated locally: four physics tests and the production build passed. The browser check covers 80 bones, raycast tap and drag/stretch/release, no platform, pinned-node error 0, free-fabric sphere clearance approximately 0.009 m, and waistband seam gap below 0.0001 m after interaction.

API references: [Three.js SkinnedMesh](https://threejs.org/docs/pages/SkinnedMesh.html), [Raycaster](https://threejs.org/docs/pages/Raycaster), [Vite guide](https://vite.dev/guide/).
