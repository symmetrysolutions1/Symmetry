import { area, farmBoundaryClearance, fromFarmMeters, livestock, toFarmMeters, validatePlot,
  type Coordinate, type Farm, type Land, type SolarInstallation } from "./land-model";

export const solarCost = 350000;
export const solarPanelArea = 2;

export function solarFootprint(farm: Farm, location: Coordinate, width: number, depth: number): Coordinate[] {
  const [east, north] = toFarmMeters(farm, location);
  return [
    fromFarmMeters(farm, east - width / 2, north - depth / 2),
    fromFarmMeters(farm, east + width / 2, north - depth / 2),
    fromFarmMeters(farm, east + width / 2, north + depth / 2),
    fromFarmMeters(farm, east - width / 2, north + depth / 2),
  ];
}

export function solarRoofCenter(farm: Farm, roof: NonNullable<SolarInstallation["roof"]>): Coordinate | undefined {
  return roof === "house" ? farm.houseLocation ?? farm.center : farm.structures?.find(item => item.kind === roof)?.location;
}

export function solarInstallationError(farm: Farm, land: Land, installation: SolarInstallation): string {
  const { width, depth, count } = installation;
  if (![width, depth, count].every(Number.isFinite) || width < 2 || depth < 2 || width > 200 || depth > 200 || !Number.isInteger(count) || count < 1 || count > 64)
    return "Usa entre 1 y 64 paneles y un área de 2 a 200 m por lado.";
  if (count * solarPanelArea > width * depth) return "Amplía el área o reduce la cantidad de paneles.";
  if (installation.mount === "roof") {
    if (!installation.roof || !solarRoofCenter(farm, installation.roof)) return "Elige un techo existente.";
    if (farm.solarInstallations?.some(item => item.id !== installation.id && item.mount === "roof" && item.roof === installation.roof))
      return "Ese techo ya tiene paneles. Modifica su instalación para ampliar la capacidad.";
    const spec = livestock.find(item => item.id === installation.roof);
    const cap = spec ? { width: Math.min(12, spec.width / 3), depth: Math.min(8, spec.depth / 3) } : { width: 12, depth: 8 };
    return width > cap.width || depth > cap.depth ? `Ese techo admite hasta ${cap.width} × ${cap.depth} m.` : "";
  }
  const points = solarFootprint(farm, installation.location, width, depth);
  const other = (farm.solarInstallations ?? []).filter(item => item.id !== installation.id && item.mount === "ground")
    .map(item => ({ id: item.id, farmId: farm.id, name: "Paneles solares", points: solarFootprint(farm, item.location, item.width, item.depth) }));
  const error = validatePlot(farm, { id: installation.id, farmId: farm.id, name: "Área solar", points }, points,
    [...land.plots, ...other]);
  if (error) return error;
  if (!farmBoundaryClearance(farm, points, 2)) return "Deja 2 m libres junto al cerramiento.";
  if (area(farm, points) < count * solarPanelArea) return "El área es demasiado pequeña para esos paneles.";
  return "";
}
