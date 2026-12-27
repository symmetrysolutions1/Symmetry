// Render transparent, antialiased thumbnails from the same GLB rigs used by Land.
// Run after generate-land-animals.mjs from the repository root.
import { readFile, writeFile } from "node:fs/promises";
import { deflateSync } from "node:zlib";
import { join } from "node:path";

const output = join(process.cwd(), "apps/web/public/land/models");
const WIDTH = 960, HEIGHT = 600, SCALE = 2;
const normalize = ([x, y, z]) => { const length = Math.hypot(x, y, z) || 1; return [x / length, y / length, z / length]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function pngChunk(name, data) {
  const type = Buffer.from(name), length = Buffer.alloc(4), checksum = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  checksum.writeUInt32BE(crc32(Buffer.concat([type, data])));
  return Buffer.concat([length, type, data, checksum]);
}
function encodePng(pixels, width, height) {
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) pixels.copy(rows, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4);
  header[8] = 8; header[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk("IHDR", header), pngChunk("IDAT", deflateSync(rows)), pngChunk("IEND", Buffer.alloc(0))]);
}
function rotate(point, pivot, axis, angle) {
  if (Math.abs(angle) < .00001) return point;
  const [x, y, z] = point.map((value, index) => value - pivot[index]);
  const c = Math.cos(angle), s = Math.sin(angle);
  const turned = axis === "x" ? [x, y * c - z * s, y * s + z * c]
    : axis === "y" ? [x * c + z * s, y, -x * s + z * c]
      : [x * c - y * s, x * s + y * c, z];
  return turned.map((value, index) => value + pivot[index]);
}
const cowHips = [[.68, .88, -.30], [.68, .88, .30], [-.75, .82, -.29], [-.75, .82, .29]];
const rigs = {
  "animal-res": {
    view: [5.25, 1.42, 3.1],
    targetY: .92,
    pose: (index) => {
      if (index === 1) return [[[.72, 1.30, 0], "y", -.11], [[.72, 1.30, 0], "z", -.06]];
      if (index >= 2 && index <= 5) return [[cowHips[index - 2], "z", [.17, -.09, -.12, .06][index - 2]]];
      if (index === 6) return [[[-.98, 1.28, 0], "y", .38]];
    },
    flex: (index, y) => {
      if (index < 2 || index > 5) return;
      const leg = index - 2, [x, , z] = cowHips[leg];
      const knee = leg < 2 ? .48 : .45;
      const t = Math.max(0, Math.min(1, (y - knee + .09) / .175));
      const weight = 1 - t * t * (3 - 2 * t);
      return [[x + .025, knee, z], "z", weight * [-.19, -.05, -.12, -.04][leg]];
    },
  },
  "animal-cerdo": { view: [4.55, 1.42, 3.4], targetY: .64, pose: (index) => {
    if (index === 1) return [[[.48, .70, 0], "z", -.055]];
    if (index >= 2 && index <= 5) { const i = index - 2; return [[[[ -.48, .52, -.24], [-.48, .52, .24], [.48, .52, -.24], [.48, .52, .24]][i], "z", [.27, -.15, -.26, .12][i]]]; }
    if (index === 6) return [[[-.70, .75, 0], "y", .42]];
  } },
  "animal-pollo": { view: [4.0, 1.32, 4.15], targetY: .34, pose: (index) => {
    if (index === 1) return [[[.10, .43, 0], "z", .04]];
    if (index === 2 || index === 3) return [[[0, .32, index === 2 ? -.16 : .16], "x", index === 2 ? -.18 : .18]];
    if (index === 4) return [[[-.20, .42, 0], "y", .28]];
    if (index === 5 || index === 6) return [[[[ -.02, .20, -.075], [-.02, .20, .075]][index - 5], "z", index === 5 ? .33 : -.20]];
  } },
};

