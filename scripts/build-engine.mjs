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

const cpkLighting = `uniform bool hypertextCpkLighting;
uniform float hypertextCpkAmbient;
uniform float hypertextCpkSpecular;

vec3 hypertextModernColor(vec3 baseColor, vec3 normal, vec3 lightDirection, vec3 viewDirection) {
    vec3 n = normalize(normal);
    vec3 l = normalize(lightDirection);
    vec3 v = normalize(viewDirection);
    float diffuse = max(dot(n, l), 0.0);
    float highlight = diffuse > 0.0
        ? pow(max(dot(reflect(-l, n), v), 0.0), 32.0)
        : 0.0;
    return baseColor * (hypertextCpkAmbient + (1.0 - hypertextCpkAmbient) * diffuse)
        + vec3(hypertextCpkSpecular * highlight);
}
`;

for (const name of ["lambert", "lambertdouble", "instanced"]) {
  await patchShader(`${name}/${name}.vert`, (source) => {
    const cartoon = name === "lambertdouble";
    const lighting = cartoon
      ? `    if (hypertextUnlit) {
        vLightFront = vec3(1.0);
        vLightBack = vec3(1.0);
    }`
      : `    if (hypertextCpkLighting) {
        vec3 eyeDirection = projectionMatrix[3][3] == 0.0
            ? -mvPosition.xyz : vec3(0.0, 0.0, 1.0);
        vColor = hypertextModernColor(vColor, transformedNormal, dirVector, eyeDirection);
        vLightFront = vec3(1.0);
    } else if (hypertextUnlit) {
        vLightFront = vec3(1.0);
    }`;
    return "uniform bool hypertextUnlit;\n" + (cartoon ? "" : cpkLighting) + replaceOnce(
      source,
      "    gl_Position = projectionMatrix * mvPosition;",
      `${lighting}\n    gl_Position = projectionMatrix * mvPosition;`,
    );
  });
}

await patchShader("sphereimposter/sphereimposter.frag", (source) => {
  const shader = replaceOnce(
    source,
    "    vec3 vLight = directionalLightColor[ 0 ] * directionalLightWeighting;",
    "    vec3 lighting = directionalLightColor[ 0 ] * directionalLightWeighting;",
  );
  return "uniform bool hypertextUnlit;\n" + cpkLighting + replaceOnce(
    shader,
    "    vec3 color = vLight*vColor;",
    `    vec3 color;
    if (hypertextCpkLighting) {
        vec3 eyeDirection = projectionMatrix[3][3] == 0.0
            ? -cameraPos : vec3(0.0, 0.0, 1.0);
        color = hypertextModernColor(vColor, norm, vLight, eyeDirection);
    } else {
        color = hypertextUnlit ? vColor : lighting * vColor;
    }`,
  );
});

await patchShader("stickimposter/stickimposterFragmentShader.partial.frag", (source) =>
  "uniform bool hypertextUnlit;\n" + cpkLighting + source,
);
await patchShader("stickimposter/stickimposter.partial.frag", (source) => replaceOnce(
  source,
  "    color *= light;",
  `    if (hypertextCpkLighting) {
        vec3 eyeDirection = projectionMatrix[3][3] == 0.0
            ? -qi : vec3(0.0, 0.0, 1.0);
        color = hypertextModernColor(color, norm, vLight, eyeDirection);
    } else if (!hypertextUnlit) {
        color *= light;
    }`,
));
await patchShader("ringimposter/ringimposter.frag", (source) =>
  "uniform bool hypertextUnlit;\n" + cpkLighting + replaceOnce(
    source,
    "    vec3 color = vLightResult * vColor;",
    `    vec3 color;
    if (hypertextCpkLighting) {
        vec3 eyeDirection = projectionMatrix[3][3] == 0.0
            ? -surfacePos : vec3(0.0, 0.0, 1.0);
        color = hypertextModernColor(vColor, norm, vLight, eyeDirection);
    } else {
        color = hypertextUnlit ? vColor : vLightResult * vColor;
    }`,
  ),
);

const outlinePixelUniform = "uniform float hypertextOutlinePixels;\n";

