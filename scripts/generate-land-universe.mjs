// Rebuild the original, meter-scale Symmetry Land models with Node from the repository root.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { buildLandOperations } from "./land-operation-models.mjs";

const output = new URL("../apps/web/public/land/models/", import.meta.url);
const palette = {
  house: [106, 180, 225], stable: [79, 145, 191], pig: [65, 151, 174], chicken: [132, 194, 222],
  timber: [99, 70, 43], trim: [179, 158, 121], frame: [36, 54, 67],
  roof: [37, 48, 60], seam: [58, 73, 88], stone: [123, 115, 99],
  houseRoof: [162, 83, 43], houseRoofSeam: [187, 107, 61],
  window: [240, 183, 91], dark: [28, 37, 44], grass: [92, 112, 55],
  soil: [103, 67, 43], dirt: [165, 133, 88], gold: [218, 157, 53],
  foliage: [61, 102, 46], water: [46, 118, 135],
};

const shade = (color, factor) => color.map((value) => Math.max(0, Math.min(255, Math.round(value * factor))));
const noise = (value) => {
  const part = Math.sin(value * 127.1 + 311.7) * 43758.5453;
  return part - Math.floor(part);
};

function mesh(name) {
  return { name, positions: [], normals: [], colors: [], indices: [] };
}

function triangle(target, a, b, c, color) {
  const [ux, uy, uz] = b.map((value, axis) => value - a[axis]);
  const [vx, vy, vz] = c.map((value, axis) => value - a[axis]);
  const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const length = Math.hypot(...normal);
  if (!length) return;
  for (const point of [a, b, c]) {
    target.indices.push(target.positions.length / 3);
    target.positions.push(...point);
    target.normals.push(...normal.map((value) => value / length));
    target.colors.push(...color, 255);
  }
}

function quad(target, a, b, c, d, color) {
  triangle(target, a, b, c, color);
  triangle(target, a, c, d, color);
}

function box(target, x, y, z, width, height, depth, color) {
  const a = [x - width / 2, y, z - depth / 2], b = [x + width / 2, y, z - depth / 2];
  const c = [x + width / 2, y, z + depth / 2], d = [x - width / 2, y, z + depth / 2];
  const [e, f, g, h] = [a, b, c, d].map(([px, py, pz]) => [px, py + height, pz]);
  quad(target, e, h, g, f, color);
  quad(target, a, e, f, b, color);
  quad(target, b, f, g, c, color);
  quad(target, c, g, h, d, color);
  quad(target, d, h, e, a, color);
  quad(target, a, b, c, d, color);
}

function silo(target, x, z, radius = 1.5, height = 7) {
  const sides = 18, lower = [105, 164, 193], upper = [148, 198, 219];
  for (let side = 0; side < sides; side++) {
    const a = side * Math.PI * 2 / sides, b = (side + 1) * Math.PI * 2 / sides;
    const p = (angle, y) => [x + Math.cos(angle) * radius, y, z + Math.sin(angle) * radius];
    const band = side % 3 === 0 ? upper : lower;
    quad(target, p(a, .35), p(a, height), p(b, height), p(b, .35), band);
    quad(target, [x, height, z], p(b, height), p(a, height), [x, height + 1.2, z], palette.roof);
    quad(target, [x, .35, z], p(a, .35), p(b, .35), [x, .35, z], palette.frame);
  }
  for (const y of [1.2, 4.1, height - .08]) {
    for (let side = 0; side < sides; side++) {
      const a = side * Math.PI * 2 / sides, b = (side + 1) * Math.PI * 2 / sides;
      quad(target, [x + Math.cos(a) * (radius + .05), y, z + Math.sin(a) * (radius + .05)],
        [x + Math.cos(b) * (radius + .05), y, z + Math.sin(b) * (radius + .05)],
        [x + Math.cos(b) * (radius + .05), y + .12, z + Math.sin(b) * (radius + .05)],
        [x + Math.cos(a) * (radius + .05), y + .12, z + Math.sin(a) * (radius + .05)], palette.frame);
    }
  }
  box(target, x + radius + .3, .35, z, .52, 2.5, .52, palette.frame);
  for (let rung = 0; rung < 6; rung++) box(target, x + radius + .3, .55 + rung * .36, z + .3, .64, .065, .08, palette.trim);
}

