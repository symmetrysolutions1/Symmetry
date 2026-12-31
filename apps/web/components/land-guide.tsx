"use client";

import { useState } from "react";
import type { Farm, FarmMissionId, Land } from "./land-model";
import { learningImpact, missionStepProgress, type GuideActivity } from "./land-missions";
import { guideCharacters, selectedGuide, type GuideCharacterId } from "./land-guide-characters";
import { welcomeRoute, plantingRoute, welcomeChain, welcomeMessage, welcomeFacts, lessonPlot, lessonSettings, type WelcomeAction, type GuideFacts } from "./land-welcome";
import { reviewNeighbors, RouteStar } from "./land-guide-chain";
import { LandRouteCard } from "./land-route-card";
import { animalJourney } from "./land-animal-journey";
import { LandAnimalGuide } from "./land-animal-guide";
import { exportEstimate, harvestProgress, harvestSteps, marketSteps, routeOrder, routePhases, routeStageNumber } from "./land-harvest-guide";
import { SamiScene } from "./land-sami-scene";
import type { GuideChain } from "./land-guide-progress";
import styles from "./land-guide.module.css";

type Settings = NonNullable<Land["guide"]>;
export type RouteAction = Extract<WelcomeAction, "create-farm" | "add-plot" | "resize-plot" | "plant" | "inspect-crop" | "inspect-home">
  | "harvest" | "animal-stock" | "stock" | "market" | "improve";