await patchShader("outline/outline.vert", (source) =>
  outlinePixelUniform + replaceOnce(
    source,
    `    mvPosition.xy += norm.xy*outlineWidth;
    vec4 outpos = projectionMatrix * mvPosition;`,
    `    vec4 outpos;
    if (hypertextOutlinePixels > 0.0) {
        outpos = projectionMatrix * mvPosition;
        float pixels = hypertextOutlinePixels;
        vec2 screenNormal = norm.xy * vec2(
            projectionMatrix[0][0] * vWidth,
            projectionMatrix[1][1] * vHeight
        );
        float screenNormalLength = length(screenNormal);
        if (screenNormalLength > 0.0) {
            outpos.xy += 2.0 * pixels * outpos.w * screenNormal
                / (screenNormalLength * vec2(vWidth, vHeight));
        }
    } else {
        mvPosition.xy += norm.xy * outlineWidth;
        outpos = projectionMatrix * mvPosition;
    }`,
  ),
);

await patchShader("sphereimposteroutline/sphereimposteroutline.vert", (source) =>
  outlinePixelUniform + replaceOnce(
    source,
    "    vec2 norm = normal.xy + vec2(sign(normal.x)*outlineWidth,sign(normal.y)*outlineWidth);",
    `    float width = outlineWidth;
    if (hypertextOutlinePixels > 0.0) {
        float pixels = hypertextOutlinePixels;
        width = 2.0 * pixels * abs(projPosition.w)
            / (abs(projectionMatrix[0][0]) * vWidth);
    }
    vec2 norm = normal.xy + sign(normal.xy) * width;`,
  ),
);

await patchShader("stickimposteroutline/stickimposteroutline.vert", (source) =>
  outlinePixelUniform + replaceOnce(
    source,
    `    float rad = radius+sign(radius)*outlineWidth;
    r = abs(rad);

    vec4 to = modelViewMatrix*vec4(normal, 1.0); //normal is other point of cylinder
    vec4 pt = modelViewMatrix*vec4(position, 1.0);`,
    `    vec4 to = modelViewMatrix * vec4(normal, 1.0);
    vec4 pt = modelViewMatrix * vec4(position, 1.0);
    float width = outlineWidth;
    if (hypertextOutlinePixels > 0.0) {
        vec4 projected = projectionMatrix * pt;
        float pixels = hypertextOutlinePixels;
        width = 2.0 * pixels * abs(projected.w)
            / (abs(projectionMatrix[0][0]) * vWidth);
    }
    float rad = radius + sign(radius) * width;
    r = abs(rad);`,
  ),
);

// Mesh clones share geometry, so primitive tags survive without changing cartoon or surface materials.
for (const name of ["sphereGeometry", "stickGeometry", "torusGeometry"]) {
  const initialize = `            ${name}.initTypedArrays();`;
  bundle = replaceOnce(bundle, initialize, `${initialize}\n            ${name}.hypertextBallStick = true;`);
}
bundle = replaceOnce(
  bundle,
  "            if (balls)\n                balls.initTypedArrays();",
  `            if (balls) {
                balls.initTypedArrays();
                balls.hypertextBallStick = true;
            }`,
);

bundle = replaceOnce(
  bundle,
  "        this.renderer.render(this.scene, this.camera);",
  "        this.renderer.hypertextOutlineCenter = this.rotationGroup;\n        this.renderer.render(this.scene, this.camera);",
);
bundle = replaceOnce(
  bundle,
  "        this.setViewport();\n        this.setFrameBuffer();",
  `        this.setViewport();
        this.hypertextResolvedOutlinePixels = this.hypertextOutlinePixels || 0;
        if (this.hypertextOutlinePixels > 0 && this.hypertextOutlineMinPixels > 0 && this.hypertextOutlineCenter) {
            let depth = 1;
            if (!camera.ortho) {
                const center = this.hypertextOutlineCenter.matrixWorld.elements;
                const view = camera.matrixWorldInverse.elements;
                depth = Math.max(Math.abs(
                    view[2] * center[12] + view[6] * center[13] + view[10] * center[14] + view[14]
                ), 0.0001);
            }
            const magnification = Math.abs(camera.projectionMatrix.elements[0]) * this._viewportWidth
                / (2 * depth * this.devicePixelRatio);
            const minimum = this.hypertextOutlineMinPixels;
            const maximum = this.hypertextOutlinePixels;
            const middle = Math.min(maximum, 2 * minimum);
            const first = Math.max(0, Math.min(1, (magnification - 1) / 3));
            const second = Math.max(0, Math.min(1, (magnification - 4) / 12));
            this.hypertextResolvedOutlinePixels = minimum
                + (middle - minimum) * first * first * (3 - 2 * first)
                + (maximum - middle) * second * second * (3 - 2 * second);
        }
        this.hypertextResolvedCpkOutlinePixels = this.hypertextCpkLighting
            ? Math.min(2, this.hypertextResolvedOutlinePixels) : 0;
        this.setFrameBuffer();`,
);