function roof(target, width, depth, eave, profile, color, seam = palette.seam) {
  const length = depth / 2;
  const coordinates = profile.map(([x, rise]) => [x * width / 2, eave + rise]);
  for (let index = 1; index < coordinates.length; index++) {
    const [x, y] = coordinates[index - 1], [nextX, nextY] = coordinates[index];
    const count = Math.ceil(depth / .63);
    for (let panel = 0; panel < count; panel++) {
      const z = -length + panel * depth / count, end = -length + (panel + 1) * depth / count;
      quad(target, [x, y, z], [x, y, end], [nextX, nextY, end], [nextX, nextY, z], shade(color, .89 + .23 * noise(panel)));
      if (panel > 0) {
        quad(target, [x, y + .064, z], [x, y + .064, z + .056], [nextX, nextY + .064, z + .056],
          [nextX, nextY + .064, z], seam);
      }
    }
    for (const side of [-1, 1]) {
      const z = side * length;
      quad(target, [x, y - .16, z], [nextX, nextY - .16, z], [nextX, nextY, z], [x, y, z], palette.frame);
    }
  }
  const ridge = coordinates.find(([x]) => x === 0);
  if (ridge) box(target, 0, ridge[1] - .025, 0, .19, .14, depth + .06, seam);
}

function woodSiding(target, width, depth, eave, wall) {
  for (let row = 0; row < Math.ceil((eave - .45) / .34); row++) {
    const low = .45 + row * .34, high = Math.min(low + .34, eave);
    const highlight = shade(wall, (row < 2 ? .77 : .90) + noise(row + width) * .16);
    const lip = shade(highlight, 1.19);
    const board = (x, z) => [x, low, z], upper = (x, z) => [x, high, z];
    const x = width / 2 + .045, z = depth / 2 + .045;
    quad(target, board(-x, z), board(x, z), upper(x, z - .028), upper(-x, z - .028), highlight);
    quad(target, board(x, -z), board(-x, -z), upper(-x, -z + .028), upper(x, -z + .028), highlight);
    quad(target, board(x, z), board(x, -z), upper(x - .028, -z), upper(x - .028, z), shade(highlight, .91));
    quad(target, board(-x, -z), board(-x, z), upper(-x + .028, z), upper(-x + .028, -z), shade(highlight, .91));
    for (const side of [-1, 1]) {
      const split = (noise(width * 6 + row * 7 + side) - .5) * width * .78;
      box(target, split, low, side * (z + .017), .031, Math.min(high - low, .3) * .96, .024, shade(highlight, .69));
      box(target, 0, low + .022, side * (z + .006), width, .027, .018, lip);
    }
  }
  for (const sideX of [-1, 1]) for (const sideZ of [-1, 1]) {
    box(target, sideX * width / 2, .43, sideZ * depth / 2, .22, eave - .43, .22, shade(wall, 1.21));
  }
}

function frontWindow(target, x, y, z, width, height, wall) {
  box(target, x, y, z, width, height, .19, palette.frame);
  box(target, x, y + height * .1, z + .1, width * .82, height * .81, .06, palette.window);
  box(target, x, y + height * .15, z + .138, .065, height * .76, .058, palette.frame);
  box(target, x, y + height * .5, z + .138, width * .82, .06, .058, palette.frame);
  box(target, x, y - .05, z + .12, width * 1.14, .112, .21, palette.trim);
  for (const side of [-1, 1]) {
    const shutter = x + width * .62 * side;
    box(target, shutter, y + .07, z + .025, width * .22, height * .92, .16, shade(wall, .76));
    for (const rail of [.25, .7]) box(target, shutter, y + height * rail, z + .125, width * .23, .072, .047, shade(wall, 1.26));
  }
}

function doorBrace(target, x, z, halfWidth, bottom, top, direction, color) {
  const q = .065;
  quad(target, [x - halfWidth, bottom + q * direction, z], [x + halfWidth, top - q * direction, z],
    [x + halfWidth, top + q * direction, z], [x - halfWidth, bottom - q * direction, z], color);
}

