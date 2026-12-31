import { missionSteps, type missionStepProgress } from "./land-missions";
import type { animalJourney } from "./land-animal-journey";

export type GuideChain = {
  steps: { id: string; title: string; complete: boolean; available?: boolean }[];
  active: number;
  complete: boolean;
  title: string;
};

const initialTitles = ["Elige tu guía", "Ubica tu finca", "Guarda tu finca", "Añade un lote", "Elige tu cultivo", "Registra la siembra", "Agua y energía", "Instala la mejora"];

export function missionGuideChain(progress: ReturnType<typeof missionStepProgress>, mission: number, step: number, welcome: boolean, reviewing: boolean): GuideChain {
  const active = welcome ? 0 : Math.min(initialTitles.length - 1, 1 + missionSteps.slice(0, mission).reduce((sum, steps) => sum + steps.length, 0) + step);
  const completed = welcome ? 0 : 1 + progress.reduce((sum, item) => sum + item.completed, 0);
  const complete = !welcome && !reviewing && progress.every(item => item.complete);
  return { active, complete, title: complete ? "Ruta inicial lista" : initialTitles[active],
    steps: initialTitles.map((title, index) => ({ id: `initial-${index}`, title, complete: index < completed })),
  };
}

export function animalGuideChain(journey: ReturnType<typeof animalJourney>): GuideChain {
  const active = Math.max(0, journey.products.findIndex(product => !product.complete));
  const phase = journey.phase === "build" ? "Hogar" : journey.phase === "feed" ? "Cuidado" : "Producción";
  return { active, complete: !journey.next, title: journey.next ? `${journey.next.label} · ${phase}` : "Animales listos",
    steps: journey.products.map(product => ({ id: product.id, title: product.title, complete: product.complete })),
  };
}
