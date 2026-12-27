import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../", import.meta.url));
const engineRoot = dirname(require.resolve("3dmol/package.json"));
const metadata = JSON.parse(await readFile(join(engineRoot, "package.json"), "utf8"));
if (metadata.version !== "3.0.0") {
  throw new Error("The unlit shader extension requires 3dmol 3.0.0; update the extension before upgrading.");
}

let bundle = await readFile(join(engineRoot, "build/3Dmol.js"), "utf8");

function replaceOnce(source, original, replacement) {
  const index = source.indexOf(original);
  if (index === -1 || source.indexOf(original, index + original.length) !== -1) {
    throw new Error(`3Dmol build extension expected one occurrence of: ${original.slice(0, 100)}`);
  }
  return source.slice(0, index) + replacement + source.slice(index + original.length);
}

async function patchShader(relativePath, transform) {
  const original = await readFile(join(engineRoot, "src/WebGL/shaders/lib", relativePath), "utf8");
  bundle = replaceOnce(bundle, JSON.stringify(original), JSON.stringify(transform(original)));
}

for (const name of ["lambert", "lambertdouble", "instanced"]) {
  await patchShader(`${name}/${name}.vert`, (source) => {
    const lighting = name === "lambertdouble"
      ? "        vLightFront = vec3(1.0);\n        vLightBack = vec3(1.0);"
      : "        vLightFront = vec3(1.0);";
    return "uniform bool hypertextUnlit;\n" + replaceOnce(
      source,
      "    gl_Position = projectionMatrix * mvPosition;",
      `    if (hypertextUnlit) {\n${lighting}\n    }\n    gl_Position = projectionMatrix * mvPosition;`,
    );
  });
}

await patchShader("sphereimposter/sphereimposter.frag", (source) =>
  "uniform bool hypertextUnlit;\n" + replaceOnce(
    source,
    "    vec3 color = vLight*vColor;",
    "    vec3 color = hypertextUnlit ? vColor : vLight*vColor;",
  ),
);

await patchShader("stickimposter/stickimposterFragmentShader.partial.frag", (source) =>
  "uniform bool hypertextUnlit;\n" + source,
);
await patchShader("stickimposter/stickimposter.partial.frag", (source) => replaceOnce(
  source,
  "    color *= light;",
  "    if (!hypertextUnlit) color *= light;",
));
await patchShader("ringimposter/ringimposter.frag", (source) =>
  "uniform bool hypertextUnlit;\n" + replaceOnce(
    source,
    "    vec3 color = vLightResult * vColor;",
    "    vec3 color = hypertextUnlit ? vColor : vLightResult * vColor;",
  ),
);

bundle = replaceOnce(
  bundle,
  '        parameters.style = parameters.style || "";\n        if (parameters.style.includes("outline")) {',
  '        parameters.style = parameters.style || "";\n        this.renderer.hypertextUnlit = parameters.style.includes("unlit");\n        if (parameters.style.includes("outline")) {',
);
bundle = replaceOnce(
  bundle,
  '            "vWidth",\n            "vHeight"\n        ];',
  '            "vWidth",\n            "vHeight",\n            "hypertextUnlit"\n        ];',
);
bundle = replaceOnce(
  bundle,
  "        if (m_uniforms.shading) {",
  "        if (p_uniforms.hypertextUnlit) {\n            this._gl.uniform1i(p_uniforms.hypertextUnlit, this.hypertextUnlit ? 1 : 0);\n        }\n        if (m_uniforms.shading) {",
);

// Upstream's inline source map describes the unmodified bundle.
bundle = bundle.replace(/^\/\/# sourceMappingURL=.*$/gm, "");
const output = join(root, "dist/molecular");
await mkdir(output, { recursive: true });
await writeFile(
  join(output, "engine.cjs"),
  "/* Package-local 3Dmol build with per-viewer unlit rendering. See 3dmol-LICENSE.txt. */\n" + bundle,
);
await copyFile(join(root, "src/molecular/engine.d.cts"), join(output, "engine.d.cts"));
await copyFile(join(engineRoot, "LICENSE"), join(output, "3dmol-LICENSE.txt"));
