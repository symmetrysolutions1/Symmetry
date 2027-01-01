import { animalStructureFootprint, area, cropCycles, farmBoundary, farmHouseFootprint, toFarmMeters, type Coordinate, type Farm, type FarmMissionId, type Land } from "./land-model";
import { missionProgress } from "./land-missions";
import type { SamiGesture } from "./land-sami";
import type { GuideChain } from "./land-guide-progress";

export type WelcomeAction = "choose-guide" | "create-farm" | "add-plot" | "resize-plot" | "inspect-crop" | "inspect-home" | "plant" | "lesson" | "finish";
type WelcomeStep = { id: string; phase: string; title: string; message: string; action: WelcomeAction; label: string; mission: FarmMissionId; gesture: SamiGesture; model: string };
export const welcomeSteps: readonly WelcomeStep[] = [
  { id: "guide", phase: "Acompañante", title: "Elige a tu acompañante", message: "Usa las flechas para conocernos. Elige quién te acompañará a sembrar. Después puedes cambiar en Centro de gestión.", action: "choose-guide", label: "Elegir acompañante", mission: "territory", gesture: "welcome", model: "finca-primer-plano" },
  { id: "farm-place", phase: "Finca", title: "¿Dónde ponemos la finca?", message: "Desliza el mapa.\n\nCuando el terreno esté listo, toca Definir finca.", action: "create-farm", label: "Ubicar mi finca", mission: "territory", gesture: "point", model: "finca-primer-plano" },
  { id: "farm-home", phase: "Finca", title: "Conoce tu finca", message: "Esta es tu finca. La cuadrícula muestra el terreno que puedes organizar.\n\nRevisa sus dimensiones y área. Luego acercaremos la casa para conocer el silo.", action: "inspect-home", label: "Conocer el silo", mission: "territory", gesture: "point", model: "finca-primer-plano" },
  { id: "farm-silo", phase: "Finca", title: "El silo, los lotes y el área libre", message: "El silo guarda los granos secos de la cosecha.\n\nEl lote es el espacio donde siembras. El área libre puede servir para otros lotes, corrales o construcciones.\n\nPuedes ampliar un lote con Modificar área o crear varios lotes.", action: "lesson", label: "Conocer los lotes", mission: "territory", gesture: "point", model: "finca-primer-plano" },
  { id: "lot-place", phase: "Lotes", title: "Hagamos tu primer lote", message: "Elige un espacio libre dentro de la finca.\n\nDesliza el mapa hasta acomodar el lote y toca Añadir lote.", action: "add-plot", label: "Añadir mi primer lote", mission: "planting", gesture: "point", model: "lote-listo" },
  { id: "lot-purpose", phase: "Lotes", title: "¿Ampliamos el lote?", message: "Ahora lo veremos de cerca.\n\nToca Ver mi lote para abrir sus herramientas y aprender a modificar el área.", action: "resize-plot", label: "Ver mi lote", mission: "planting", gesture: "point", model: "lote-listo" },
  { id: "lot-expand", phase: "Lotes", title: "¡Ya podemos sembrar!", message: "Para sembrar más de lo mismo, amplía este lote. Para otro cultivo, crea uno al lado. Te recomiendo empezar con una sola siembra.", action: "finish", label: "Ir a Siembra", mission: "planting", gesture: "celebrate", model: "lote-listo" },
];

