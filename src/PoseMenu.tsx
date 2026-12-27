"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { decodeMolecularPose, encodeMolecularPose } from "./molecular/pose.js";
import type { MolecularPose, MolecularViewerHandle } from "./molecular/types.js";

interface PoseMenuProps {
  id: string;
  viewer: MolecularViewerHandle;
  initialPose: MolecularPose;
  onClose: () => void;
}

const buttonStyle: CSSProperties = {
  border: "1px solid #CBD5E1",
  borderRadius: 6,
  padding: "6px 10px",
  background: "#F8FAFC",
  color: "#334155",
  font: "inherit",
  fontSize: 12,
  cursor: "pointer",
};

export function PoseMenu({ id, viewer, initialPose, onClose }: PoseMenuProps) {
  const editor = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState(() => JSON.stringify(initialPose, null, 2));
  const [code, setCode] = useState(() => encodeMolecularPose(initialPose));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    editor.current?.focus({ preventScroll: true });
  }, []);

  function showCurrentView(message: string): void {
    const pose = viewer.getPose();
    setDraft(JSON.stringify(pose, null, 2));
    setCode(encodeMolecularPose(pose));
    setError(null);
    setNotice(message);
  }

  function applyPose(): void {
    try {
      viewer.setPose(decodeMolecularPose(draft));
      showCurrentView("View applied.");
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setNotice("");
    }
  }

  return (
    <div
      id={id}
      role="dialog"
      aria-labelledby={`${id}-title`}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          event.stopPropagation();
          applyPose();
        }
      }}
      style={{
        position: "absolute",
        right: 12,
        bottom: 52,
        zIndex: 2,
        width: "min(340px, calc(100% - 24px))",
        maxHeight: "calc(100% - 64px)",
        overflow: "auto",
        boxSizing: "border-box",
        padding: 12,
        border: "1px solid #94A3B8",
        borderRadius: 8,
        background: "rgba(255, 255, 255, 0.97)",
        color: "#334155",
        fontSize: 12,
        boxShadow: "0 4px 16px rgba(15, 23, 42, 0.1)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <h3 id={`${id}-title`} style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>Go to view</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Go to view"
          style={{ ...buttonStyle, padding: 0, width: 26, height: 26 }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <p style={{ margin: "8px 0", lineHeight: 1.4 }}>
        Edit the camera and pose JSON, or paste a pose code or downloaded PNG filename.
      </p>
      <label htmlFor={`${id}-editor`}>Camera + pose</label>
      <textarea
          ref={editor}
          id={`${id}-editor`}
          value={draft}
          onChange={(event) => {
            setDraft(event.currentTarget.value);
            setError(null);
            setNotice("");
          }}
          rows={9}
          spellCheck={false}
          autoCapitalize="none"
          aria-describedby={`${id}-help`}
          style={{
            display: "block",
            width: "100%",
            boxSizing: "border-box",
            margin: "4px 0 8px",
            padding: 8,
            border: "1px solid #CBD5E1",
            borderRadius: 6,
            background: "#FFFFFF",
            color: "#334155",
            fontFamily: "ui-monospace, SFMono-Regular, Consolas, monospace",
            fontSize: 11,
            lineHeight: 1.4,
            resize: "vertical",
          }}
      />
      <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
        <button type="button" onClick={applyPose} style={buttonStyle}>Go to</button>
        <button
          type="button"
          onClick={() => {
            try {
              showCurrentView("Current view captured.");
            } catch (cause: unknown) {
              setError(cause instanceof Error ? cause.message : String(cause));
              setNotice("");
            }
          }}
          style={buttonStyle}
        >
          Use current view
        </button>
      </div>
      <label htmlFor={`${id}-code`}>Captured pose code</label>
      <input
          id={`${id}-code`}
          readOnly
          value={code}
          onFocus={(event) => event.currentTarget.select()}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
          style={{
            display: "block",
            boxSizing: "border-box",
            width: "100%",
            marginTop: 4,
            padding: 6,
            border: "1px solid #CBD5E1",
            borderRadius: 6,
            background: "#F8FAFC",
            color: "#475569",
            fontFamily: "ui-monospace, SFMono-Regular, Consolas, monospace",
            fontSize: 11,
          }}
      />
      <p id={`${id}-help`} style={{ margin: "8px 0 0", lineHeight: 1.4 }}>
        Ctrl/Command + Enter applies the view. Escape closes this panel.
        Use the same molecule, style, and viewport aspect ratio for identical framing.
      </p>
      {error && <p role="alert" style={{ margin: "8px 0 0", color: "#B91C1C" }}>{error}</p>}
      {notice && <p role="status" style={{ margin: "8px 0 0", color: "#166534" }}>{notice}</p>}
    </div>
  );
}
