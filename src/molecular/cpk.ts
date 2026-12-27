import type { AtomStyleSpec } from "./types.js";

export const modernCpkColors = {
  C: 0x90959D,
  H: 0xF1F0ED,
  N: 0x4B78C2,
  O: 0xD85C5C,
  S: 0xE5C04B,
  P: 0xE69A50,
  F: 0x9FCB72,
  Cl: 0x58A66D,
  Br: 0xA65B54,
  I: 0x9670B5,
  Fe: 0xC47B51,
  Zn: 0x8893B2,
};

const elementMap: Record<string, number> = { ...modernCpkColors };
for (const [element, color] of Object.entries(modernCpkColors)) {
  elementMap[element.toUpperCase()] = color;
}

const colorscheme = { prop: "elem", map: elementMap };

export const modernCpkAtomStyle: AtomStyleSpec = {
  stick: { radius: 0.16, colorscheme },
  sphere: { scale: 0.25, colorscheme },
};
