"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, RefObject } from "react";
import { decodeMolecularPose, encodeMolecularPose } from "./molecular/pose.js";
import type { MolecularViewerHandle } from "./molecular/types.js";

interface PoseMenuProps {
  id: string;
  viewer: MolecularViewerHandle;
  initialCode: string;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onClose: (restoreFocus: boolean) => void;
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

export function PoseMenu({ id, viewer, initialCode, triggerRef, onClose }: PoseMenuProps) {
  const panel = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    editor.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const element = panel.current;
    if (!element) return;
    const lifetime = new AbortController();
    const options = { capture: true, signal: lifetime.signal };

    function dismissOutside(event: Event): void {
      const path = event.composedPath();
      const trigger = triggerRef.current;
      if (!path.includes(element!) && (!trigger || !path.includes(trigger))) {
        onClose(false);
      }
    }

    element.ownerDocument.addEventListener("pointerdown", dismissOutside, options);
    element.ownerDocument.addEventListener("click", dismissOutside, options);
    return () => lifetime.abort();
  }, [onClose, triggerRef]);

  function showCurrentView(message: string): void {
    setCode(encodeMolecularPose(viewer.getPose()));
    setError(null);
    setNotice(message);
  }

  function applyPose(): void {
    try {
      viewer.setPose(decodeMolecularPose(code));
      showCurrentView("View applied.");
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setNotice("");
    }
  }

  function copyPoseCode(): void {
    const input = editor.current;
    if (!input) return;
    setError(null);
    setNotice("");
    try {
      const capturedCode = encodeMolecularPose(decodeMolecularPose(code));
      const document = input.ownerDocument;
      const previousFocus = document.activeElement as HTMLElement | null;
      const selection = document.createElement("textarea");
      selection.value = capturedCode;
      selection.readOnly = true;
      selection.tabIndex = -1;
      Object.assign(selection.style, {
        position: "fixed",
        top: "0",
        left: "0",
        width: "1px",
        height: "1px",
        opacity: "0",
        pointerEvents: "none",
        fontSize: "16px",
      });
      try {
        (panel.current ?? document.body).append(selection);
        selection.focus({ preventScroll: true });
        selection.select();
        selection.setSelectionRange(0, capturedCode.length);
        if (!document.execCommand("copy")) {
          throw new Error("The browser could not copy the pose code.");
        }
      } finally {
        selection.remove();
        previousFocus?.focus({ preventScroll: true });
      }
      setCode(capturedCode);
      setNotice("Pose code copied.");
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  return (
    <div
      ref={panel}
      id={id}
      role="dialog"
      aria-labelledby={`${id}-title`}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onClose(true);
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
      <h3 id={`${id}-title`} style={{ margin: "0 0 10px", fontSize: 13, fontWeight: 600 }}>Go to view</h3>
      <label htmlFor={`${id}-code`}>Captured pose code</label>
      <input
        ref={editor}
        id={`${id}-code`}
        value={code}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => {
          setCode(event.currentTarget.value);
          setError(null);
          setNotice("");
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.stopPropagation();
            applyPose();
          }
        }}
        spellCheck={false}
        autoCapitalize="none"
        autoCorrect="off"
        autoComplete="off"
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
        }}
      />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <button type="button" onClick={applyPose} style={buttonStyle}>Go to</button>
        <button type="button" onClick={copyPoseCode} style={buttonStyle}>Copy</button>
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
      <p id={`${id}-help`} style={{ margin: "8px 0 0", lineHeight: 1.4 }}>
        Paste a pose code or PNG filename, then press Enter or Go to.
        Use the same molecule, style, and viewport aspect ratio for identical framing.
      </p>
      {error && <p role="alert" style={{ margin: "8px 0 0", color: "#B91C1C" }}>{error}</p>}
      {notice && <p role="status" style={{ margin: "8px 0 0", color: "#166534" }}>{notice}</p>}
    </div>
  );
}
