import { deflateSync, inflateSync } from "fflate/browser";
import type { MolecularPose } from "./types.js";

const valueCount = 21;
const byteLength = 1 + valueCount * Float64Array.BYTES_PER_ELEMENT;
const maxPayloadLength = Math.ceil(byteLength * 8 / 6);

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function number(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`);
  }
  return value;
}

function vector(value: unknown, length: number, label: string): number[] {
  if (!Array.isArray(value) || value.length !== length) {
    throw new Error(`${label} must contain ${length} finite numbers.`);
  }
  for (const entry of value) {
    if (typeof entry !== "number" || !Number.isFinite(entry)) {
      throw new Error(`${label} must contain ${length} finite numbers.`);
    }
  }
  return value;
}

export function validateMolecularPose(value: unknown): MolecularPose {
  const pose = record(value, "Pose");
  if (pose.version !== 1) throw new Error("Pose version must be 1.");
  const camera = record(pose.camera, "Camera");
  if (camera.projection !== "perspective" && camera.projection !== "orthographic") {
    throw new Error("Camera projection must be perspective or orthographic.");
  }
  const translation = vector(pose.translation, 3, "Translation");
  const rotation = vector(pose.rotation, 4, "Rotation quaternion");
  const pan = vector(pose.pan, 2, "Pan");
  const position = vector(camera.position, 3, "Camera position");
  const target = vector(camera.target, 3, "Camera target");
  const clipping = record(pose.clipping, "Clipping");
  const fov = number(camera.fov, "Field of view");
  const z = number(camera.z, "Camera reference Z");
  const zoom = number(pose.zoom, "Zoom Z");
  const near = number(clipping.near, "Near clipping offset");
  const far = number(clipping.far, "Far clipping offset");
  const aspectRatio = number(pose.aspectRatio, "Aspect ratio");
  const quaternionLength = Math.hypot(...rotation);
  if (quaternionLength === 0 || !Number.isFinite(quaternionLength)) {
    throw new Error("Rotation quaternion must have a nonzero finite length.");
  }
  if (fov <= 0 || fov >= 180) throw new Error("Field of view must be between 0 and 180 degrees.");
  if (aspectRatio <= 0) throw new Error("Aspect ratio must be positive.");

  return {
    version: 1,
    translation: [translation[0]!, translation[1]!, translation[2]!],
    rotation: [rotation[0]!, rotation[1]!, rotation[2]!, rotation[3]!],
    zoom,
    pan: [pan[0]!, pan[1]!],
    camera: {
      projection: camera.projection,
      fov,
      z,
      position: [position[0]!, position[1]!, position[2]!],
      target: [target[0]!, target[1]!, target[2]!],
    },
    clipping: { near, far },
    aspectRatio,
  };
}

/** Filename-safe pose code; lossless compression is used when smaller, without rounding camera values. */
export function encodeMolecularPose(value: MolecularPose): string {
  const pose = validateMolecularPose(value);
  const values = [
    ...pose.translation, pose.zoom, ...pose.rotation, ...pose.pan,
    pose.camera.fov, pose.camera.z, ...pose.camera.position, ...pose.camera.target,
    pose.clipping.near, pose.clipping.far, pose.aspectRatio,
  ];
  const bytes = new Uint8Array(byteLength);
  bytes[0] = pose.camera.projection === "orthographic" ? 1 : 0;
  const data = new DataView(bytes.buffer);
  values.forEach((entry, index) => data.setFloat64(1 + index * 8, entry, true));
  const compressed = deflateSync(bytes, { level: 9 });
  const smaller = compressed.length < bytes.length;
  const payload = smaller ? compressed : bytes;
  return (smaller ? "v2-" : "v1-") + btoa(String.fromCharCode(...payload))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Accept compressed or raw pose codes and downloaded PNG filenames, including browser duplicate suffixes. */
export function decodeMolecularPose(input: string): MolecularPose {
  const filename = input.trim().split(/[\\/]/).at(-1) ?? "";
  const match = /^(?:molecule-)?v([12])-([A-Za-z0-9_-]+)(?:\s+\(\d+\))?(?:\.png)?$/i.exec(filename);
  const version = match?.[1];
  const payload = match?.[2];
  if (!payload || payload.length > maxPayloadLength || payload.length % 4 === 1 ||
    (version === "1" && payload.length !== maxPayloadLength)) {
    throw new Error("Enter a valid pose code or a downloaded molecule PNG filename.");
  }
  const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  let bytes = Uint8Array.from(binary, (entry) => entry.charCodeAt(0));
  if (version === "2") {
    try {
      // A spare byte makes oversized output fail the exact-length check below.
      bytes = inflateSync(bytes, { out: new Uint8Array(byteLength + 1) });
    } catch {
      throw new Error("Invalid compressed pose code.");
    }
  }
  if (bytes.length !== byteLength || bytes[0]! > 1) throw new Error("Invalid pose code.");
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const read = (index: number): number => data.getFloat64(1 + index * 8, true);
  return validateMolecularPose({
    version: 1,
    translation: [read(0), read(1), read(2)],
    zoom: read(3),
    rotation: [read(4), read(5), read(6), read(7)],
    pan: [read(8), read(9)],
    camera: {
      projection: bytes[0] === 1 ? "orthographic" : "perspective",
      fov: read(10),
      z: read(11),
      position: [read(12), read(13), read(14)],
      target: [read(15), read(16), read(17)],
    },
    clipping: { near: read(18), far: read(19) },
    aspectRatio: read(20),
  });
}
