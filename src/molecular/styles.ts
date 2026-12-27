import type { ViewStyle } from "3dmol";
import type { AtomSelectionSpec, AtomStyleSpec, MolecularStylePreset } from "./types.js";

interface StylePresetDefinition {
  viewStyle: ViewStyle & {
    /** Maximum outline thickness in CSS pixels. */
    outlinePixels?: number;
    /** Outline thickness at low screen magnification; omitted for fixed pixel sizing. */
    outlineMinPixels?: number;
  };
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
      style: "outline ambientOcclusion unlit",
      strength: 0,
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
        selection: { hetflag: true, not: { resn: ["HOH", "WAT", "H2O"] } },
        style: { stick: { color: "#48484C", radius: 0.18 } },
      },
    ],
  },
};