bundle = replaceOnce(
  bundle,
  '        parameters.style = parameters.style || "";\n        if (parameters.style.includes("outline")) {',
  '        parameters.style = parameters.style || "";\n        this.renderer.hypertextUnlit = parameters.style.includes("unlit");\n        this.renderer.hypertextCpkLighting = parameters.style.includes("modernCPK");\n        this.renderer.hypertextCpkAmbient = parameters.ambient ?? 0.5;\n        this.renderer.hypertextCpkSpecular = parameters.specular ?? 0.15;\n        this.renderer.hypertextOutlinePixels = parameters.outlinePixels || 0;\n        this.renderer.hypertextOutlineMinPixels = parameters.outlineMinPixels || 0;\n        if (parameters.style.includes("outline")) {',
);
bundle = replaceOnce(
  bundle,
  '            "vWidth",\n            "vHeight"\n        ];',
  '            "vWidth",\n            "vHeight",\n            "hypertextUnlit",\n            "hypertextCpkLighting",\n            "hypertextCpkAmbient",\n            "hypertextCpkSpecular",\n            "hypertextOutlinePixels"\n        ];',
);
bundle = replaceOnce(
  bundle,
  "        if (m_uniforms.shading) {",
  `        if (p_uniforms.hypertextUnlit) {
            this._gl.uniform1i(p_uniforms.hypertextUnlit, this.hypertextUnlit ? 1 : 0);
        }
        if (p_uniforms.hypertextCpkLighting) {
            this._gl.uniform1i(p_uniforms.hypertextCpkLighting, this.hypertextCpkLighting ? 1 : 0);
        }
        if (p_uniforms.hypertextCpkAmbient) {
            this._gl.uniform1f(p_uniforms.hypertextCpkAmbient, this.hypertextCpkAmbient ?? 0.5);
        }
        if (p_uniforms.hypertextCpkSpecular) {
            this._gl.uniform1f(p_uniforms.hypertextCpkSpecular, this.hypertextCpkSpecular ?? 0.15);
        }
        if (p_uniforms.hypertextOutlinePixels) {
            const pixels = this.hypertextCpkLighting && object.geometry?.hypertextBallStick
                ? this.hypertextResolvedCpkOutlinePixels : this.hypertextResolvedOutlinePixels;
            this._gl.uniform1f(p_uniforms.hypertextOutlinePixels, (pixels || 0) * this.devicePixelRatio);
        }
        if (m_uniforms.shading) {`,
);

bundle = replaceOnce(
  bundle,
  `        var scaleFactor = (this.CAMERA_Z - this.rotationGroup.position.z) * 0.85;
        var mult = 1.0;
        if (ev.ctrlKey) {
            mult = -1.0; //this is a pinch event turned into a wheel event (or they're just holding down the ctrl)
        }
        if (ev.detail) {
            this.rotationGroup.position.z += mult * scaleFactor * ev.detail / 10;
        }
        else if (ev.wheelDelta) {
            //dampen the wheelDelta since some browser/OS/mouse combinations can be quite large
            let wd = ev.wheelDelta * 600 / (ev.wheelDelta + 600);
            this.rotationGroup.position.z -= mult * scaleFactor * wd / 400;
        }`,
  `        let delta;
        if (typeof ev.deltaY === "number") {
            delta = ev.deltaY;
            if (ev.deltaMode === 1) delta *= 16;
            else if (ev.deltaMode === 2) delta *= this.HEIGHT;
        } else if (typeof ev.wheelDelta === "number") {
            delta = -ev.wheelDelta / 3;
        } else if (typeof ev.detail === "number") {
            delta = ev.detail * 16;
        } else {
            return;
        }
        if (!Number.isFinite(delta) || delta === 0) return;
        const mult = ev.ctrlKey ? -1 : 1;
        const step = Math.max(-0.5, Math.min(0.5, -mult * delta * 0.006375));
        const distance = Math.max(1, this.CAMERA_Z - this.rotationGroup.position.z);
        const nextZ = this.CAMERA_Z - distance * Math.exp(step);
        if (!Number.isFinite(nextZ)) return;
        this.rotationGroup.position.z = nextZ;`,
);