function building(name, width, depth, eave, rise, wall, style = "gable") {
  const result = mesh(name);
  const front = depth / 2;
  box(result, 0, 0, 0, width + .18, .45, depth + .18, palette.stone);
  box(result, 0, .45, 0, width, eave - .45, depth, wall);
  const profile = style === "barn"
    ? [[-1, 0], [-.68, rise * .66], [0, rise], [.68, rise * .66], [1, 0]]
    : [[-1, 0], [0, rise], [1, 0]];
  for (let i = 1; i < profile.length; i++) {
    const [x, height] = profile[i - 1], [nextX, nextHeight] = profile[i];
    const a = [x * width / 2, eave, front], b = [nextX * width / 2, eave, front];
    const c = [b[0], eave + nextHeight, front], d = [a[0], eave + height, front];
    quad(result, a, b, c, d, wall);
    quad(result, ...[b, a, d, c].map(([px, py]) => [px, py, -front]), wall);
  }
  woodSiding(result, width, depth, eave, wall);
  const roofColor = style === "barn" ? palette.houseRoof : palette.roof;
  const roofSeam = style === "barn" ? palette.houseRoofSeam : palette.seam;
  roof(result, width + .85, depth + .9, eave, profile, roofColor, roofSeam);
  const doorWidth = width * (style === "stable" ? .36 : .28);
  box(result, 0, .45, front + .06, doorWidth, eave * .61, .14, palette.trim);
  box(result, 0, .46, front + .15, doorWidth * .84, eave * .54, .12, style === "stable" ? palette.dark : shade(wall, .61));
  if (style !== "stable") {
    const base = .64, top = eave * .49;
    for (const side of [-1, 1]) {
      const x = doorWidth * .21 * side;
      doorBrace(result, x, front + .227, doorWidth * .18, base, top, 1, shade(wall, 1.29));
      doorBrace(result, x, front + .23, doorWidth * .18, top, base, -1, shade(wall, 1.24));
    }
    box(result, 0, .48, front + .227, .07, eave * .51, .032, palette.frame);
  }
  box(result, 0, .12, front + .57, width * .31, .14, .87, palette.stone);
  for (const x of [-width * .31, width * .31]) {
    frontWindow(result, x, eave * .47, front + .09, width * .146, eave * .29, wall);
  }
  for (const side of [-1, 1]) {
    const sideWall = side * width / 2;
    for (const z of [-depth * .28, depth * .28]) {
      box(result, sideWall, eave * .48, z, .18, eave * .25, depth * .15, palette.frame);
      box(result, sideWall + .098 * side, eave * .516, z, .055, eave * .17, depth * .116, shade(palette.window, .86));
      box(result, sideWall + .13 * side, eave * .5, z, .055, eave * .21, .07, palette.frame);
    }
  }
  if (style === "barn") {
    frontWindow(result, 0, eave + rise * .28, front + .075, 1.64, 1.28, wall);
    silo(result, width * .86, -depth * .18, 1.45, 6.5);
    box(result, width * .31, eave + .12, -depth * .22, .75, rise * .72, .78, palette.stone);
    box(result, width * .31, eave + rise * .72, -depth * .22, .92, .23, .91, palette.roof);
    box(result, 0, .02, front + 1.78, width * .56, .26, 2.93, palette.stone);
    for (let z = front + .37; z < front + 3.25; z += .23) {
      box(result, 0, .29, z, width * .545, .075, .219, shade(palette.timber, .82 + noise(z) * .41));
    }
    for (const x of [-width * .24, width * .24]) {
      box(result, x, .35, front + 2.65, .19, eave * .54, .19, palette.trim);
      box(result, x, .35, front + 2.65, .27, .16, .26, palette.frame);
      const planterX = x + Math.sign(x) * .8;
      box(result, planterX, .04, front + 2.7, .57, .42, .53, [146, 99, 66]);
      for (let leaf = 0; leaf < 6; leaf++) {
        const angle = leaf * Math.PI / 3;
        triangle(result, [planterX, .5, front + 2.7],
          [planterX + Math.cos(angle) * .35, 1.02 + noise(leaf) * .21, front + 2.7 + Math.sin(angle) * .35],
          [planterX + Math.cos(angle + .84) * .32, .7, front + 2.7 + Math.sin(angle + .84) * .32],
          shade(palette.foliage, .92 + noise(leaf) * .39));
      }
    }
    quad(result, [-width * .28, eave * .69, front], [-width * .28, eave * .6, front + 2.9],
      [width * .28, eave * .6, front + 2.9], [width * .28, eave * .69, front], roofColor);
  }
  return result;
}