export function LandGuide({ land, farm, busy, ready, writeError, activity = "idle", onSettings, onAction, onAnimalAction, onFocus }: {
  land: Land; farm?: Farm; busy: boolean; ready: boolean; writeError: boolean; activity?: GuideActivity;
  onSettings: (settings: Partial<Settings>) => void; onAction: (action: RouteAction) => void;
  onAnimalAction: () => void; onFocus: (mission: FarmMissionId) => void;
}) {
  const savedCharacter = selectedGuide(land.guide);
  const [characterDraft, setCharacterDraft] = useState<GuideCharacterId>();
  const character = guideCharacters.find(item => item.id === characterDraft) ?? savedCharacter;
  const route = welcomeRoute(land, farm);
  const welcomeDone = Boolean(land.guide?.welcomeFinished || route.complete ||
    Object.values(land.guide?.welcomeLessons ?? {}).some(ids => ids.includes("lot-expand")));
  const planting = plantingRoute(land, farm);
  const harvest = harvestProgress(land, farm);
  const animals = farm ? animalJourney(land, farm) : undefined;
  const started = farm && land.guide?.welcomeLessons?.[farm.id]?.includes("resources-started");
  const resource = missionStepProgress(land, farm, started ? "improvements" : activity)[2];
  const { phases, active } = routePhases(welcomeDone, planting.complete, harvest.harvestComplete, animals?.completed === 5, resource.complete, harvest.marketComplete);
  const counts = [[route.completed, route.steps.length], [planting.completed, planting.steps.length],
    [Math.min(harvest.completed, harvestSteps.length), harvestSteps.length], [animals?.completed ?? 0, 5],
    [resource.completed, resource.steps.length], [harvest.marketComplete ? 1 : 0, marketSteps.length]];
  const farmKey = farm?.id ?? "new";
  const [view, setView] = useState<{ farm: string; chapter: number }>();
  const [review, setReview] = useState<{ farm: string; chapter: number; step: number }>();
  const [manual, setManual] = useState<string | null>(null);
  const [impactOpen, setImpactOpen] = useState(false);
  const chapter = view?.farm === farmKey && phases[view.chapter]?.available ? view.chapter : active;
  const phase = phases[chapter];
  const reviewing = review?.farm === farmKey && review.chapter === chapter;
  const lessons = chapter === 1 ? planting : route;
  const steps = chapter === 2 ? harvestSteps : chapter === 5 ? marketSteps : resource.steps;
  const initialIndex = chapter < 2 ? lessons.active : Math.min(counts[chapter][0], steps.length - 1);
  const index = reviewing ? Math.min(review.step, counts[chapter][1] - 1) : initialIndex;
  const step = lessons.steps[index] ?? lessons.steps[0];
  const checkpoint = "route/" + farmKey + "/" + chapter + "/" + (chapter < 2 ? step.id : index);
  const explained = land.guide?.explainedSteps?.includes(checkpoint);
  const speaking = chapter === 0 && (manual === checkpoint || (!reviewing && !writeError && !explained));
  function openChapter(target: number) {
    if (busy || !phases[target]?.available || target === 0) return;
    setView({ farm: farmKey, chapter: target });
    setManual(null); setImpactOpen(false);
    setReview(phases[target].complete && target !== 3 ? { farm: farmKey, chapter: target, step: 0 } : undefined);
    onSettings({ minimized: false });
    if (farm) onFocus(target === 1 || target === 2 ? "planting" : target === 4 ? "care" : "territory");
  }
  const routeStage = {
    current: chapter === 0 ? route.steps[index].phase === "Acompañante" ? 1 : route.steps[index].phase === "Finca" ? 2 : 3 : routeStageNumber(chapter),
    stages: ["Acompañante", "Definir finca", "Instalar lote", "Siembra", "Animales", "Mejoras", "Cosecha", "Mercado"].map((label, position) => ({
      label, available: position < 3 ? !welcomeDone && position <= (route.steps[route.active].phase === "Acompañante" ? 0 : route.steps[route.active].phase === "Finca" ? 1 : 2)
        : phases[[1, 3, 4, 2, 5][position - 3]]?.available ?? false,
    })),
    onSelect: (stage: number) => {
      if (stage <= 3) {
        const first = route.steps.find(item => item.phase === ["Acompañante", "Finca", "Lotes"][stage - 1]);
        if (first) selectStep(first.id);
      } else openChapter([1, 3, 4, 2, 5][stage - 4]);
    },
  };
  const welcomePhase = route.steps.filter(item => item.phase === route.steps[route.active].phase);
  const summary = chapter === 0
    ? route.steps[route.active].phase + " · " + welcomePhase.filter(item => item.complete).length + "/" + welcomePhase.length
    : phase.label + " · " + counts[chapter].join("/");
  const nav = welcomeDone && <nav className={styles.missionNav} aria-label="Misiones de Mi ruta">{routeOrder.slice(1).map((target) => {
    const item = phases[target];
    const [done, total] = counts[target];
    return <button key={item.label} type="button" disabled={busy || !item.available} aria-current={chapter === target ? "step" : undefined}
      aria-label={`Misión ${routeStageNumber(target)} · ${item.label} · ${done} de ${total} pasos completados`}
      data-complete={item.complete} style={{ backgroundSize: `${done / total * 100}% 100%` }} onClick={() => openChapter(target)}>
      <span aria-hidden="true">{routeStageNumber(target)}</span><strong>{item.label}</strong><small>{done}/{total}</small>
    </button>;
  })}</nav>;
  if (busy) return nav;
  if (land.guide?.minimized) return <>{nav}<div className={styles.launcher}>
    <button type="button" aria-label="Abrir Mi ruta" aria-expanded="false" onClick={() => { onSettings({ minimized: false }); setManual(null); }}>
      <RouteStar /><span className={styles.launcherLabel}>Mi ruta</span><small>{summary}</small>
    </button></div></>;
  if (chapter === 3 && farm) return <>{nav}<LandAnimalGuide key={farmKey} land={land} farm={farm} ready={ready} writeError={writeError}
    onSettings={onSettings} onAction={() => { setView({ farm: farmKey, chapter: 3 }); onAnimalAction(); }} onFinish={() => { setView(undefined); onSettings({ minimized: true }); }} routeStage={routeStage} /></>;

  const chain: GuideChain = chapter < 2 ? welcomeChain(lessons, index, chapter === 0 ? "Bienvenida" : "Mi ruta") : {
    title: phase.label, active: index, complete: phase.complete,
    steps: steps.map((item, i) => ({ id: String(i), title: item.title, complete: i < counts[chapter][0], available: i <= initialIndex })),
  };
  const navigation = chapter === 0 ? { ...chain, active: index, steps: lessons.steps.map((item, i) =>
    ({ id: item.id, title: item.title, complete: item.complete, available: i <= initialIndex })) } : chain;
  const { previous, next } = reviewNeighbors(navigation);
  function selectStep(id: string) {
    const i = navigation.steps.findIndex(item => item.id === id && item.available);
    if (i < 0) return;
    setReview(i === initialIndex && !phase.complete ? undefined : { farm: farmKey, chapter, step: i });
    setImpactOpen(false);
    setManual(chapter === 0 ? "route/" + farmKey + "/0/" + lessons.steps[i].id : null);
    onFocus(chapter < 2 ? lessons.steps[i].mission : chapter === 4 ? "care" : "planting");
  }
  function dismiss() {
    setManual(null);
    setCharacterDraft(undefined);
    onSettings({ explainedSteps: [...new Set([...(land.guide?.explainedSteps ?? []), checkpoint])] });
  }
  const crop = farm && lessonPlot(land, farm, "inspect-crop");
  const noPlot = farm && !lessonPlot(land, farm, "resize-plot");
  const delivery = harvest.item;
  const harvestStep = chapter === 5 ? marketSteps[index] : harvestSteps[index];
  const resourceStep = resource.steps[index];
  const finished = phase.complete && !reviewing;
  const needsPlant = chapter === 2 && !delivery && !crop;
  const needsFarm = welcomeDone && !farm;
  const guideTitle = step.id === "guide" ? "Hola, soy " + character.name : step.title;
  const model = chapter < 2 ? step.model : chapter === 2 || chapter === 5 ? harvestStep.model : farm?.improvements.includes("solar") ? "mejora-solar" : "mejora-agua";
  const title = writeError ? "Revisemos el guardado" : needsFarm ? "Primero necesitamos una finca"
    : reviewing && chapter === 4 && resource.complete ? "Tus mejoras" : chapter < 2 ? guideTitle : chapter === 2 ? finished ? "¡Cosecha revisada!" : needsPlant ? "Prepara otra siembra" : harvestStep.title
    : chapter === 5 ? finished ? "¡Mercado revisado!" : harvestStep.title
    : finished ? "¡Mejoraste tu finca!" : resourceStep.title;
  const message = writeError ? "El navegador no pudo guardar los cambios. Revisa el almacenamiento del dispositivo."
    : needsFarm ? "Ubica una finca en el mapa para continuar con Siembra."
    : chapter < 2 ? step.id === "guide" && step.complete ? "Para cambiar de acompañante, toca mi retrato en Centro de gestión."
      : reviewing && step.action === "plant" ? crop ? "Tu siembra quedó registrada. Puedes consultar el cultivo y su avance en Ver estado." : "Tu primera siembra ya quedó registrada en el historial de esta finca."
      : welcomeMessage(step, land, farm)
    : chapter === 2 ? finished ? "Revisaste la cosecha vegetal y los productos registrados de tus animales. Ahora puedes evaluar el mercado."
      : needsPlant ? "No hay un cultivo activo. Elige un lote y siembra para poder registrar la cosecha."
      : reviewing ? "Estos son los datos de tu cosecha registrada. Revisarlos conserva el inventario y el saldo."
      : harvestStep.message
    : chapter === 5 ? finished ? "Ya revisaste el mercado. Puedes comparar los productos almacenados y seguir ampliando la producción de tu finca."
      : reviewing ? "Puedes volver a consultar el mercado cuando cambien tus existencias." : harvestStep.message
    : finished ? "Tu finca ya cuenta con una mejora. Ahora podemos revisar la cosecha y el mercado."
      : reviewing && resource.complete ? "Estas son las mejoras que tienes en la finca. Puedes seguir jugando desde el mapa." : resourceStep.text;
  const historicalCrop = reviewing && chapter === 1 && !crop && delivery && (step.action === "plant" || step.action === "inspect-crop");
  const facts: GuideFacts | undefined = writeError ? undefined
    : historicalCrop ? [["Lote", delivery.plotName], ["Cultivo", delivery.crop + " · cosechado"]]
    : chapter < 2 ? welcomeFacts(step, land, farm)
    : chapter === 5 && delivery ? [
      ["Destino", delivery.sold ? "Vendido" : delivery.euReservation ? "Reserva UE" : "En bodega"],
      ["Margen parcial estimado", exportEstimate(delivery).margin.toLocaleString("es-CO") + " COP"],
    ]
    : chapter === 2 && delivery ? [["Lote", delivery.plotName], ["Cosecha", delivery.crop + " · " + delivery.kg + " kg"]]
    : chapter === 4 && resource.complete ? [["Agua lluvia", farm?.improvements.includes("water") ? "Instalada" : "Sin instalar"],
      ["Energía solar", farm?.improvements.includes("solar") ? "Instalada" : "Sin instalar"]] : undefined;

  function finishChapter() {
    setView(undefined);
    setReview(undefined);
    setImpactOpen(false);
    setManual(null);
    onSettings({ minimized: true });
  }
  const nextLabel = "Finalizar " + (chapter === 0 ? step.phase : phase.label).toLocaleLowerCase("es-CO");
  const closesWelcomePhase = chapter === 0 && step.action !== "choose-guide" && route.steps[index + 1]?.phase !== step.phase;
  const actionLabel = writeError ? "Entendido" : needsFarm ? "Ubicar finca" : reviewing
    ? next ? next.id === "lot-purpose" ? "Revisar primer lote" : next.id === "plant-status" ? "Revisar mi siembra" : "Siguiente paso" : nextLabel
    : chapter < 2 ? closesWelcomePhase || step.action === "finish" ? "Finalizar " + step.phase.toLocaleLowerCase("es-CO")
      : step.action === "inspect-crop" && !crop ? "Siguiente paso" : step.action === "resize-plot" && noPlot ? "Añadir lote" : step.label
    : finished ? nextLabel : chapter === 2 ? needsPlant ? "Preparar siembra" : harvestStep.label
    : chapter === 5 ? harvestStep.label
    : index === 0 ? "Buscar mi finca" : "Elegir mejora";
  function act() {
    if (writeError) { dismiss(); return; }
    if (needsFarm) { onAction("create-farm"); return; }
    if (reviewing) { if (next) selectStep(next.id); else finishChapter(); return; }
    if (finished) { finishChapter(); return; }
    if (chapter < 2) {
      if (step.action === "choose-guide") {
        onSettings({ characterId: character.id, characterConfirmed: true, samiSeen: true, introSeen: true, welcomeLessons: land.guide?.welcomeLessons ?? {} });
        setCharacterDraft(undefined);
      } else if (step.action === "resize-plot" && noPlot) onAction("add-plot");
      else if ((step.action === "lesson" || step.action === "finish" || step.action === "inspect-home" || (step.action === "inspect-crop" && !crop)) && farm) {
        onSettings({ ...lessonSettings(land, farm, step.id), ...(step.id === "lot-expand" ? { welcomeFinished: true } : {}), ...((step.action === "finish" || closesWelcomePhase) ? { minimized: true } : {}) });
        if (step.action === "finish") setReview(undefined);
        if (step.action === "inspect-home") onAction("inspect-home");
      } else onAction(step.action as RouteAction);
    } else {
      setView({ farm: farmKey, chapter });
      onAction(chapter === 2 || chapter === 5 ? needsPlant ? "plant" : harvestStep.id : "improve");
    }
  }
  const impact = farm ? learningImpact(land, farm) : null;
  const impactFacts: GuideFacts = impact ? [
    ["Área de la finca", impact.area.toLocaleString("es-CO", { maximumFractionDigits: 2 }) + " m²"],
    ["Área sembrada", impact.plantedArea.toLocaleString("es-CO", { maximumFractionDigits: 2 }) + " m²"],
    ["Cultivos activos", String(impact.crops)],
    ["Agua lluvia", impact.water ? "Registrada" : "Sin instalar"],
    ["Energía solar", impact.solar ? "Registrada" : "Sin instalar"],
  ] : [];
  const canAct = ready || writeError || reviewing || finished || (chapter < 2 && !needsFarm && ["choose-guide", "lesson", "finish"].includes(step.action));
  const arrows = { onPrevious: previous ? () => selectStep(previous.id) : undefined, onNext: next ? () => selectStep(next.id) : undefined };
  return <>{nav}{speaking ? <SamiScene key={checkpoint} facts={facts} cue={{ gesture: step.gesture, title, message }} stepLabel={chain.title}
      chain={chain} character={character} showChain welcome={step.action === "choose-guide"} ready={canAct}
      onSelectCharacter={step.action === "choose-guide" && !step.complete ? setCharacterDraft : undefined}
      illustration={{ model, label: step.phase }} onShowMap={farm ? () => { dismiss(); onFocus(step.mission); } : undefined}
      onStepSelect={selectStep} {...arrows} actionLabel={actionLabel} onAction={act} onDismiss={dismiss} />
    : <LandRouteCard key={checkpoint + "/" + reviewing + "/" + finished} phase={phase.label} farmName={farm?.name ?? "Tu primera finca"}
        chain={chain} onStepSelect={selectStep} model={model} guideName={character.name} title={title} message={message} facts={facts}
        companion={character} gesture={finished ? "celebrate" : chapter < 2 ? step.gesture : "point"}
        kicker={chapter === 0 ? step.phase + (reviewing ? " · Repaso" : "") : reviewing ? "Repaso" : ""} actionLabel={actionLabel} disabled={!canAct} onAction={act} {...arrows}
        onMinimize={() => { setImpactOpen(false); onSettings({ minimized: true }); }} writeError={writeError} onInfo={() => setImpactOpen(!impactOpen)} infoOpen={impactOpen} impactFacts={impactFacts}
        onGuide={chapter === 0 ? () => setManual(checkpoint) : undefined} routeStage={routeStage} actionTone={chapter === 0 ? "sky" : "orange"} />}</>;
}