bundle = replaceOnce(
  bundle,
  `        if (x === undefined)
            return;
        this.isDragging = true;`,
  `        if (x === undefined)
            return;
        if (!this.isDragging && !this.control_all && !this.isInViewer(x, y))
            return;
        this.isDragging = true;`,
);
bundle = replaceOnce(
  bundle,
  `        var mode = 0;
        if (!this.control_all && !this.isInViewer(x, y)) {
            return;
        }
        if (!this.scene)
            return;
        if (this.hoverables.length > 0) {`,
  `        var mode = 0;
        const inViewer = this.control_all || this.isInViewer(x, y);
        if (!this.isDragging && !inViewer) {
            return;
        }
        if (!this.scene)
            return;
        if (inViewer && this.hoverables.length > 0) {`,
);
bundle = replaceOnce(
  bundle,
  "        if (this.isDragging && this.scene) { //saw mousedown, haven't moved",
  `        if (this.isDragging && this.scene &&
            ev.type !== "blur" && ev.type !== "pointercancel" &&
            ev.type !== "lostpointercapture" && ev.type !== "touchcancel") {`,
);

bundle = replaceOnce(
  bundle,
  "    setView(arg, nolink) {",
  `    getMolecularPose() {
        this.flushInteractiveRender();
        if (this.destroyed) throw new Error("The molecular viewer has been destroyed.");
        const position = this.modelGroup.position;
        const rotation = this.rotationGroup.quaternion;
        return {
            version: 1,
            translation: [position.x, position.y, position.z],
            rotation: [rotation.x, rotation.y, rotation.z, rotation.w],
            zoom: this.rotationGroup.position.z,
            pan: [this.rotationGroup.position.x, this.rotationGroup.position.y],
            camera: {
                projection: this.camera.ortho ? "orthographic" : "perspective",
                fov: this.fov,
                z: this.CAMERA_Z,
                position: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
                target: [this.lookingAt.x, this.lookingAt.y, this.lookingAt.z]
            },
            clipping: { near: this.slabNear, far: this.slabFar },
            aspectRatio: this.camera.aspect
        };
    }
    setMolecularPose(pose) {
        if (this.destroyed) throw new Error("The molecular viewer has been destroyed.");
        this.cancelInteractiveRender();
        this.isDragging = false;
        this.touchHold = false;
        clearTimeout(this.longTouchTimeout);
        this.CAMERA_Z = pose.camera.z;
        this.fov = pose.camera.fov;
        this.camera.fov = pose.camera.fov;
        this.camera.ortho = pose.camera.projection === "orthographic";
        this.camera.position.set(...pose.camera.position);
        this.lookingAt.set(...pose.camera.target);
        this.camera.lookAt(this.lookingAt);
        this.modelGroup.position.set(...pose.translation);
        this.rotationGroup.position.set(pose.pan[0], pose.pan[1], pose.zoom);
        const length = Math.hypot(...pose.rotation);
        this.rotationGroup.quaternion.set(
            pose.rotation[0] / length, pose.rotation[1] / length,
            pose.rotation[2] / length, pose.rotation[3] / length
        );
        this.slabNear = pose.clipping.near;
        this.slabFar = pose.clipping.far;
        this.show(true);
        return this;
    }
    setView(arg, nolink) {`,
);

// Upstream's inline source map describes the unmodified bundle.
bundle = bundle.replace(/^\/\/# sourceMappingURL=.*$/gm, "");
const output = join(root, "dist/molecular");
await mkdir(output, { recursive: true });
await writeFile(
  join(output, "engine.cjs"),
  "/* Package-local 3Dmol build with CPK lighting, unlit cartoons, and pixel-sized outlines. See 3dmol-LICENSE.txt. */\n" + bundle,
);
await copyFile(join(root, "src/molecular/engine.d.cts"), join(output, "engine.d.cts"));
await copyFile(join(engineRoot, "LICENSE"), join(output, "3dmol-LICENSE.txt"));
