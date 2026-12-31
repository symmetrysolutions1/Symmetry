import type { Farm, Harvest, Land } from "./land-model";

export const costs = { lot: 8000, plant: 12000, harvest: 6500 };
export const exportPricePerKg: Record<string, number> = {
  Aguacate: 6000, Banano: 3200, Cacao: 12000, Café: 8500, "Cítricos": 3500,
  Mango: 5000, Maracuyá: 5500, Piña: 2800, Plátano: 2400, Uchuva: 10000,
};

// Same simulated COP amounts as the wallet. No sale is made by this estimate.
export function exportEstimate({ kg, crop }: Pick<Harvest, "kg" | "crop">) {
  const price = exportPricePerKg[crop] ?? 4000;
  const road = 30000 + kg * 160, port = 20000 + kg * 90, sea = 50000 + kg * 750;
  const income = kg * price, logistics = road + port + sea;
  return { price, income, road, port, sea, logistics, margin: income - logistics - costs.harvest };
}

export const harvestSteps = [
  { id: "harvest", title: "Del lote a la bodega", model: "cosechar-siembra", label: "Buscar mi siembra",
    message: "Toca el cultivo y elige Cosechar. Revisa los kilos antes de confirmar. En la simulación, la cosecha libera el lote." },
  { id: "stock", title: "Revisa tu cosecha", model: "almacenamiento", label: "Buscar mi bodega",
    message: "Toca la casa de tu finca y abre Almacenamiento. Comprueba el cultivo, el lote y el peso que ingresó." },
  { id: "market", title: "¿Conviene exportar?", model: "exportar-mercados", label: "Evaluar el mercado",
    message: "En la casa, abre Almacenamiento. Compara el ingreso con los costos y decide si guardas el producto o reservas un destino." },
] as const;

export function harvestProgress(land: Land, farm?: Farm) {
  const lessons = farm && land.guide?.welcomeLessons?.[farm.id] || [];
  const entries = land.harvests.filter(item => item.farmId === farm?.id && Number.isFinite(item.kg) && item.kg > 0);
  // Keep the same batch from inventory verification through the market decision.
  const item = entries.find(entry => lessons.includes("market/" + entry.id))
    ?? entries.find(entry => lessons.includes("stock/" + entry.id))
    ?? entries.find(entry => !entry.sold) ?? entries[0];
  const completed = !item ? 0 : lessons.includes("market/" + item.id) ? 3
    : lessons.includes("stock/" + item.id) ? 2 : 1;
  return { item, completed, complete: completed === harvestSteps.length };
}

export function routePhases(welcome: boolean, planting: boolean, harvest: boolean, animals: boolean, improvements: boolean) {
  const phases = [
    { label: "Bienvenida", complete: welcome },
    { label: "Siembra", complete: planting },
    { label: "Cosecha", complete: harvest },
    { label: "Animales", complete: animals },
    { label: "Mejoras", complete: improvements },
  ];
  const pending = phases.findIndex(phase => !phase.complete);
  const active = pending < 0 ? phases.length - 1 : pending;
  return { active, phases: phases.map((phase, index) => ({ ...phase, available: index <= active && (index > 0 || !welcome) })) };
}
