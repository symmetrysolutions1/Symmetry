import { MercatorCoordinate, type CustomLayerInterface, type Map as MapLibre } from "maplibre-gl";
import { animalStructureFootprint, farmBoundary, farmContainsPoint, livestock, reliefHeight, sampleFarmRelief, toFarmMeters, toMeters, type Coordinate, type Farm, type FarmRelief, type LivestockBuild, type Plot } from "./land-model";
import { loadLandModel, type MeshData } from "./land-map-models";

type Vertex = [number, number, number];
type Geometry = Pick<MeshData, "buffer" | "vertices">;
type Parcel = { relief: FarmRelief; ground: Geometry; fence: Geometry };
type PlotSurface = { id: string; center: Coordinate; elevation: number; mesh: Geometry };
type SceneBuild = Omit<LivestockBuild, "width" | "depth"> & { width: number; depth: number };
type Matrix = ArrayLike<number>;
const layerId = "land-farm-structures";
const animalModels: Record<LivestockBuild["id"], string> = {
  chickens: "animal-pollo",
  pigs: "animal-cerdo",
  cattle: "animal-res",
};

function farmSurfaceChanged(previous: Farm | undefined, next: Farm | undefined) {
  if (!previous || !next) return previous !== next;
  return previous.center[0] !== next.center[0] || previous.center[1] !== next.center[1]
    || previous.width !== next.width || previous.depth !== next.depth || previous.bearing !== next.bearing
    || previous.relief !== next.relief || previous.boundary !== next.boundary;
}

function terrainElevation(map: MapLibre, farm: Farm, point: Coordinate): number | null {
  const queried = map.queryTerrainElevation(point);
  if (queried !== null && Number.isFinite(queried)) return queried;
  if (!farm.relief) return null;
  const [east, north] = toMeters(farm, point);
  const angle = (farm.bearing ?? 0) * Math.PI / 180;
  const farmEast = east * Math.cos(angle) + north * Math.sin(angle);
  const farmNorth = -east * Math.sin(angle) + north * Math.cos(angle);
  return reliefHeight(farm.relief, farmEast, farmNorth) * (map.getTerrain()?.exaggeration ?? 1);
}

function farmReliefElevation(farm: Farm, east: number, north: number, exaggeration: number): number {
  if (!farm.relief) return 0;
  const angle = (farm.bearing ?? 0) * Math.PI / 180;
  const farmEast = east * Math.cos(angle) + north * Math.sin(angle);
  const farmNorth = -east * Math.sin(angle) + north * Math.cos(angle);
  return reliefHeight(farm.relief, farmEast, farmNorth) * exaggeration;
}

function coordinateAtMeters(farm: Farm, east: number, north: number): Coordinate {
  const latitude = farm.center[1] + north / 110540;
  const longitude = farm.center[0] + east / (111320 * Math.max(.1, Math.cos(farm.center[1] * Math.PI / 180)));
  return [longitude, latitude];
}
const vertex = `#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 color;
uniform mat4 transform;
out vec3 lit;
void main() {
  gl_Position = transform * vec4(p, 1.);
  float light = .54 + .52 * max(0., dot(normal, normalize(vec3(-.42,.83,.32))));
  lit = pow(clamp(color * light, 0., 1.), vec3(.4545));
}`;
const fragment = `#version 300 es
precision mediump float;
in vec3 lit;
uniform float opacity;
out vec4 pixel;
void main() { pixel = vec4(lit * opacity, opacity); }`;

export function readFarmRelief(map: MapLibre, center: Coordinate, width = 100, depth = 100, bearing = 0): FarmRelief | undefined {
  const terrain = map.getTerrain();
  if (!terrain || !map.isSourceLoaded(terrain.source)) return;
  const exaggeration = terrain.exaggeration ?? 1;
  return sampleFarmRelief(center, (point) => {
    const height = map.queryTerrainElevation(point);
    return height === null ? null : height / exaggeration;
  }, width, depth, bearing);
}

function makeProgram(gl: WebGL2RenderingContext) {
  const program = gl.createProgram();
  const shaders: WebGLShader[] = [];
  if (!program) throw new Error("No se pudo crear el programa de parcelas.");
  try {
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("No se pudo crear el shader de parcelas.");
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "Shader inválido");
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "Programa inválido");
    return program;
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  } finally {
    for (const shader of shaders) gl.deleteShader(shader);
  }
}

function appendTriangle(data: number[], a: Vertex, b: Vertex, c: Vertex, color: Vertex) {
  const u = b.map((value, i) => value - a[i]), v = c.map((value, i) => value - a[i]);
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const length = Math.hypot(...n) || 1;
  for (const point of [a, b, c]) data.push(...point, ...n.map((value) => value / length), ...color);
}

