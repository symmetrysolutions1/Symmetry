// Regenerate the articulated, meter-scale livestock rigs used in Explore Land.
// Run from the repository root: node scripts/generate-land-animals.mjs
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chickenRig, pigRig, cowRig } from "./land-animal-meshes.mjs";

const output = join(process.cwd(), "apps/web/public/land/models");

function mesh() {
  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];
  const triangle = (a, b, c, color) => {
    const u = b.map((value, axis) => value - a[axis]);
    const v = c.map((value, axis) => value - a[axis]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const length = Math.hypot(...n) || 1;
    for (const point of [a, b, c]) {
      indices.push(indices.length);
      positions.push(...point);
      normals.push(...n.map((value) => value / length));
      colors.push(...color, 255);
    }
  };
  const ellipsoid = (center, radii, color, segments = 20, rings = 12) => {
    const point = (latitude, longitude) => [
      center[0] + radii[0] * Math.cos(latitude) * Math.cos(longitude),
      center[1] + radii[1] * Math.sin(latitude),
      center[2] + radii[2] * Math.cos(latitude) * Math.sin(longitude),
    ];
    for (let row = 0; row < rings; row++) for (let column = 0; column < segments; column++) {
      const low = -Math.PI / 2 + row * Math.PI / rings;
      const high = -Math.PI / 2 + (row + 1) * Math.PI / rings;
      const start = column * Math.PI * 2 / segments;
      const end = (column + 1) * Math.PI * 2 / segments;
      const a = point(low, start), b = point(low, end), c = point(high, end), d = point(high, start);
      triangle(a, b, c, color);
      triangle(a, c, d, color);
    }
  };
  return { positions, normals, colors, indices, ellipsoid };
}

function beefSteak() {
  const m = mesh();
  const meat = [157, 54, 49], edge = [103, 38, 37], fat = [244, 221, 190];
  // A compact, rounded low-poly steak with a pale fat rim and marbling.
  m.ellipsoid([0, .13, 0], [.78, .16, .55], edge, 16, 8);
  m.ellipsoid([0, .23, 0], [.69, .13, .46], meat, 16, 8);
  m.ellipsoid([-.12, .31, -.03], [.22, .035, .13], fat, 10, 5);
  m.ellipsoid([.34, .31, .13], [.12, .03, .08], fat, 9, 5);
  m.ellipsoid([-.39, .29, .17], [.11, .027, .06], fat, 9, 5);
  return m;
}

function glb(models) {
  const meshes = models.map((m) => {
    const views = [
      Buffer.from(new Float32Array(m.positions).buffer),
      Buffer.from(new Float32Array(m.normals).buffer),
      Buffer.from(new Uint8Array(m.colors).buffer),
      Buffer.from(new Uint32Array(m.indices).buffer),
    ];
    const count = m.positions.length / 3;
    const minimum = [Infinity, Infinity, Infinity], maximum = [-Infinity, -Infinity, -Infinity];
    for (let index = 0; index < m.positions.length; index++) {
      const axis = index % 3;
      minimum[axis] = Math.min(minimum[axis], m.positions[index]);
      maximum[axis] = Math.max(maximum[axis], m.positions[index]);
    }
    return { views, count, minimum, maximum, indicesCount: m.indices.length };
  });
  let byteCursor = 0;
  for (const model of meshes) for (const view of model.views) { model.offsets ??= []; model.offsets.push(byteCursor); byteCursor += view.length; }
  const bufferViews = meshes.flatMap((model) => model.views.map((view, index) => ({ buffer: 0, byteOffset: model.offsets[index], byteLength: view.length })));
  const accessors = meshes.flatMap((model, index) => {
    const base = index * 4;
    return [
      { bufferView: base, componentType: 5126, count: model.count, type: "VEC3", min: model.minimum, max: model.maximum },
      { bufferView: base + 1, componentType: 5126, count: model.count, type: "VEC3" },
      { bufferView: base + 2, componentType: 5121, count: model.count, type: "VEC4", normalized: true },
      { bufferView: base + 3, componentType: 5125, count: model.indicesCount, type: "SCALAR" },
    ];
  });
  const document = {
    asset: { version: "2.0", generator: "Symmetry Explore Land" },
    scene: 0, scenes: [{ nodes: models.map((_, index) => index) }], nodes: models.map((_, index) => ({ mesh: index })),
    meshes: models.map((_, index) => ({ primitives: [{ attributes: { POSITION: index * 4, NORMAL: index * 4 + 1, COLOR_0: index * 4 + 2 }, indices: index * 4 + 3, material: 0, mode: 4 }] })),
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 }, doubleSided: true }],
    buffers: [{ byteLength: byteCursor }], bufferViews, accessors,
  };
  const json = Buffer.from(JSON.stringify(document));
  const paddedJson = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32);
  json.copy(paddedJson);
  const header = Buffer.alloc(28);
  header.write("glTF", 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(header.length + paddedJson.length + byteCursor, 8);
  header.writeUInt32LE(paddedJson.length, 12);
  header.write("JSON", 16);
  header.writeUInt32LE(byteCursor, 20);
  header.write("BIN\0", 24);
  return Buffer.concat([header.subarray(0, 20), paddedJson, header.subarray(20), ...meshes.flatMap((model) => model.views)]);
}

await mkdir(output, { recursive: true });
for (const [name, create] of [["animal-pollo", chickenRig], ["animal-cerdo", pigRig], ["animal-res", cowRig]]) {
  await writeFile(join(output, name + ".glb"), glb(create()));
}
if (process.argv.includes("--include-beef")) await writeFile(join(output, "carne-res.glb"), glb([beefSteak()]));
