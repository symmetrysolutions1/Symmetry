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
    message: "Abramos el cultivo y elige Cosechar. Revisa los kilos antes de confirmar. En la simulación, la cosecha libera el lote." },
  { id: "animal-stock", title: "Productos de tus animales", model: "establo-res", label: "Revisar producción animal",
    message: "En la casa, abre Almacenamiento. Allí verás leche, carne y huevos registrados en la finca. El peso queda pendiente hasta medirlo." },
  { id: "stock", title: "Revisa tu cosecha", model: "almacenamiento", label: "Buscar mi bodega",
    message: "Abre Almacenamiento en la casa. Comprueba el cultivo, el lote y el peso que ingresó." },
] as const;

export const marketSteps = [
  { id: "market", title: "¿Conviene vender?", model: "exportar-mercados", label: "Evaluar el mercado",
    message: "En la casa, revisa el mercado y compara el valor de tus cosechas y productos animales. Decide qué guardar y qué vender." },
] as const;

export function harvestProgress(land: Land, farm?: Farm) {
  const lessons = farm && land.guide?.welcomeLessons?.[farm.id] || [];
  const entries = land.harvests.filter(item => item.farmId === farm?.id && Number.isFinite(item.kg) && item.kg > 0);
  // Keep the same batch from inventory verification through the market decision.
  const item = entries.find(entry => lessons.includes("market/" + entry.id))
    ?? entries.find(entry => lessons.includes("stock/" + entry.id))
    ?? entries.find(entry => !entry.sold) ?? entries[0];
  const completed = !item ? 0 : lessons.includes("market/" + item.id) ? 4
    : lessons.includes("stock/" + item.id) ? 3 : lessons.includes("animal-stock") ? 2 : 1;
  return { item, completed, harvestComplete: completed >= harvestSteps.length, marketComplete: completed === harvestSteps.length + marketSteps.length,
    complete: completed === harvestSteps.length + marketSteps.length };
}

export const routeOrder = [0, 1, 3, 4, 2, 5] as const;
export const routeStageNumber = (chapter: number) => chapter === 2 ? 7 : chapter === 5 ? 8 : chapter === 3 ? 5 : chapter === 4 ? 6 : chapter + 3;

export function routePhases(welcome: boolean, planting: boolean, harvest: boolean, animals: boolean, improvements: boolean, market = false) {
  const phases = [
    { label: "Bienvenida", complete: welcome },
    { label: "Siembra", complete: planting },
    { label: "Cosecha", complete: harvest },
    { label: "Animales", complete: animals },
    { label: "Mejoras", complete: improvements },
    { label: "Mercado", complete: market },
  ];
  const pending = routeOrder.find(index => !phases[index].complete);
  const active = pending ?? 5;
  const activePosition = routeOrder.indexOf(active);
  return { active, phases: phases.map((phase, index) => ({ ...phase,
    available: (index > 0 || !welcome) && (routeOrder.findIndex(chapter => chapter === index) <= activePosition || phase.complete),
  })) };
}
