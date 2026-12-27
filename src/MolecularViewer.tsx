"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, HTMLAttributes } from "react";
import { createMolecularViewer } from "./molecular/viewer.js";
import { encodeMolecularPose } from "./molecular/pose.js";
import { PoseMenu } from "./PoseMenu.js";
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

const controlButtonStyle: CSSProperties = {
  position: "absolute",
  bottom: 12,
  zIndex: 1,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: 32,
  height: 32,
  padding: 0,
  border: "1px solid rgba(148, 163, 184, 0.95)",
  borderRadius: 6,
  background: "rgba(255, 255, 255, 0.88)",
  transition: "opacity 120ms ease",
  lineHeight: 1,
  boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
};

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
  const [controlError, setControlError] = useState<Error | null>(null);
  const downloadTask = useRef<AbortController | null>(null);
  const downloadFeedbackTimer = useRef<number | null>(null);
  const [controlsNearby, setControlsNearby] = useState(false);
  const [controlsFocused, setControlsFocused] = useState(false);
  const [canHover, setCanHover] = useState(true);
  const [goToCode, setGoToCode] = useState<string | null>(null);
  const goToButton = useRef<HTMLButtonElement>(null);
  const poseMenuId = useId();
  const closePoseMenu = useCallback((restoreFocus: boolean): void => {
    setGoToCode(null);
    if (restoreFocus) goToButton.current?.focus();
  }, []);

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
    setControlError(null);
    setGoToCode(null);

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
    setGoToCode(null);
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
    setControlError(null);

    try {
      const poseCode = encodeMolecularPose(viewer.getPose());
      const image = await viewer.toPNGBlob();
      if (task.signal.aborted || viewer.destroyed) return;
      const document = viewer.viewer.getCanvas().ownerDocument;
      const url = URL.createObjectURL(image);
      const link = document.createElement("a");
      link.href = url;
      link.download = `molecule-${poseCode}.png`;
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
      setControlError(failure);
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

  function togglePoseMenu(): void {
    if (goToCode !== null) {
      setGoToCode(null);
      return;
    }
    if (!viewer || viewer.destroyed || loading) return;
    try {
      setGoToCode(encodeMolecularPose(viewer.getPose()));
      setControlError(null);
    } catch (cause: unknown) {
      const failure = cause instanceof Error ? cause : new Error(String(cause));
      setControlError(failure);
      callbacks.current.onError?.(failure);
    }
  }

  const controlsDisabled = !viewer || viewer.destroyed || loading;
  const downloadDisabled = controlsDisabled || downloadState !== "idle";
  const controlsVisible = controlsNearby || controlsFocused || !canHover ||
    downloadState !== "idle" || goToCode !== null;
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
          setControlsNearby(
            right >= 0 && right <= 112 && bottom >= 0 && bottom <= 72 &&
            event.clientX >= bounds.left && event.clientY >= bounds.top,
          );
        } else {
          setControlsNearby(false);
        }
        onPointerMove?.(event);
      }}
      onPointerLeave={(event) => {
        setControlsNearby(false);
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
      {/* Captured canvas drags bypass this permanently hit-testable control region. */}
      <div
        role="group"
        aria-label="View controls"
        style={{
          position: "absolute",
          bottom: 0,
          right: 0,
          zIndex: 1,
          width: "min(112px, 100%)",
          height: "min(72px, 100%)",
        }}
      >
        <button
          ref={goToButton}
          type="button"
          onClick={togglePoseMenu}
          onFocus={(event) => setControlsFocused(event.currentTarget.matches(":focus-visible"))}
          onBlur={() => setControlsFocused(false)}
          disabled={controlsDisabled}
          aria-label="Go to view"
          aria-haspopup="dialog"
          aria-expanded={goToCode !== null}
          aria-controls={goToCode ? poseMenuId : undefined}
          title="Go to view"
          style={{
            ...controlButtonStyle,
            right: 52,
            color: controlsDisabled ? "#94A3B8" : "#475569",
            opacity: controlsVisible ? 1 : 0,
            cursor: controlsDisabled ? "default" : "pointer",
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
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="7" />
            <path d="M12 2v4m0 12v4M2 12h4m12 0h4" />
          </svg>
        </button>
        <button
          type="button"
          onClick={downloadImage}
          onFocus={(event) => setControlsFocused(event.currentTarget.matches(":focus-visible"))}
          onBlur={() => setControlsFocused(false)}
          disabled={downloadDisabled}
          aria-label={downloadLabel}
          title="Download high-resolution PNG"
          style={{
            ...controlButtonStyle,
            right: 12,
            opacity: controlsVisible ? 1 : 0,
            color: downloadState === "success" ? "#15803D"
              : downloadState === "error" ? "#B91C1C"
              : downloadState === "pending" || !downloadDisabled ? "#475569"
              : "#94A3B8",
            cursor: downloadDisabled ? "default" : "pointer",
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
      </div>
      {goToCode && viewer && !viewer.destroyed && !loading && (
        <PoseMenu
          id={poseMenuId}
          viewer={viewer}
          initialCode={goToCode}
          triggerRef={goToButton}
          onClose={closePoseMenu}
        />
      )}
      {controlError && (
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
          {controlError.message}
        </div>
      )}
    </div>
  );
}