export const plantingSteps: readonly WelcomeStep[] = [
  { id: "plant-method", phase: "Siembra", title: "¿Con qué vas a sembrar?", message: "La semilla germina. Una plántula ya tiene raíces y hojas. Un esqueje es un trozo de otra planta que puede echar raíces.", action: "lesson", label: "Cómo crece mi planta", mission: "planting", gesture: "plant", model: "siembra-primer-plano" },
  { id: "plant-growth", phase: "Siembra", title: "De la raíz al fruto", message: "Primero crecen las raíces y las hojas. Después llegan las flores y los frutos. Al elegir un cultivo verás cuánto podría tardar la primera cosecha.", action: "lesson", label: "Preparar la siembra", mission: "planting", gesture: "plant", model: "siembra-primer-plano" },
  { id: "plant-register", phase: "Siembra", title: "Vamos a sembrar", message: "Abramos el lote en primer plano. Elige Iniciar siembra y te ayudaré con el cultivo y el método.", action: "plant", label: "Buscar mi lote", mission: "planting", gesture: "plant", model: "siembra-primer-plano" },
  { id: "plant-status", phase: "Siembra", title: "Veamos cómo va tu cultivo", message: "Abramos la siembra en primer plano y elige Ver estado. Allí podrás seguir el crecimiento y anotar la medida inicial.", action: "inspect-crop", label: "Revisar mi siembra", mission: "planting", gesture: "plant", model: "siembra-primer-plano" },
  // Keep this saved key so previously completed planting lessons remain completed.
  { id: "welcome-close", phase: "Siembra", title: "¡Tu siembra está en marcha!", message: "Ya puedes seguir tu cultivo en Ver estado. Ahora conoceremos a los animales; después veremos mejoras, cosecha y mercado en fases separadas.", action: "finish", label: "Ir a Animales", mission: "planting", gesture: "celebrate", model: "siembra-primer-plano" },
];

function lessonRoute(definition: readonly WelcomeStep[], land: Land, farm?: Farm) {
  const planted = missionProgress(land, farm)[1].complete;
  // Existing completed journeys are recognized, without clearing saves or replaying modals.
  const legacy = land.guide?.welcomeLessons === undefined && land.guide?.samiSeen === true && planted;
  const lessons = farm ? land.guide?.welcomeLessons?.[farm.id] ?? [] : [];
  const steps = definition.map(step => ({ ...step, complete: step.action === "choose-guide"
    ? land.guide?.characterConfirmed === true || land.guide?.samiSeen === true
    : step.action === "create-farm" ? Boolean(farm)
      : step.action === "add-plot" ? planted || land.plots.some(plot => plot.farmId === farm?.id && plot.prepared)
        : step.action === "plant" ? planted : legacy || lessons.includes(step.id) }));
  const next = steps.findIndex(step => !step.complete);
  return { steps, active: next < 0 ? steps.length - 1 : next, complete: next < 0, completed: steps.filter(step => step.complete).length };
}

export function welcomeRoute(land: Land, farm?: Farm) { return lessonRoute(welcomeSteps, land, farm); }
export function plantingRoute(land: Land, farm?: Farm) { return lessonRoute(plantingSteps, land, farm); }

export function welcomeChain(route: ReturnType<typeof welcomeRoute>, index: number, title = "Bienvenida"): GuideChain {
  const phase = route.steps[index].phase;
  const steps = route.steps.filter(step => step.phase === phase);
  return { steps: steps.map(step => ({ id: step.id, title: step.title, complete: step.complete, available: step.complete || route.steps.indexOf(step) <= route.active })),
    active: steps.findIndex(step => step.id === route.steps[index].id), complete: steps.every(step => step.complete), title: `${title} · ${phase}` };
}

export type GuideFacts = [string, string][];

export function lessonPlot(land: Land, farm: Farm, action: WelcomeAction) {
  const plots = land.plots.filter(plot => plot.farmId === farm.id);
  if (action === "inspect-crop") return plots.findLast(plot => plot.crop && !plot.harvested);
  const free = plots.findLast(plot => plot.prepared && !plot.crop && !plot.harvested);
  return action === "plant" ? free : free ?? plots[0];
}

