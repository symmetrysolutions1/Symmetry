import type { Feature, FeatureCollection, LineString, MultiLineString, Point, Polygon } from "geojson";

export type Coordinate = [number, number];
export const improvements = [
  { id: "water", name: "Captación y reúso de agua lluvia", cost: 180000 },
  { id: "solar", name: "Instalar paneles solares", cost: 350000 },
  { id: "pen", name: "Construir un corral", cost: 120000 },
] as const;
export const livestock = [
  { id: "pigs", name: "Cerdo", structure: "Corral de cerdos", model: "corral-cerdos", cost: 180000 },
  { id: "chickens", name: "Pollo", structure: "Gallinero", model: "gallinero", cost: 60000 },
  { id: "cattle", name: "Res", structure: "Establo", model: "establo-res", cost: 450000 },
] as const;
export type LivestockBuild = (typeof livestock)[number];
export type FarmStructure = { kind: LivestockBuild["id"]; location: Coordinate };
export type FarmRelief = { source: "copernicus-dem"; heights: number[] };
export const reliefOffsets = [-50, -25, 0, 25, 50] as const;
export const FARM_PLACEMENT_HEIGHT = 458;
export const plantingMethods = ["Semilla", "Plántula", "Esqueje"] as const;
export type Planting = { method: (typeof plantingMethods)[number]; date: string };
export const fertilizers = [
  { id: "compost", name: "Compost", use: "Aporta materia orgánica al suelo.", effect: "Suelo enriquecido" },
  { id: "nitrogen", name: "Nitrogenado", use: "Apoya el crecimiento de hojas y tallos.", effect: "Crecimiento reforzado" },
  { id: "phosphorus", name: "Fosfatado", use: "Apoya el desarrollo de raíces.", effect: "Enraizamiento reforzado" },
  { id: "potassium", name: "Potásico", use: "Apoya el vigor de la planta y el desarrollo del fruto.", effect: "Vigor reforzado" },
] as const;
export type Fertilizer = (typeof fertilizers)[number]["id"];
export type Farm = { id: string; name: string; center: Coordinate; improvements: string[]; relief?: FarmRelief; structures?: FarmStructure[]; boundary?: Coordinate[] };
export type Plot = {
  id: string;
  farmId: string;
  name: string;
  points: Coordinate[];
  prepared?: boolean;
  crop?: string;
  harvested?: boolean;
  planting?: Planting;
  fertilizer?: Fertilizer;
};
type Movement = { id: string; farmId: string; concept: string; amount: number };
type Harvest = { id: string; farmId: string; plotName: string; crop: string; kg: number; sold?: boolean };
export type Land = { farms: Farm[]; plots: Plot[]; movements: Movement[]; notes: { id: string; text: string }[]; harvests: Harvest[] };
export const emptyLand: Land = { farms: [], plots: [], movements: [], notes: [], harvests: [] };
const halfSide = 50;
const columns = 25;
const rows = 40;
const cellWidth = 100 / columns;
const cellHeight = 100 / rows;

export function createFarm(center: Coordinate, count: number, relief?: FarmRelief): Farm {
  const farm = { center, name: `Finca ${count + 1}`, id: crypto.randomUUID(), improvements: [], relief };
  return { ...farm, boundary: rectangle(farm, -halfSide, -halfSide, 100, 100) };
}

export function farmBoundary(farm: Farm): Coordinate[] {
  return farm.boundary?.length === 4 ? farm.boundary : rectangle(farm, -halfSide, -halfSide, 100, 100);
}

function metersPerDegree(latitude: number): Coordinate {
  const radians = latitude * Math.PI / 180;
  const eccentricitySquared = 0.00669437999014;
  const denominator = Math.sqrt(1 - eccentricitySquared * Math.sin(radians) ** 2);
  const equatorialMeters = 6378137 * Math.PI / 180;
  return [
    equatorialMeters * Math.cos(radians) / denominator,
    equatorialMeters * (1 - eccentricitySquared) / denominator ** 3,
  ];
}

export function toMeters(farm: Pick<Farm, "center">, point: Coordinate): Coordinate {
  const [east, north] = metersPerDegree(farm.center[1]);
  return [(point[0] - farm.center[0]) * east, (point[1] - farm.center[1]) * north];
}

function fromMeters(farm: Pick<Farm, "center">, x: number, y: number): Coordinate {
  const [east, north] = metersPerDegree(farm.center[1]);
  return [farm.center[0] + x / east, farm.center[1] + y / north];
}

export function sampleFarmRelief(center: Coordinate, heightAt: (point: Coordinate) => number | null): FarmRelief | undefined {
  const heights = reliefOffsets.flatMap((north) => reliefOffsets.map((east) => heightAt(fromMeters({ center }, east, north))));
  if (heights.some((height) => height === null || !Number.isFinite(height))) return;
  return { source: "copernicus-dem", heights: (heights as number[]).map((height) => Math.round(height * 100) / 100) };
}

