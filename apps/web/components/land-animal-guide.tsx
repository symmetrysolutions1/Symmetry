"use client";

import { useState } from "react";
import type { AnimalProduct, Farm, Land } from "./land-model";
import { animalJourney } from "./land-animal-journey";
import { selectedGuide } from "./land-guide-characters";
import { animalGuideChain } from "./land-guide-progress";
import { reviewNeighbors, RouteStar } from "./land-guide-chain";
import { LandRouteCard } from "./land-route-card";
import { lessonSettings } from "./land-welcome";
import styles from "./land-guide.module.css";

export function LandAnimalGuide({ land, farm, ready, writeError, onSettings, onAction, onFinish, routeStage }: {
  land: Land; farm: Farm; ready: boolean; writeError: boolean;
  onSettings: (settings: Partial<NonNullable<Land["guide"]>>) => void; onAction: () => void; onFinish: () => void;
  routeStage: { current: number; stages: { label: string; available: boolean }[]; onSelect: (stage: number) => void };
}) {
  const journey = animalJourney(land, farm);
  const character = selectedGuide(land.guide);
  const [review, setReview] = useState<{ farm: string; product: AnimalProduct }>();
  const reviewing = review?.farm === farm.id ? journey.products.find(product => product.id === review.product && product.complete) : undefined;
  const checkpoint = reviewing ? `animals-review/${farm.id}/${reviewing.id}` : journey.checkpoint;
  const chain = animalGuideChain(journey);
  chain.steps = chain.steps.map(step => ({ ...step, available: step.complete || step.id === journey.next?.id }));
  if (!journey.next) chain.active = chain.steps.length - 1;
  if (reviewing) { chain.active = journey.products.indexOf(reviewing); chain.complete = false; chain.title = "Animales · Repaso"; }
  const { previous, next } = reviewNeighbors(chain);
  const started = land.guide?.welcomeLessons?.[farm.id]?.includes("animals-started") || (land.guide?.welcomeLessons === undefined && land.guide?.animalsStarted === true);
  const minimized = land.guide?.minimized === true;
  function dismiss() {
    onSettings({ explainedSteps: [...new Set([...(land.guide?.explainedSteps ?? []), checkpoint])] });
  }
  function selectStep(id: string) {
    const product = journey.products.find(product => product.id === id);
    if (!product || (!product.complete && product.id !== journey.next?.id)) return;
    setReview(product.complete ? { farm: farm.id, product: product.id } : undefined);
  }
  const event = reviewing && land.animalProduction?.find(item => item.farmId === farm.id && item.product === reviewing.id);
  const message = reviewing ? "Actividad registrada en " + farm.name + ". El repaso conserva tu producción y el saldo." : journey.message;
  const title = reviewing ? reviewing.title : journey.title;
  function act() {
    dismiss();
    if (reviewing) { if (next) selectStep(next.id); else if (journey.next) setReview(undefined); else onFinish(); return; }
    if (!journey.next) { onFinish(); return; }
    onAction();
  }
  if (minimized) return <div className={styles.launcher}><button type="button" onClick={() => onSettings({ minimized: false })}>
    <RouteStar /><span className={styles.launcherLabel}>Mi ruta</span><small>Animales · {journey.completed}/5</small>
  </button></div>;
  return <LandRouteCard key={`${checkpoint}/${Boolean(started)}`} phase="Animales" farmName={farm.name} chain={chain} onStepSelect={selectStep}
    routeStage={routeStage}
    model={reviewing?.model ?? journey.next?.model ?? "establo-res"} guideName={character.name}
    companion={character} gesture={journey.next ? "point" : "celebrate"}
    facts={event && reviewing ? [["Producto", reviewing.label], ["Registro", new Date(event.at).toLocaleDateString("es-CO")]] : undefined}
    kicker="LECHE · RES · HUEVOS · POLLO · CERDO" title={started || reviewing || !journey.next ? title : "Ahora, cuidemos a tus animales"}
    message={`${started || reviewing || !journey.next ? message : "Tu siembra está en marcha. Vamos a preparar un hogar para cada animal y a cuidar su alimentación."}\n\n${journey.products.map(product => `${product.complete ? "✓" : "○"} ${product.label}`).join(" · ")}`}
    actionLabel={reviewing ? next ? "Siguiente paso" : journey.next ? "Continuar con animales" : "Finalizar animales" : !journey.next ? "Finalizar animales" : started ? journey.action : "Empezar animales"} disabled={!ready && !reviewing}
    onAction={() => started || reviewing || !journey.next ? act() : onSettings({ ...lessonSettings(land, farm, "animals-started"), animalsStarted: true })}
    onPrevious={previous ? () => selectStep(previous.id) : undefined} onNext={next ? () => selectStep(next.id) : undefined}
    onMinimize={() => onSettings({ minimized: true })} writeError={writeError} />;
}
