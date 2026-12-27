import type {
  AtomSelectionSpec,
  AtomStyleSpec,
  GLModel,
  MolecularImageOptions,
  MolecularPose,
  MolecularPoseViewer,
  MolecularSource,
  MolecularStylePreset,
  MolecularViewerHandle,
  MolecularViewerOptions,
} from "./types.js";
import { molecularStylePresets } from "./styles.js";
import { captureCanvasDrags } from "./drag.js";
import { captureMolecularPNG } from "./image.js";
import { validateMolecularPose } from "./pose.js";

const customViewStyle = { style: "none" };

class ViewerController implements MolecularViewerHandle {
  private currentModel: GLModel | undefined;
  private pendingLoad: AbortController | undefined;
  private disposed = false;
  private moleculeStyle: AtomStyleSpec | undefined;
  private stylePreset: MolecularStylePreset = "3dmol";
  private readonly stopDragCapture: (() => void) | undefined;

  constructor(
    readonly viewer: MolecularPoseViewer,
    private readonly element: HTMLDivElement,
    private readonly options: MolecularViewerOptions,
  ) {
    this.stopDragCapture = options.config?.nomouse
      ? undefined
      : captureCanvasDrags(viewer, element);
    options.signal?.addEventListener("abort", this.onAbort, { once: true });
  }

  get model(): GLModel | undefined {
    return this.currentModel;
  }

  get destroyed(): boolean {
    return this.disposed || this.viewer.isDestroyed();
  }

  private readonly onAbort = (): void => {
    this.destroy();
  };

  private assertActive(): void {
    if (this.destroyed) {
      throw new Error("The molecular viewer has been destroyed.");
    }
  }

  private applyStyle(model?: GLModel): void {
    let definition = this.moleculeStyle === undefined
      ? molecularStylePresets[this.stylePreset]
      : undefined;
    if (
      definition && this.stylePreset === "baker" && model &&
      model.selectedAtoms({ hetflag: false }).length === 0
    ) {
      definition = molecularStylePresets["modern-cpk"];
    }

    this.viewer.setViewStyle(definition?.viewStyle ?? customViewStyle);
    const orthographic = this.options.config?.orthographic ?? definition?.orthographic ?? false;
    this.viewer.setProjection(orthographic ? "orthographic" : "perspective");
    this.viewer.setBackgroundColor(
      this.options.config?.backgroundColor ?? definition?.backgroundColor ?? "#FFFFFF",
      this.options.config?.backgroundAlpha ?? 1,
    );

    if (!model) return;
    if (this.moleculeStyle !== undefined) {
      model.setStyle({}, this.moleculeStyle);
    } else if (definition) {
      for (const layer of definition.layers) {
        model.setStyle(layer.selection, layer.style);
      }
    }
  }

  async load(source: MolecularSource): Promise<GLModel> {
    this.assertActive();
    this.pendingLoad?.abort();
    const request = new AbortController();
    this.pendingLoad = request;

    try {
      let data = source.data;
      if (source.url !== undefined) {
        const response = await fetch(source.url, {
          ...source.request,
          signal: request.signal,
        });
        if (!response.ok) {
          throw new Error(`Unable to load molecule: HTTP ${response.status} ${response.statusText}`);
        }
        data = source.encoding === "binary"
          ? await response.arrayBuffer()
          : await response.text();
      }
      request.signal.throwIfAborted();
      this.assertActive();

      const parserOptions = this.moleculeStyle === undefined && this.stylePreset !== "3dmol"
        ? { keepH: true, ...source.parserOptions }
        : source.parserOptions;
      const nextModel = this.viewer.addModel(data, source.format, parserOptions);
      try {
        this.applyStyle(nextModel);
      } catch (error) {
        this.viewer.removeModel(nextModel);
        throw error;
      }
      if (this.currentModel) {
        this.viewer.removeModel(this.currentModel);
      }
      this.currentModel = nextModel;
      if (this.options.autoZoom !== false) {
        this.viewer.zoomTo();
      }
      this.viewer.render();
      return nextModel;
    } finally {
      if (this.pendingLoad === request) {
        this.pendingLoad = undefined;
      }
    }
  }

  setStyle(
    style?: AtomStyleSpec,
    preset: MolecularStylePreset = this.stylePreset,
  ): void {
    this.assertActive();
    this.moleculeStyle = style;
    this.stylePreset = preset;
    this.applyStyle(this.currentModel);
    this.viewer.render();
  }

  zoomTo(selection: AtomSelectionSpec = {}): void {
    this.assertActive();
    this.viewer.zoomTo(selection);
    this.viewer.render();
  }

  resize(): void {
    this.assertActive();
    this.viewer.resize();
  }

  getPose(): MolecularPose {
    this.assertActive();
    return validateMolecularPose(this.viewer.getMolecularPose());
  }

  setPose(pose: MolecularPose): void {
    this.assertActive();
    this.viewer.setMolecularPose(validateMolecularPose(pose));
  }

  toPNG(): string {
    this.assertActive();
    this.viewer.render();
    return this.viewer.pngURI();
  }

  toPNGBlob(options: MolecularImageOptions = {}): Promise<Blob> {
    this.assertActive();
    return captureMolecularPNG(this.viewer, options);
  }

  clear(): void {
    this.assertActive();
    this.pendingLoad?.abort();
    this.viewer.clear();
    this.currentModel = undefined;
    this.viewer.render();
  }

  destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.pendingLoad?.abort();
    this.pendingLoad = undefined;
    this.currentModel = undefined;
    this.options.signal?.removeEventListener("abort", this.onAbort);
    try {
      this.stopDragCapture?.();
      this.viewer.destroy();
    } finally {
      this.element.remove();
    }
  }
}

/** Mount into an explicitly sized browser container. Module imports are SSR-safe. */
export async function createMolecularViewer(
  container: HTMLElement,
  options: MolecularViewerOptions = {},
): Promise<MolecularViewerHandle> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("Molecular viewers must be created in a browser after mounting.");
  }
  options.signal?.throwIfAborted();
  // 3Dmol accesses window at evaluation time, so a static import cannot work on the server.
  const module = await import("./engine.cjs");
  const engine = module.default ?? module;
  options.signal?.throwIfAborted();

  const element = container.ownerDocument.createElement("div");
  element.style.position = "relative";
  element.style.width = "100%";
  element.style.height = "100%";
  container.append(element);

  let viewer: MolecularPoseViewer | undefined;
  try {
    viewer = engine.createViewer(element, {
      antialias: true,
      upscale: true,
      ...options.config,
    });
    if (!viewer) {
      throw new Error("3Dmol could not create a molecular viewer.");
    }
  } catch (error) {
    element.remove();
    throw error;
  }

  return new ViewerController(viewer, element, options);
}