function fence(target, x, z, width, depth, gate = 0, amber = false) {
  const half = width / 2, front = depth / 2;
  const corners = [[x - half, z - front], [x + half, z - front], [x + half, z + front], [x - half, z + front]];
  for (let i = 0; i < corners.length; i++) {
    const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % corners.length];
    const count = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 4));
    for (let step = 0; step < count; step++) {
      const px = ax + (bx - ax) * step / count, pz = az + (bz - az) * step / count;
      const qx = ax + (bx - ax) * (step + 1) / count, qz = az + (bz - az) * (step + 1) / count;
      const frontGate = i === 2 && Math.abs((px + qx) / 2 - x) < gate / 2;
      const sideGate = amber && i === 3 && Math.abs((pz + qz) / 2 - (z - 25)) < 4;
      if (frontGate || sideGate) continue;
      box(target, px, 0, pz, .22, 1.27, .22, palette.timber);
      for (const y of [.42, .83]) box(target, (px + qx) / 2, y, (pz + qz) / 2,
        Math.max(.09, Math.abs(qx - px)), .13, Math.max(.09, Math.abs(qz - pz)), palette.timber);
      if (amber) box(target, (px + qx) / 2, .043, (pz + qz) / 2,
        Math.max(.15, Math.abs(qx - px)), .042, Math.max(.15, Math.abs(qz - pz)), palette.gold);
    }
  }
}

function tree(target, x, z, height, seed) {
  box(target, x, 0, z, height * .075, height * .83, height * .075, palette.timber);
  if (seed % 4 !== 0) {
    for (let crown = 0; crown < 3; crown++) {
      const radius = height * (.24 - crown * .034);
      const centerX = x + (noise(seed * 7 + crown) - .5) * height * .36;
      const centerZ = z + (noise(seed * 8 + crown) - .5) * height * .36;
      const centerY = height * (.69 + crown * .105);
      const ring = (edge, scale, y) => {
        const angle = edge * Math.PI * 2 / 7;
        const irregular = .83 + .24 * noise(seed + edge % 7);
        return [centerX + radius * scale * irregular * Math.cos(angle), y, centerZ + radius * scale * irregular * Math.sin(angle)];
      };
      for (let side = 0; side < 7; side++) {
        const color = shade(palette.foliage, .82 + noise(side + seed) * .53);
        const left = ring(side, 1, centerY), right = ring(side + 1, 1, centerY);
        const leftTop = ring(side, .57, centerY + radius * .64), rightTop = ring(side + 1, .57, centerY + radius * .64);
        quad(target, left, leftTop, rightTop, right, color);
        triangle(target, leftTop, [centerX, centerY + radius * .87, centerZ], rightTop, color);
        triangle(target, [centerX, centerY - radius * .67, centerZ], left, right, shade(color, .76));
      }
    }
    return;
  }
  for (let layer = 0; layer < 3; layer++) {
    const radius = height * (.24 - layer * .055);
    const base = height * (.36 + layer * .19);
    const top = [x + (noise(seed + layer) - .5) * radius, base + height * .49, z];
    for (let side = 0; side < 7; side++) {
      const a = side * Math.PI * 2 / 7;
      const b = (side + 1) * Math.PI * 2 / 7;
      triangle(target, [x + radius * Math.cos(a), base, z + radius * Math.sin(a)], top,
        [x + radius * Math.cos(b), base, z + radius * Math.sin(b)], shade(palette.foliage, .71 + noise(seed + side) * .54));
    }
  }
}

function field(name, width, depth, crop) {
  const result = mesh(name);
  box(result, 0, 0, 0, width, .12, depth, palette.soil);
  for (let row = -width / 2 + .85; row < width / 2 - .4; row += 1.55) {
    const soil = shade(palette.soil, .94 + noise(row) * .28);
    box(result, row, .12, 0, .75, .17, depth - .8, soil);
    if (!crop) continue;
    for (let z = -depth / 2 + .85; z < depth / 2 - .45; z += 1.12) {
      const height = .76 + noise(row + z) * .62;
      const color = shade(crop, .84 + noise(row * 3 + z) * .34);
      const crown = [row, height, z];
      for (let leaf = 0; leaf < 5; leaf++) {
        const a = z + leaf * Math.PI * 2 / 5, b = a + Math.PI * 2 / 5;
        const point = (angle) => [row + Math.cos(angle) * .51, height * .59, z + Math.sin(angle) * .48];
        triangle(result, point(a), crown, point(b), shade(color, .86 + noise(z + leaf) * .27));
        triangle(result, point(b), [row, .31, z], point(a), shade(color, .73));
      }
    }
  }
  return result;
}

function pond(target, x, z, width, depth) {
  for (let edge = 0; edge < 20; edge++) {
    const at = (step, scale, y) => {
      const angle = step / 20 * Math.PI * 2;
      const irregular = .87 + noise(step % 20) * .13;
      return [x + Math.cos(angle) * width * scale * irregular / 2, y,
        z + Math.sin(angle) * depth * scale * irregular / 2];
    };
    triangle(target, [x, .085, z], at(edge + 1, 1, .085), at(edge, 1, .085), shade(palette.water, .91 + noise(edge) * .14));
    quad(target, at(edge, 1, .085), at(edge + 1, 1, .085), at(edge + 1, 1.13, .055), at(edge, 1.13, .055), palette.dirt);
  }
  for (let i = 0; i < 8; i++) box(target, x + (noise(i + 22) - .5) * width * .57, .091,
    z + (noise(i + 70) - .5) * depth * .53, width * (.08 + noise(i) * .14), .008, .08, [111, 164, 159]);
}

