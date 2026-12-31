import { farmBoundary, farmBoundaryClearance, farmStructureError, fromFarmMeters, plotAt, toFarmMeters, validatePlot,
  type Coordinate, type Farm, type Land, type LivestockBuild } from "./land-model";

export function initialBuildPoint(farm: Farm, land: Land, size: { width: number; depth: number }, kind: "lot" | LivestockBuild): Coordinate {
  const [houseEast, houseNorth] = toFarmMeters(farm, farm.houseLocation ?? farm.center);
  const frontNorth = houseNorth - 8 - 5 - size.depth / 2;
  const stepEast = Math.max(5, size.width / 2), stepNorth = Math.max(5, size.depth / 2);
  const lotNumber = land.plots.filter(plot => plot.farmId === farm.id).length + 1;
  function available(east: number, north: number) {
    const point = fromFarmMeters(farm, east, north);
    if (kind !== "lot") return !farmStructureError(farm, point, land.plots, { ...kind, ...size }) ? point : undefined;
    const candidate = plotAt(farm, point, lotNumber, size.width, size.depth);
    return !validatePlot(farm, candidate, candidate.points, land.plots) && farmBoundaryClearance(farm, candidate.points) ? point : undefined;
  }
  // Keep the familiar suggestion in front of the house when there is room.
  let checked = 0;
  for (let forward = 0; forward < 25; forward++) {
    const north = frontNorth - forward * stepNorth;
    if (north - size.depth / 2 < -(farm.depth ?? 100) / 2 + 5 - .01) break;
    for (let lateral = 0; lateral < 35; lateral++) {
      const offset = lateral === 0 ? 0 : (lateral % 2 ? -1 : 1) * Math.ceil(lateral / 2) * stepEast;
      const east = houseEast + offset;
      if (Math.abs(east) + size.width / 2 > (farm.width ?? 100) / 2 - 5 + .01) continue;
      checked++;
      const point = available(east, north);
      if (point) return point;
    }
    if (checked > 800) break;
  }
  // A large pen often cannot fit south of the house. Search the whole actual
  // boundary, including its sides and north, with the same collision rules.
  // Work is bounded and happens only when the player starts a placement.
  const boundary = farmBoundary(farm).map(point => toFarmMeters(farm, point));
  function positions(low: number, high: number) {
    if (high < low) return [];
    if (high - low < .01) return [low];
    const steps = Math.min(60, Math.max(1, Math.ceil((high - low) / 5)));
    return Array.from({ length: steps + 1 }, (_, index) => low + (high - low) * index / steps);
  }
  const east = positions(Math.min(...boundary.map(point => point[0])) + 5 + size.width / 2,
    Math.max(...boundary.map(point => point[0])) - 5 - size.width / 2);
  const north = positions(Math.min(...boundary.map(point => point[1])) + 5 + size.depth / 2,
    Math.max(...boundary.map(point => point[1])) - 5 - size.depth / 2);
  for (const y of north) for (const x of east) {
    const point = available(x, y);
    if (point) return point;
  }
  return fromFarmMeters(farm, houseEast, frontNorth);
}
