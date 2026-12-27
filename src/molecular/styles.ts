import type { ViewStyle } from "3dmol";
import type { AtomSelectionSpec, AtomStyleSpec, MolecularStylePreset } from "./types.js";
import { modernCpkAtomStyle } from "./cpk.js";

interface StylePresetDefinition {
  viewStyle: ViewStyle & {
    /** Maximum outline thickness in CSS pixels. */
    outlinePixels?: number;
    /** Outline thickness at low screen magnification; omitted for fixed pixel sizing. */
    outlineMinPixels?: number;
    ambient?: number;
    specular?: number;
  };
  backgroundColor?: string;
  orthographic?: boolean;
  layers: readonly {
    selection: AtomSelectionSpec;
    style: AtomStyleSpec;
  }[];
}

export const molecularStylePresets: Record<MolecularStylePreset, StylePresetDefinition> = {
  "3dmol": {
    viewStyle: { style: "none" },
    layers: [
      { selection: {}, style: { stick: {} } },
    ],
  },
  baker: {
    // Naming AO applies zero strength as well as disabling it, including material-level AO.
    viewStyle: {
      style: "outline ambientOcclusion unlit modernCPK",
      strength: 0,
      ambient: 0.5,
      specular: 0.15,
      color: "#48484C",
      outlinePixels: 2,
      outlineMinPixels: 1,
    },
    layers: [
      {
        selection: {},
        style: {
          cartoon: {
            style: "rectangle",
            arrows: true,
            thickness: 0.4,
            colorscheme: {
              prop: "ss",
              map: { h: "#FCACB4", s: "#9494C4", c: "#FCD4AC" },
            },
          },
        },
      },
      {
        selection: {
          predicate: (atom) => atom.hetflag !== false,
          not: { resn: ["HOH", "WAT", "H2O"] },
        },
        style: modernCpkAtomStyle,
      },
    ],
  },
  "modern-cpk": {
    viewStyle: { style: "modernCPK", ambient: 0.5, specular: 0.15 },
    backgroundColor: "#FFFFFF",
    orthographic: true,
    layers: [
      { selection: {}, style: modernCpkAtomStyle },
    ],
  },
};