function triangulate(points: Array<[number, number]>) {
  const indices = points.map((_, index) => index);
  const area = points.reduce((sum, [x, y], index) => {
    const [u, v] = points[(index + 1) % points.length];
    return sum + x * v - u * y;
  }, 0);
  if (area < 0) indices.reverse();
  const triangles: number[] = [];
  const cross = (a: number, b: number, c: number) => {
    const p = points[a], q = points[b], r = points[c];
    return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  };
  const inside = (p: number, a: number, b: number, c: number) => {
    const sign = (u: number, v: number, w: number) => (points[u][0] - points[w][0]) * (points[v][1] - points[w][1]) - (points[v][0] - points[w][0]) * (points[u][1] - points[w][1]);
    const d1 = sign(p, a, b), d2 = sign(p, b, c), d3 = sign(p, c, a);
    return !(d1 < 0 || d2 < 0 || d3 < 0) || !(d1 > 0 || d2 > 0 || d3 > 0);
  };
  let guard = indices.length * indices.length;
  while (indices.length > 2 && guard-- > 0) {
    let clipped = false;
    for (let i = 0; i < indices.length; i++) {
      const a = indices[(i + indices.length - 1) % indices.length], b = indices[i], c = indices[(i + 1) % indices.length];
      if (cross(a, b, c) <= 1e-7) continue;
      if (indices.some((point) => point !== a && point !== b && point !== c && inside(point, a, b, c))) continue;
      triangles.push(a, b, c);
      indices.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (!triangles.length && points.length >= 3) {
    for (let i = 1; i < points.length - 1; i++) triangles.push(0, i, i + 1);
  }
  return triangles;
}

function plotSurfaceGeometry(gl: WebGL2RenderingContext, map: MapLibre, farm: Farm, plot: Plot): PlotSurface | undefined {
  if (plot.points.length < 3) return;
  const center: Coordinate = plot.points.reduce(([lng, lat], [x, y]) => [lng + x / plot.points.length, lat + y / plot.points.length], [0, 0]);
  const centerElevation = terrainElevation(map, farm, center);
  if (centerElevation === null) return;
  const exaggeration = map.getTerrain()?.exaggeration ?? 1;
  const [centerEast, centerNorth] = toMeters(farm, center);
  const reliefAtCenter = farm.relief ? farmReliefElevation(farm, centerEast, centerNorth, exaggeration) : 0;
  const coarseHeights = new Map<string, number>();
  const coarseHeight = (east: number, north: number) => {
    const key = east + ":" + north;
    let height = coarseHeights.get(key);
    if (height === undefined) {
      height = terrainElevation(map, farm, coordinateAtMeters(farm, east, north)) ?? centerElevation;
      coarseHeights.set(key, height);
    }
    return height;
  };
  const heightAt = (east: number, north: number) => {
    if (farm.relief) return farmReliefElevation(farm, east, north, exaggeration) + centerElevation - reliefAtCenter;
    const west = Math.floor(east / 2) * 2, south = Math.floor(north / 2) * 2;
    const eastRatio = (east - west) / 2, northRatio = (north - south) / 2;
    const low = coarseHeight(west, south) * (1 - eastRatio) + coarseHeight(west + 2, south) * eastRatio;
    const high = coarseHeight(west, south + 2) * (1 - eastRatio) + coarseHeight(west + 2, south + 2) * eastRatio;
    return low * (1 - northRatio) + high * northRatio;
  };
  const polygonMeters = plot.points.map((coordinate) => toMeters(farm, coordinate));
  const color: Vertex = plot.crop && !plot.harvested ? [.31, .5, .17] : plot.prepared ? [.62, .39, .2] : [.78, .68, .5];
  const data: number[] = [];
  const triangles = triangulate(polygonMeters);
  const minEast = Math.min(...polygonMeters.map(([east]) => east)), maxEast = Math.max(...polygonMeters.map(([east]) => east));
  const minNorth = Math.min(...polygonMeters.map(([, north]) => north)), maxNorth = Math.max(...polygonMeters.map(([, north]) => north));
  const spacing = Math.max(2.5, Math.sqrt((maxEast - minEast) * (maxNorth - minNorth) / 128));
  const elevations = new Map<string, number>();
  const surfaceVertex = (east: number, north: number): Vertex => {
    const key = east.toFixed(2) + ":" + north.toFixed(2);
    let elevation = elevations.get(key);
    if (elevation === undefined) {
      elevation = heightAt(east, north);
      elevations.set(key, elevation);
    }
    return [east, elevation - centerElevation + .6, -north];
  };
  for (let east = minEast; east < maxEast; east += spacing) {
    const nextEast = Math.min(maxEast, east + spacing);
    for (let north = minNorth; north < maxNorth; north += spacing) {
      const nextNorth = Math.min(maxNorth, north + spacing);
      const column = Math.floor((east - minEast) / spacing + .001);
      const row = Math.floor((north - minNorth) / spacing + .001);
      const tone = (column + row) % 2 === 0 ? 1.08 : .91;
      const tileColor: Vertex = [color[0] * tone, color[1] * tone, color[2] * tone];
      for (let index = 0; index < triangles.length; index += 3) {
        const source = [polygonMeters[triangles[index]], polygonMeters[triangles[index + 1]], polygonMeters[triangles[index + 2]]] as Array<[number, number]>;
        const clipped = clipToRect(source, east, nextEast, north, nextNorth);
        if (clipped.length < 3) continue;
        const first = surfaceVertex(clipped[0][0], clipped[0][1]);
        for (let point = 1; point < clipped.length - 1; point++) {
          appendTriangle(data, first, surfaceVertex(clipped[point][0], clipped[point][1]), surfaceVertex(clipped[point + 1][0], clipped[point + 1][1]), tileColor);
        }
      }
    }
  }
  if (plot.prepared || (plot.crop && !plot.harvested)) {
    const bearing = (farm.bearing ?? 0) * Math.PI / 180;
    const alongEast = -Math.sin(bearing), alongNorth = Math.cos(bearing);
    const acrossEast = Math.cos(bearing), acrossNorth = Math.sin(bearing);
    const toRows = ([east, north]: Coordinate): Coordinate => [east * alongEast + north * alongNorth, east * acrossEast + north * acrossNorth];
    const fromRows = (along: number, across: number): Coordinate => [along * alongEast + across * acrossEast, along * alongNorth + across * acrossNorth];
    const rowPoints = polygonMeters.map(toRows);
    const lowAcross = Math.min(...rowPoints.map(([, across]) => across));
    const highAcross = Math.max(...rowPoints.map(([, across]) => across));
    const lowAlong = Math.min(...rowPoints.map(([along]) => along));
    const highAlong = Math.max(...rowPoints.map(([along]) => along));
    const rowColor: Vertex = [.20, .11, .055];
    const ridgeColor: Vertex = [.47, .28, .13];
    const rowWidth = .56;
    const rowStep = .5;
    for (let across = Math.ceil(lowAcross / 3) * 3; across <= highAcross; across += 3) {
      for (let along = lowAlong; along < highAlong; along += rowStep) {
        const nextAlong = Math.min(highAlong, along + rowStep);
        const points = [
          fromRows(along, across - rowWidth / 2), fromRows(nextAlong, across - rowWidth / 2),
          fromRows(nextAlong, across + rowWidth / 2), fromRows(along, across + rowWidth / 2),
        ];
        const middle = fromRows((along + nextAlong) / 2, across);
        if (!insidePolygon(polygonMeters, middle[0], middle[1])
          || !points.every(([east, north]) => insidePolygon(polygonMeters, east, north))) continue;
        const [a, b, c, d] = points.map(([east, north]) => surfaceVertex(east, north)) as [Vertex, Vertex, Vertex, Vertex];
        a[1] += .025; b[1] += .025; c[1] += .025; d[1] += .025;
        appendTriangle(data, a, b, c, rowColor);
        appendTriangle(data, a, c, d, rowColor);
        for (const side of [-.4, .4]) {
          const crown = [-.16, -.11, 0, .11, .16];
          const lifts = [.025, .09, .14, .09, .025];
          const near = crown.map((offset, index) => {
            const [east, north] = fromRows(along, across + side + offset);
            const point = surfaceVertex(east, north);
            return [point[0], point[1] + lifts[index], point[2]] as Vertex;
          });
          const far = crown.map((offset, index) => {
            const [east, north] = fromRows(nextAlong, across + side + offset);
            const point = surfaceVertex(east, north);
            return [point[0], point[1] + lifts[index], point[2]] as Vertex;
          });
          if (![...near, ...far].every(([east, , south]) => insidePolygon(polygonMeters, east, -south))) continue;
          for (let segment = 0; segment < crown.length - 1; segment++) {
            appendTriangle(data, near[segment], far[segment], far[segment + 1], ridgeColor);
            appendTriangle(data, near[segment], far[segment + 1], near[segment + 1], ridgeColor);
          }
        }
        if (plot.crop && !plot.harvested) {
          const seedEast = (along + nextAlong) / 2, seedNorth = across + 1.5;
          const [east, north] = fromRows(seedEast, seedNorth);
          if (!insidePolygon(polygonMeters, east, north)) continue;
          const height = heightAt(east, north);
          const y = height - centerElevation + .7;
          const stem: Vertex = [east, y, -north];
          const tip: Vertex = [east + alongEast * .04, y + .38, -(north + alongNorth * .04)];
          const leftLeaf: Vertex = [east - alongEast * .2 + acrossEast * .14, y + .2, -(north - alongNorth * .2 + acrossNorth * .14)];
          const rightLeaf: Vertex = [east + alongEast * .21 - acrossEast * .13, y + .25, -(north + alongNorth * .21 - acrossNorth * .13)];
          const green: Vertex = [.2, .67, .17], lightGreen: Vertex = [.38, .82, .24];
          appendTriangle(data, stem, tip, leftLeaf, green);
          appendTriangle(data, stem, rightLeaf, tip, lightGreen);
          appendTriangle(data, stem, leftLeaf, [east + acrossEast * .06, y + .27, -(north + acrossNorth * .06)], lightGreen);
        }
      }
    }
  }
  return { id: plot.id, center: farm.center, elevation: centerElevation, mesh: upload(gl, data) };
}

function appendRail(data: number[], a: Vertex, b: Vertex, breadth: number, baseHeight: number, height: number) {
  const dx = b[0] - a[0], dz = b[2] - a[2];
  const length = Math.max(.001, Math.hypot(dx, dz));
  const px = -dz / length, pz = dx / length;
  const half = breadth / 2, bevel = Math.min(half, height / 2) * .5;
  const ring = (point: Vertex): Vertex[] => {
    const [x, y, z] = point;
    return [[-half + bevel, 0], [half - bevel, 0], [half, bevel], [half, height - bevel],
      [half - bevel, height], [-half + bevel, height], [-half, height - bevel], [-half, bevel]]
      .map(([across, up]) => [x + px * across, y + baseHeight + up, z + pz * across] as Vertex);
  };
  const near = ring(a), far = ring(b);
  for (let i = 0; i < near.length; i++) {
    const j = (i + 1) % near.length;
    appendTriangle(data, near[i], far[i], far[j], [.32, .17, .076]);
    appendTriangle(data, near[i], far[j], near[j], [.32, .17, .076]);
  }
}

function appendPost(data: number[], point: Vertex, breadth: number, height: number) {
  const [x, y, z] = point, half = breadth / 2;
  const bevel = half * .36;
  const bottom: Vertex[] = [[-half + bevel, -half], [half - bevel, -half], [half, -half + bevel], [half, half - bevel],
    [half - bevel, half], [-half + bevel, half], [-half, half - bevel], [-half, -half + bevel]]
    .map(([east, north]) => [x + east, y, z + north]);
  const shoulder = bottom.map(([px, , pz]) => [px, y + height - .11, pz] as Vertex);
  const top = bottom.map(([px, , pz]) => [x + (px - x) * .72, y + height, z + (pz - z) * .72] as Vertex);
  for (let index = 0; index < bottom.length; index++) {
    const next = (index + 1) % bottom.length;
    appendTriangle(data, bottom[index], bottom[next], shoulder[next], [.32, .17, .076]);
    appendTriangle(data, bottom[index], shoulder[next], shoulder[index], [.32, .17, .076]);
    appendTriangle(data, shoulder[index], shoulder[next], top[next], [.36, .20, .092]);
    appendTriangle(data, shoulder[index], top[next], top[index], [.36, .20, .092]);
    appendTriangle(data, [x, y + height, z], top[index], top[next], [.4, .23, .11]);
  }
}

function clipToRect(points: Array<[number, number]>, minEast: number, maxEast: number, minNorth: number, maxNorth: number) {
  let polygon = points;
  const edges = [
    { inside: (point: [number, number]) => point[0] >= minEast, intersect: (a: [number, number], b: [number, number]): [number, number] => { const t = (minEast - a[0]) / (b[0] - a[0]); return [minEast, a[1] + (b[1] - a[1]) * t]; } },
    { inside: (point: [number, number]) => point[0] <= maxEast, intersect: (a: [number, number], b: [number, number]): [number, number] => { const t = (maxEast - a[0]) / (b[0] - a[0]); return [maxEast, a[1] + (b[1] - a[1]) * t]; } },
    { inside: (point: [number, number]) => point[1] >= minNorth, intersect: (a: [number, number], b: [number, number]): [number, number] => { const t = (minNorth - a[1]) / (b[1] - a[1]); return [a[0] + (b[0] - a[0]) * t, minNorth]; } },
    { inside: (point: [number, number]) => point[1] <= maxNorth, intersect: (a: [number, number], b: [number, number]): [number, number] => { const t = (maxNorth - a[1]) / (b[1] - a[1]); return [a[0] + (b[0] - a[0]) * t, maxNorth]; } },
  ];
  for (const edge of edges) {
    if (!polygon.length) break;
    const input = polygon;
    polygon = [];
    let previous = input[input.length - 1];
    for (const current of input) {
      const previousInside = edge.inside(previous), currentInside = edge.inside(current);
      if (currentInside) {
        if (!previousInside) polygon.push(edge.intersect(previous, current));
        polygon.push(current);
      } else if (previousInside) polygon.push(edge.intersect(previous, current));
      previous = current;
    }
  }
  return polygon;
}

function insidePolygon(points: Array<[number, number]>, east: number, north: number) {
  return points.reduce((inside, [x, y], index) => {
    const [previousEast, previousNorth] = points[(index + points.length - 1) % points.length];
    return ((y > north) !== (previousNorth > north)) && east < (previousEast - x) * (north - y) / (previousNorth - y || 1e-9) + x ? !inside : inside;
  }, false);
}

function upload(gl: WebGL2RenderingContext, data: number[]): Geometry {
  const buffer = gl.createBuffer();
  if (!buffer) throw new Error("No se pudo cargar la geometría del terreno.");
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  return { buffer, vertices: data.length / 9 };
}

function parcelGeometry(gl: WebGL2RenderingContext, map: MapLibre, farm: Farm, relief: FarmRelief, exaggeration: number): Parcel {
  const ground: number[] = [], fence: number[] = [];
  const base = reliefHeight(relief, 0, 0);
  const angle = (farm.bearing ?? 0) * Math.PI / 180;
  const toFarmAxes = (east: number, north: number): Coordinate =>
    [east * Math.cos(angle) + north * Math.sin(angle), -east * Math.sin(angle) + north * Math.cos(angle)];
  const boundary = farmBoundary(farm);
  const localBoundary = boundary.map((coordinate) => toMeters(farm, coordinate));
  const triangles = triangulate(localBoundary);
  const minEast = Math.min(...localBoundary.map(([east]) => east)), maxEast = Math.max(...localBoundary.map(([east]) => east));
  const minNorth = Math.min(...localBoundary.map(([, north]) => north)), maxNorth = Math.max(...localBoundary.map(([, north]) => north));
  // The visual turf grid is independent of the 20 m plot module.
  const cols = Math.max(1, Math.round((farm.width ?? 100) / (40 / 3)));
  const rows = Math.max(1, Math.round((farm.depth ?? 100) / (40 / 3)));
  const cellEast = (maxEast - minEast) / cols, cellNorth = (maxNorth - minNorth) / rows;
  const elevations = new Map<string, number>();
  const turfVertex = (east: number, north: number): Vertex => {
    const key = east.toFixed(2) + ":" + north.toFixed(2);
    let height = elevations.get(key);
    if (height === undefined) {
      const queried = map.queryTerrainElevation(coordinateAtMeters(farm, east, north));
      if (queried !== null && Number.isFinite(queried)) height = queried / exaggeration;
      else {
        const [localEast, localNorth] = toFarmAxes(east, north);
        height = reliefHeight(relief, localEast, localNorth);
      }
      elevations.set(key, height);
    }
    return [east, (height - base) * exaggeration + .75, -north];
  };
  for (let col = 0; col < cols; col++) for (let row = 0; row < rows; row++) {
    const west = minEast + col * cellEast, east = minEast + (col + 1) * cellEast;
    const south = minNorth + row * cellNorth, north = minNorth + (row + 1) * cellNorth;
    const diagonal = (col + row) / Math.max(1, cols + rows - 2);
    const color: Vertex = [.075 + diagonal * .085, .15 + diagonal * .11, .055 + diagonal * .065];
    for (let index = 0; index < triangles.length; index += 3) {
      const source = [localBoundary[triangles[index]], localBoundary[triangles[index + 1]], localBoundary[triangles[index + 2]]] as Array<[number, number]>;
      const clipped = clipToRect(source, west, east, south, north);
      if (clipped.length < 3) continue;
      const first = turfVertex(clipped[0][0], clipped[0][1]);
      for (let point = 1; point < clipped.length - 1; point++) {
        appendTriangle(ground, first, turfVertex(clipped[point][0], clipped[point][1]), turfVertex(clipped[point + 1][0], clipped[point + 1][1]), color);
      }
    }
  }
  const groundBoundary = localBoundary.map(([east, north], index) => {
    const queried = map.queryTerrainElevation(boundary[index]);
    const [localEast, localNorth] = toFarmAxes(east, north);
    const height = queried === null ? reliefHeight(relief, localEast, localNorth) : queried / exaggeration;
    return [east, (height - base) * exaggeration + .04, -north] as Vertex;
  });
  for (let index = 0; index < groundBoundary.length; index++) {
    const start = groundBoundary[index], end = groundBoundary[(index + 1) % groundBoundary.length];
    const length = Math.hypot(end[0] - start[0], end[2] - start[2]);
    const steps = Math.max(1, Math.ceil(length / 5));
    for (let step = 0; step < steps; step++) {
      const t0 = step / steps, t1 = Math.min(1, (step + 1) / steps);
      const pointAt = (t: number, height: number): Vertex => [
        start[0] + (end[0] - start[0]) * t,
        start[1] + (end[1] - start[1]) * t + height,
        start[2] + (end[2] - start[2]) * t,
      ];
      const a = pointAt(t0, .55), b = pointAt(t1, .55), c = pointAt(t1, 1.15), d = pointAt(t0, 1.15);
      appendTriangle(fence, a, b, c, [.32, .17, .076]);
      appendTriangle(fence, a, c, d, [.32, .17, .076]);
      appendPost(fence, pointAt(t0, 0), .31, 1.72);
    }
  }
  return { relief, ground: upload(gl, ground), fence: upload(gl, fence) };
}

function animalFootprintGeometry(gl: WebGL2RenderingContext, map: MapLibre, farm: Farm, points: Coordinate[], baseElevation: number): { ground: Geometry; fence: Geometry } {
  const polygon = points.map((point) => toMeters(farm, point));
  const triangles = triangulate(polygon);
  const minEast = Math.min(...polygon.map(([east]) => east)), maxEast = Math.max(...polygon.map(([east]) => east));
  const minNorth = Math.min(...polygon.map(([, north]) => north)), maxNorth = Math.max(...polygon.map(([, north]) => north));
  const exaggeration = map.getTerrain()?.exaggeration ?? 1;
  const reliefAtFarmCenter = farm.relief ? farmReliefElevation(farm, 0, 0, exaggeration) : 0;
  const vertices = new Map<string, Vertex>();
  const vertexAt = (east: number, north: number): Vertex => {
    const key = east.toFixed(2) + ":" + north.toFixed(2);
    const cached = vertices.get(key);
    if (cached) return cached;
    const elevation = farm.relief
      ? farmReliefElevation(farm, east, north, exaggeration) + baseElevation - reliefAtFarmCenter
      : terrainElevation(map, farm, coordinateAtMeters(farm, east, north)) ?? baseElevation;
    const vertex: Vertex = [east, elevation - baseElevation + .24, -north];
    vertices.set(key, vertex);
    return vertex;
  };
  const groundData: number[] = [];
  const fenceData: number[] = [];
  // Linear RGB equivalent of the wet-wood brown #412b19 after the shader's gamma step.
  const soil: Vertex = [.053, .023, .006];
  for (let east = minEast; east < maxEast; east += 2.5) for (let north = minNorth; north < maxNorth; north += 2.5) {
    const nextEast = Math.min(maxEast, east + 2.5), nextNorth = Math.min(maxNorth, north + 2.5);
    for (let index = 0; index < triangles.length; index += 3) {
      const source = [polygon[triangles[index]], polygon[triangles[index + 1]], polygon[triangles[index + 2]]] as Array<[number, number]>;
      const clipped = clipToRect(source, east, nextEast, north, nextNorth);
      if (clipped.length < 3) continue;
      const first = vertexAt(clipped[0][0], clipped[0][1]);
      for (let point = 1; point < clipped.length - 1; point++)
        appendTriangle(groundData, first, vertexAt(clipped[point][0], clipped[point][1]), vertexAt(clipped[point + 1][0], clipped[point + 1][1]), soil);
    }
  }
  for (let index = 0; index < polygon.length; index++) {
    const [fromEast, fromNorth] = polygon[index], [toEast, toNorth] = polygon[(index + 1) % polygon.length];
    const segments = Math.ceil(Math.hypot(toEast - fromEast, toNorth - fromNorth) / 2.5);
    for (let step = 0; step < segments; step++) {
      const start = vertexAt(fromEast + (toEast - fromEast) * step / segments, fromNorth + (toNorth - fromNorth) * step / segments);
      const end = vertexAt(fromEast + (toEast - fromEast) * (step + 1) / segments, fromNorth + (toNorth - fromNorth) * (step + 1) / segments);
      if (step % 2 === 0) appendPost(fenceData, start, .28, 1.85);
      for (const height of [.4, .95, 1.5]) appendRail(fenceData, start, end, .16, height, .14);
    }
  }
  return { ground: upload(gl, groundData), fence: upload(gl, fenceData) };
}

function appendEllipsoid(data: number[], center: Vertex, radii: Vertex, color: Vertex, segments = 12, rings = 8) {
  const point = (latitude: number, longitude: number): Vertex => [
    center[0] + radii[0] * Math.cos(latitude) * Math.cos(longitude),
    center[1] + radii[1] * Math.sin(latitude),
    center[2] + radii[2] * Math.cos(latitude) * Math.sin(longitude),
  ];
  for (let row = 0; row < rings; row++) {
    const low = -Math.PI / 2 + row * Math.PI / rings;
    const high = -Math.PI / 2 + (row + 1) * Math.PI / rings;
    for (let column = 0; column < segments; column++) {
      const start = column * Math.PI * 2 / segments, end = (column + 1) * Math.PI * 2 / segments;
      const a = point(low, start), b = point(low, end), c = point(high, end), d = point(high, start);
      appendTriangle(data, a, b, c, color);
      appendTriangle(data, a, c, d, color);
    }
  }
}

function appendConeY(data: number[], center: Vertex, radius: number, height: number, color: Vertex) {
  const tip: Vertex = [center[0], center[1] + height, center[2]];
  const segments = 8;
  for (let index = 0; index < segments; index++) {
    const a = index * Math.PI * 2 / segments, b = (index + 1) * Math.PI * 2 / segments;
    appendTriangle(data, tip,
      [center[0] + Math.cos(a) * radius, center[1], center[2] + Math.sin(a) * radius],
      [center[0] + Math.cos(b) * radius, center[1], center[2] + Math.sin(b) * radius], color);
  }
}

function metalSiloGeometry(gl: WebGL2RenderingContext): Geometry {
  const data: number[] = [];
  // Keep the silo anchored at the east/north corner while scaling its own geometry.
  const x = 8, z = -5.7, sides = 20, scale = 2;
  const ring = (radius: number, height: number, angle: number): Vertex =>
    [x + Math.cos(angle) * radius * scale, height * scale, z + Math.sin(angle) * radius * scale];
  const bands: Array<[number, number, number, number, Vertex]> = [
    [.15, 10.8, 1.55, 1.55, [.48, .56, .59]],
    [2.45, 2.58, 1.61, 1.61, [.31, .38, .41]],
    [5.35, 5.48, 1.61, 1.61, [.31, .38, .41]],
    [8.25, 8.38, 1.61, 1.61, [.31, .38, .41]],
    [10.78, 10.98, 1.65, 1.65, [.33, .41, .44]],
    [10.98, 11.22, 1.65, 1.56, [.54, .62, .65]],
    [11.22, 11.84, 1.56, 1.2, [.54, .62, .65]],
    [11.84, 12.35, 1.2, .6, [.54, .62, .65]],
    [12.35, 12.55, .6, .08, [.54, .62, .65]],
  ];
  for (const [bottom, top, lowerRadius, upperRadius, baseColor] of bands) {
    for (let index = 0; index < sides; index++) {
      const start = index * Math.PI * 2 / sides, end = (index + 1) * Math.PI * 2 / sides;
      const tint = index % 5 === 0 ? 1.12 : index % 3 === 0 ? .91 : 1;
      const color: Vertex = [baseColor[0] * tint, baseColor[1] * tint, baseColor[2] * tint];
      const a = ring(lowerRadius, bottom, start), b = ring(lowerRadius, bottom, end);
      const c = ring(upperRadius, top, end), d = ring(upperRadius, top, start);
      appendTriangle(data, a, c, b, color);
      appendTriangle(data, a, d, c, color);
    }
  }
  return upload(gl, data);
}

function houseFacadeGeometry(gl: WebGL2RenderingContext): Geometry {
  const data: number[] = [];
  const rectangle = (left: number, right: number, bottom: number, top: number, z: number, color: Vertex) => {
    const a: Vertex = [left, bottom, z], b: Vertex = [right, bottom, z];
    const c: Vertex = [right, top, z], d: Vertex = [left, top, z];
    appendTriangle(data, a, b, c, color);
    appendTriangle(data, a, c, d, color);
  };
  const wall: Vertex = [.17, .58, .9], frame: Vertex = [.08, .17, .22], glass: Vertex = [.08, .27, .37];
  // Cover the former side windows while leaving the central door untouched.
  rectangle(-8.58, -1.92, 2.78, 5.7, 6.85, wall);
  rectangle(1.92, 8.58, 2.78, 5.7, 6.85, wall);
  for (const x of [-6.3, -2.1, 2.1, 6.3]) {
    rectangle(x - .83, x + .83, 6.13, 7.29, 6.88, frame);
    rectangle(x - .61, x + .61, 6.32, 7.08, 6.91, glass);
    rectangle(x - .035, x + .035, 6.32, 7.08, 6.94, frame);
  }
  return upload(gl, data);
}

function animalHeadGeometry(gl: WebGL2RenderingContext, kind: LivestockBuild["id"]): Geometry {
  const data: number[] = [];
  const dark: Vertex = [.08, .055, .04], cream: Vertex = [.9, .82, .65];
  if (kind === "chickens") {
    const feather: Vertex = [.96, .88, .68], comb: Vertex = [.82, .12, .12], beak: Vertex = [.98, .55, .08];
    appendEllipsoid(data, [0, .85, 0], [.92, .92, .76], feather);
    appendEllipsoid(data, [-.22, 1.63, 0], [.2, .35, .28], comb);
    appendEllipsoid(data, [.08, 1.72, 0], [.19, .3, .29], comb);
    appendEllipsoid(data, [.36, 1.57, 0], [.18, .26, .28], comb);
    appendEllipsoid(data, [.82, 1.0, 0], [.44, .24, .24], beak);
    appendEllipsoid(data, [.36, 1.2, .67], [.1, .1, .07], dark);
    appendEllipsoid(data, [.36, 1.2, -.67], [.1, .1, .07], dark);
    appendEllipsoid(data, [.13, .2, 0], [.16, .28, .18], comb);
  } else if (kind === "pigs") {
    const skin: Vertex = [.84, .43, .43], muzzle: Vertex = [.96, .62, .59];
    appendEllipsoid(data, [0, .85, 0], [1.0, 1.05, .78], skin);
    appendEllipsoid(data, [-.48, 1.68, .52], [.34, .52, .24], skin);
    appendEllipsoid(data, [-.48, 1.68, -.52], [.34, .52, .24], skin);
    appendEllipsoid(data, [.82, .8, 0], [.42, .43, .57], muzzle);
    appendEllipsoid(data, [1.15, .91, .31], [.075, .13, .075], dark);
    appendEllipsoid(data, [1.15, .91, -.31], [.075, .13, .075], dark);
    appendEllipsoid(data, [.22, 1.16, .69], [.1, .1, .07], dark);
    appendEllipsoid(data, [.22, 1.16, -.69], [.1, .1, .07], dark);
  } else {
    const hide: Vertex = [.48, .29, .16], muzzle: Vertex = [.86, .78, .63];
    appendEllipsoid(data, [0, .88, 0], [.86, 1.12, .72], hide);
    appendEllipsoid(data, [.68, .55, 0], [.52, .48, .62], muzzle);
    appendEllipsoid(data, [-.48, 1.05, .82], [.62, .24, .3], hide);
    appendEllipsoid(data, [-.48, 1.05, -.82], [.62, .24, .3], hide);
    appendConeY(data, [-.33, 1.72, .34], .23, .76, cream);
    appendConeY(data, [-.33, 1.72, -.34], .23, .76, cream);
    appendEllipsoid(data, [.12, 1.2, .66], [.09, .1, .07], dark);
    appendEllipsoid(data, [.12, 1.2, -.66], [.09, .1, .07], dark);
  }
  return upload(gl, data);
}

function localMatrix(source: Matrix, center: Coordinate, height: number, scaleEast = 1, scaleNorth = 1, modelOrigin?: number[], bearing = 0) {
  const origin = MercatorCoordinate.fromLngLat(center, height);
  const scale = origin.meterInMercatorCoordinateUnits();
  const radians = bearing * Math.PI / 180;
  const cosine = Math.cos(radians), sine = Math.sin(radians);
  const modelEast = modelOrigin?.[0] ?? 0, modelSouth = modelOrigin?.[2] ?? 0;
  const originX = origin.x - (modelEast * cosine * scaleEast - modelSouth * sine * scaleNorth) * scale;
  const originY = origin.y - (modelEast * sine * scaleEast + modelSouth * cosine * scaleNorth) * scale;
  const originZ = origin.z - (modelOrigin?.[1] ?? 0) * scale;
  // Assemble in double precision so a meter-scale building stays stable at high zoom.
  const result = new Float32Array(16);
  for (let axis = 0; axis < 4; axis++) {
    // Model coordinates use X/Z for the ground plane and Y for height.
    // Rotate only the horizontal axes; keeping the vertical column intact
    // prevents houses, plots, and animal shelters from tilting skyward.
    result[axis] = (source[axis] * cosine + source[axis + 4] * sine) * scale * scaleEast;
    result[axis + 4] = source[axis + 8] * scale;
    result[axis + 8] = (-source[axis] * sine + source[axis + 4] * cosine) * scale * scaleNorth;
    result[axis + 12] = source[axis + 12] + source[axis] * originX + source[axis + 4] * originY + source[axis + 8] * originZ;
  }
  return result;
}

export function addFarmScene(map: MapLibre) {
  let farms: Farm[] = [];
  let plots: Plot[] = [];
  const dirtyPlotSurfaces = new Set<string>();
  let preview: { build: SceneBuild; location: Coordinate; blocked: boolean; farmId: string } | undefined;
  let housePreview: { farmId: string; location: Coordinate } | undefined;
  let gl: WebGL2RenderingContext | undefined;
  let program: WebGLProgram | undefined;
  let vao: WebGLVertexArrayObject | null = null;
  let transform: WebGLUniformLocation | null = null;
  let opacity: WebGLUniformLocation | null = null;
  const parcels = new Map<string, Parcel>();
  const plotSurfaces = new Map<string, PlotSurface>();
  const structureFootprints = new Map<string, { ground: Geometry; fence: Geometry }>();
  const animalHeads = new Map<LivestockBuild["id"], Geometry>();
  let houseSilo: Geometry | undefined;
  let houseFacade: Geometry | undefined;
  const buildings = new Map<string, MeshData>();
  const pending = new Set<string>();
  const controller = new AbortController();

  function request(name: string, meshIndex?: number) {
    const key = meshIndex === undefined ? name : name + "#" + meshIndex;
    if (!gl || pending.has(key) || buildings.has(key)) return;
    pending.add(key);
    void loadLandModel(gl, name, controller.signal, meshIndex).then((mesh) => {
      if (controller.signal.aborted) return;
      buildings.set(key, mesh);
      map.triggerRepaint();
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        console.warn(error);
      }
    });
  }

  const layer: CustomLayerInterface = {
    id: layerId,
    type: "custom",
    renderingMode: "3d",
    onAdd(_map, context) {
      if (!(context instanceof WebGL2RenderingContext)) return;
      gl = context;
      program = makeProgram(gl);
      vao = gl.createVertexArray();
      transform = gl.getUniformLocation(program, "transform");
      opacity = gl.getUniformLocation(program, "opacity");
      houseSilo = metalSiloGeometry(gl);
      houseFacade = houseFacadeGeometry(gl);
      request("casa-finca");
    },
    render(_context, args) {
      if (!gl || !program || !vao) return;
      const context = gl;
      const terrain = map.getTerrain();
      const exaggeration = terrain?.exaggeration ?? 1;
      const matrix = args.defaultProjectionData.mainMatrix;
      context.useProgram(program);
      context.bindVertexArray(vao);
      context.disable(context.CULL_FACE);
      context.enable(context.BLEND);
      context.blendFunc(context.ONE, context.ONE_MINUS_SRC_ALPHA);
      context.enable(context.DEPTH_TEST);
      context.depthFunc(context.LEQUAL);
      function draw(mesh: Geometry, center: Coordinate, elevation: number, alpha = 1, scaleEast = 1, scaleNorth = 1, modelOrigin?: number[], terrainOverlay = false, bearing = 0) {
        if (terrainOverlay) context.disable(context.DEPTH_TEST);
        context.uniformMatrix4fv(transform, false, localMatrix(matrix, center, elevation, scaleEast, scaleNorth, modelOrigin, bearing));
        context.uniform1f(opacity, alpha);
        context.depthMask(alpha === 1 && !terrainOverlay);
        context.bindBuffer(context.ARRAY_BUFFER, mesh.buffer);
        for (let attribute = 0; attribute < 3; attribute++) {
          context.enableVertexAttribArray(attribute);
          context.vertexAttribPointer(attribute, 3, context.FLOAT, false, 36, attribute * 12);
        }
        context.drawArrays(context.TRIANGLES, 0, mesh.vertices);
        if (terrainOverlay) context.enable(context.DEPTH_TEST);
      }
      for (const farm of farms) {
        if (!farm.center.every(Number.isFinite)) continue;
        let parcel = parcels.get(farm.id);
        if (!parcel && farm.relief) {
          parcel = parcelGeometry(context, map, farm, farm.relief, exaggeration);
          parcels.set(farm.id, parcel);
        }
        if (parcel) {
          const base = reliefHeight(parcel.relief, 0, 0) * exaggeration;
          draw(parcel.ground, farm.center, base, .27);
          draw(parcel.fence, farm.center, base);
        }
        const house = buildings.get("casa-finca");
        const houseLocation = housePreview?.farmId === farm.id ? housePreview.location : farm.houseLocation ?? farm.center;
        const houseElevation = houseLocation.every(Number.isFinite) ? terrainElevation(map, farm, houseLocation) : null;
        if (house && houseElevation !== null) {
          draw(house, houseLocation, houseElevation + .15, 1, 1, 1,
            [house.center[0], house.center[1] - house.size[1] / 2, house.center[2]], false, farm.houseBearing ?? farm.bearing ?? 0);
          if (houseFacade) draw(houseFacade, houseLocation, houseElevation + .15, 1, 1, 1, undefined, false, farm.houseBearing ?? farm.bearing ?? 0);
          if (houseSilo) draw(houseSilo, houseLocation, houseElevation + .15, 1, 1, 1, undefined, false, farm.houseBearing ?? farm.bearing ?? 0);
        }
        const farmElevation = terrainElevation(map, farm, farm.center);
        for (const building of farm.structures ?? []) {
          const spec = livestock.find((item) => item.id === building.kind);
          if (!spec) continue;
          const mesh = buildings.get(spec.model + "#1");
          if (!building.location.every(Number.isFinite)) continue;
          const elevation = terrainElevation(map, farm, building.location);
          const footprintKey = farm.id + ":" + building.kind + ":" + building.location.join(",");
          const points = animalStructureFootprint(farm, building);
          let footprint = structureFootprints.get(footprintKey);
          if (!footprint) {
            footprint = animalFootprintGeometry(context, map, farm, points, farmElevation ?? elevation ?? 0);
            structureFootprints.set(footprintKey, footprint);
          }
          if (elevation !== null) {
            draw(footprint.ground, farm.center, farmElevation ?? elevation, 1, 1, 1, undefined, true);
            draw(footprint.fence, farm.center, farmElevation ?? elevation);
          }
          if (mesh && elevation !== null) {
            const localPoints = points.map((point) => toFarmMeters(farm, point));
            const localWidth = Math.max(...localPoints.map(([east]) => east)) - Math.min(...localPoints.map(([east]) => east));
            const localDepth = Math.max(...localPoints.map(([, north]) => north)) - Math.min(...localPoints.map(([, north]) => north));
            draw(mesh, building.location, elevation + .16, 1, localWidth / spec.width, localDepth / spec.depth,
              [mesh.center[0], mesh.center[1] - mesh.size[1] / 2, mesh.center[2]], false, farm.bearing ?? 0);
          }
          if (elevation !== null) {
            let head = animalHeads.get(spec.id);
            if (!head) {
              head = animalHeadGeometry(context, spec.id);
              animalHeads.set(spec.id, head);
            }
            // Raise the head above the shelter roof so the selected animal is visible from the map.
            draw(head, building.location, elevation + 2.8, 1, 1, 1, undefined, false, farm.bearing ?? 0);
            const body = buildings.get(animalModels[spec.id]);
            const [originEast, originNorth] = toMeters(farm, building.location);
            const angle = (farm.bearing ?? 0) * Math.PI / 180;
            const rotated = points.map((point) => {
              const [east, north] = toMeters(farm, point);
              return [east * Math.cos(angle) + north * Math.sin(angle), -east * Math.sin(angle) + north * Math.cos(angle)];
            });
            const width = Math.max(...rotated.map(([across]) => across)) - Math.min(...rotated.map(([across]) => across));
            const depth = Math.max(...rotated.map(([, along]) => along)) - Math.min(...rotated.map(([, along]) => along));
            const spacing = spec.id === "chickens" ? 2.5 : spec.id === "pigs" ? 5 : 8;
            const count = Math.min(16, Math.max(2, Math.floor(depth / spacing)));
            const visibleCount = Math.max(0, count * 2 - (building.soldAnimals ?? 0));
            let placed = 0;
            const reliefBase = farm.relief ? farmReliefElevation(farm, 0, 0, exaggeration) : 0;
            for (const side of [-1, 1]) for (let index = 0; index < count; index++) {
              if (placed++ >= visibleCount) continue;
              const across = side * width * .28;
              const along = (index - (count - 1) / 2) * depth / (count + 1);
              const east = originEast + across * Math.cos(angle) - along * Math.sin(angle);
              const north = originNorth + across * Math.sin(angle) + along * Math.cos(angle);
              const position = coordinateAtMeters(farm, east, north);
              if (!farmContainsPoint({ ...farm, boundary: points }, position)) continue;
              const ground = farm.relief && farmElevation !== null
                ? farmReliefElevation(farm, east, north, exaggeration) + farmElevation - reliefBase
                : terrainElevation(map, farm, position);
              if (body && ground !== null) draw(body, position, ground + .08, 1, 1, 1,
                [body.center[0], body.center[1] - body.size[1] / 2, body.center[2]], false, farm.bearing ?? 0);
            }
          }
        }
      }
      if (dirtyPlotSurfaces.size) {
        for (const id of dirtyPlotSurfaces) {
          const previous = plotSurfaces.get(id);
          if (previous) context.deleteBuffer(previous.mesh.buffer);
          plotSurfaces.delete(id);
          const plot = plots.find((item) => item.id === id);
          if (!plot) continue;
          const owner = farms.find((farm) => farm.id === plot.farmId);
          if (!owner) continue;
          const surface = plotSurfaceGeometry(context, map, owner, plot);
          if (surface) plotSurfaces.set(plot.id, surface);
        }
        dirtyPlotSurfaces.clear();
      }
      for (const surface of plotSurfaces.values()) draw(surface.mesh, surface.center, surface.elevation, 1, 1, 1, undefined, true);
      const currentPreview = preview;
      if (currentPreview) {
        const mesh = buildings.get(currentPreview.build.model + "#1");
        const owner = farms.find((farm) => farm.id === currentPreview.farmId);
        const elevation = owner && currentPreview.location.every(Number.isFinite) ? terrainElevation(map, owner, currentPreview.location) : null;
        if (mesh && elevation !== null) {
          const spec = livestock.find((item) => item.id === currentPreview.build.id);
          draw(mesh, currentPreview.location, elevation + .18, currentPreview.blocked ? .48 : .76,
            currentPreview.build.width / (spec?.width ?? currentPreview.build.width),
            currentPreview.build.depth / (spec?.depth ?? currentPreview.build.depth),
            [mesh.center[0], mesh.center[1] - mesh.size[1] / 2, mesh.center[2]], false, owner?.bearing ?? 0);
        }
      }
      context.depthMask(true);
      context.bindVertexArray(null);
    },
    onRemove() {
      controller.abort();
      if (!gl) return;
      for (const parcel of parcels.values()) {
        gl.deleteBuffer(parcel.ground.buffer);
        gl.deleteBuffer(parcel.fence.buffer);
      }
      for (const surface of plotSurfaces.values()) gl.deleteBuffer(surface.mesh.buffer);
      for (const footprint of structureFootprints.values()) { gl.deleteBuffer(footprint.ground.buffer); gl.deleteBuffer(footprint.fence.buffer); }
      for (const head of animalHeads.values()) gl.deleteBuffer(head.buffer);
      if (houseSilo) gl.deleteBuffer(houseSilo.buffer);
      if (houseFacade) gl.deleteBuffer(houseFacade.buffer);
      for (const model of buildings.values()) gl.deleteBuffer(model.buffer);
      if (vao) gl.deleteVertexArray(vao);
      if (program) gl.deleteProgram(program);
    },
  };
  map.addLayer(layer);
  return {
    update(next: Farm[], nextPlots: Plot[] = [], nextPreview?: { build: SceneBuild; location: Coordinate; blocked: boolean; farmId: string }, nextHousePreview?: { farmId: string; location: Coordinate }) {
      const farmsChanged = next !== farms;
      const plotsChanged = nextPlots !== plots;
      const previousFarms = new Map(farms.map((farm) => [farm.id, farm]));
      const nextFarms = new Map(next.map((farm) => [farm.id, farm]));
      const previousPlots = new Map(plots.map((plot) => [plot.id, plot]));
      const nextPlotIds = new Set(nextPlots.map((plot) => plot.id));
      if (plotsChanged) {
        for (const plot of plots) if (!nextPlotIds.has(plot.id)) {
          const surface = plotSurfaces.get(plot.id);
          if (surface && gl) gl.deleteBuffer(surface.mesh.buffer);
          plotSurfaces.delete(plot.id);
          dirtyPlotSurfaces.delete(plot.id);
        }
        for (const plot of nextPlots) if (previousPlots.get(plot.id) !== plot) dirtyPlotSurfaces.add(plot.id);
      }
      if (farmsChanged) for (const farm of next) {
        if (!farmSurfaceChanged(previousFarms.get(farm.id), farm)) continue;
        for (const plot of nextPlots) if (plot.farmId === farm.id) dirtyPlotSurfaces.add(plot.id);
      }
      if (farmsChanged) for (const farm of farms) {
        if (!nextFarms.has(farm.id)) for (const plot of nextPlots) if (plot.farmId === farm.id) dirtyPlotSurfaces.add(plot.id);
      }
      farms = next;
      plots = nextPlots;
      preview = nextPreview;
      housePreview = nextHousePreview;
      if (farmsChanged) for (const [farmId, parcel] of parcels) {
        if (!farmSurfaceChanged(previousFarms.get(farmId), nextFarms.get(farmId))) continue;
        if (gl) {
          gl.deleteBuffer(parcel.ground.buffer);
          gl.deleteBuffer(parcel.fence.buffer);
        }
        parcels.delete(farmId);
      }
      if (farmsChanged && gl) for (const footprint of structureFootprints.values()) { gl.deleteBuffer(footprint.ground.buffer); gl.deleteBuffer(footprint.fence.buffer); }
      if (farmsChanged) structureFootprints.clear();
      for (const farm of farms) for (const building of farm.structures ?? []) {
        const spec = livestock.find((item) => item.id === building.kind);
        if (spec) { request(spec.model, 1); request(animalModels[spec.id]); }
      }
      if (preview) request(preview.build.model, 1);
      map.triggerRepaint();
    },
    dispose() {
      try {
        if (map?.getLayer?.(layerId)) map.removeLayer(layerId);
      } catch {
        // MapLibre can already be tearing down the map during route changes.
      }
    },
  };
}
