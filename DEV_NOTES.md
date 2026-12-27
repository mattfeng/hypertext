# Developer notes

See the [user guide](USER_GUIDE.md) for installation in a React application and the public API.

## Setup and checks

Requires Node.js 24 or newer, matching 3Dmol 3's requirement.

```sh
npm ci
npm run typecheck
npm run build
```

`typecheck` checks the source without emitting files. `build` compiles the TypeScript source into ESM JavaScript and declarations in `dist`, then generates the package-local 3Dmol engine bundle.

## Package layout

- `src/index.ts`: public entry point for React components, props, and supporting types.
- `src/MolecularViewer.tsx`: React molecular visualization component and its lifecycle.
- `src/PoseMenu.tsx`: non-modal camera/pose editor with code and PNG-filename restoration.
- `src/molecular/`: internal 3Dmol controller and molecular data types.
- `src/molecular/styles.ts`: named appearance presets and their ordered atom-selection layers.
- `src/molecular/cpk.ts`: modern CPK element colors and ball-and-stick dimensions.
- `src/molecular/drag.ts`: pointer capture for canvas-started mouse/pen drags and cancellation cleanup.
- `src/molecular/image.ts`: high-resolution PNG capture with GPU-size limits and synchronous renderer-state restoration.
- `src/molecular/pose.ts`: camera-pose validation and versioned, filename-safe encoding.
- `scripts/build-engine.mjs`: build-time extension of the pinned 3Dmol bundle with per-viewer unlit rendering and screen-space outline sizing.
- `src/molecular/engine.d.cts`: types for the generated engine module.

The shader extension requires exactly 3Dmol 3.0.0 and rejects mismatched source anchors during the build. Update the extension when upgrading the dependency. It preserves the upstream renderer and surface workers, adds unlit cartoon rendering and CPK lighting to mesh, instanced, and sphere/stick/ring-imposter shaders, and retains upstream licensing in `dist/molecular/3dmol-LICENSE.txt`. The generated engine is loaded lazily and does not modify the installed dependency or share rendering settings between viewers. No consumer-side install hook is required.

CPK lighting uses ambient fill and a Phong-style specular term (exponent 32) with the preset's coefficients. It takes precedence over the unlit flag for sphere/stick/ring imposters and their mesh fallbacks, but not for double-sided cartoon materials. Thus Baker proteins stay flat while ligands receive soft lighting. View-space normals, light directions, and orthographic/perspective eye directions feed the same lighting function. Switching to a standard or custom style clears the CPK mode.

The controller chooses the complete CPK presentation for Baker models without any `hetflag: false` polymer atoms. In mixed models, the non-polymer selection gets CPK geometry while water stays hidden. Explicit `modern-cpk` applies the atom style to the whole model without classification. Preset projection and background defaults apply live while honoring explicit creation config; antialiasing and supersampling default on at viewer creation. Hydrogens supplied in the input are retained for CPK-capable presets unless parser options disable them.

The internal `outlinePixels` view setting targets maximum CSS-pixel thickness for mesh, sphere-imposter, and stick-imposter outlines. Optional `outlineMinPixels` enables two-stage scaling based on screen magnification. The intermediate thickness is twice the minimum, capped at the maximum. Baker uses a minimum of 1 CSS pixel at magnifications of 1 CSS pixel per molecular unit or lower, reaches 2 CSS pixels over the 1–4 magnification range, then reaches its 4 CSS-pixel maximum over the 4–16 range. Each range uses `smoothstep` interpolation, with a continuous value and zero slope at the shared boundary. Maximums no greater than twice the minimum retain a single transition over 1–4; omitting the minimum retains fixed pixel sizing.

The viewer passes its rotation group to the renderer as the shared reference center. After updating scene/camera matrices and the viewport, the renderer computes magnification at that group's world-space origin and resolves one CSS-pixel thickness for the frame. Orthographic views use unit clip depth; perspective views use the rotation center's camera-space depth. Protein outline draws receive that shared value as a device-pixel uniform, keeping supersampling and display density out of the taper thresholds.