function curvedRoad(target, waypoints, width) {
  const points = [waypoints[0]];
  for (let i = 1; i < waypoints.length - 1; i++) {
    const corner = waypoints[i];
    const entry = corner.map((value, axis) => value * .72 + waypoints[i - 1][axis] * .28);
    const exit = corner.map((value, axis) => value * .72 + waypoints[i + 1][axis] * .28);
    for (let step = 0; step <= 5; step++) {
      const t = step / 5, u = 1 - t;
      points.push(corner.map((value, axis) => u * u * entry[axis] + 2 * t * u * value + t * t * exit[axis]));
    }
  }
  points.push(waypoints[waypoints.length - 1]);
  const edges = points.map(([x, z], index) => {
    const [ax, az] = points[Math.max(0, index - 1)];
    const [bx, bz] = points[Math.min(points.length - 1, index + 1)];
    const length = Math.hypot(bx - ax, bz - az);
    return [-1, 1].map((side) => [x + (az - bz) / length * width / 2 * side, .085,
      z + (bx - ax) / length * width / 2 * side]);
  });
  for (let i = 1; i < edges.length; i++) {
    const [a, b] = edges[i - 1], [c, d] = edges[i];
    const berm = (point, opposite) => [
      point[0] + (point[0] - opposite[0]) * .11, .051, point[2] + (point[2] - opposite[2]) * .11,
    ];
    quad(target, berm(a, b), berm(c, d), c, a, shade(palette.dirt, .78));
    quad(target, b, d, berm(d, c), berm(b, a), shade(palette.dirt, .77));
    quad(target, a, c, d, b, shade(palette.dirt, .97 + noise(i) * .07));
    for (const lane of [.23, .77]) {
      const at = (p, q, ratio) => [p[0] + (q[0] - p[0]) * ratio, .091, p[2] + (q[2] - p[2]) * ratio];
      quad(target, at(a, b, lane), at(c, d, lane), at(c, d, lane + .038), at(a, b, lane + .038), shade(palette.dirt, .79));
    }
  }
}

function place(target, source, x, z, bearing = 0) {
  const sine = Math.sin(bearing), cosine = Math.cos(bearing);
  const base = target.positions.length / 3;
  for (let i = 0; i < source.positions.length; i += 3) {
    const [px, py, pz] = source.positions.slice(i, i + 3);
    const [nx, ny, nz] = source.normals.slice(i, i + 3);
    target.positions.push(x + px * cosine - pz * sine, py, z + px * sine + pz * cosine);
    target.normals.push(nx * cosine - nz * sine, ny, nx * sine + nz * cosine);
  }
  for (const color of source.colors) target.colors.push(color);
  for (const index of source.indices) target.indices.push(base + index);
}

async function readAnimal(name) {
  const bytes = await readFile(new URL(name + ".glb", output));
  const jsonLength = bytes.readUInt32LE(12);
  const model = JSON.parse(bytes.toString("utf8", 20, 20 + jsonLength));
  const data = (index) => {
    const accessor = model.accessors[index], view = model.bufferViews[accessor.bufferView];
    const start = 28 + jsonLength + view.byteOffset;
    return [start, accessor.count, accessor.componentType];
  };
  const result = mesh(name);
  for (const shape of model.meshes) for (const part of shape.primitives) {
    const [positions, count] = data(part.attributes.POSITION);
    const [normals] = data(part.attributes.NORMAL);
    const [colors] = data(part.attributes.COLOR_0);
    const [indices, indexCount, indexType] = data(part.indices);
    const base = result.positions.length / 3;
    for (let i = 0; i < count; i++) {
      for (let axis = 0; axis < 3; axis++) {
        result.positions.push(bytes.readFloatLE(positions + i * 12 + axis * 4));
        result.normals.push(bytes.readFloatLE(normals + i * 12 + axis * 4));
      }
      result.colors.push(...bytes.subarray(colors + i * 4, colors + i * 4 + 4));
    }
    for (let i = 0; i < indexCount; i++) {
      result.indices.push(base + (indexType === 5123 ? bytes.readUInt16LE(indices + i * 2) : bytes.readUInt32LE(indices + i * 4)));
    }
  }
  return result;
}

