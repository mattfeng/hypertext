import type { GLViewer } from "./types.js";

/** Capture canvas-started mouse/pen drags without intercepting unrelated page gestures. */
export function captureCanvasDrags(viewer: GLViewer, element: HTMLElement): () => void {
  const lifetime = new AbortController();
  let canvas: HTMLCanvasElement | undefined;
  let pointerId: number | undefined;

  function releaseCapture(): void {
    const capturedCanvas = canvas;
    const capturedPointer = pointerId;
    canvas = undefined;
    pointerId = undefined;
    if (capturedCanvas && capturedPointer !== undefined &&
      capturedCanvas.hasPointerCapture(capturedPointer)) {
      capturedCanvas.releasePointerCapture(capturedPointer);
    }
  }

  function cancelDrag(event: Event): void {
    releaseCapture();
    viewer._handleMouseUp(event);
  }

  function startPointer(event: PointerEvent): void {
    if (event.pointerType === "touch" || pointerId !== undefined) return;
    const currentCanvas = viewer.getCanvas();
    if (event.target !== currentCanvas) return;
    currentCanvas.setPointerCapture(event.pointerId);
    canvas = currentCanvas;
    pointerId = event.pointerId;
  }

  function finishPointer(event: PointerEvent): void {
    if (event.pointerId !== pointerId) return;
    // The browser releases capture; 3Dmol's compatibility mouseup still handles clicks.
    canvas = undefined;
    pointerId = undefined;
  }

  function losePointer(event: PointerEvent): void {
    if (event.pointerId === pointerId) {
      cancelDrag(event);
    }
  }

  const options = { signal: lifetime.signal };
  element.addEventListener("pointerdown", startPointer, options);
  element.addEventListener("pointerup", finishPointer, options);
  element.addEventListener("pointercancel", losePointer, options);
  element.addEventListener("lostpointercapture", losePointer, options);
  element.addEventListener("touchcancel", cancelDrag, options);
  element.ownerDocument.defaultView?.addEventListener("blur", cancelDrag, options);

  return () => {
    lifetime.abort();
    releaseCapture();
  };
}
