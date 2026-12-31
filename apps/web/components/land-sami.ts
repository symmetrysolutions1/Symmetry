import type { Farm, FarmMissionId, Land } from "./land-model";
import { missionStepProgress } from "./land-missions";

export const guideName = "Don Jacinto";

// Activity and open menus are deliberately excluded: only saved milestones
// create a new explanation. Cancelling an operation returns to the same one.
export function guideCheckpoint(land: Land, farm?: Farm) {
  const progress = missionStepProgress(land, farm);
  const mission = progress.find(item => !item.complete) ?? progress[2];
  return `${farm?.id ?? "new"}/${mission.id}/${mission.completed}`;
}

export function shouldExplain({ busy, minimized, reviewing, writeError, manual, newGuide, acknowledged }: {
  busy: boolean; minimized: boolean; reviewing: boolean; writeError: boolean;
  manual: boolean; newGuide: boolean; acknowledged: boolean;
}) {
  if (busy || minimized) return false;
  return manual || (!reviewing && !writeError && (newGuide || !acknowledged));
}

export type SamiGesture = "welcome" | "point" | "plant" | "celebrate";
export type SamiCue = { gesture: SamiGesture; title: string; message: string };
type SamiContext = { mission: FarmMissionId; step: number; welcome: boolean; reviewing: boolean;
  complete: boolean; allComplete: boolean; writeError: boolean; farmName?: string; stepTitle: string; characterName?: string };

const messages = {
  territory: [
    "Primero busquemos un lugar para tu finca. Pulsa Ubicar mi finca y mueve el mapa para revisar el terreno y su entorno.",
    "Miremos juntos la ubicación y las dimensiones. Cuando estés a gusto, pulsa Definir finca para guardar tu territorio.",
  ],
  planting: [
    "Ya tenemos territorio. Pulsa Añadir mi primer lote y ubica ese espacio dentro de tu finca.",
    "Ahora elijamos qué sembrar. Abre Elegir mi siembra y consulta el tiempo de crecimiento aproximado del cultivo.",
    "¿Empezamos con semilla, plántula o esqueje? Elige el método y confirma la siembra para iniciar su seguimiento.",
  ],
  care: [
    "Pensemos en el agua y la energía. Abre las mejoras de tu finca: puedes elegir captación de lluvia o paneles solares.",
    "Elige una de esas dos mejoras. Después podremos registrar su uso y reunir datos para evaluar su aporte.",
  ],
} as const satisfies Record<FarmMissionId, readonly string[]>;

export function samiCue(context: SamiContext): SamiCue {
  if (context.writeError) return { gesture: "point", title: "Revisemos el guardado",
    message: "El navegador no pudo guardar este cambio. Revisemos el aviso antes de continuar; el progreso de esta sesión podría perderse al cerrar." };
  if (context.welcome) return { gesture: "welcome", title: `Hola, soy ${context.characterName ?? guideName}`,
    message: context.farmName ? `Ya veo que tienes ${context.farmName}. Vamos a retomar su recorrido desde el paso que corresponde.`
      : "Elige quién te acompañará. Vamos a ubicar tu finca, hacer la primera siembra y aprender a cuidar sus animales y recursos." };
  if (context.allComplete && !context.reviewing) return { gesture: "celebrate", title: "¡Tu finca está en marcha!",
    message: "Completaste las tres misiones. Ya podemos revisar tus decisiones y seguir aprendiendo con esta finca. El impacto climático se estima con datos, no solo con los logros del juego." };
  if (context.complete && !context.reviewing) return { gesture: "celebrate", title: "Un paso más en tu recorrido",
    message: "Esta misión quedó completada. Vamos a revisar el siguiente paso de tu finca." };
  const steps = messages[context.mission];
  const step = Math.max(0, Math.min(steps.length - 1, Number.isFinite(context.step) ? Math.trunc(context.step) : 0));
  return { gesture: context.mission === "planting" && step > 0 ? "plant" : context.mission === "care" ? "welcome" : "point",
    title: context.stepTitle, message: steps[step] };
}
