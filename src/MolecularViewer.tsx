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
  /** Defaults to 3dmol. Baker is a publication-style approximation, not an official lab preset. */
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
  style,
  ...attributes
}: MolecularViewerProps) {
  const container = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onReady, onLoad, onError });
  const [viewer, setViewer] = useState<MolecularViewerHandle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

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

    return () => lifetime.abort();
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

  return (
    <div
      role="region"
      aria-label="Molecular visualization"
      {...attributes}
      aria-busy={loading}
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
    </div>
  );
}
