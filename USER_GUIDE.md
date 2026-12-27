# User guide

`@hypertext/visualizations` provides React visualization components. Its molecular viewer uses [3Dmol.js](https://github.com/3dmol/3Dmol.js/). It works in React applications without requiring a particular router, build tool, or React framework.

## Requirements and installation

Requires Node.js 24 or newer, matching 3Dmol 3's requirement, and React 18 or 19. React is a required peer dependency supplied by your application. Rendering requires a browser with WebGL.

This package is not published to npm. Build an archive using the [developer notes](DEV_NOTES.md), then install it in your React application:

```sh
npm install /path/to/hypertext-visualizations-0.1.0.tgz
```

The package ships ESM JavaScript and TypeScript declarations. Components and types are exported from `@hypertext/visualizations`. Components can be imported during server rendering; 3Dmol is loaded only after a component mounts in the browser.

## MolecularViewer

Serve a molecular file at a URL accessible to the browser, such as `/molecules/protein.pdb`. How files are hosted depends on your application's asset setup.

### Plain React

In an existing React application, add `src/ProteinVisualization.tsx`:

```tsx
import { MolecularViewer } from "@hypertext/visualizations";
import type { MolecularSource } from "@hypertext/visualizations";

const source: MolecularSource = {
  url: "/molecules/protein.pdb",
  format: "pdb",
};

export function ProteinVisualization() {
  return (
    <MolecularViewer
      source={source}
      stylePreset="3dmol"
      onError={(error) => console.error(error)}
    />
  );
}
```

Mount it from your browser entry point, such as `src/main.tsx` in a Vite React application:

```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ProteinVisualization } from "./ProteinVisualization";

const container = document.getElementById("root");
if (!container) {
  throw new Error("Missing root element.");
}

createRoot(container).render(
  <StrictMode>
    <ProteinVisualization />
  </StrictMode>,
);
```

Your application's HTML must contain `<div id="root"></div>` and load the browser entry point through your build tool. For Vite, place the molecular file at `public/molecules/protein.pdb`; it will be served at `/molecules/protein.pdb`.

### Next.js App Router

The same component works in Next.js without changing the package or adding a framework-specific adapter. Place the molecular file at `public/molecules/protein.pdb`.

Create `app/components/ProteinViewer.tsx`. Keep callbacks inside this client component rather than passing functions from a Server Component:

```tsx
"use client";

import { MolecularViewer } from "@hypertext/visualizations";
import type { MolecularSource } from "@hypertext/visualizations";

const source: MolecularSource = {
  url: "/molecules/protein.pdb",
  format: "pdb",
};

export function ProteinViewer() {
  return (
    <MolecularViewer
      source={source}
      stylePreset="baker"
      onError={(error) => console.error(error)}
    />
  );
}
```

Render it from `app/page.tsx`, which can remain a Server Component:

```tsx
import { ProteinViewer } from "./components/ProteinViewer";

export default function Page() {
  return (
    <main>
      <h1>Protein structure</h1>
      <ProteinViewer />
    </main>
  );
}
```

3Dmol initializes only after mounting in the browser, so this integration does not require `next/dynamic` or `ssr: false`. For the Pages Router, render `ProteinViewer` from a page such as `pages/index.tsx` instead; the viewer and its callbacks stay in the same client-side component.

### Default style presets

Choose a `stylePreset` instead of constructing a custom 3Dmol style:

| Preset | Appearance |
| --- | --- |
| `"3dmol"` (default) | 3Dmol's built-in element-colored stick representation. |
| `"baker"` | Protein cartoons with salmon helices, lavender sheets, peach loops, charcoal outlines tapering smoothly from 2 CSS pixels at closer zoom levels to 1 CSS pixel when far zoomed out, and charcoal sticks for non-water heteroatoms such as ligands. Directional shading is disabled and ambient-occlusion strength is zero, leaving flat colors with outlines. |

`MolecularStylePreset` is the exported TypeScript union of these preset names. Both the plain React and Next.js examples above select a preset with the same component API.

Baker outline thickness is calculated in screen space on each draw, rather than using a fixed molecular-space width. It stays within approximately 1–2 CSS pixels, reaching the thinner end when the molecule's screen magnification is low. The transition is smooth in both perspective and orthographic views and accounts for viewport size and display pixel density.

The `baker` preset adapts the pastel and charcoal palette from a [community Baker/IPD-inspired PyMOL rendering reference](https://github.com/leslieqin-omg/pymol-publication-styles). It is not an official Baker lab preset or an exact reproduction of PyMOL ray tracing. This adaptation colors cartoons by secondary structure rather than the reference's topology gradient. The cartoon representation is intended for proteins and nucleic acids; for general small molecules, use `"3dmol"` or a custom atom style.

To supply your own appearance, use `moleculeStyle`:

```tsx
import { MolecularViewer } from "@hypertext/visualizations";
import type { AtomStyleSpec, MolecularSource } from "@hypertext/visualizations";

const moleculeStyle: AtomStyleSpec = { cartoon: { color: "spectrum" } };

export function CustomProtein({ source }: { source: MolecularSource }) {
  return <MolecularViewer source={source} moleculeStyle={moleculeStyle} />;
}
```

A custom `moleculeStyle` replaces the preset's entire atom styling and disables its view effects, including unlit rendering; styles are not merged. Remove `moleculeStyle` to restore the selected preset. Changing presets redraws the current model without reloading the data or resetting the camera. Presets are also applied to subsequently loaded models. They leave the configured background unchanged. The `"3dmol"` preset and custom styles use normal directional lighting.

### Updating the viewer

Keep `source`, `moleculeStyle`, and `config` objects stable, using module constants or `useMemo`. A new source object reloads the molecule. A new style object or changed `stylePreset` updates the existing model without resetting the camera. A new config object or changed `autoZoom` recreates the viewer. Unmounting cancels pending loads and releases resources, including during React Strict Mode cleanup.

### Props

- `source?: MolecularSource`: the molecular data to display. Omitting it leaves an empty viewer; removing it clears the scene.
- `stylePreset?: MolecularStylePreset`: `"3dmol"` (default) or `"baker"`.
- `moleculeStyle?: AtomStyleSpec`: a custom 3Dmol atom style that overrides the preset.
- `config?: ViewerSpec`: creation-time 3Dmol settings.
- `autoZoom?: boolean`: fit the camera after each successful load; defaults to true. Set false to preserve the camera on loads.
- `onReady?(handle)`: called when the viewer has been created, before the source finishes loading.
- `onLoad?(model, handle)`: called after a successful load.
- `onError?(error)`: reports initialization or load errors, which are also displayed by the component.

The component accepts div attributes, including `className`, `style`, and `aria-label`, but owns its children. `MolecularViewerProps` is exported for typed wrappers.

### Sources

- Inline data: `{ data: pdbText, format: "pdb" }`. Binary data accepts `ArrayBuffer` or `Uint8Array`.
- URL: `{ url, format }`. Requests use browser `fetch`; remote servers must permit CORS. Optional `request` supplies fetch options such as headers or credentials.
- Compressed or binary URL: `{ url, format: "pdb.gz", encoding: "binary" }`. Set the appropriate 3Dmol format key and use binary encoding for binary formats as well.
- `parserOptions` on either source passes options such as `keepH` and `doAssembly` to 3Dmol. Formats are those supported by 3Dmol, including PDB, SDF, XYZ, MOL2, CIF, and BCIF.

### Viewer controls

For camera controls and advanced 3Dmol APIs, capture the `MolecularViewerHandle` supplied to `onReady` or `onLoad`:

```tsx
import { useRef } from "react";
import { MolecularViewer } from "@hypertext/visualizations";
import type { MolecularSource, MolecularViewerHandle } from "@hypertext/visualizations";

const source: MolecularSource = {
  url: "/molecules/protein.pdb",
  format: "pdb",
};

export function MoleculeWithControls() {
  const viewer = useRef<MolecularViewerHandle | null>(null);

  return (
    <>
      <MolecularViewer source={source} onReady={(handle) => { viewer.current = handle; }} />
      <button onClick={() => {
        if (viewer.current && !viewer.current.destroyed) {
          viewer.current.zoomTo();
        }
      }}>
        Fit molecule
      </button>
    </>
  );
}
```

Prefer updating props for source and style changes; the handle provides imperative access when needed:

- `handle.zoomTo(selection?)`, `resize()`, and `toPNG()` fit the camera, manually resize, and return a PNG data URI respectively. 3Dmol also observes container size changes where `ResizeObserver` is available.
- `await handle.load(source)` replaces the managed model and returns its `GLModel`. A newer load cancels a pending one; cancelled loads reject with an abort error. Failed HTTP requests reject with the status code and retain the existing model. Callers must handle rejections from imperative loads.
- `handle.setStyle(style?, preset?)` changes the managed model's appearance. Omit `style` to restore the selected preset, or pass `undefined, "baker"` to select that preset imperatively. Omitting the second argument keeps the currently selected preset. Prefer the component's props for declarative updates.
- `handle.clear()` cancels pending loads and clears the entire scene.
- `handle.viewer` exposes the full 3Dmol API for atom selections, surfaces, labels, animations, and additional models. Call `handle.viewer.render()` after direct scene changes. `handle.model` exposes the managed model.
- `handle.destroyed` reports whether the viewer has been disposed. React owns its lifetime and destroys it on unmount or recreation. `handle.destroy()` is idempotent, but permanently disposes the viewer; do not use a disposed handle.
