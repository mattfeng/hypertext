export * from "3dmol";
import type { ViewerSpec } from "3dmol";
import type { MolecularPoseViewer } from "./types.js";

export declare function createViewer(
  element: HTMLElement,
  config?: ViewerSpec,
): MolecularPoseViewer | undefined;
