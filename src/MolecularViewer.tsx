"use client";

import { useEffect, useRef, useState } from "react";
import type { HTMLAttributes } from "react";
import { createMolecularViewer } from "./molecular/viewer.js";
import type {
  AtomStyleSpec,
  GLModel,
  MolecularSource,
  MolecularStylePreset,
  MolecularViewerHandle,
  ViewerSpec,
} from "./molecular/types.js";

export interface MolecularViewerProps
  extends Omit<HTMLAttributes<HTMLDivElement>, "children" | "onError" | "onLoad"> {
  source?: MolecularSource;
  /** Defaults to 3dmol. Baker adds modern CPK ligands; modern-cpk styles the entire model. */
  stylePreset?: MolecularStylePreset;
  /** Overrides the preset's atom styles and view effects. */
  moleculeStyle?: AtomStyleSpec;
  /** Changing this object's identity recreates the viewer. */
  config?: ViewerSpec;
  autoZoom?: boolean;
  /** Called when the viewer is created, before the source finishes loading. */
  onReady?: (viewer: MolecularViewerHandle) => void;
  onLoad?: (model: GLModel, viewer: MolecularViewerHandle) => void;
  onError?: (error: Error) => void;
}

/** A client component; importing it does not initialize 3Dmol or access the DOM. */
export function MolecularViewer({
  source,
  stylePreset = "3dmol",
  moleculeStyle,
  config,
  autoZoom = true,
  onReady,
  onLoad,
  onError,
  onPointerMove,
  onPointerLeave,
  style,
  ...attributes
}: MolecularViewerProps) {
  const container = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onReady, onLoad, onError });
  const [viewer, setViewer] = useState<MolecularViewerHandle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [downloadState, setDownloadState] = useState<"idle" | "pending" | "success" | "error">("idle");
  const [downloadError, setDownloadError] = useState<Error | null>(null);
  const downloadTask = useRef<AbortController | null>(null);
  const downloadFeedbackTimer = useRef<number | null>(null);
  const [downloadNearby, setDownloadNearby] = useState(false);
  const [downloadFocused, setDownloadFocused] = useState(false);
  const [canHover, setCanHover] = useState(true);

  useEffect(() => {
    const media = window.matchMedia("(hover: hover)");
    function updateHover(): void {
      setCanHover(media.matches);
    }
    updateHover();
    media.addEventListener("change", updateHover);
    return () => media.removeEventListener("change", updateHover);
  }, []);

  useEffect(() => {
    callbacks.current = { onReady, onLoad, onError };
  }, [onReady, onLoad, onError]);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const lifetime = new AbortController();
    setViewer(null);
    setError(null);
    setLoading(true);
    setDownloadState("idle");
    setDownloadError(null);

    void createMolecularViewer(element, {
      ...(config === undefined ? {} : { config }),
      autoZoom,
      signal: lifetime.signal,
    }).then((created) => {
      if (lifetime.signal.aborted) return;
      setViewer(created);
      setLoading(false);
      callbacks.current.onReady?.(created);
    }).catch((cause: unknown) => {
      if (lifetime.signal.aborted) return;
      const failure = cause instanceof Error ? cause : new Error(String(cause));
      setError(failure);
      setLoading(false);
      callbacks.current.onError?.(failure);
    });

    return () => {
      if (downloadFeedbackTimer.current !== null) {
        window.clearTimeout(downloadFeedbackTimer.current);
        downloadFeedbackTimer.current = null;
      }
      downloadTask.current?.abort();
      downloadTask.current = null;
      lifetime.abort();
    };
  }, [config, autoZoom]);

  useEffect(() => {
    if (!viewer || viewer.destroyed) return;
    viewer.setStyle(moleculeStyle, stylePreset);
  }, [viewer, moleculeStyle, stylePreset]);

  useEffect(() => {
    if (!viewer || viewer.destroyed) return;
    let cancelled = false;
    setError(null);
    if (source === undefined) {
      viewer.clear();
      setLoading(false);
      return;
    }

    setLoading(true);
    void viewer.load(source).then((model) => {
      if (cancelled) return;
      setLoading(false);
      callbacks.current.onLoad?.(model, viewer);
    }).catch((cause: unknown) => {
      if (cancelled) return;
      const failure = cause instanceof Error ? cause : new Error(String(cause));
      setError(failure);
      setLoading(false);
      callbacks.current.onError?.(failure);
    });

    return () => {
      cancelled = true;
    };
  }, [viewer, source]);

  async function downloadImage(): Promise<void> {
    if (!viewer || viewer.destroyed || loading || downloadTask.current) return;
    const task = new AbortController();
    downloadTask.current = task;
    setDownloadState("pending");
    setDownloadError(null);

    try {
      const image = await viewer.toPNGBlob();
      if (task.signal.aborted || viewer.destroyed) return;
      const document = viewer.viewer.getCanvas().ownerDocument;
      const url = URL.createObjectURL(image);
      const link = document.createElement("a");
      link.href = url;
      link.download = "molecule.png";
      link.hidden = true;
      try {
        document.body.append(link);
        link.click();
        setDownloadState("success");
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (cause: unknown) {
      if (task.signal.aborted || viewer.destroyed) return;
      const failure = cause instanceof Error ? cause : new Error(String(cause));
      setDownloadError(failure);
      setDownloadState("error");
      callbacks.current.onError?.(failure);
    } finally {
      if (downloadTask.current === task) {
        downloadFeedbackTimer.current = window.setTimeout(() => {
          if (downloadTask.current !== task) return;
          downloadTask.current = null;
          downloadFeedbackTimer.current = null;
          setDownloadState("idle");
        }, 2000);
      }
    }
  }

  const downloadDisabled = !viewer || viewer.destroyed || loading || downloadState !== "idle";
  const downloadVisible = downloadNearby || downloadFocused || !canHover || downloadState !== "idle";
  const downloadLabel = downloadState === "success" ? "PNG download started"
    : downloadState === "error" ? "PNG download failed"
    : downloadState === "pending" ? "Preparing PNG download"
    : "Download high-resolution PNG";

  return (
    <div
      role="region"
      aria-label="Molecular visualization"
      {...attributes}
      onPointerMove={(event) => {
        if (event.pointerType !== "touch" && event.buttons === 0) {
          const bounds = event.currentTarget.getBoundingClientRect();
          const right = bounds.right - event.clientX;
          const bottom = bounds.bottom - event.clientY;
          setDownloadNearby(
            right >= 0 && right <= 72 && bottom >= 0 && bottom <= 72 &&
            event.clientX >= bounds.left && event.clientY >= bounds.top,
          );
        } else {
          setDownloadNearby(false);
        }
        onPointerMove?.(event);
      }}
      onPointerLeave={(event) => {
        setDownloadNearby(false);
        onPointerLeave?.(event);
      }}
      aria-busy={loading || downloadState === "pending"}
      style={{ position: "relative", height: 400, ...style }}
    >
      <div ref={container} style={{ position: "absolute", inset: 0 }} />
      {(loading || error) && (
        <div
          role={error ? "alert" : "status"}
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeItems: "center",
            pointerEvents: "none",
          }}
        >
          {error ? error.message : "Loading molecule…"}
        </div>
      )}
      <button
        type="button"
        onClick={downloadImage}
        onFocus={(event) => setDownloadFocused(event.currentTarget.matches(":focus-visible"))}
        onBlur={() => setDownloadFocused(false)}
        disabled={downloadDisabled}
        aria-label={downloadLabel}
        title="Download high-resolution PNG"
        style={{
          position: "absolute",
          bottom: 12,
          right: 12,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: 32,
          height: 32,
          padding: 0,
          border: "1px solid rgba(148, 163, 184, 0.95)",
          borderRadius: 6,
          background: "rgba(255, 255, 255, 0.88)",
          opacity: downloadVisible ? 1 : 0,
          pointerEvents: downloadVisible ? "auto" : "none",
          transition: "opacity 120ms ease",
          color: downloadState === "success" ? "#15803D"
            : downloadState === "error" ? "#B91C1C"
            : downloadState === "pending" || !downloadDisabled ? "#475569"
            : "#94A3B8",
          lineHeight: 1,
          cursor: downloadDisabled ? "default" : "pointer",
          boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
        }}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path
            d={downloadState === "success" ? "M5 12l4 4L19 6"
              : downloadState === "error" ? "M6 6l12 12M18 6 6 18"
              : "M12 3v12m-5-5 5 5 5-5M5 20h14"}
          />
        </svg>
      </button>
      {downloadError && (
        <div
          role="alert"
          style={{
            position: "absolute",
            bottom: 52,
            right: 12,
            maxWidth: "calc(100% - 24px)",
            padding: "6px 8px",
            border: "1px solid #E2E8F0",
            borderRadius: 6,
            background: "#FFFFFF",
            color: "#B91C1C",
            fontSize: 12,
          }}
        >
          {downloadError.message}
        </div>
      )}
    </div>
  );
}