export function reliefHeight(relief: FarmRelief, east: number, north: number) {
  const edge = reliefOffsets.length - 1;
  const x = Math.max(0, Math.min(edge, (east + 50) / 25));
  const y = Math.max(0, Math.min(edge, (north + 50) / 25));
  const col = Math.min(edge - 1, Math.floor(x)), row = Math.min(edge - 1, Math.floor(y));
  const a = relief.heights[row * (edge + 1) + col], b = relief.heights[row * (edge + 1) + col + 1];
  const c = relief.heights[(row + 1) * (edge + 1) + col], d = relief.heights[(row + 1) * (edge + 1) + col + 1];
  return (a + (b - a) * (x - col)) * (1 - y + row) + (c + (d - c) * (x - col)) * (y - row);
}

function rectangle(farm: Farm, x: number, y: number, width: number, height: number) {
  return [fromMeters(farm, x, y), fromMeters(farm, x + width, y),
    fromMeters(farm, x + width, y + height), fromMeters(farm, x, y + height)];
}

export function farmsOverlap(farm: Farm, point: Coordinate) {
  const [x, y] = toMeters(farm, point);
  return Math.abs(x) < 100 && Math.abs(y) < 100;
}

export function farmPlacementFeatures(center: Coordinate, blocked: boolean): FeatureCollection<Polygon | MultiLineString> {
  const footprint: Farm = { id: "", name: "", center, improvements: [] };
  const lines: Coordinate[][] = [];
  for (let distance = -halfSide; distance <= halfSide; distance += 10) {
    lines.push([fromMeters(footprint, distance, -halfSide), fromMeters(footprint, distance, halfSide)]);
    lines.push([fromMeters(footprint, -halfSide, distance), fromMeters(footprint, halfSide, distance)]);
  }
  return {
    type: "FeatureCollection",
    features: [
      polygon(rectangle(footprint, -halfSide, -halfSide, 100, 100), blocked ? "blocked" : "footprint"),
      { type: "Feature", properties: { kind: "grid" }, geometry: { type: "MultiLineString", coordinates: lines } },
    ],
  };
}

export function farmContainsPoint(farm: Farm, point: Coordinate) {
  return inside(farmBoundary(farm), point);
}

export function farmStructureError(farm: Farm, point: Coordinate, plots: Plot[]) {
  const [x, y] = toMeters(farm, point);
  if (Math.abs(x) > 45 || Math.abs(y) > 45) return "Deja 5 m libres junto al cerramiento.";
  if (Math.abs(x) <= 15 && Math.abs(y) <= 13) return "Elige un espacio libre alrededor de la casa.";
  if (farm.structures?.some((structure) => {
    const [east, north] = toMeters(farm, structure.location);
    return Math.abs(east - x) < 10 && Math.abs(north - y) < 10;
  })) return "Ese espacio ya está ocupado por otra construcción.";
  if (plots.some((plot) => plot.farmId === farm.id && overlaps(rectangle(farm, x - 5, y - 5, 10, 10), plot.points))) {
    return "Elige un espacio que no se superponga a un lote registrado.";
  }
  return "";
}

export function area(farm: Farm, points: Coordinate[]) {
  const local = points.map((point) => toMeters(farm, point));
  return Math.abs(local.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = local[(index + 1) % local.length];
    return sum + x * nextY - y * nextX;
  }, 0)) / 2;
}

export function resizeFarmBoundary(farm: Farm, targetArea: number): Coordinate[] {
  const points = farmBoundary(farm);
  const currentArea = area(farm, points);
  if (!Number.isFinite(targetArea) || targetArea <= currentArea) return points;
  const factor = Math.sqrt(targetArea / currentArea);
  const center = points.reduce<Coordinate>((result, point) => [result[0] + point[0] / points.length, result[1] + point[1] / points.length], [0, 0]);
  return points.map(([lng, lat]) => [center[0] + (lng - center[0]) * factor, center[1] + (lat - center[1]) * factor]);
}

export function resizePlot(farm: Farm, plot: Plot, target: number) {
  const factor = Math.sqrt(target / area(farm, plot.points));
  return resizeTowardCenter(plot.points, factor);
}