async function loadRig(name) {
  const bytes = await readFile(join(output, name + ".glb"));
  const jsonLength = bytes.readUInt32LE(12);
  const doc = JSON.parse(bytes.toString("utf8", 20, 20 + jsonLength));
  const binStart = 28 + jsonLength;
  const read = (accessorIndex) => {
    const accessor = doc.accessors[accessorIndex], view = doc.bufferViews[accessor.bufferView];
    const start = binStart + (view.byteOffset ?? 0);
    return { accessor, start };
  };
  const parts = doc.meshes.map((entry, index) => {
    const primitive = entry.primitives[0];
    const position = read(primitive.attributes.POSITION), normal = read(primitive.attributes.NORMAL), color = read(primitive.attributes.COLOR_0), indices = read(primitive.indices);
    const result = [];
    const operations = [...(rigs[name].pose(index) ?? [])].reverse();
    for (let i = 0; i < indices.accessor.count; i++) {
      const vertex = indices.accessor.componentType === 5123 ? bytes.readUInt16LE(indices.start + i * 2) : bytes.readUInt32LE(indices.start + i * 4);
      const point = [0, 1, 2].map((axis) => bytes.readFloatLE(position.start + vertex * 12 + axis * 4));
      const normalVector = normalize([0, 1, 2].map((axis) => bytes.readFloatLE(normal.start + vertex * 12 + axis * 4)));
      const rgb = [0, 1, 2].map((axis) => bytes[color.start + vertex * 4 + axis] / 255);
      let movedPoint = point, movedNormal = normalVector;
      const flex = rigs[name].flex?.(index, point[1]);
      if (flex) {
        const [pivot, axis, angle] = flex;
        movedPoint = rotate(movedPoint, pivot, axis, angle);
        movedNormal = rotate(movedNormal, [0, 0, 0], axis, angle);
      }
      for (const [pivot, axis, angle] of operations) {
        movedPoint = rotate(movedPoint, pivot, axis, angle);
        const tip = rotate(movedNormal, [0, 0, 0], axis, angle);
        movedNormal = tip;
      }
      result.push({ point: movedPoint, normal: movedNormal, color: rgb });
    }
    const normalSums = new Map();
    for (const item of result) {
      const key = item.point.map((value) => Math.round(value * 10000)).join(":");
      const sum = normalSums.get(key) ?? [0, 0, 0, 0];
      for (let axis = 0; axis < 3; axis++) sum[axis] += item.normal[axis];
      sum[3]++; normalSums.set(key, sum);
    }
    for (const item of result) {
      const sum = normalSums.get(item.point.map((value) => Math.round(value * 10000)).join(":"));
      item.normal = normalize(sum.slice(0, 3));
    }
    return result;
  });
  return parts;
}