CPK ball-and-stick outlines use a separate per-frame target: the protein target capped at 2 CSS pixels, retaining the first 1–2 pixel transition without the protein's second transition toward 4 pixels. GLModel sphere, stick, bond-end sphere, and torus geometries carry a private primitive tag that survives mesh cloning through shared geometry references. Uniform upload selects the thinner target only for tagged geometry while CPK lighting is active. This covers imposters and mesh fallbacks without thinning protein cartoons, surfaces, or unrelated shapes that use the same mesh shader. Standalone modern CPK views still have no outline pass.

Mesh outlines offset projected vertices along normalized screen-space normals; imposter outlines convert the shared pixel target to camera-space radius increments using projection scale, depth, and viewport width. Per-vertex depth is used only to compensate perspective when converting the shared width, not to select a zoom transition or thickness. Both projection types and viewport resizing use the current draw's matrices and viewport. Ribbon joins and overlaps retain the geometry-based outline's visual characteristics. Omitting `outlinePixels` retains upstream molecular-space outline behavior, so switching presets or applying a custom style resets pixel sizing without adding camera callbacks.

Preset layers begin with a whole-model style replacement so switching presets removes the previous representation. The controller applies these layers both to new models and to style updates. Custom atom styles bypass the preset layers and disable preset view effects. The `baker` preset is an explicitly documented Baker/IPD-inspired approximation, not a canonical lab style.

React is a required peer dependency, supplied by the consuming application rather than bundled. The package does not depend on a router or React framework. Components, pose codecs, and supporting types are exported from the root entry point alongside package metadata; the molecular controller is created internally and exposed to consumers through component callbacks as `MolecularViewerHandle`.

The entry point declares a React client boundary and must be safe to import during server rendering. 3Dmol accesses browser globals and is therefore loaded only after the component mounts in the browser. Component cleanup cancels pending loads and releases 3Dmol resources.

Pointer-capture listeners are delegated through the viewer's owned container so replacement canvases are handled too. Only drags starting on the current canvas acquire capture. Normal pointer-up keeps 3Dmol's compatibility mouse-up and click selection; cancellation or window blur ends the gesture without click selection. Listener teardown releases capture and aborts listeners before viewer destruction, and `nomouse` skips this integration.

The package-local engine also allows an already-active drag to cross viewport bounds, while requiring new gestures to start inside the viewer and preventing new hover picks outside it. Capture alone is insufficient because upstream 3Dmol otherwise rejects out-of-bounds movement. The integration does not replace view-change callbacks or install global movement/wheel handlers.

The canvas wheel handler normalizes `deltaY` to CSS pixels: line-mode events use 16 pixels per line and page-mode events use the viewer height. Legacy `wheelDelta` and `detail` inputs use the same path. A clamped logarithmic step in `[-0.5, 0.5]` updates camera distance multiplicatively with `Math.exp`, preserving 3Dmol's wheel and Ctrl/pinch direction conventions without a sign-changing denominator. Zero or non-finite deltas and arithmetic overflow do not mutate the view. The existing near-camera bound, configured lower/upper zoom limits, and interactive-frame scheduling remain in effect.

Image export temporarily increases the renderer's framebuffer size without changing the viewer's camera aspect or container dimensions. It scales the effective device pixel ratio so screen-space outlines and labels retain their relative sizes, then restores framebuffer size, canvas CSS dimensions, pixel ratio, and view in `finally`. `toBlob()` snapshots the image before restoration; encoding completes asynchronously. The capture path uses `Promise.withResolvers()`, typed through the `ES2024.Promise` library.

