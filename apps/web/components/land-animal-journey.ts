import { livestock, type AnimalProduct, type AnimalProduction, type Farm, type Land, type LivestockBuild } from "./land-model";

export const firstAnimalProducts = [
  { id: "milk", species: "cattle", title: "Tu primera ordeñada", label: "Leche", instruction: "Ordeñar", model: "establo-res" },
  { id: "beef", species: "cattle", title: "Tu primera producción de res", label: "Res", instruction: "Vender carne de res", model: "establo-res" },
  { id: "eggs", species: "chickens", title: "Tus primeros huevos", label: "Huevos", instruction: "Recoger y vender huevos", model: "gallinero" },
  { id: "chicken", species: "chickens", title: "Tu primera producción de pollo", label: "Pollo", instruction: "Vender carne de pollo", model: "gallinero" },
  { id: "pork", species: "pigs", title: "Tu primera producción de cerdo", label: "Cerdo", instruction: "Vender carne de cerdo", model: "corral-cerdos" },
] as const satisfies ReadonlyArray<{ id: AnimalProduct; species: LivestockBuild["id"]; title: string; label: string; instruction: string; model: string }>;

export function animalJourney(land: Land, farm: Farm) {
  const products = firstAnimalProducts.map(product => ({ ...product,
    complete: (land.animalProduction ?? []).some(event => event.farmId === farm.id && event.product === product.id && Number.isFinite(Date.parse(event.at))),
  }));
  const completed = products.filter(product => product.complete).length;
  const next = products.find(product => !product.complete);
  const structure = next && farm.structures?.find(item => item.kind === next.species);
  const phase = !next ? "complete" : !structure ? "build" : !structure.lastFedAt ? "feed" : "produce";
  const build = next && livestock.find(item => item.id === next.species);
  const action = !next ? "Ver mi finca" : phase === "build" ? `Construir ${build?.structure.toLowerCase()}`
    : phase === "feed" ? "Cuidar y alimentar" : next.instruction;
  const message = !next ? "Ya registraste tu primera ordeñada, res, huevos, pollo y cerdo. Seguiremos aprendiendo a cuidar los animales y a registrar sus recursos. Estas actividades son simuladas; no equivalen a una huella climática medida."
    : phase === "build" ? `Empecemos con ${next.label.toLowerCase()}. Ubica ${build?.structure.toLowerCase()} dentro de tu finca, en un espacio libre del lote y de la casa.`
      : phase === "feed" ? "Antes de producir, revisemos el cuidado de los animales. Abriremos su granja en primer plano: pulsa Dar alimento. Después volveremos a este paso."
        : `Abriremos su granja en primer plano. Pulsa ${next.instruction} para registrar esta actividad simulada. Se completa con esa acción, no solo al visitar el corral.`;
  return { products, completed, next, structure, phase, action, message,
    title: phase === "build" ? "Dales un hogar a tus animales" : phase === "feed" ? "Primero, su cuidado" : next?.title ?? "¡Tu finca cobra vida!",
    checkpoint: `animals/${farm.id}/${next?.id ?? "complete"}/${phase}`,
  };
}

// Validate against the latest saved state, including quick duplicate clicks.
// Events record a simulated activity, not an invented quantity or carbon saving.
export function completeAnimalProduction(land: Land, farmId: string, product: AnimalProduct, event: Pick<AnimalProduction, "id" | "at">): Land | undefined {
  const definition = firstAnimalProducts.find(item => item.id === product);
  const farm = land.farms.find(item => item.id === farmId);
  const structure = farm?.structures?.find(item => item.kind === definition?.species);
  if (!definition || !farm || !structure?.lastFedAt || !Number.isFinite(Date.parse(event.at))
    || (land.animalProduction ?? []).some(item => item.id === event.id)) return;
  const consumesAnimal = product === "beef" || product === "chicken" || product === "pork";
  const maximum = structure.kind === "pigs" ? 10 : 12;
  if ((structure.soldAnimals ?? 0) >= maximum) return;
  return { ...land,
    farms: land.farms.map(item => item.id !== farmId ? item : { ...item,
      structures: item.structures?.map(entry => entry.kind !== structure.kind ? entry : { ...entry,
        lastFedAt: undefined, soldAnimals: (entry.soldAnimals ?? 0) + (consumesAnimal ? 1 : 0) }),
    }),
    animalProduction: [...(land.animalProduction ?? []), { ...event, farmId, product }],
  };
}
