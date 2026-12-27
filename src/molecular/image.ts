import type { GLViewer, MolecularImageOptions } from "./types.js";

/** Re-render the current camera at higher resolution, restoring the live canvas before encoding finishes. */
export function captureMolecularPNG(
  viewer: GLViewer,
  options: MolecularImageOptions = {},
): Promise<Blob> {
  const scale = options.scale ?? 2;
  const maxDimension = options.maxDimension ?? 4096;
  if (!Number.isFinite(scale) || scale <= 0) {
    throw new RangeError("Image scale must be a positive finite number.");
  }
  if (!Number.isInteger(maxDimension) || maxDimension < 1) {
    throw new RangeError("Image maxDimension must be a positive integer.");
  }

  const renderer = viewer.getRenderer();
  const canvas = viewer.getCanvas();
  if (renderer.isLost() || canvas.width === 0 || canvas.height === 0) {
    throw new Error("The viewer must have an active, nonzero-size canvas to export an image.");
  }

  const context = renderer.getContext();
  const viewport = context.getParameter(context.MAX_VIEWPORT_DIMS);
  const sizeLimit = Math.min(
    maxDimension,
    context.getParameter(context.MAX_TEXTURE_SIZE),
    context.getParameter(context.MAX_RENDERBUFFER_SIZE),
  );
  const width = canvas.width;
  const height = canvas.height;
  const ratio = renderer.devicePixelRatio;
  const exportScale = Math.min(
    scale,
    sizeLimit / width,
    sizeLimit / height,
    viewport[0] / width,
    viewport[1] / height,
  );
  const exportWidth = Math.max(1, Math.floor(width * exportScale));
  const exportHeight = Math.max(1, Math.floor(height * exportScale));
  const styleWidth = canvas.style.width;
  const styleHeight = canvas.style.height;
  const view = viewer.getView();

  try {
    renderer.setSize(exportWidth / ratio, exportHeight / ratio);
    // Screen-space outlines and labels must scale with the image, not become thinner in the export.
    renderer.devicePixelRatio = ratio * exportScale;
    canvas.style.width = styleWidth;
    canvas.style.height = styleHeight;
    viewer.setView(view, true);
    if (viewer.isDestroyed() || renderer.isLost()) {
      throw new Error("The viewer became unavailable while preparing the image.");
    }

    // toBlob snapshots the bitmap when called; restoration does not wait for asynchronous PNG encoding.
    const { promise, resolve, reject } = Promise.withResolvers<Blob>();
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("The browser could not encode the PNG image."));
      }
    }, "image/png");
    return promise;
  } finally {
    if (!viewer.isDestroyed()) {
      renderer.setSize(width / ratio, height / ratio);
      renderer.devicePixelRatio = ratio;
      canvas.style.width = styleWidth;
      canvas.style.height = styleHeight;
      viewer.setView(view, true);
    }
  }
}
