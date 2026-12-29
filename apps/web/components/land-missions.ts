import { area, farmBoundary, type Farm, type FarmMissionId, type Land } from "./land-model";

export const farmMissions = [
  { id: "territory", title: "Dale un hogar a tu finca", model: "finca-primer-plano",
    detail: "Ubica y guarda tu finca. Su superficie será el punto de partida para entender tus decisiones.",
    learning: "Delimitar ayuda a planificar el uso del suelo. Construir aquí representa una acción del juego." },
  { id: "planting", title: "Siembra tu primer futuro", model: "siembra-primer-plano",
    detail: "Añade un lote y registra una siembra. Elige el cultivo, el método y su medida inicial.",
    learning: "Registrar el cultivo y su superficie inicia el seguimiento agrícola. El crecimiento mantiene sus tiempos aproximados." },
  { id: "care", title: "Cuida los recursos", model: "mejora-agua",
    detail: "Instala captación de agua lluvia o paneles solares en esta finca. Puedes elegir cualquiera de las dos mejoras.",
    learning: "El agua y la energía son parte del manejo de la finca. Sus ahorros necesitan datos de uso y una referencia para calcularse." },
] as const satisfies ReadonlyArray<{ id: FarmMissionId; title: string; model: string; detail: string; learning: string }>;

function facts(land: Land, farm: Farm) {
  return {
    territory: true,
    planting: land.plots.some(plot => plot.farmId === farm.id && Boolean(plot.crop?.trim()))
      || land.harvests.some(harvest => harvest.farmId === farm.id && Boolean(harvest.crop?.trim()) && harvest.kg > 0),
    care: farm.improvements.includes("water") || farm.improvements.includes("solar"),
  };
}

export function missionProgress(land: Land, farm?: Farm) {
  const present = farm ? facts(land, farm) : undefined;
  let unlocked = true;
  return farmMissions.map(mission => {
    const stamp = farm?.journey?.completed?.[mission.id];
    const historical = typeof stamp === "string" && Number.isFinite(Date.parse(stamp));
    const complete = unlocked && Boolean(present?.[mission.id] || historical);
    const available = unlocked && !complete;
    unlocked = complete;
    return { ...mission, complete, available };
  });
}

// Keep achievements after harvest or redesign. Reconciliation is idempotent
// and runs only when the saved game changes, never during map rendering.
export function reconcileMissions(land: Land, at = new Date().toISOString()): Land {
  let changed = false;
  const farms = land.farms.map(farm => {
    const completed = { ...farm.journey?.completed };
    let updated = false;
    for (const mission of missionProgress(land, farm)) {
      if (mission.complete && !(typeof completed[mission.id] === "string" && Number.isFinite(Date.parse(completed[mission.id]!)))) {
        completed[mission.id] = at;
        updated = true;
      }
    }
    if (!updated) return farm;
    changed = true;
    return { ...farm, journey: { ...farm.journey, completed } };
  });
  return changed ? { ...land, farms } : land;
}

export function missionAction(land: Land, farm?: Farm) {
  const next = missionProgress(land, farm).find(mission => !mission.complete);
  if (!farm || next?.id === "territory") return { kind: "create-farm" as const, label: "Ubicar mi finca" };
  if (next?.id === "planting") {
    const plot = land.plots.find(plot => plot.farmId === farm.id && plot.prepared && !plot.crop && !plot.harvested);
    return plot ? { kind: "plant" as const, label: "Elegir mi siembra", plot }
      : { kind: "add-plot" as const, label: "Añadir mi primer lote" };
  }
  if (next?.id === "care") return { kind: "improve" as const, label: "Elegir mejora de agua o energía" };
  return { kind: "review" as const, label: "Ver mi finca" };
}

export function learningImpact(land: Land, farm: Farm) {
  const owned = land.plots.filter(plot => plot.farmId === farm.id && Boolean(plot.crop));
  const size = (points: Farm["boundary"]) => {
    if (!points || points.length < 3) return 0;
    const value = area(farm, points);
    return Number.isFinite(value) ? Math.max(0, value) : 0;
  };
  return {
    area: size(farmBoundary(farm)), plantedArea: owned.reduce((sum, plot) => sum + size(plot.points), 0),
    crops: new Set(owned.map(plot => plot.crop)).size,
    water: farm.improvements.includes("water"), solar: farm.improvements.includes("solar"),
  };
}