function shelter(name, width, depth, color, height, style) {
  const yard = mesh("Patio y cerca");
  box(yard, 0, 0, 0, width, .11, depth, palette.grass);
  fence(yard, 0, 0, width, depth, 4);
  const houseWidth = Math.max(width * .53, depth * .38);
  const houseDepth = Math.min(width * .53, depth * .38);
  const cornerBuilding = building(name, houseWidth, houseDepth, height, height * .52, color, style);
  let west = Infinity, north = Infinity;
  for (let index = 0; index < cornerBuilding.positions.length; index += 3) {
    west = Math.min(west, cornerBuilding.positions[index]);
    north = Math.min(north, cornerBuilding.positions[index + 2]);
  }
  const inset = Math.min(.8, width * .05, depth * .05);
  for (let index = 0; index < cornerBuilding.positions.length; index += 3) {
    cornerBuilding.positions[index] = -width / 2 + inset + (cornerBuilding.positions[index] - west) / 3;
    cornerBuilding.positions[index + 1] /= 3;
    cornerBuilding.positions[index + 2] = -depth / 2 + inset + (cornerBuilding.positions[index + 2] - north) / 3;
  }
  return [yard, cornerBuilding];
}

const house = building("Casa de madera azul celeste", 13, 10, 5.4, 3.45, palette.house, "barn");
const pig = shelter("Corral de cerdos azul petróleo", 20, 25, palette.pig, 3.3);
const chicken = shelter("Gallinero azul claro", 20, 20, palette.chicken, 2.65);
const stable = shelter("Establo azul pizarra", 30, 50, palette.stable, 4.1, "stable");
const soil = field("Suelo preparado", 18, 18);
const crops = field("Cultivo en surcos", 18, 18, [86, 135, 49]);
const [cowModel, pigModel, chickenModel] = await Promise.all(
  ["animal-res", "animal-cerdo", "animal-pollo"].map(readAnimal),
);

const farm = mesh("Universo Symmetry");
box(farm, 0, -1.8, 0, 112, 1.8, 100, [75, 55, 35]);
for (let x = -52; x <= 52; x += 8) for (let z = -46; z <= 46; z += 8) {
  box(farm, x, 0, z, 8, .036, 8, shade(palette.grass, .973 + noise(x * 2 + z) * .054));
}
fence(farm, 0, 0, 110, 98, 13, true);
curvedRoad(farm, [[0, 50], [0, 35], [-2, 21], [-7, 6], [-12, -3], [-25, -13], [-43, -22], [-56, -25]], 6);
curvedRoad(farm, [[-7, 6], [2, 1], [12, -5], [18, -7], [31, -6]], 4.5);
place(farm, house, 20, -16);
place(farm, pig[1], -21.5, 7.5);
place(farm, chicken[1], 37, -9);
place(farm, stable[1], 32.5, 39.5);
fence(farm, 32, 27, 29, 25, 5);
fence(farm, -24, 2, 15, 14, 4);
const fields = [
  [-31, -34, 31, 13, null], [0, -33, 23, 16, [161, 148, 53]], [-41, -6, 13, 20, [75, 126, 46]],
  [-39, 17, 19, 18, [65, 119, 48]], [-25, 35, 33, 17, null],
  [9, 28, 12, 23, [95, 139, 50]], [14, 44, 18, 7, [183, 147, 58]], [39, 5, 23, 11, [175, 140, 55]],
];
for (const [x, z, width, depth, crop] of fields) {
  place(farm, field("Lote", width, depth, crop), x, z);
  fence(farm, x, z, width + .9, depth + .9, 3.5);
}
pond(farm, 43, 44, 17, 7);
for (let i = 0; i < 36; i++) {
  const x = i < 23 ? 29 + noise(i + 90) * 22 : -52 + noise(i + 50) * 37;
  const z = i < 23 ? -43 + noise(i + 40) * 19 : 43 + noise(i + 12) * 4;
  tree(farm, x, z, 3.1 + noise(i) * 5.8, i);
}
for (const [x, z] of [[34, 29], [39, 22], [28, 32], [41, 33]]) place(farm, cowModel, x, z, x / 6);
for (const [x, z] of [[-25, 5], [-28, 3], [-21, 7]]) place(farm, pigModel, x, z, x / 4);
for (const [x, z] of [[33, -5], [35, -3], [37, -4]]) place(farm, chickenModel, x, z, z);
const tractor = mesh("Tractor");
box(tractor, 0, .62, 0, 1.44, .49, 2.65, [186, 129, 44]);
box(tractor, 0, 1.11, -.53, 1.15, .42, 1.3, [200, 139, 45]);
box(tractor, 0, 1.03, .54, 1.1, 1.05, .81, [68, 93, 101]);
box(tractor, 0, 2.08, .54, 1.27, .12, .96, palette.roof);
for (const side of [-1, 1]) {
  box(tractor, side * .75, .07, .72, .43, 1.25, 1.25, [43, 40, 33]);
  box(tractor, side * .63, .07, -.88, .33, .84, .86, [46, 42, 35]);
}
place(farm, tractor, -20, 31, -.26);
for (let i = 0; i < 5; i++) {
  const x = 11 + i * 4;
  box(farm, x, 0, -8, .11, 3.35, .11, palette.timber);
  box(farm, x, 3.2, -8, .29, .32, .23, palette.window);
}

