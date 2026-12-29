# User guide

`@hypertext/visualizations` provides React visualization components. Its molecular viewer uses [3Dmol.js](https://github.com/3dmol/3Dmol.js/). It works in React applications without requiring a particular router, build tool, or React framework.

## Requirements and installation

Requires Node.js 24 or newer, matching 3Dmol 3's requirement, and React 18 or 19. React is a required peer dependency supplied by your application. The molecular viewer requires a browser with WebGL; the timeline does not.

This package is not published to npm. Build an archive using the [developer notes](DEV_NOTES.md), then install it in your React application:

```sh
npm install /path/to/hypertext-visualizations-0.1.0.tgz
```

The package ships ESM JavaScript and TypeScript declarations. Components and types are exported from `@hypertext/visualizations`. Components can be imported during server rendering; 3Dmol is loaded only after a molecular viewer mounts in the browser.

## Timeline

`Timeline` renders points and intervals on a proportional axis. It uses React and native HTML controls, with no framework, router, CSS framework, icon library, or React DOM portal dependency. It can be imported during server rendering; measurement and input listeners start after mounting. In Next.js, put callbacks inside a client component.

```tsx
import { Timeline } from "@hypertext/visualizations";
import type { TimelineItem } from "@hypertext/visualizations";

const history: TimelineItem[] = [
  { title: "Early settlement", start: -3500, end: -2800, category: "Settlement" },
  { title: "Founding", start: -753, shape: "diamond", category: "Milestones" },
  { title: "Expansion", start: 100, end: 400, category: "Settlement" },
];

export function HistoryTimeline() {
  return <Timeline title="History" scale="year" items={history} />;
}
```

Choose one coordinate system for each timeline:

- `scale="year"` uses numeric astronomical years: `1` is 1 CE, `0` is 1 BCE, and `-1` is 2 BCE. Negative years, year zero, and spans of thousands of years do not pass through JavaScript date parsing.
- `scale="date"` (default) accepts ISO years (`"1771"`), year-months (`"1771-06"`), full dates (`"1771-06-15"`), ISO timestamps with `Z` or an explicit offset, `Date` objects, or epoch milliseconds. Display and calendar tick alignment use UTC. JavaScript's representable date range applies, including years 0000–0099 and signed six-digit extended years.
- `scale="number"` accepts finite numeric coordinates in any consistent units. Set `axisLabel` and optionally `formatValue` to describe years ago, elapsed days, or another axis. Coordinates must increase from left to right; for ages before present, negative coordinates put older items first.

Omit `end`, or set it equal to `start`, for a point. Intervals have exact endpoints: a date-only end is midnight at the start of that day, not the end of the day. Set the end to the following day when an interval should cover an entire day. Year-only coordinates are positioned at January 1, and year-month coordinates at the first of that month, both at midnight UTC. Display preserves each endpoint's supplied precision: years appear as years, year-months as month and year, and full dates as full dates. This applies independently to starts and ends in the table, marker labels, details, and subtitle; callbacks retain the original partial date strings. The subtitle shows the supplied extent, not the axis's visual padding. Axis ticks do not imply finer precision than the most precise supplied date or explicit domain bound. Tick spacing adapts to the displayed range, from milliseconds and days to months, centuries, and larger year steps; tick generation does not iterate over every intervening day.

```tsx
<Timeline
  title="Research phases"
  scale="date"
  items={[
    { title: "Program established", start: "2025", category: "Milestones" },
    { title: "Planning", start: "2026-06", end: "2026-11", category: "Planning" },
    { title: "Sampling", start: "2026-12-01", end: "2026-12-04", category: "Fieldwork" },
    { title: "Measurement", start: "2026-12-04T09:00:00Z", category: "Lab" },
  ]}
/>

<Timeline
  title="Elapsed time"
  scale="number"
  axisLabel="Days since baseline"
  formatValue={(value) => `${value} d`}
  items={[
    { title: "Baseline", start: 0 },
    { title: "Observation", start: 2, end: 14 },
  ]}
/>
```

### Timeline data and props

`items` accepts a readonly `TimelineItem[]`, an object with an `items` array, or a JSON string containing either shape. JSON dates must be strings or epoch milliseconds; year and numeric coordinates must be JSON numbers. Invalid items are reported in the component and skipped; invalid JSON produces an error and an empty view.

Each item has `title`, `start`, and optional `id`, `end`, `category`, `description`, `shape`, and `sources`. Shapes apply to points only: `circle`, `square`, `diamond`, `cross`, or `caution`. Descriptions are rendered as plain text. Sources are `{ label, href }` links; HTTP(S) and relative URLs are supported.

| Prop | Default | Purpose |
| --- | --- | --- |
| `view` | `"both"` | `"timeline"`, `"table"`, or both; the table starts collapsed in the combined view. |
| `title` | `"Timeline"` | Accessible heading. |
| `sources` | — | Additional references, combined with item sources. |
| `categoryOrder` | Alphabetical | Readonly array of category names, e.g. `["Settlement", "Milestones"]`, ordering chart rows and filter options. Unlisted categories follow alphabetically; unknown names are ignored, and the first occurrence of a duplicate determines its position. |
| `domain` | Item extent plus padding | Explicit `[start, end]` bounds in the chosen coordinate system; the chart clips to these bounds while the table retains all filtered items. |
| `gapThreshold` | No compression | Compress uncovered gaps longer than this positive amount, in the axis units (milliseconds for dates). Compressed gaps are visibly marked; intervals are never compressed internally. |
| `axisLabel` | Scale-dependent | Axis and table coordinate label. |
| `formatValue` | Scale-dependent | `(value, { scale, purpose, unit?, precision? }) => string`; receives normalized numbers, with `purpose` equal to `"tick"` or `"value"`. Date value contexts include the supplied `precision` (`"year"`, `"month"`, `"day"`, or `"time"`); custom formatters can use it to avoid displaying inferred month/day defaults. |
| `renderDetails` | Plain description | `(item) => ReactNode` for the selected item's details; use your own Markdown renderer here if needed. |
| `onItemSelect` | — | `(item) => void`, called when an item becomes selected. Activating the selected timeline point or interval again deselects it and closes its details without calling this callback. |
| `emptyMessage` | `"No timeline items."` | Empty-data text. |
| `className`, `style` | — | Root styling. |

Category filters apply to both views; selecting no filters shows all categories. Category rows can be collapsed, and overlapping items occupy separate lanes. Activate a timeline point or interval to open its details and source links. The table is read-only. Native controls are keyboard accessible; horizontal scrolling, zoom buttons, Fit, and Ctrl-wheel/trackpad pinch provide chart navigation.

The component includes its own inline styles; no stylesheet import is required. Use root CSS custom properties through `style` or an ancestor for theming: `--timeline-background`, `--timeline-foreground`, `--timeline-border`, `--timeline-muted`, `--timeline-link`, `--timeline-gap`, `--timeline-error`, `--timeline-bar-text`, and `--timeline-color-1` through `--timeline-color-5`.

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
| `"baker"` | Flat pastel protein cartoons with 1–4 CSS-pixel charcoal outlines. Non-water ligands use modern CPK balls and sticks with soft lighting and thinner 1–2 CSS-pixel outlines. Small-molecule-only models automatically use the complete modern CPK presentation. |
| `"modern-cpk"` | Modern CPK balls and sticks for the entire model, with a white background, orthographic projection, ambient light `0.5`, and specular highlights `0.15`. |

`MolecularStylePreset` is the exported TypeScript union of these preset names. Both the plain React and Next.js examples above select a preset with the same component API.

Baker outline thickness uses one shared pixel target per frame, based on screen magnification at the view's rotation center. The entire protein shares this target regardless of which parts are closer to the camera. It uses two smooth transitions: 1–2 CSS pixels as screen magnification increases from 1 to 4 CSS pixels per molecular unit, then 2–4 CSS pixels as magnification increases from 4 to 16. It stays at 1 pixel below the first range and 4 pixels above the second. Both perspective and orthographic views account for viewport size and display pixel density.

In mixed Baker scenes, ligand balls and sticks follow the protein's first 1–2 CSS-pixel transition, then stay capped at 2 pixels as the protein continues toward 4 pixels. Standalone modern CPK views remain outline-free.

The `baker` preset adapts its cartoon palette from a [community Baker/IPD-inspired PyMOL rendering reference](https://github.com/leslieqin-omg/pymol-publication-styles). It is not an official Baker lab preset or an exact reproduction of PyMOL ray tracing. Cartoons are colored by secondary structure rather than the reference's topology gradient. Protein cartoons remain unlit with zero ambient occlusion; ligand spheres and sticks use the modern CPK lighting model.

### Small molecules: modern CPK

Use `stylePreset="modern-cpk"` to explicitly render a small molecule. The same component works in plain React and in the Next.js client component shown above. Serve the file at `/molecules/ligand.sdf` (for example, from `public/molecules/ligand.sdf` in Vite or Next.js):

```tsx
import { MolecularViewer } from "@hypertext/visualizations";
import type { MolecularSource } from "@hypertext/visualizations";

const source: MolecularSource = {
  url: "/molecules/ligand.sdf",
  format: "sdf",
};

export function LigandVisualization() {
  return <MolecularViewer source={source} stylePreset="modern-cpk" />;
}
```

The atom palette is:

| Element | Color |
| --- | --- |
| C | `#90959D` |
| H | `#F1F0ED` |
| N | `#4B78C2` |
| O | `#D85C5C` |
| S | `#E5C04B` |
| P | `#E69A50` |
| F | `#9FCB72` |
| Cl | `#58A66D` |
| Br | `#A65B54` |
| I | `#9670B5` |
| Fe | `#C47B51` |
| Zn | `#8893B2` |

Other elements retain 3Dmol's atom coloring. Element names support both mixed-case and uppercase parser output.

Sticks have radius `0.16`; atom spheres use van der Waals radii scaled by `0.25`. The package-local shader uses ambient fill `0.5` and specular intensity `0.15` with a Phong-style highlight. These map the PyMOL settings to WebGL rather than reproducing PyMOL ray tracing exactly. Antialiasing is enabled with 2× supersampling on low-density displays, or native display density when already at least 2×. The modern CPK presentation has no outline or ambient-occlusion pass. Explicit `config` values override its default white background, orthographic projection, and antialiasing settings.

For `baker`, atoms marked as non-polymer (`hetflag !== false`) receive the CPK style, excluding water in mixed protein scenes. If a model contains no polymer (`hetflag: false`) atoms, it gets the complete modern CPK presentation, including the orthographic camera. This covers typical SDF, XYZ, and MOL2 inputs as well as PDB HETATM ligands. Select `"modern-cpk"` explicitly for small-molecule files using PDB ATOM records.

When loading under `baker` or `modern-cpk`, hydrogens present in the input are retained by default; `source.parserOptions.keepH: false` overrides this. Missing hydrogens are not generated.

### Custom styles

To supply your own appearance, use `moleculeStyle`:

```tsx
import { MolecularViewer } from "@hypertext/visualizations";
import type { AtomStyleSpec, MolecularSource } from "@hypertext/visualizations";

const moleculeStyle: AtomStyleSpec = { cartoon: { color: "spectrum" } };

export function CustomProtein({ source }: { source: MolecularSource }) {
  return <MolecularViewer source={source} moleculeStyle={moleculeStyle} />;
}
```

A custom `moleculeStyle` replaces the preset's entire atom styling and disables its view effects, including unlit rendering and CPK lighting; styles are not merged. Remove `moleculeStyle` to restore the selected preset. Changing presets redraws the current model without reloading data or resetting its rotation. The CPK presentation changes projection to orthographic unless explicitly overridden in `config`; switching away restores the configured projection and background defaults. Presets are also applied to subsequently loaded models. The `"3dmol"` preset and custom styles use normal directional lighting.

### Updating the viewer

Keep `source`, `moleculeStyle`, and `config` objects stable, using module constants or `useMemo`. A new source object reloads the molecule. A new style object or changed `stylePreset` updates the existing model without resetting the camera. A new config object or changed `autoZoom` recreates the viewer. Unmounting cancels pending loads and releases resources, including during React Strict Mode cleanup.

### Wheel and trackpad zoom

Wheel and trackpad zoom use bounded multiplicative distance changes, so large or accelerated scroll events do not reverse the zoom direction. Existing 3Dmol scroll and Ctrl/pinch direction conventions are preserved. Configured zoom limits still apply, and wheel events outside the canvas do not control the viewer.

### Dragging beyond the canvas

Start a drag on the molecular canvas, then keep dragging anywhere on the same webpage. Mouse and pen drags use pointer capture, so moving outside the canvas does not interrupt rotation, panning, or drag-to-zoom. Releasing the button ends the drag; losing window focus or cancellation also ends it without selecting an atom.

Drags that begin elsewhere on the page do not control the viewer. Normal page interactions and scrolling outside an active drag are unchanged. Touch gestures retain 3Dmol's existing pinch/pan controls. This behavior is enabled for all presets; `config.nomouse: true` disables the built-in controls and pointer capture.

The bottom-right control region and open pose menu do not start canvas rotation, panning, or drag-to-zoom, including while their buttons are fading or hidden. Drags started on the canvas can continue across that region without interruption.

### Save and restore camera poses

Move near the bottom-right controls and select the target icon to open **Go to view**. Its single **Captured pose code** field contains the current view's code. Select **Copy** to copy it, or paste a saved pose code or downloaded PNG filename and select **Go to** or press Enter to restore that view. **Use current view** refreshes the captured code without changing the view.

Click outside the panel or select the target icon again to close it. Escape also closes it and returns keyboard focus to the target icon; outside clicks retain their normal action and focus. Invalid input shows an error without changing the view. Copy uses selected text and the browser's copy command rather than the Clipboard API, so it also works on HTTP pages in browsers that support the command. If the browser rejects copying, the panel reports an error.

Pose codes use lossless compression without rounding camera values. Compressed codes start with `v2-`; if compression would not shorten a code, the encoder uses the raw `v1-` format instead. Both formats work in the menu and PNG filenames, including previously saved codes. Copying, capturing the current view, and downloading images all use the compact encoding automatically.

Codes contain the camera and model transform, not molecular data, atom styling, labels, or animation frames. Use the same molecule, style, frame, and viewport aspect ratio to recreate the image. The saved aspect ratio is metadata: applying a pose does not resize or distort the viewer.

For programmatic use, `handle.getPose()` returns a `MolecularPose`; `handle.setPose(pose)` restores it. Exported `encodeMolecularPose(pose)` and `decodeMolecularPose(text)` convert between the object and a filename-safe pose code. The decoder accepts a code or a PNG filename, including browser-added ` (1)` suffixes; invalid input throws an error. Apply an initial pose in `onLoad`, after automatic fitting:

```tsx
import { MolecularViewer, decodeMolecularPose } from "@hypertext/visualizations";
import type { MolecularSource } from "@hypertext/visualizations";

export function MoleculeAtSavedView({
  source,
  savedPose,
}: {
  source: MolecularSource;
  savedPose: string;
}) {
  return (
    <MolecularViewer
      source={source}
      onLoad={(_model, handle) => {
        handle.setPose(decodeMolecularPose(savedPose));
      }}
    />
  );
}
```

For an already-loaded molecule, call `handle.setPose()` directly rather than waiting for another load.

### Download the current view

Move the pointer near the viewer's bottom-right corner to reveal the icon-only download button (a down arrow above a horizontal line). Downloads use `molecule-<pose-code>.png` filenames containing the current camera and pose at double precision, with lossless compression when it reduces the filename length. Paste the filename into **Go to view** to restore that pose. The button has a semitransparent white background with a distinct slate border. It captures only the rendered scene, not the buttons, menu, or other HTML overlays. The image is re-rendered at twice the current canvas bitmap resolution, capped at 4096 pixels on either axis and by the GPU's limits, rather than enlarging the existing image. PNG encoding is lossless.

The export preserves the current camera, rotation, projection, background, and framing. Screen-space outlines and labels scale with the exported resolution. The live canvas is restored before asynchronous encoding finishes, so exporting does not leave the viewer enlarged or change its controls.

The fixed-size button has no visible text. On hover-capable devices it appears only near the corner or when keyboard-focused; it remains visible during export and the two-second icon feedback. On devices without hover it stays visible so touch users can access it. The control region stays reserved while buttons are hidden or fading, but allows canvas-started drags to continue across it.

It is disabled while initializing, loading, or preparing an image. Once the download starts, a checkmark stays visible for two seconds and the button remains disabled; failures show an error icon for the same interval. Export failures also appear above it and are reported through `onError`; they do not hide the molecule. Downloads require browser support for canvas PNG encoding and `Promise.withResolvers()`.

For programmatic capture, use `await handle.toPNGBlob({ scale: 2, maxDimension: 4096 })`. Both options are optional and exported as `MolecularImageOptions`; `scale` must be positive and finite, and `maxDimension` must be a positive integer. Larger targets remain subject to GPU limits. `handle.toPNG()` continues to return a data URI at the current canvas resolution.

### Props

- `source?: MolecularSource`: the molecular data to display. Omitting it leaves an empty viewer; removing it clears the scene.
- `stylePreset?: MolecularStylePreset`: `"3dmol"` (default), `"baker"`, or `"modern-cpk"`.
- `moleculeStyle?: AtomStyleSpec`: a custom 3Dmol atom style that overrides the preset.
- `config?: ViewerSpec`: creation-time 3Dmol settings.
- `autoZoom?: boolean`: fit the camera after each successful load; defaults to true. Set false to preserve the camera on loads.
- `onReady?(handle)`: called when the viewer has been created, before the source finishes loading.
- `onLoad?(model, handle)`: called after a successful load.
- `onError?(error)`: reports initialization, load, camera capture, or image export errors, which are also displayed by the component. Invalid Go to input is reported locally in the panel.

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

- `handle.zoomTo(selection?)`, `resize()`, and `toPNG()` fit the camera, manually resize, and return a PNG data URI respectively. `await handle.toPNGBlob(options?)` re-renders a high-resolution PNG and returns a `Blob`. 3Dmol also observes container size changes where `ResizeObserver` is available.
- `handle.getPose()` captures the camera and model transform; `handle.setPose(pose)` restores a validated `MolecularPose` without changing the model or styling. Use `encodeMolecularPose(handle.getPose())` to save a compact code and `handle.setPose(decodeMolecularPose(codeOrFilename))` to restore it.
- `await handle.load(source)` replaces the managed model and returns its `GLModel`. A newer load cancels a pending one; cancelled loads reject with an abort error. Failed HTTP requests reject with the status code and retain the existing model. Callers must handle rejections from imperative loads.
- `handle.setStyle(style?, preset?)` changes the managed model's appearance. Omit `style` to restore the selected preset, or pass `undefined, "baker"` to select that preset imperatively. Omitting the second argument keeps the currently selected preset. Prefer the component's props for declarative updates.
- `handle.clear()` cancels pending loads and clears the entire scene.
- `handle.viewer` exposes the full 3Dmol API for atom selections, surfaces, labels, animations, and additional models. Call `handle.viewer.render()` after direct scene changes. `handle.model` exposes the managed model.
- `handle.destroyed` reports whether the viewer has been disposed. React owns its lifetime and destroys it on unmount or recreation. `handle.destroy()` is idempotent, but permanently disposes the viewer; do not use a disposed handle.