function render(name, parts) {
  const highWidth = WIDTH, highHeight = HEIGHT;
  const pixels = Buffer.alloc(highWidth * highHeight * 4);
  const depth = new Float32Array(highWidth * highHeight); depth.fill(-Infinity);
  const camera = normalize(rigs[name].view), worldUp = [0, 1, 0];
  const right = normalize([worldUp[1] * camera[2] - worldUp[2] * camera[1], worldUp[2] * camera[0] - worldUp[0] * camera[2], worldUp[0] * camera[1] - worldUp[1] * camera[0]]);
  const up = normalize([camera[1] * right[2] - camera[2] * right[1], camera[2] * right[0] - camera[0] * right[2], camera[0] * right[1] - camera[1] * right[0]]);
  const target = [0, rigs[name].targetY, 0];
  const triangles = [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const part of parts) for (let i = 0; i + 2 < part.length; i += 3) {
    const vertices = part.slice(i, i + 3).map((item) => {
      const relative = item.point.map((value, axis) => value - target[axis]);
      const projected = [dot(relative, right), dot(relative, up), dot(relative, camera)];
      minX = Math.min(minX, projected[0]); maxX = Math.max(maxX, projected[0]);
      minY = Math.min(minY, projected[1]); maxY = Math.max(maxY, projected[1]);
      return { projected, normal: item.normal, color: item.color };
    });
    triangles.push(vertices);
  }
  const scale = Math.min(highWidth * .82 / (maxX - minX), highHeight * .78 / (maxY - minY));
  const centerX = (minX + maxX) / 2, centerY = (minY + maxY) / 2;
  const keyLight = normalize([.69, 1.18, .56]);
  const fillLight = normalize([-.45, .2, .95]);
  const rimLight = normalize([-.3, .85, -.6]);
  const halfVector = normalize(keyLight.map((value, axis) => value + camera[axis]));
  const groundRelative = [0, -rigs[name].targetY, 0];
  const shadowX = highWidth * .5 + (dot(groundRelative, right) - centerX) * scale;
  const shadowY = highHeight * .53 - (dot(groundRelative, up) - centerY) * scale;
  const shadowWidth = highWidth * .16, shadowHeight = highHeight * .04;
  for (let y = Math.max(0, Math.floor(shadowY - shadowHeight)); y <= Math.min(highHeight - 1, Math.ceil(shadowY + shadowHeight)); y++)
    for (let x = Math.max(0, Math.floor(shadowX - shadowWidth)); x <= Math.min(highWidth - 1, Math.ceil(shadowX + shadowWidth)); x++) {
      const ellipse = ((x - shadowX) / shadowWidth) ** 2 + ((y - shadowY) / shadowHeight) ** 2;
      if (ellipse > 1) continue;
      const pixel = (y * highWidth + x) * 4;
      pixels[pixel] = 34; pixels[pixel + 1] = 42; pixels[pixel + 2] = 39;
      pixels[pixel + 3] = Math.round((1 - ellipse) * 48);
    }
  for (const triangle of triangles) {
    const v = triangle.map((item) => ({
      x: highWidth * .5 + (item.projected[0] - centerX) * scale,
      y: highHeight * .53 - (item.projected[1] - centerY) * scale,
      z: item.projected[2], normal: item.normal, color: item.color,
    }));
    const area = (v[1].x - v[0].x) * (v[2].y - v[0].y) - (v[1].y - v[0].y) * (v[2].x - v[0].x);
    if (Math.abs(area) < .01) continue;
    const x0 = Math.max(0, Math.floor(Math.min(...v.map((item) => item.x)))), x1 = Math.min(highWidth - 1, Math.ceil(Math.max(...v.map((item) => item.x))));
    const y0 = Math.max(0, Math.floor(Math.min(...v.map((item) => item.y)))), y1 = Math.min(highHeight - 1, Math.ceil(Math.max(...v.map((item) => item.y))));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + .5, py = y + .5;
      const w0 = ((v[1].x - px) * (v[2].y - py) - (v[1].y - py) * (v[2].x - px)) / area;
      const w1 = ((v[2].x - px) * (v[0].y - py) - (v[2].y - py) * (v[0].x - px)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const pixel = y * highWidth + x, z = w0 * v[0].z + w1 * v[1].z + w2 * v[2].z;
      if (z <= depth[pixel]) continue;
      depth[pixel] = z;
      const normal = normalize([0, 1, 2].map((axis) => w0 * v[0].normal[axis] + w1 * v[1].normal[axis] + w2 * v[2].normal[axis]));
      const diffuse = .35 + .65 * Math.max(0, dot(normal, keyLight)) + .19 * Math.max(0, dot(normal, fillLight));
      const rim = .11 * Math.max(0, dot(normal, rimLight)) * (1 - Math.max(0, dot(normal, camera)));
      const gloss = .055 * Math.max(0, dot(normal, halfVector)) ** 20;
      for (let axis = 0; axis < 3; axis++) {
        const linear = (w0 * v[0].color[axis] + w1 * v[1].color[axis] + w2 * v[2].color[axis]) * diffuse + rim + gloss;
        pixels[pixel * 4 + axis] = Math.round(Math.pow(Math.min(1, linear), 1 / 2.2) * 255);
      }
      pixels[pixel * 4 + 3] = 255;
    }
  }
  const result = Buffer.alloc((WIDTH / SCALE) * (HEIGHT / SCALE) * 4);
  for (let y = 0; y < HEIGHT / SCALE; y++) for (let x = 0; x < WIDTH / SCALE; x++) {
    const targetIndex = (y * (WIDTH / SCALE) + x) * 4;
    for (let channel = 0; channel < 4; channel++) {
      let total = 0;
      for (let dy = 0; dy < SCALE; dy++) for (let dx = 0; dx < SCALE; dx++) total += pixels[((y * SCALE + dy) * highWidth + x * SCALE + dx) * 4 + channel];
      result[targetIndex + channel] = Math.round(total / (SCALE * SCALE));
    }
  }
  return encodePng(result, WIDTH / SCALE, HEIGHT / SCALE);
}

for (const [name, filename] of [["animal-res", "establo-res.png"], ["animal-pollo", "gallinero.png"], ["animal-cerdo", "corral-cerdos.png"]]) {
  await writeFile(join(output, filename), render(name, await loadRig(name)));
  console.log("Render actualizado: " + filename);
}
