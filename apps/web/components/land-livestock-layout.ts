import type { Coordinate, LivestockBuild } from "./land-model";

type Box = { west: number; east: number; south: number; north: number };
type Shelter = { center: Coordinate; widthScale: number; depthScale: number; box: Box };
type AnimalRoute = { center: Coordinate; eastRadius: number; northRadius: number; direction: number };
type Kind = LivestockBuild["id"];

// Maximum horizontal reach of the animal in any direction, including its tail.
const animalSize: Record<Kind, { clearance: number; spacing: number }> = {
  chickens: { clearance: .51, spacing: 2.5 },
  pigs: { clearance: 1.28, spacing: 5 },
  cattle: { clearance: 1.86, spacing: 8 },
};

function extent(points: Coordinate[]): Box {
  return {
    west: Math.min(...points.map(([x]) => x)), east: Math.max(...points.map(([x]) => x)),
    south: Math.min(...points.map(([, y]) => y)), north: Math.max(...points.map(([, y]) => y)),
  };
}

function around([x, y]: Coordinate, halfWidth: number, halfDepth: number): Box {
  return { west: x - halfWidth, east: x + halfWidth, south: y - halfDepth, north: y + halfDepth };
}

function inside([x, y]: Coordinate, polygon: Coordinate[]) {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = polygon[i], [c, d] = polygon[j];
    if ((b > y) !== (d > y) && x < a + (c - a) * (y - b) / (d - b)) result = !result;
  }
  return result;
}

function crossesBox(start: Coordinate, end: Coordinate, box: Box) {
  let enter = 0, leave = 1;
  for (const [axis, min, max] of [[0, box.west, box.east], [1, box.south, box.north]] as const) {
    const delta = end[axis] - start[axis];
    if (Math.abs(delta) < 1e-7) {
      if (start[axis] <= min || start[axis] >= max) return false;
      continue;
    }
    const a = (min - start[axis]) / delta, b = (max - start[axis]) / delta;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter >= leave) return false;
  }
  return true;
}

function boxFits(box: Box, polygon: Coordinate[]) {
  const corners: Coordinate[] = [[box.west, box.south], [box.east, box.south], [box.east, box.north], [box.west, box.north]];
  return corners.every((corner) => inside(corner, polygon))
    && !polygon.some((point, i) => crossesBox(point, polygon[(i + 1) % polygon.length], box));
}

function overlaps(a: Box, b: Box) {
  return a.west < b.east && a.east > b.west && a.south < b.north && a.north > b.south;
}

function penGrid(bounds: Box, columns: number, rows: number): Coordinate[] {
  const points: Coordinate[] = [];
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    points.push([
      bounds.west + (bounds.east - bounds.west) * (column + .5) / columns,
      bounds.north - (bounds.north - bounds.south) * (row + .5) / rows,
    ]);
  }
  return points;
}

export function placeLivestockShelter(polygon: Coordinate[], spec: LivestockBuild, size: Coordinate): Shelter | undefined {
  if (polygon.length < 3) return;
  const bounds = extent(polygon);
  const width = bounds.east - bounds.west, depth = bounds.north - bounds.south;
  if (width <= 0 || depth <= 0 || size.some((value) => !Number.isFinite(value) || value <= 0)) return;

  const inset = Math.min(.8, width * .05, depth * .05);
  for (const fit of [1, .82, .64, .46]) {
    const widthScale = width / spec.width * fit;
    const depthScale = Math.min(depth / spec.depth * fit, size[0] * widthScale / size[1]);
    const halfWidth = size[0] * widthScale / 2, halfDepth = size[1] * depthScale / 2;
    const west = bounds.west + inset + halfWidth, east = bounds.east - inset - halfWidth;
    const north = bounds.north - inset - halfDepth, south = bounds.south + inset + halfDepth;
    // Prefer the back-left corner. The remaining candidates keep older,
    // irregular footprints usable when the preferred corner was cut off.
    const anchors: Coordinate[] = [[west, north], [east, north], [west, south], [east, south], ...penGrid(bounds, 10, 10)];
    for (const center of anchors) {
      if (!boxFits(around(center, halfWidth + inset * .5, halfDepth + inset * .5), polygon)) continue;
      return { center, widthScale, depthScale, box: around(center, halfWidth, halfDepth) };
    }
  }
}

export function planLivestockRoutes(polygon: Coordinate[], kind: Kind, shelter: Shelter, soldAnimals: number): AnimalRoute[] {
  const bounds = extent(polygon);
  const width = bounds.east - bounds.west, depth = bounds.north - bounds.south;
  const { spacing, clearance } = animalSize[kind];
  const count = Math.min(16, Math.max(2, Math.floor(depth / spacing)));
  const remaining = Math.max(0, count * 2 - soldAnimals);
  const eastRadius = Math.min(1.15, width * .05);
  const northRadius = Math.min(.95, depth / (count + 1) * .25);
  const routes: AnimalRoute[] = [];
  const candidates = penGrid(bounds, 8, Math.max(10, count * 2 + 4));
  const midX = (bounds.west + bounds.east) / 2;
  for (let index = 0; index < remaining; index++) {
    const direction = index < count ? -1 : 1;
    const target: Coordinate = [midX + direction * width * .27, bounds.south + (index % count + 1) * depth / (count + 1)];
    const ordered = [target, ...candidates.slice().sort((a, b) =>
      Math.hypot(a[0] - target[0], a[1] - target[1]) - Math.hypot(b[0] - target[0], b[1] - target[1]))];
    let found: AnimalRoute | undefined;
    for (const center of ordered) {
      if (routes.some((route) => Math.hypot(center[0] - route.center[0], center[1] - route.center[1]) < clearance * 1.45)) continue;
      for (const scale of [1, .65, .35, 0]) {
        const routeWidth = eastRadius * scale, routeDepth = northRadius * scale;
        const sweep = around(center, routeWidth + clearance, routeDepth + clearance);
        if (!overlaps(sweep, shelter.box) && boxFits(sweep, polygon)) {
          found = { center, eastRadius: routeWidth, northRadius: routeDepth, direction };
          break;
        }
      }
      if (found) break;
    }
    if (found) routes.push(found);
  }
  return routes;
}
