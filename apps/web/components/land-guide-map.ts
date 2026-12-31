import type { FeatureCollection } from "geojson";
import { farmBoundary, type Farm, type FarmMissionId, type Land } from "./land-model";
import { missionProgress } from "./land-missions";

export function guideMapTarget(land: Land, farm?: Farm, mission?: FarmMissionId | null, plotId?: string) {
  if (!farm) return;
  const current = mission ?? missionProgress(land, farm).find(item => !item.complete)?.id ?? "care";
  const finished = !mission && missionProgress(land, farm).every(item => item.complete);
  const plot = plotId ? land.plots.find(item => item.id === plotId && item.farmId === farm.id) : current === "planting" ? land.plots.find(item => item.farmId === farm.id && !item.crop && item.prepared && !item.harvested)
    ?? land.plots.find(item => item.farmId === farm.id) : undefined;
  const points = plot?.points ?? farmBoundary(farm);
  const center: [number, number] = plot
    ? points.reduce<[number, number]>((sum, point) => [sum[0] + point[0] / points.length, sum[1] + point[1] / points.length], [0, 0])
    : farm.houseLocation ?? farm.center;
  const label = current === "territory" ? "Tu finca · territorio guardado"
    : current === "planting" ? plot ? `${plot.name} · ${plot.crop ?? "aquí va tu siembra"}` : "Dentro de tu finca · ubica el lote"
      : finished ? "Tu finca · recursos registrados" : "Tu finca · mejora el agua o la energía";
  const data: FeatureCollection = { type: "FeatureCollection", features: [
    { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[...points, points[0]]] } },
    { type: "Feature", properties: { label }, geometry: { type: "Point", coordinates: center } },
  ] };
  return { center, data };
}