const number = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });
function groundFacts(farm: Farm, name: string, points: Coordinate[], type: "Lote" | "Finca"): GuideFacts {
  const coords = points.map(point => toFarmMeters(farm, point));
  const extent = (axis: 0 | 1) => {
    const values = coords.map(point => point[axis]);
    return Math.max(...values) - Math.min(...values);
  };
  const width = extent(0), depth = extent(1), size = area(farm, points);
  return [
    [type, name.replace(/^Lote (\d+)$/, (_, n) => "Lote " + n.padStart(2, "0"))],
    [Math.abs(width * depth - size) > .01 ? "Extensión máxima" : "Dimensiones", number.format(width) + " × " + number.format(depth) + " m"],
    ["Área", number.format(size) + " m²"],
  ];
}

export function welcomeFacts(step: WelcomeStep, land: Land, farm?: Farm): GuideFacts | undefined {
  if (!farm) return;
  if (step.id === "farm-home") return groundFacts(farm, farm.name, farmBoundary(farm), "Finca");
  if (step.id === "farm-silo") {
    const total = area(farm, farmBoundary(farm));
    const plots = land.plots.filter(plot => plot.farmId === farm.id).reduce((sum, plot) => sum + area(farm, plot.points), 0);
    const house = area(farm, farmHouseFootprint(farm));
    const buildings = (farm.structures ?? []).reduce((sum, structure) => sum + area(farm, structure.points ?? animalStructureFootprint(farm, structure)), 0);
    const solar = (farm.solarInstallations ?? []).filter(item => item.mount === "ground").reduce((sum, item) => sum + item.width * item.depth, 0);
    return [["Finca", farm.name], ["Lotes", String(land.plots.filter(plot => plot.farmId === farm.id).length)],
      ["Área libre aprox.", number.format(Math.max(0, total - plots - house - buildings - solar)) + " m²"]];
  }
  if (step.phase === "Lotes" && step.id !== "lot-place") {
    const plot = lessonPlot(land, farm, "resize-plot");
    if (plot) return groundFacts(farm, plot.name, plot.points, "Lote");
  }
  if (step.id === "plant-status") {
    const plot = lessonPlot(land, farm, "inspect-crop");
    if (!plot?.crop) return;
    const cycle = cropCycles.find(item => item.name === plot.crop);
    return [["Cultivo", plot.crop + " · " + plot.name], ["Área sembrada", number.format(area(farm, plot.points)) + " m²"],
      ["Primera cosecha aprox.", cycle?.months ?? "Sin estimación"]];
  }
}

export function welcomeMessage(step: WelcomeStep, land: Land, farm?: Farm) {
  if (step.action === "resize-plot" && farm && land.guide?.welcomeLessons?.[farm.id]?.includes(step.id))
    return "Para cambiar el tamaño, toca el lote y elige Modificar área. Arrastra una esquina y pulsa Guardar lote.";
  if (farm && step.action === "inspect-crop" && !lessonPlot(land, farm, step.action))
    return "Tu siembra quedó registrada. Cuando tengas un cultivo activo, toca el lote y abre Ver estado para seguir su crecimiento.";
  if (farm && step.action === "plant" && !lessonPlot(land, farm, step.action))
    return "Necesitamos un lote libre. Añade uno dentro de la finca y luego elegimos qué sembrar.";
  return step.message;
}

export function lessonSettings(land: Land, farm: Farm, lesson: string): Partial<NonNullable<Land["guide"]>> {
  const lessons = { ...land.guide?.welcomeLessons };
  if (land.guide?.welcomeLessons === undefined) {
    for (const owner of land.farms) if (welcomeRoute(land, owner).complete) {
      lessons[owner.id] = [...welcomeSteps, ...plantingSteps].filter(step => ["lesson", "finish", "resize-plot", "inspect-home", "inspect-crop"].includes(step.action)).map(step => step.id);
      if (land.guide?.animalsStarted) lessons[owner.id].push("animals-started");
    }
  }
  return { welcomeLessons: { ...lessons, [farm.id]: [...new Set([...(lessons[farm.id] ?? []), lesson])] } };
}