function indexSharedVertices(source) {
  const result = mesh(source.name);
  const keys = new Map();
  for (const i of source.indices) {
    const position = source.positions.slice(i * 3, i * 3 + 3);
    const normal = source.normals.slice(i * 3, i * 3 + 3);
    const color = source.colors.slice(i * 4, i * 4 + 4);
    const key = [...position, ...normal, ...color].map(Math.fround).join(",");
    let index = keys.get(key);
    if (index === undefined) {
      index = keys.size;
      keys.set(key, index);
      result.positions.push(...position);
      result.normals.push(...normal);
      result.colors.push(...color);
    }
    result.indices.push(index);
  }
  return result;
}

function glb(models) {
  const chunks = [], bufferViews = [], accessors = [];
  let cursor = 0;
  function accessor(array, componentType, type, count, bounds = {}) {
    const bytes = Buffer.from(array.buffer);
    const padding = (4 - bytes.length % 4) % 4;
    chunks.push(bytes, Buffer.alloc(padding));
    bufferViews.push({ buffer: 0, byteOffset: cursor, byteLength: bytes.length });
    cursor += bytes.length + padding;
    return accessors.push({ bufferView: bufferViews.length - 1, componentType, type, count, ...bounds }) - 1;
  }
  const meshes = models.map(indexSharedVertices).map(({ name, positions, normals, colors, indices }) => {
    const count = positions.length / 3;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    positions.forEach((value, i) => {
      const axis = i % 3, converted = Math.fround(value);
      min[axis] = Math.min(min[axis], converted);
      max[axis] = Math.max(max[axis], converted);
    });
    const small = count <= 65536;
    return { name, primitives: [{
      attributes: {
        POSITION: accessor(new Float32Array(positions), 5126, "VEC3", count, { min, max }),
        NORMAL: accessor(new Float32Array(normals), 5126, "VEC3", count),
        COLOR_0: accessor(new Uint8Array(colors), 5121, "VEC4", count, { normalized: true }),
      },
      indices: accessor(small ? new Uint16Array(indices) : new Uint32Array(indices), small ? 5123 : 5125, "SCALAR", indices.length),
      material: 0,
    }] };
  });
  const nodes = meshes.map((model, index) => ({ name: model.name, mesh: index }));
  const json = Buffer.from(JSON.stringify({
    asset: { version: "2.0", generator: "Symmetry Land" }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes, meshes, materials: [{ doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: .96 } }],
    accessors, bufferViews, buffers: [{ byteLength: cursor }],
  }));
  const body = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32);
  json.copy(body);
  const header = Buffer.alloc(20), bin = Buffer.alloc(8);
  header.write("glTF"); header.writeUInt32LE(2, 4); header.writeUInt32LE(28 + body.length + cursor, 8);
  header.writeUInt32LE(body.length, 12); header.write("JSON", 16);
  bin.writeUInt32LE(cursor, 0); bin.write("BIN\0", 4);
  return Buffer.concat([header, body, bin, ...chunks]);
}