function inside(points: Coordinate[], [x, y]: Coordinate) {
  return points.reduce((isInside, [ax, ay], index) => {
    const [bx, by] = points[(index + 1) % points.length];
    return (ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax ? !isInside : isInside;
  }, false);
}

function crosses(a: Coordinate, b: Coordinate, c: Coordinate, d: Coordinate) {
  function side([x, y]: Coordinate, [bx, by]: Coordinate, [cx, cy]: Coordinate) {
    return (bx - x) * (cy - y) - (by - y) * (cx - x);
  }
  return side(a, b, c) * side(a, b, d) < -1e-32 && side(c, d, a) * side(c, d, b) < -1e-32;
}

function overlaps(a: Coordinate[], b: Coordinate[]) {
  const inset = (ring: Coordinate[]) => resizeTowardCenter(ring, 0.999999);
  const innerA = inset(a);
  const innerB = inset(b);
  return innerA.some((point) => inside(b, point)) || innerB.some((point) => inside(a, point)) ||
    a.some((point, i) => b.some((other, j) => crosses(point, a[(i + 1) % a.length], other, b[(j + 1) % b.length])));
}

function overlapsFarmBuilding(farm: Farm, points: Coordinate[]) {
  if (farm.relief && overlaps(points, rectangle(farm, -10, -8, 20, 16))) return true;
  return farm.structures?.some((item) => {
    const [x, y] = toMeters(farm, item.location);
    return overlaps(points, rectangle(farm, x - 4, y - 3, 8, 6));
  }) ?? false;
}

function resizeTowardCenter(points: Coordinate[], factor: number) {
  const center = points.reduce(([x, y], [px, py]): Coordinate =>
    [x + px / points.length, y + py / points.length], [0, 0]);
  return points.map(([x, y]): Coordinate => [center[0] + (x - center[0]) * factor, center[1] + (y - center[1]) * factor]);
}

export function validatePlot(farm: Farm, plot: Plot, points: Coordinate[], saved: Plot[]) {
  const local = points.map((point) => toMeters(farm, point));
  if (local.some(([x, y]) => !Number.isFinite(x + y) || Math.abs(x) > 50.001 || Math.abs(y) > 50.001)) {
    return "Los vértices deben quedar dentro de la granja.";
  }
  const size = area(farm, points);
  if (!Number.isFinite(size) || size < 1) return "El lote necesita al menos 1 m².";
  if (points.some((point, i) => points.some((other, j) => {
    if (j <= i) return false;
    if (Math.hypot(point[0] - other[0], point[1] - other[1]) < 1e-9) return true;
    return j > i + 1 && (i > 0 || j < points.length - 1)
      && crosses(point, points[i + 1], other, points[(j + 1) % points.length]);
  }))) return "Los vértices deben formar un contorno simple.";
  if (saved.some((other) => other.farmId === farm.id && other.id !== plot.id && overlaps(points, other.points))) {
    return "El contorno se superpone a otro lote registrado.";
  }
  if (overlapsFarmBuilding(farm, points)) return "El contorno ocupa el espacio de una construcción.";
  return "";
}

export function plotByNumber(land: Land, farm: Farm, number: number): Plot | undefined {
  if (!Number.isInteger(number) || number < 1 || number > rows * columns) return;
  const id = `${farm.id}:${number}`;
  const stored = land.plots.find((plot) => plot.id === id);
  if (stored) return stored;
  const column = (number - 1) % columns;
  const row = Math.floor((number - 1) / columns);
  const points = rectangle(farm, column * cellWidth - halfSide, row * cellHeight - halfSide, cellWidth, cellHeight);
  if (overlapsFarmBuilding(farm, points)) return;
  if (land.plots.some((plot) => plot.farmId === farm.id && overlaps(points, plot.points))) return;
  return { id, farmId: farm.id, name: `Lote ${number}`, points };
}

export function findPlot(land: Land, point: Coordinate): Plot | undefined {
  const existing = land.plots.find((plot) => inside(plot.points, point));
  if (existing) return existing;
  for (const farm of land.farms) {
    const [x, y] = toMeters(farm, point);
    if (x < -halfSide || x >= halfSide || y < -halfSide || y >= halfSide) continue;
    const column = Math.floor((x + halfSide) / cellWidth);
    const row = Math.floor((y + halfSide) / cellHeight);
    const plot = plotByNumber(land, farm, row * columns + column + 1);
    return plot && inside(plot.points, point) ? plot : undefined;
  }
}

function polygon(points: Coordinate[], kind: string): Feature<Polygon> {
  return { type: "Feature", properties: { kind }, geometry: { type: "Polygon", coordinates: [[...points, points[0]]] } };
}

export function landFeatures(land: Land, selected?: Plot, draft?: Coordinate[], harvestIds: string[] = [], farmDraft?: Coordinate[]): FeatureCollection<Polygon | MultiLineString | LineString | Point> {
  const features: FeatureCollection<Polygon | MultiLineString | LineString | Point>["features"] = [];
  for (const farm of land.farms) {
    features.push(polygon(farmBoundary(farm), "farm"));
  }
  if (farmDraft?.length === 4) {
    features.push(polygon(farmDraft, "farm-edit"));
    farmDraft.forEach((point) => features.push({ type: "Feature", properties: { kind: "farm-vertex" }, geometry: { type: "Point", coordinates: point } }));
  }
  for (const plot of land.plots) {
    const kind = harvestIds.includes(plot.id) ? "harvest" : plot.crop && !plot.harvested ? "crop" : "plot";
    features.push(polygon(plot.points, kind));
  }
  if (selected) features.push(polygon(selected.points, "selected"));
  if (draft) {
    for (const point of draft) {
      features.push({ type: "Feature", properties: { kind: "vertex" }, geometry: { type: "Point", coordinates: point } });
    }
    if (draft.length >= 3) features.push(polygon(draft, "draft"));
    else if (draft.length === 2) {
      features.push({ type: "Feature", properties: { kind: "draft" }, geometry: { type: "LineString", coordinates: draft } });
    }
  }
  return { type: "FeatureCollection", features };
}
