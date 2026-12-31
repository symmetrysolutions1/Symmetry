import type { Feature, FeatureCollection, LineString, MultiLineString, Point, Polygon } from "geojson";

export type Coordinate = [number, number];
export type FarmMissionId = "territory" | "planting" | "care";
export type FarmJourney = { completed?: Partial<Record<FarmMissionId, string>> };
export const improvements = [
  { id: "water", name: "Captación y reúso de agua lluvia", cost: 180000 },
  { id: "solar", name: "Instalar paneles solares", cost: 350000 },
  { id: "pen", name: "Construir un corral", cost: 120000 },
] as const;
export const livestock = [
  { id: "pigs", name: "Cerdo", structure: "Corral de cerdos", model: "corral-cerdos", width: 20, depth: 25, cost: 180000 },
  { id: "chickens", name: "Pollo", structure: "Gallinero", model: "gallinero", width: 20, depth: 20, cost: 60000 },
  { id: "cattle", name: "Res", structure: "Establo", model: "establo-res", width: 30, depth: 50, cost: 450000 },
] as const;
export type LivestockBuild = (typeof livestock)[number];
export type FarmStructure = { kind: LivestockBuild["id"]; location: Coordinate; points?: Coordinate[]; lastFedAt?: string; soldAnimals?: number };
export type SolarInstallation = { id: string; mount: "ground" | "roof"; roof?: "house" | LivestockBuild["id"]; location: Coordinate; width: number; depth: number; count: number };
export type FarmRelief = { source: "copernicus-dem"; heights: number[]; width?: number; depth?: number };
export const reliefOffsets = [-50, -25, 0, 25, 50] as const;
export const FARM_PLACEMENT_HEIGHT = 458;
export const plantingMethods = ["Semilla", "Plántula", "Esqueje"] as const;
export type Planting = { method: (typeof plantingMethods)[number]; date: string; initialSizeMm?: number };
export const cropCycles = [
  { name: "Aguacate", months: "3–5 años", days: 1460, height: 2.1 },
  { name: "Banano", months: "9–12 meses", days: 320, height: 2.25 },
  { name: "Cacao", months: "20–48 meses", days: 1035, height: 1.8 },
  { name: "Café", months: "24–36 meses", days: 910, height: 1.35 },
  { name: "Cítricos", months: "3–5 años", days: 1460, height: 1.9 },
  { name: "Mango", months: "3–5 años", days: 1460, height: 2.15 },
  { name: "Maracuyá", months: "6–8 meses", days: 210, height: 1.55 },
  { name: "Piña", months: "14–18 meses", days: 487, height: .9 },
  { name: "Plátano", months: "10–18 meses", days: 426, height: 2.1 },
  { name: "Uchuva", months: "4–5 meses", days: 137, height: 1.1 },
] as const;
export function cropGrowth(crop: string, plantedOn?: string, now = Date.now()) {
  const cycle = cropCycles.find((item) => item.name === crop);
  if (!cycle || !plantedOn) return { days: 0, fraction: 0, ready: false, cycle };
  const plantedAt = Date.parse(plantedOn + "T12:00:00");
  const days = Number.isFinite(plantedAt) ? Math.max(0, Math.floor((now - plantedAt) / 86400000)) : 0;
  return { days, fraction: Math.min(1, days / cycle.days), ready: days >= cycle.days, cycle };
}
export const fertilizers = [
  { id: "compost", name: "Compost", use: "Aporta materia orgánica al suelo.", effect: "Suelo enriquecido" },
  { id: "nitrogen", name: "Nitrogenado", use: "Apoya el crecimiento de hojas y tallos.", effect: "Crecimiento reforzado" },
  { id: "phosphorus", name: "Fosfatado", use: "Apoya el desarrollo de raíces.", effect: "Enraizamiento reforzado" },
  { id: "potassium", name: "Potásico", use: "Apoya el vigor de la planta y el desarrollo del fruto.", effect: "Vigor reforzado" },
] as const;
export type Fertilizer = (typeof fertilizers)[number]["id"];
export type Farm = { id: string; name: string; center: Coordinate; houseLocation?: Coordinate; houseBearing?: number; improvements: string[]; solarInstallations?: SolarInstallation[]; width?: number; depth?: number; bearing?: number; relief?: FarmRelief; structures?: FarmStructure[]; boundary?: Coordinate[]; journey?: FarmJourney };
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
  width?: number;
  depth?: number;
};
export type LandResource = { id: string; kind: "forest" | "water"; name: string; points: Coordinate[] };
type Movement = { id: string; farmId: string; concept: string; amount: number };
export type ExportStage = "bodega" | "logistica" | "puerto" | "mar" | "exportado";
export type Harvest = {
  id: string;
  farmId: string;
  plotName: string;
  plotId?: string;
  crop: string;
  kg: number;
  sold?: boolean;
  exportStage?: ExportStage;
  euReservation?: { id: string; destination: "Unión Europea"; reservedAt: string };
};
export type AnimalProduct = "milk" | "beef" | "eggs" | "chicken" | "pork";
export type AnimalProduction = { id: string; farmId: string; product: AnimalProduct; at: string };
export type Land = { farms: Farm[]; plots: Plot[]; resources: LandResource[]; movements: Movement[]; notes: { id: string; text: string }[]; harvests: Harvest[]; animalProduction?: AnimalProduction[]; guide?: { welcomeFinished?: boolean; introSeen?: boolean; minimized?: boolean; samiSeen?: boolean; animalsStarted?: boolean; characterConfirmed?: boolean; welcomeLessons?: Record<string, string[]>; characterId?: "isidro" | "jacinto" | "benicio" | "elias" | "aurelio"; explainedSteps?: string[] } };
export const emptyLand: Land = { farms: [], plots: [], resources: [], movements: [], notes: [], harvests: [] };
export function farmNumber(name: string): number | null {
  const match = /^Finca\s+0*(\d+)$/i.exec(name.trim());
  return match ? Number(match[1]) : null;
}

