// Regenerate the low-poly, meter-scale livestock meshes used in Explore Land.
// Run from the repository root: node scripts/generate-land-animals.mjs
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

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
  const ellipsoid = (center, radii, color, segments = 12, rings = 8) => {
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
  const cone = (center, radius, height, color) => {
    const tip = [center[0], center[1] + height, center[2]];
    for (let index = 0; index < 10; index++) {
      const a = index * Math.PI / 5, b = (index + 1) * Math.PI / 5;
      triangle(tip, [center[0] + Math.cos(a) * radius, center[1], center[2] + Math.sin(a) * radius],
        [center[0] + Math.cos(b) * radius, center[1], center[2] + Math.sin(b) * radius], color);
    }
  };
  return { positions, normals, colors, indices, ellipsoid, cone };
}

function chicken() {
  const m = mesh();
  const feather = [235, 219, 178], red = [207, 55, 38], yellow = [241, 165, 34];
  m.ellipsoid([0, .3, 0], [.25, .22, .17], feather);
  m.ellipsoid([.19, .48, 0], [.105, .13, .11], feather);
  m.ellipsoid([.29, .46, 0], [.075, .048, .06], yellow, 8, 5);
  m.ellipsoid([.17, .625, 0], [.045, .07, .048], red, 8, 5);
  m.ellipsoid([.23, .52, .095], [.025, .025, .018], [32, 26, 22], 7, 4);
  m.ellipsoid([.23, .52, -.095], [.025, .025, .018], [32, 26, 22], 7, 4);
  m.ellipsoid([-.2, .36, 0], [.1, .11, .12], feather, 8, 5);
  for (const side of [-1, 1]) {
    m.ellipsoid([-.05, .32, side * .14], [.23, .13, .045], [211, 192, 148], 9, 5);
    for (let featherIndex = 0; featherIndex < 3; featherIndex++) {
      m.ellipsoid([-.12 - featherIndex * .09, .35, side * .18], [.09, .045, .035], [245, 231, 198], 7, 4);
    }
  }
  for (let tail = 0; tail < 3; tail++) m.ellipsoid([-.28 - tail * .08, .46 + tail * .035, (tail - 1) * .1], [.08, .14, .055], feather, 7, 4);
  for (const side of [-.08, .08]) m.ellipsoid([-.025, .095, side], [.025, .105, .025], yellow, 6, 4);
  return m;
}

function pig() {
  const m = mesh();
  const pink = [205, 130, 126], snout = [232, 164, 156], dark = [72, 48, 45];
  m.ellipsoid([0, .65, 0], [.72, .43, .34], pink);
  m.ellipsoid([.62, .74, 0], [.27, .29, .27], pink);
  m.ellipsoid([.85, .62, 0], [.18, .15, .22], snout);
  for (const side of [-.14, .14]) {
    m.ellipsoid([.99, .64, side], [.023, .045, .023], dark, 7, 5);
    m.ellipsoid([.71, .89, side * 1.6], [.04, .04, .025], dark, 7, 5);
    m.cone([.5, .95, side * 1.7], .1, .2, pink);
  }
  for (const x of [-.48, .49]) for (const z of [-.25, .25]) m.ellipsoid([x, .27, z], [.1, .28, .09], pink, 7, 5);
  m.ellipsoid([-.73, .74, 0], [.12, .04, .045], pink, 7, 5);
  for (let turn = 0; turn < 7; turn++) {
    const angle = turn * Math.PI * .58;
    m.ellipsoid([-.84 - turn * .045, .74 + Math.sin(angle) * .08, Math.cos(angle) * .075], [.065, .055, .055], pink, 7, 4);
  }
  return m;
}

function cow() {
  const m = mesh();
  const hide = [120, 79, 53], cream = [219, 201, 170], dark = [49, 40, 33];
  m.ellipsoid([0, 1.1, 0], [1.13, .58, .44], hide);
  m.ellipsoid([.85, 1.34, 0], [.38, .43, .32], hide);
  m.ellipsoid([1.15, 1.17, 0], [.26, .21, .29], cream);
  for (const side of [-.22, .22]) {
    m.ellipsoid([.98, 1.55, side * 1.7], [.19, .08, .13], hide, 8, 5);
    m.cone([.86, 1.66, side], .09, .24, cream);
    m.ellipsoid([1.12, 1.43, side], [.035, .035, .023], dark, 7, 4);
  }
  for (const x of [-.74, .73]) for (const z of [-.32, .32]) m.ellipsoid([x, .48, z], [.13, .51, .12], hide, 8, 5);
  m.ellipsoid([-.93, 1.13, 0], [.43, .25, .34], cream, 8, 5);
  m.ellipsoid([-.95, .82, 0], [.08, .42, .07], hide, 7, 5);
  for (const [x, y, z, rx, ry, rz] of [
    [-.24, 1.42, .41, .31, .21, .055], [.34, 1.21, .425, .28, .18, .05],
    [-.22, 1.42, -.41, .31, .21, .055], [.34, 1.21, -.425, .28, .18, .05],
  ]) m.ellipsoid([x, y, z], [rx, ry, rz], [46, 35, 29], 9, 5);
  m.ellipsoid([-.02, .48, 0], [.34, .15, .29], [230, 211, 181], 9, 5);
  for (const x of [-.81, .66]) for (const z of [-.34, .34]) m.ellipsoid([x, .13, z], [.14, .13, .13], [44, 35, 30], 7, 4);
  return m;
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

function glb(m) {
  const views = [
    Buffer.from(new Float32Array(m.positions).buffer),
    Buffer.from(new Float32Array(m.normals).buffer),
    Buffer.from(new Uint8Array(m.colors).buffer),
    Buffer.from(new Uint32Array(m.indices).buffer),
  ];
  const offsets = [];
  let cursor = 0;
  for (const view of views) { offsets.push(cursor); cursor += view.length; }
  const count = m.positions.length / 3;
  const minimum = [0, 1, 2].map((axis) => Math.min(...m.positions.filter((_, index) => index % 3 === axis)));
  const maximum = [0, 1, 2].map((axis) => Math.max(...m.positions.filter((_, index) => index % 3 === axis)));
  const document = {
    asset: { version: "2.0", generator: "Symmetry Explore Land" },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 }, indices: 3, material: 0, mode: 4 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 }, doubleSided: true }],
    buffers: [{ byteLength: cursor }],
    bufferViews: views.map((view, index) => ({ buffer: 0, byteOffset: offsets[index], byteLength: view.length })),
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: "VEC3", min: minimum, max: maximum },
      { bufferView: 1, componentType: 5126, count, type: "VEC3" },
      { bufferView: 2, componentType: 5121, count, type: "VEC4", normalized: true },
      { bufferView: 3, componentType: 5125, count: m.indices.length, type: "SCALAR" },
    ],
  };
  const json = Buffer.from(JSON.stringify(document));
  const paddedJson = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32);
  json.copy(paddedJson);
  const header = Buffer.alloc(28);
  header.write("glTF", 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(header.length + paddedJson.length + cursor, 8);
  header.writeUInt32LE(paddedJson.length, 12);
  header.write("JSON", 16);
  header.writeUInt32LE(cursor, 20);
  header.write("BIN\0", 24);
  return Buffer.concat([header.subarray(0, 20), paddedJson, header.subarray(20), ...views]);
}

await mkdir(output, { recursive: true });
for (const [name, create] of [["animal-pollo", chicken], ["animal-cerdo", pig], ["animal-res", cow], ["carne-res", beefSteak]]) {
  await writeFile(join(output, name + ".glb"), glb(create()));
}