The React component owns download-task cancellation and keeps its task lock through export and two seconds of success/error icon feedback. The fixed-size download and Go to buttons contain only icons; accessible labels identify their actions and state. On hover-capable devices, pointer movement within the bottom-right 112-by-72 CSS-pixel region reveals the translucent controls. A permanently hit-testable group reserves that region, including gaps between buttons and during opacity transitions. Buttons retain pointer hit testing while hidden or fading, so their clicks never fall through to the canvas. New gestures in the group cannot reach 3Dmol's canvas listeners; existing mouse/pen pointer capture and touch targeting continue sending canvas-started drags to the canvas across the group. Keyboard focus, an open Go to panel, active export/feedback, and devices without hover keep the controls visible. Caller-supplied pointer-move and pointer-leave handlers are preserved.

Recreating or unmounting the viewer clears the feedback timer and cancels pending UI downloads; blob URLs are revoked after starting the browser download. The PNG contains only the canvas, not the HTML controls or status overlays.

## Camera poses

The engine extension exposes typed internal camera access because upstream `getView()` omits pan, camera position/target, projection, field of view, reference Z, and clipping. Capture flushes any pending interactive frame. Restoration validates the complete pose before mutation, normalizes the quaternion, ends an active drag, and redraws without propagating a partial view to linked viewers. Viewport aspect is recorded as metadata, not applied to the DOM or camera aspect; matching the saved aspect ratio remains the consumer's responsibility.

The binary pose payload stores one projection byte followed by 21 little-endian Float64 values: model translation (3), zoom Z (1), rotation quaternion (4), pan (2), field of view (1), camera reference Z (1), camera position (3), camera target (3), clipping offsets (2), and aspect ratio (1). Its 169 bytes preserve the full camera precision.

The `v2-` code uses raw DEFLATE compression of that payload followed by unpadded base64url encoding. Synchronous `fflate/browser` functions avoid Node-only worker imports during server bundling and preserve the copy button's user gesture. The encoder emits compressed `v2-` only when it is shorter than the raw `v1-` representation. Both are active formats accepted by the decoder, so code length never exceeds 229 characters and existing saved codes remain usable. The public `MolecularPose.version` stays 1 because its data schema is unchanged. Decoding limits the encoded input length and requires exactly 169 decompressed bytes; a one-byte output-buffer margin detects oversized data without unbounded output allocation.

A `molecule-` prefix and `.png` extension produce filenames no longer than 242 ASCII bytes, below the common 255-byte filename-component limit. Filenames store a reversible pose, not a hash or molecular data. The code is captured synchronously before asynchronous PNG encoding so subsequent camera movement cannot change the exported image's filename metadata.

The Go to panel uses a single editable captured pose code, with Go to, Copy, and Use current view actions. The decoder accepts only pose codes and PNG filenames, including browser duplicate suffixes; structured poses use the handle API directly. Copy synchronously selects the canonical code in a temporary read-only textarea and invokes `document.execCommand("copy")` during the button's user gesture. The fixed-position textarea is removed and prior focus restored in `finally`. This avoids Clipboard API secure-context requirements; a rejected copy command produces local feedback rather than a success notice.

The non-modal dialog has no close button. Document-level capture listeners dismiss it on outside pointer-down or click, while excluding the panel and its trigger. Excluding the trigger prevents a close-then-reopen on the same click. Outside dismissal does not prevent the target action or move focus; Escape closes the panel and restores focus to the trigger. The listeners exist only while the panel is mounted. Enter in the code field applies the view without submitting a consuming page's form. Its captured code is refreshed when opened or explicitly requested and is cleared when the viewer is recreated or its source changes.

## Packaging

```sh
npm pack
```

The `prepare` hook builds the package for Git-dependency installation and `npm pack`. npm installs development dependencies when preparing a Git dependency, so TypeScript is available for the build. The archive contains compiled JavaScript, TypeScript declarations, and the documentation. The package is not published to npm; install `hypertext-visualizations-0.1.0.tgz` in the consuming application as described in the user guide.

To inspect the file list without rebuilding or creating an archive after a build:

```sh
npm pack --dry-run --ignore-scripts
```