function dockSeedling() {
  const model = mesh("Planta sembrada en primer plano");
  const pointOnSoil = (index, radius, height) => {
    const angle = index * Math.PI / 6;
    const variation = .89 + noise(index % 12) * .18;
    return [Math.cos(angle) * radius * variation, height, Math.sin(angle) * radius * variation];
  };
  for (let i = 0; i < 12; i++) {
    const lowA = pointOnSoil(i, .96, .02), lowB = pointOnSoil(i + 1, .96, .02);
    const highA = pointOnSoil(i, .64, .32), highB = pointOnSoil(i + 1, .64, .32);
    quad(model, lowA, highA, highB, lowB, shade(palette.soil, .86 + noise(i) * .24));
    triangle(model, [0, .42, 0], highB, highA, shade(palette.soil, 1.04 + noise(i) * .24));
  }

  const stem = [[0, .32, 0], [.02, 1.2, -.04], [.12, 2.13, -.06], [.16, 2.77, 0]];
  const stemPoint = (node, index) => {
    const [x, y, z] = stem[node];
    const angle = index * Math.PI / 3;
    const radius = .083 - node * .017;
    return [x + Math.cos(angle) * radius, y, z + Math.sin(angle) * radius];
  };
  for (let level = 1; level < stem.length; level++) {
    for (let i = 0; i < 6; i++) {
      quad(model, stemPoint(level - 1, i), stemPoint(level, i), stemPoint(level, i + 1),
        stemPoint(level - 1, i + 1), [101, 144, 61]);
    }
  }

  const leaves = [
    { node: 1, angle: 2.86, span: 1.50, lift: .57, width: .37, color: [76, 132, 53] },
    { node: 1, angle: -.21, span: 1.38, lift: .38, width: .38, color: [102, 157, 62] },
    { node: 2, angle: 1.89, span: 1.18, lift: .50, width: .32, color: [96, 147, 55] },
    { node: 2, angle: -.62, span: 1.25, lift: .62, width: .32, color: [124, 173, 65] },
    { node: 3, angle: 2.6, span: .69, lift: .57, width: .21, color: [139, 184, 72] },
  ];
  for (const { node, angle, span, lift, width, color } of leaves) {
    const [x, y, z] = stem[node];
    const cosine = Math.cos(angle), sine = Math.sin(angle);
    const section = (t) => {
      const across = width * Math.pow(Math.sin(Math.PI * t), 1.1);
      const center = [x + cosine * t * span, y + lift * t + .32 * Math.sin(Math.PI * t), z + sine * t * span];
      return [
        [center[0] + sine * across, center[1] - across * .40, center[2] - cosine * across],
        center,
        [center[0] - sine * across, center[1] - across * .33, center[2] + cosine * across],
      ];
    };
    for (let i = 0; i < 9; i++) {
      const a = section(i / 9), b = section((i + 1) / 9);
      quad(model, a[0], a[1], b[1], b[0], shade(color, .92 + noise(i) * .14));
      quad(model, a[1], a[2], b[2], b[1], shade(color, .77 + noise(i + 7) * .13));
    }
  }
  return model;
}

const animalFarm = mesh("Granja de animales");
box(animalFarm, 0, -.45, 0, 24, .45, 22, palette.grass);
fence(animalFarm, 0, 0, 23, 21, 3.5);
place(animalFarm, chicken[1], -2, -1);
for (const [x, z] of [[-4, 3], [2, 7], [3, 2], [5, 6]]) place(animalFarm, chickenModel, x, z, z);

const pigPen = mesh("Cerditos en movimiento");
for (const [x, z] of [[-4, 3], [1, 5], [4, 1]]) place(pigPen, pigModel, x, z, z * 17);
const chickenPen = mesh("Pollos en movimiento");
for (const [x, z] of [[-4, 3], [2, 7], [3, 2], [5, 6]]) place(chickenPen, chickenModel, x, z, z * 13);
const cattlePen = mesh("Reses en movimiento");
for (const [x, z] of [[-7, 2], [6, 8], [-3, 13]]) place(cattlePen, cowModel, x, z, z * 11);

const models = {
  "casa-finca": [house], "corral-cerdos": [...pig, pigPen], gallinero: [...chicken, chickenPen], "establo-res": [...stable, cattlePen], "lote-listo": [soil],
  "planta-sembrada": [crops], granja: [farm], "granja-animales": [animalFarm],
  ...Object.fromEntries(Object.entries(buildLandOperations({
    mesh, triangle, quad, box, building, fence, tree, pond, field, place, shade, palette, house,
  })).map(([id, geometry]) => [id, [geometry]])),
};
for (const [name, geometry] of Object.entries(models)) {
  await writeFile(new URL(name + ".glb", output), glb(geometry));
}
const catalog = Object.keys(models).sort();
await writeFile(new URL("catalog.json", output), JSON.stringify(catalog, null, 2) + "\n");
// Optional source for rendering the dock thumbnail outside the public model catalog.
const dockModelPath = process.argv[2];
if (dockModelPath) await writeFile(resolve(dockModelPath), glb([dockSeedling()]));
