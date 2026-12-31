"use client";

import Image from "next/image";
import { useState } from "react";
import type { Farm, Land } from "./land-model";
import { animalJourney } from "./land-animal-journey";
import { selectedGuide } from "./land-guide-characters";
import { animalGuideChain } from "./land-guide-progress";
import { shouldExplain } from "./land-sami";
import { SamiScene } from "./land-sami-scene";
import styles from "./land-guide.module.css";

export function LandAnimalGuide({ land, farm, ready, writeError, onSettings, onAction }: {
  land: Land; farm: Farm; ready: boolean; writeError: boolean;
  onSettings: (settings: Partial<NonNullable<Land["guide"]>>) => void; onAction: () => void;
}) {
  const journey = animalJourney(land, farm);
  const character = selectedGuide(land.guide);
  const [manual, setManual] = useState<string | null>(null);
  const started = land.guide?.animalsStarted === true;
  const minimized = land.guide?.minimized === true;
  const speaking = started && shouldExplain({ busy: false, minimized, reviewing: false, writeError,
    manual: manual === journey.checkpoint, newGuide: false,
    acknowledged: land.guide?.explainedSteps?.includes(journey.checkpoint) === true });
  function dismiss() {
    setManual(null);
    onSettings({ explainedSteps: [...new Set([...(land.guide?.explainedSteps ?? []), journey.checkpoint])] });
  }
  if (minimized) return <div className={styles.launcher}><button type="button" onClick={() => onSettings({ minimized: false })}>
    Mi ruta de finca <small>Animales · {journey.completed}/5</small>
  </button></div>;
  if (speaking) return <SamiScene character={character} welcome={false} ready={ready}
    chain={animalGuideChain(journey)}
    cue={{ gesture: journey.phase === "complete" ? "celebrate" : journey.phase === "build" ? "point" : "welcome", title: journey.title, message: journey.message }}
    stepLabel={`ANIMALES · ${journey.completed} DE 5 PRIMERAS PRODUCCIONES`} actionLabel={journey.action}
    onDismiss={dismiss} onAction={() => { dismiss(); onAction(); }} />;
  return <section className={styles.card} aria-label="Guía de primeras producciones animales">
    <header className={styles.header}>
      <div><small>MI RUTA DE FINCA · ANIMALES</small><strong>{farm.name}</strong></div>
      <span className={styles.progress} role="status">{journey.completed}/5</span>
      {started && <button type="button" className={styles.samiCall} aria-label={`Hablar con ${character.name}`} onClick={() => setManual(journey.checkpoint)}>◌</button>}
      <button type="button" aria-label="Minimizar guía" onClick={() => onSettings({ minimized: true })}>−</button>
    </header>
    <div className={styles.body}>
      <article className={styles.task}>
        <small>LECHE · RES · HUEVOS · POLLO · CERDO</small>
        <Image src={`/land/models/${journey.next?.model ?? "establo-res"}.png`} width={72} height={72} alt="" unoptimized />
        <h2>{started ? journey.title : "Ahora, cuidemos a tus animales"}</h2>
        <p>{started ? journey.message : "Tu primera siembra ya está registrada. Sigamos con el hogar, el alimento y las primeras producciones de tus animales."}</p>
        <p className={styles.note}>{journey.products.map(product => `${product.complete ? "✓" : "○"} ${product.label}`).join(" · ")}</p>
      </article>
    </div>
    <footer className={styles.footer}>
      {writeError && <p className={styles.error} role="alert">El navegador no pudo guardar. Revisa el almacenamiento antes de continuar.</p>}
      <button className={styles.primary} type="button" disabled={!ready} onClick={() => started ? onAction() : onSettings({ animalsStarted: true })}>
        {started ? journey.action : "Continuar con los animales"}
      </button>
    </footer>
  </section>;
}