export function nextFarmNumber(farms: Farm[]): number {
  const used = new Set(farms.map((farm) => farmNumber(farm.name)).filter((value): value is number => value !== null));
  let number = 1;
  while (used.has(number)) number++;
  return number;
}

export function createFarm(center: Coordinate, count: number, relief?: FarmRelief, width = 100, depth = 100, bearing = 0): Farm {
  const farm = { center, name: `Finca ${String(count + 1).padStart(2, "0")}`, id: crypto.randomUUID(), improvements: [], relief, width, depth, bearing };
  return { ...farm, boundary: rectangle(farm, -width / 2, -depth / 2, width, depth) };
}

export function farmBoundary(farm: Farm): Coordinate[] {
  const width = farm.width ?? 100, depth = farm.depth ?? 100;
  return farm.boundary && farm.boundary.length >= 3 ? farm.boundary : rectangle(farm, -width / 2, -depth / 2, width, depth);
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

export function toFarmMeters(farm: Pick<Farm, "center" | "bearing">, point: Coordinate): Coordinate {
  const [east, north] = toMeters(farm, point);
  const radians = -(farm.bearing ?? 0) * Math.PI / 180;
  return [east * Math.cos(radians) - north * Math.sin(radians), east * Math.sin(radians) + north * Math.cos(radians)];
}

export function fromFarmMeters(farm: Pick<Farm, "center" | "bearing">, east: number, north: number): Coordinate {
  const radians = (farm.bearing ?? 0) * Math.PI / 180;
  return fromMeters(farm, east * Math.cos(radians) - north * Math.sin(radians), east * Math.sin(radians) + north * Math.cos(radians));
}

export function transformFarmGeometry(farm: Farm, plots: Plot[], center: Coordinate, bearing: number): { farm: Farm; plots: Plot[] } {
  const destination = { center, bearing };
  const transform = (point: Coordinate) => fromFarmMeters(destination, ...toFarmMeters(farm, point));
  const delta = bearing - (farm.bearing ?? 0);
  return {
    farm: {
      ...farm,
      center,
      bearing,
      houseLocation: transform(farm.houseLocation ?? farm.center),
      houseBearing: ((farm.houseBearing ?? farm.bearing ?? 0) + delta + 360) % 360,
      boundary: farmBoundary(farm).map(transform),
      structures: farm.structures?.map((structure) => ({
        ...structure,
        location: transform(structure.location),
        points: structure.points?.map(transform),
      })),
      solarInstallations: farm.solarInstallations?.map((installation) => ({ ...installation, location: transform(installation.location) })),
    },
    plots: plots.map((plot) => plot.farmId === farm.id ? { ...plot, points: plot.points.map(transform) } : plot),
  };
}

export function farmsIntersect(left: Farm, right: Farm) {
  return overlaps(farmBoundary(left), farmBoundary(right));
}

export function sampleFarmRelief(center: Coordinate, heightAt: (point: Coordinate) => number | null, width = 100, depth = 100, bearing = 0): FarmRelief | undefined {
  const eastOffsets = reliefOffsets.map((step) => step * width / 100);
  const northOffsets = reliefOffsets.map((step) => step * depth / 100);
  const footprint = { center, bearing };
  const heights = northOffsets.flatMap((north) => eastOffsets.map((east) => heightAt(fromFarmMeters(footprint, east, north))));
  if (heights.some((height) => height === null || !Number.isFinite(height))) return;
  return { source: "copernicus-dem", heights: (heights as number[]).map((height) => Math.round(height * 100) / 100), width, depth };
}

export function reliefHeight(relief: FarmRelief, east: number, north: number) {
  const edge = reliefOffsets.length - 1;
  const x = Math.max(0, Math.min(edge, ((east + (relief.width ?? 100) / 2) / (relief.width ?? 100)) * edge));
  const y = Math.max(0, Math.min(edge, ((north + (relief.depth ?? 100) / 2) / (relief.depth ?? 100)) * edge));
  const col = Math.min(edge - 1, Math.floor(x)), row = Math.min(edge - 1, Math.floor(y));
  const a = relief.heights[row * (edge + 1) + col], b = relief.heights[row * (edge + 1) + col + 1];
  const c = relief.heights[(row + 1) * (edge + 1) + col], d = relief.heights[(row + 1) * (edge + 1) + col + 1];
  return (a + (b - a) * (x - col)) * (1 - y + row) + (c + (d - c) * (x - col)) * (y - row);
}

function rectangle(farm: Farm, x: number, y: number, width: number, height: number) {
  return [fromFarmMeters(farm, x, y), fromFarmMeters(farm, x + width, y),
    fromFarmMeters(farm, x + width, y + height), fromFarmMeters(farm, x, y + height)];
}

export function farmsOverlap(farm: Farm, point: Coordinate, width = 100, depth = 100, bearing = 0) {
  const candidate: Farm = { id: "", name: "", center: point, improvements: [], width, depth, bearing };
  return overlaps(farmBoundary(farm), rectangle(candidate, -width / 2, -depth / 2, width, depth));
}

export function farmPlacementFeatures(center: Coordinate, blocked: boolean, width = 100, depth = 100, bearing = 0): FeatureCollection<Polygon | MultiLineString> {
  const footprint: Farm = { id: "", name: "", center, improvements: [], width, depth, bearing };
  const lines: Coordinate[][] = [];
  const columns = Math.max(1, Math.round(width / (40 / 3)));
  const rows = Math.max(1, Math.round(depth / (40 / 3)));
  for (let index = 0; index <= columns; index++) {
    const distance = -width / 2 + width * index / columns;
    lines.push([fromFarmMeters(footprint, distance, -depth / 2), fromFarmMeters(footprint, distance, depth / 2)]);
  }
  for (let index = 0; index <= rows; index++) {
    const distance = -depth / 2 + depth * index / rows;
    lines.push([fromFarmMeters(footprint, -width / 2, distance), fromFarmMeters(footprint, width / 2, distance)]);
  }
  return {
    type: "FeatureCollection",
    features: [
      polygon(rectangle(footprint, -width / 2, -depth / 2, width, depth), blocked ? "blocked" : "footprint"),
      { type: "Feature", properties: { kind: "grid" }, geometry: { type: "MultiLineString", coordinates: lines } },
    ],
  };
}

export function farmContainsPoint(farm: Farm, point: Coordinate) {
  return inside(farmBoundary(farm), point);
}

export function plotAt(farm: Farm, center: Coordinate, number: number, width = 20, depth = 20): Plot {
  const [east, north] = toFarmMeters(farm, center);
  return { id: "custom:" + crypto.randomUUID(), farmId: farm.id, name: `Lote ${number}`, points: rectangle(farm, east - width / 2, north - depth / 2, width, depth), width, depth, prepared: true };
}

export function lotPlacementFeatures(farm: Farm, center: Coordinate, blocked: boolean, width = 20, depth = 20): FeatureCollection<Polygon> {
  return footprintPlacementFeatures(farm, center, blocked, width, depth);
}

export function footprintPlacementFeatures(farm: Farm, center: Coordinate, blocked: boolean, width: number, depth: number): FeatureCollection<Polygon> {
  const [east, north] = toFarmMeters(farm, center);
  const footprint = rectangle(farm, east - width / 2, north - depth / 2, width, depth);
  return { type: "FeatureCollection", features: [polygon(footprint, blocked ? "blocked" : "lot-placement")] };
}

export function animalStructureFootprint(farm: Farm, structure: FarmStructure): Coordinate[] {
  if (structure.points && structure.points.length >= 3) return structure.points;
  const build = livestock.find((candidate) => candidate.id === structure.kind);
  if (!build) return [];
  const [east, north] = toFarmMeters(farm, structure.location);
  return rectangle(farm, east - build.width / 2, north - build.depth / 2, build.width, build.depth);
}

export function farmStructureError(farm: Farm, point: Coordinate, plots: Plot[], build: { id: LivestockBuild["id"]; width: number; depth: number }) {
  const [x, y] = toFarmMeters(farm, point);
  const halfWidth = build.width / 2, halfDepth = build.depth / 2;
  const footprint = rectangle(farm, x - halfWidth, y - halfDepth, build.width, build.depth);
  if (!farmContainsFootprint(farm, footprint)) return "Ubica toda el área de animales dentro de la finca.";
  if (!farmBoundaryClearance(farm, footprint)) return "Deja 5 m libres junto al cerramiento.";
  if (overlaps(footprint, farmHouseFootprint(farm))) return "Elige un espacio libre alrededor de la casa.";
  if (farm.structures?.some((structure) => overlaps(footprint, animalStructureFootprint(farm, structure)))) return "Ese espacio ya está ocupado por otra construcción.";
  if (plots.some((plot) => plot.farmId === farm.id && overlaps(footprint, plot.points))) {
    return "Elige un espacio que no se superponga a un lote registrado.";
  }
  if (farm.solarInstallations?.some(item => item.mount === "ground" && overlaps(footprint, solarAreaPoints(farm, item)))) return "Ese espacio tiene paneles solares.";
  return "";
}

function solarAreaPoints(farm: Farm, item: SolarInstallation): Coordinate[] {
  const [east, north] = toFarmMeters(farm, item.location);
  return rectangle(farm, east - item.width / 2, north - item.depth / 2, item.width, item.depth);
}

export function farmHousePlacementError(farm: Farm, center: Coordinate, plots: Plot[]) {
  const house = farmHouseFootprint({ ...farm, houseLocation: center });
  if (house.some((point) => !insideOrOn(farmBoundary(farm), point))) return "Ubica la casa completamente dentro de la finca.";
  if (plots.some((plot) => plot.farmId === farm.id && overlaps(house, plot.points))) return "La casa no puede cubrir un lote.";
  if (farm.structures?.some((item) => {
    const build = livestock.find((candidate) => candidate.id === item.kind);
    return build && overlaps(house, animalStructureFootprint(farm, item));
  })) return "La casa no puede superponerse a una construcción animal.";
  if (farm.solarInstallations?.some(item => item.mount === "ground" && overlaps(house, solarAreaPoints(farm, item)))) return "La casa no puede cubrir un área solar.";
  return "";
}

export function farmHouseFootprint(farm: Farm): Coordinate[] {
  const center = farm.houseLocation ?? farm.center;
  const orientation = { center, bearing: farm.houseBearing ?? farm.bearing ?? 0 };
  return [fromFarmMeters(orientation, -10, -8), fromFarmMeters(orientation, 11.5, -8),
    fromFarmMeters(orientation, 11.5, 9.5), fromFarmMeters(orientation, -10, 9.5)];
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

function insideOrOn(points: Coordinate[], point: Coordinate) {
  if (inside(points, point)) return true;
  return points.some((a, index) => {
    const b = points[(index + 1) % points.length];
    const crossProduct = (point[0] - a[0]) * (b[1] - a[1]) - (point[1] - a[1]) * (b[0] - a[0]);
    return Math.abs(crossProduct) < 1e-12 && point[0] >= Math.min(a[0], b[0]) - 1e-9
      && point[0] <= Math.max(a[0], b[0]) + 1e-9 && point[1] >= Math.min(a[1], b[1]) - 1e-9
      && point[1] <= Math.max(a[1], b[1]) + 1e-9;
  });
}

export function farmContainsFootprint(farm: Farm, footprint: Coordinate[]) {
  const boundary = farmBoundary(farm);
  return footprint.every((point, index) => {
    const next = footprint[(index + 1) % footprint.length];
    const midpoint: Coordinate = [(point[0] + next[0]) / 2, (point[1] + next[1]) / 2];
    return insideOrOn(boundary, point) && insideOrOn(boundary, midpoint)
      && !boundary.some((edge, edgeIndex) => crosses(point, next, edge, boundary[(edgeIndex + 1) % boundary.length]));
  });
}

export function farmBoundaryClearance(farm: Farm, footprint: Coordinate[], margin = 5) {
  if (!farmContainsFootprint(farm, footprint)) return false;
  const boundary = farmBoundary(farm).map((point) => toMeters(farm, point));
  const local = footprint.map((point) => toMeters(farm, point));
  const distanceToEdge = ([px, py]: Coordinate, [ax, ay]: Coordinate, [bx, by]: Coordinate) => {
    const dx = bx - ax, dy = by - ay;
    const ratio = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(px - ax - ratio * dx, py - ay - ratio * dy);
  };
  const clear = (points: Coordinate[], edges: Coordinate[]) => points.every((point) =>
    edges.every((edge, index) => distanceToEdge(point, edge, edges[(index + 1) % edges.length]) >= margin - .01));
  return clear(local, boundary) && clear(boundary, local);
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
  if (overlaps(points, farmHouseFootprint(farm))) return true;
  return farm.structures?.some((item) => {
    const build = livestock.find((candidate) => candidate.id === item.kind);
    return build ? overlaps(points, animalStructureFootprint(farm, item)) : false;
  }) ?? false;
}

function resizeTowardCenter(points: Coordinate[], factor: number) {
  const center = points.reduce(([x, y], [px, py]): Coordinate =>
    [x + px / points.length, y + py / points.length], [0, 0]);
  return points.map(([x, y]): Coordinate => [center[0] + (x - center[0]) * factor, center[1] + (y - center[1]) * factor]);
}

export function validatePlot(farm: Farm, plot: Plot, points: Coordinate[], saved: Plot[]) {
  const local = points.map((point) => toMeters(farm, point));
  if (local.some(([x, y]) => !Number.isFinite(x + y)) || points.some((point) => !insideOrOn(farmBoundary(farm), point))) {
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
  if (farm.solarInstallations?.some(item => item.id !== plot.id && item.mount === "ground" && overlaps(points, solarAreaPoints(farm, item)))) return "El contorno se superpone a un área solar.";
  if (overlapsFarmBuilding(farm, points)) return "El contorno ocupa el espacio de una construcción.";
  return "";
}

export function validateAnimalArea(farm: Farm, structure: FarmStructure, points: Coordinate[], plots: Plot[]) {
  if (!farmContainsFootprint(farm, points)) return "El área de animales debe quedar dentro de la finca.";
  const withoutCurrent = { ...farm, structures: farm.structures?.filter((item) => item.kind !== structure.kind) };
  const error = validatePlot(withoutCurrent, { id: "animal-area", farmId: farm.id, name: "Área de animales", points }, points, plots);
  if (error) return error.replaceAll("lote", "área de animales").replaceAll("granja", "finca");
  if (area(farm, points) < 20) return "El área de animales debe tener al menos 20 m².";
  return "";
}

export function plotByNumber(land: Land, farm: Farm, number: number): Plot | undefined {
  const farmColumns = Math.floor((farm.width ?? 100) / 20);
  const farmRows = Math.floor((farm.depth ?? 100) / 20);
  if (!Number.isInteger(number) || number < 1 || number > farmRows * farmColumns) return;
  const id = `${farm.id}:${number}`;
  const stored = land.plots.find((plot) => plot.id === id);
  if (stored) return stored;
  const column = (number - 1) % farmColumns;
  const row = Math.floor((number - 1) / farmColumns);
  const points = rectangle(farm, column * 20 - (farm.width ?? 100) / 2, row * 20 - (farm.depth ?? 100) / 2, 20, 20);
  if (overlapsFarmBuilding(farm, points)) return;
  if (land.plots.some((plot) => plot.farmId === farm.id && overlaps(points, plot.points))) return;
  return { id, farmId: farm.id, name: `Lote ${number}`, points };
}

export function findPlot(land: Land, point: Coordinate): Plot | undefined {
  const existing = land.plots.find((plot) => inside(plot.points, point));
  if (existing) return existing;
  for (const farm of land.farms) {
    const [x, y] = toFarmMeters(farm, point);
    const width = farm.width ?? 100, depth = farm.depth ?? 100;
    if (x < -width / 2 || x >= width / 2 || y < -depth / 2 || y >= depth / 2) continue;
    const columnsInFarm = Math.floor(width / 20);
    const column = Math.floor((x + width / 2) / 20);
    const row = Math.floor((y + depth / 2) / 20);
    const plot = plotByNumber(land, farm, row * columnsInFarm + column + 1);
    return plot && inside(plot.points, point) ? plot : undefined;
  }
}

function polygon(points: Coordinate[], kind: string): Feature<Polygon> {
  return { type: "Feature", properties: { kind }, geometry: { type: "Polygon", coordinates: [[...points, points[0]]] } };
}

function farmGrid(farm: Farm): Feature<MultiLineString> {
  const boundary = farmBoundary(farm).map((point) => toFarmMeters(farm, point));
  const width = farm.width ?? 100, depth = farm.depth ?? 100;
  const columns = Math.max(1, Math.round(width / (40 / 3)));
  const rows = Math.max(1, Math.round(depth / (40 / 3)));
  const lines: Coordinate[][] = [];
  const crossSection = (axis: 0 | 1, value: number) => {
    const crossings: number[] = [];
    for (let index = 0; index < boundary.length; index++) {
      const start = boundary[index], end = boundary[(index + 1) % boundary.length];
      const delta = end[axis] - start[axis];
      if (Math.abs(delta) < 1e-7) continue;
      const ratio = (value - start[axis]) / delta;
      if (ratio >= 0 && ratio < 1) crossings.push(start[1 - axis] + ratio * (end[1 - axis] - start[1 - axis]));
    }
    crossings.sort((a, b) => a - b);
    for (let index = 0; index + 1 < crossings.length; index += 2) {
      const first: Coordinate = axis === 0 ? [value, crossings[index]] : [crossings[index], value];
      const last: Coordinate = axis === 0 ? [value, crossings[index + 1]] : [crossings[index + 1], value];
      if (Math.hypot(last[0] - first[0], last[1] - first[1]) < .1) continue;
      lines.push([fromFarmMeters(farm, ...first), fromFarmMeters(farm, ...last)]);
    }
  };
  for (let column = 1; column < columns; column++) crossSection(0, -width / 2 + width * column / columns);
  for (let row = 1; row < rows; row++) crossSection(1, -depth / 2 + depth * row / rows);
  return { type: "Feature", properties: { kind: "farm-grid" }, geometry: { type: "MultiLineString", coordinates: lines } };
}

export function landFeatures(land: Land, selected?: Plot, draft?: Coordinate[], harvestIds: string[] = [], farmDraft?: Coordinate[], resourceDraft?: LandResource["kind"]): FeatureCollection<Polygon | MultiLineString | LineString | Point> {
  const features: FeatureCollection<Polygon | MultiLineString | LineString | Point>["features"] = [];
  for (const farm of land.farms) {
    features.push(polygon(farmBoundary(farm), "farm"));
    features.push(farmGrid(farm));
    for (const structure of farm.structures ?? []) {
      const spec = livestock.find((item) => item.id === structure.kind);
      if (!spec || !structure.location.every(Number.isFinite)) continue;
      features.push(polygon(animalStructureFootprint(farm, structure), "animal"));
    }
  }
  for (const resource of land.resources ?? []) features.push(polygon(resource.points, `resource-${resource.kind}`));
  if (resourceDraft && draft?.length) {
    const kind = `resource-draft-${resourceDraft}`;
    if (draft.length >= 3) features.push(polygon(draft, kind));
    else if (draft.length === 2) features.push({ type: "Feature", properties: { kind }, geometry: { type: "LineString", coordinates: draft } });
  }
  if (farmDraft && farmDraft.length >= 3) {
    features.push(polygon(farmDraft, "farm-edit"));
    farmDraft.forEach((point) => features.push({ type: "Feature", properties: { kind: "farm-vertex" }, geometry: { type: "Point", coordinates: point } }));
  }
  for (const plot of land.plots) {
    const kind = harvestIds.includes(plot.id) ? "harvest" : plot.crop && !plot.harvested ? "crop" : plot.prepared ? "prepared" : "plot";
    features.push(polygon(plot.points, kind));
  }
  if (selected) features.push(polygon(selected.points, "selected"));
  if (draft) {
    for (const point of draft) {
      features.push({ type: "Feature", properties: { kind: "vertex" }, geometry: { type: "Point", coordinates: point } });
    }
    if (draft.length >= 3 && !resourceDraft) features.push(polygon(draft, "draft"));
    else if (draft.length === 2 && !resourceDraft) {
      features.push({ type: "Feature", properties: { kind: "draft" }, geometry: { type: "LineString", coordinates: draft } });
    }
  }
  return { type: "FeatureCollection", features };
}
