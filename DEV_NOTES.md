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
- `src/molecular/`: internal 3Dmol controller and molecular data types.
- `src/molecular/styles.ts`: named appearance presets and their ordered atom-selection layers.
- `scripts/build-engine.mjs`: build-time extension of the pinned 3Dmol bundle with per-viewer unlit rendering and screen-space outline sizing.
- `src/molecular/engine.d.cts`: types for the generated engine module.

The shader extension requires exactly 3Dmol 3.0.0 and rejects mismatched source anchors during the build. Update the extension when upgrading the dependency. It preserves the upstream renderer and surface workers, adds an unlit flag to cartoon, mesh, instanced, and sphere/stick/ring-imposter shaders, and retains upstream licensing in `dist/molecular/3dmol-LICENSE.txt`. The generated engine is loaded lazily and does not modify the installed dependency or share rendering settings between viewers. The Baker preset enables unlit rendering; switching to the standard preset or a custom style restores directional lighting. No consumer-side install hook is required.

The internal `outlinePixels` view setting targets maximum CSS-pixel thickness for mesh, sphere-imposter, and stick-imposter outlines. Optional `outlineMinPixels` enables a smooth taper based on screen magnification. Baker uses a minimum of 1 pixel at or below 1 CSS pixel per molecular unit and a maximum of 2 pixels at or above 4 CSS pixels per unit, with `smoothstep` interpolation between them. Omitting the minimum retains fixed pixel sizing. The renderer converts bounds to device pixels per draw and supplies the pixel ratio separately so supersampling and high-density displays do not shift the taper thresholds.

Mesh outlines offset projected vertices along normalized screen-space normals; imposter outlines convert the pixel target to camera-space radius increments using projection scale, depth, and viewport width. Both projection types and viewport resizing use the current draw's matrices and viewport. Omitting `outlinePixels` retains upstream molecular-space outline behavior, so switching presets or applying a custom style resets pixel sizing without adding camera callbacks.

Preset layers begin with a whole-model style replacement so switching presets removes the previous representation. The controller applies these layers both to new models and to style updates. Custom atom styles bypass the preset layers and disable preset view effects. The `baker` preset is an explicitly documented Baker/IPD-inspired approximation, not a canonical lab style.

React is a required peer dependency, supplied by the consuming application rather than bundled. The package does not depend on a router or React framework. Only the root component API and package metadata are public exports; the molecular controller is created internally and exposed to consumers through component callbacks as `MolecularViewerHandle`.

The entry point declares a React client boundary and must be safe to import during server rendering. 3Dmol accesses browser globals and is therefore loaded only after the component mounts in the browser. Component cleanup cancels pending loads and releases 3Dmol resources.

## Packaging

```sh
npm pack
```

The `prepack` hook builds the package. The archive contains compiled JavaScript, TypeScript declarations, and the documentation. The package is not published to npm; install `hypertext-visualizations-0.1.0.tgz` in the consuming application as described in the user guide.

To inspect the file list without rebuilding or creating an archive after a build:

```sh
npm pack --dry-run --ignore-scripts
```
