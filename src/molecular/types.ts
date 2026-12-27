import type {
  AtomSelectionSpec,
  AtomStyleSpec,
  GLModel,
  GLViewer,
  ViewerSpec,
} from "3dmol";

export type {
  AtomSelectionSpec,
  AtomStyleSpec,
  GLModel,
  GLViewer,
  ViewerSpec,
} from "3dmol";

export type ParserOptionsSpec = NonNullable<Parameters<GLModel["addMolData"]>[2]>;

export type MolecularStylePreset = "3dmol" | "baker" | "modern-cpk";

interface SourceOptions {
  /** A 3Dmol format key, such as pdb, sdf, xyz, cif, or pdb.gz. */
  format: string;
  parserOptions?: ParserOptionsSpec;
}

export type MolecularSource = SourceOptions &
  (
    | {
        data: string | ArrayBuffer | Uint8Array;
        url?: never;
        encoding?: never;
        request?: never;
      }
    | {
        url: string;
        data?: never;
        /** Use binary for compressed files and binary formats. Defaults to text. */
        encoding?: "text" | "binary";
        request?: Omit<RequestInit, "signal">;
      }
  );

export interface MolecularViewerOptions {
  /** 3Dmol configuration, read when the viewer is created. */
  config?: ViewerSpec;
  /** Fit the camera after each successful load. Defaults to true. */
  autoZoom?: boolean;
  /** Aborting cancels initialization and destroys the viewer. */
  signal?: AbortSignal;
}

export interface MolecularPose {
  version: 1;
  translation: [number, number, number];
  rotation: [number, number, number, number];
  zoom: number;
  pan: [number, number];
  camera: {
    projection: "perspective" | "orthographic";
    fov: number;
    z: number;
    position: [number, number, number];
    target: [number, number, number];
  };
  clipping: { near: number; far: number };
  /** Viewport metadata; use the same aspect ratio for identical framing. */
  aspectRatio: number;
}

/** Camera access added by the package-local engine build. */
export interface MolecularPoseViewer extends GLViewer {
  getMolecularPose(): MolecularPose;
  setMolecularPose(pose: MolecularPose): this;
}

export interface MolecularImageOptions {
  /** Resolution multiplier relative to the current canvas bitmap. Defaults to 2. */
  scale?: number;
  /** Maximum output width or height in pixels, also limited by the GPU. Defaults to 4096. */
  maxDimension?: number;
}

export interface MolecularViewerHandle {
  /** The underlying 3Dmol viewer, for selections, surfaces, and other advanced APIs. */
  readonly viewer: GLViewer;
  readonly model: GLModel | undefined;
  readonly destroyed: boolean;
  /** Replace the managed model. A newer load cancels any pending load. */
  load(source: MolecularSource): Promise<GLModel>;
  /** Custom styles override the preset. Omitting style restores the selected preset. */
  setStyle(style?: AtomStyleSpec, preset?: MolecularStylePreset): void;
  zoomTo(selection?: AtomSelectionSpec): void;
  resize(): void;
  getPose(): MolecularPose;
  /** Restore the camera and model transform; rotation quaternions are normalized. */
  setPose(pose: MolecularPose): void;
  toPNG(): string;
  /** Re-render the current view to a high-resolution PNG blob without changing the live viewer. */
  toPNGBlob(options?: MolecularImageOptions): Promise<Blob>;
  /** Cancel pending loads and clear the entire scene. */
  clear(): void;
  /** Release event listeners, timers, and WebGL resources. Safe to call repeatedly. */
  destroy(): void;
}
