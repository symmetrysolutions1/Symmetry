"use client";

import Image from "next/image";
import { useId, useMemo, useState } from "react";
import type { Farm, FarmMissionId, Land } from "./land-model";
import { learningImpact, missionAction, missionStepProgress, type GuideActivity } from "./land-missions";
import { guideCheckpoint, samiCue, shouldExplain } from "./land-sami";
import { selectedGuide } from "./land-guide-characters";
import { missionGuideChain } from "./land-guide-progress";
import { LandAnimalGuide } from "./land-animal-guide";
import { SamiScene } from "./land-sami-scene";
import styles from "./land-guide.module.css";

const number = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
type Settings = NonNullable<Land["guide"]>;

export function LandGuide({ land, farm, busy, ready, writeError, activity = "idle", onSettings, onAction, onAnimalAction, onFocus }: {
  land: Land; farm?: Farm; busy: boolean; ready: boolean; writeError: boolean;
  activity?: GuideActivity;
  onSettings: (settings: Partial<Settings>) => void;
  onAction: () => void;
  onAnimalAction: () => void;
  onFocus: (mission: FarmMissionId) => void;
}) {
  const id = useId();
  const character = selectedGuide(land.guide);
  const guideName = character.name;
  const progress = useMemo(() => missionStepProgress(land, farm, activity), [land, farm, activity]);
  const impact = useMemo(() => farm ? learningImpact(land, farm) : null, [land, farm]);
  const done = progress.filter(mission => mission.complete).length;
  const next = progress.find(mission => !mission.complete);
  const activeIndex = Math.max(0, progress.findIndex(mission => !mission.complete));
  const key = [farm?.id, activity, ...progress.map(mission => mission.completed)].join("/");
  const [review, setReview] = useState<{ key: string; mission: number; step: number }>();
  const selectedIndex = review?.key === key ? review.mission : done === 3 ? 2 : activeIndex;
  const selected = progress[selectedIndex];
  const stepIndex = review?.key === key ? review.step : Math.min(selected.completed, selected.steps.length - 1);
  const step = selected.steps[stepIndex];
  const reviewing = review?.key === key;
  const detailKey = `${key}/${selectedIndex}/${stepIndex}`;
  const [impactPanel, setImpactPanel] = useState<string | null>(null);
  const impactOpen = impactPanel === detailKey;
  const labels = ["Tu finca", "Siembra", "Recursos"];
  const nav = <nav className={styles.missionNav} aria-label="Misiones de la finca">{progress.map((mission, index) =>
    <button key={mission.id} type="button" disabled={busy || (!mission.available && !mission.complete)}
      aria-current={index === selectedIndex ? "step" : undefined}
      aria-label={`Misión ${index + 1} · ${labels[index]} · ${mission.completed} de ${mission.steps.length} pasos completados`}
      data-complete={mission.complete} style={{ backgroundSize: `${mission.percent}% 100%` }}
      onClick={() => { onSettings({ introSeen: true, minimized: false }); setReview(mission.complete ? { key, mission: index, step: 0 } : undefined); onFocus(mission.id); }}>
      <span aria-hidden="true">{mission.complete ? "✓" : index + 1}</span><strong>{labels[index]}</strong><small>{mission.completed}/{mission.steps.length}</small>
    </button>)}</nav>;
  const action = missionAction(land, farm);
  const welcome = land.guide?.introSeen !== true;
  const placing = activity === "farm-placement" || activity === "lot-placement";
  const collapsed = land.guide?.minimized === true;
  const showReview = !welcome && (reviewing || (!selected.complete && selected.completed > 0));
  const [manualSpeech, setManualSpeech] = useState<string | null>(null);
  const samiNew = land.guide?.samiSeen !== true;
  const checkpoint = guideCheckpoint(land, farm);
  const speechKey = `${checkpoint}/${reviewing ? detailKey : "current"}/${writeError}`;
  const cue = samiCue({ mission: selected.id, step: stepIndex, stepTitle: step.title, welcome: samiNew || welcome,
    complete: selected.complete, allComplete: done === 3, reviewing, writeError, farmName: farm?.name, characterName: guideName });
  const speaking = shouldExplain({ busy: busy || placing, minimized: collapsed, reviewing, writeError,
    manual: manualSpeech === speechKey, newGuide: samiNew,
    acknowledged: land.guide?.explainedSteps?.includes(checkpoint) === true });
  function dismissSami() {
    setManualSpeech(null);
    onSettings({ samiSeen: true, introSeen: true, characterId: character.id,
      explainedSteps: [...new Set([...(land.guide?.explainedSteps ?? []), checkpoint])] });
  }
  function continueWithSami() {
    dismissSami();
    if (writeError) return;
    onSettings({ samiSeen: true, introSeen: true, minimized: false });
    if (reviewing) setReview(undefined);
    else onAction();
  }
  const sami = speaking ? <SamiScene key={speechKey} cue={cue} stepLabel={`MISIÓN ${selectedIndex + 1} · PASO ${stepIndex + 1} DE ${selected.steps.length}`}
    chain={missionGuideChain(progress, selectedIndex, stepIndex, welcome || samiNew, reviewing)}
    actionLabel={writeError ? "Entendido" : reviewing ? "Volver al paso actual" : action.label} ready={ready || writeError} welcome={samiNew || welcome}
    character={character} onSelectCharacter={welcome || samiNew ? id => onSettings({ characterId: id }) : undefined}
    onAction={continueWithSami} onDismiss={dismissSami} /> : null;
  // The active editor owns the screen. Do not stack a second instruction card
  // above terrain placement controls, crop selectors or resource menus.
  if (busy || placing) return nav;
  if (speaking) return <>{nav}{sami}</>;
  if (done === 3 && farm && !reviewing) return <>{nav}<LandAnimalGuide land={land} farm={farm} ready={ready} writeError={writeError}
    onSettings={onSettings} onAction={onAnimalAction} /></>;
  if (collapsed) return <>{nav}{sami}<div className={styles.launcher}>
    <button type="button" disabled={busy} aria-expanded="false"
      title={busy ? "Cierra la acción actual para abrir la guía" : "Abrir misiones e impacto educativo"}
      onClick={() => { onSettings({ minimized: false }); setManualSpeech(speechKey); }}>
      <span aria-hidden="true">✦</span> {busy ? "Guía · acción en curso" : "Mi ruta de finca"}
      <small>{done}/3</small>
    </button>
  </div></>;
  return <>{nav}{sami}<section id={id} className={styles.card} data-compact={placing} aria-label="Guía y misiones de Symmetry Land">
    <header className={styles.header}>
      <div><small>MI RUTA DE FINCA · APRENDER HACIENDO</small><strong title={farm?.name}>{welcome ? "Tu finca empieza contigo" : farm?.name ?? "Tu primera finca"}</strong></div>
      <span className={styles.progress} role="status" aria-label={`${done} de 3 misiones completadas`}>{done}/3</span>
      {!placing && <button type="button" className={styles.samiCall} aria-label={`Hablar con ${guideName}`} title={`Hablar con ${guideName}`} onClick={() => setManualSpeech(speechKey)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-6 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" /><path d="M7 9h10M7 13h6" /></svg>
      </button>}
      {!welcome && !placing && <button className={styles.detailsToggle} type="button" aria-label={impactOpen ? "Ocultar impacto climático y guardado" : "Ver impacto climático y guardado"}
        aria-expanded={impactOpen} aria-controls={id + "-impact"} onClick={() => setImpactPanel(impactOpen ? null : detailKey)}>i</button>}
      <button type="button" aria-label="Minimizar guía" onClick={() => onSettings({ introSeen: true, minimized: true })}>−</button>
    </header>
    <div key={detailKey + welcome} className={styles.body} tabIndex={0} aria-label="Contenido del paso de la misión">
      {welcome ? <>
        <Image className={styles.hero} src="/land/models/finca-primer-plano.png" width={160} height={160} alt="" unoptimized />
        <h2>Construye, siembra y cuida.</h2>
        <p>Tres misiones para poner tu finca en marcha y descubrir cómo tus decisiones se relacionan con el clima.</p>
        <p className={styles.note}>Sigue los tres botones de abajo. Cada acción completa un paso y llena el progreso de su misión.</p>
        {farm && <p className={styles.note}>Reconocemos lo que ya construiste. Tu finca y tus animales se conservan.</p>}
      </> : <>
        <article className={styles.task} aria-live="polite">
          <small>MISIÓN {selectedIndex + 1} · PASO {stepIndex + 1} DE {selected.steps.length}</small>
          <Image src={`/land/models/${selected.model}.png`} width={72} height={72} alt="" unoptimized />
          <h2>{done === 3 && !reviewing ? "¡Finca en marcha!" : selected.complete && !reviewing ? "Misión completada" : step.title}</h2>
          <p>{selected.complete && !reviewing ? selected.learning : step.text}</p>
          {farm && <button type="button" className={styles.locate} disabled={!ready} onClick={() => onFocus(selected.id)}>◎ Ver este paso en el mapa</button>}
        </article>
        {!placing && <section id={id + "-impact"} className={styles.impact} hidden={!impactOpen} aria-label="Impacto climático y guardado">
          <h3>Mi finca y el impacto climático <small>APRENDIZAJE</small></h3>
          <p>{next?.learning ?? "Ya registraste un territorio, una siembra y una mejora de recursos. Puedes seguir ampliando tu registro agrícola."}</p>
          {impact && <dl>
            <div><dt>Superficie planificada</dt><dd>{number.format(impact.area)} m²</dd></div>
            <div><dt>Superficie sembrada actual</dt><dd>{number.format(impact.plantedArea)} m²</dd></div>
            <div><dt>Cultivos activos</dt><dd>{impact.crops}</dd></div>
            <div><dt>Captación de lluvia</dt><dd>{impact.water ? "Registrada en el juego" : "Sin instalar"}</dd></div>
            <div><dt>Energía solar</dt><dd>{impact.solar ? "Registrada en el juego" : "Sin instalar"}</dd></div>
          </dl>}
          <p className={styles.pending}><strong>Huella de emisiones · pendiente de datos</strong>Para estimarla necesitamos actividades, cantidades y un período de referencia. Los logros y el verde del mapa no representan CO₂ capturado ni ahorros verificados.</p>
          <p className={styles.note}>Progreso guardado en este navegador. Cada finca tiene sus propias misiones.</p>
        </section>}
      </>}
    </div>
    {!placing && <footer className={styles.footer}>
      {showReview && <div className={styles.stepNavigation}>
        <button type="button" disabled={stepIndex === 0} onClick={() => setReview({ key, mission: selectedIndex, step: stepIndex - 1 })}>← Anterior</button>
        <span>{selected.completed}/{selected.steps.length} pasos</span>
        <button type="button" disabled={stepIndex >= Math.min(selected.completed, selected.steps.length - 1)} onClick={() => setReview({ key, mission: selectedIndex, step: stepIndex + 1 })}>Siguiente →</button>
      </div>}
      {writeError && <p className={styles.error} role="alert">El navegador no pudo guardar. Tu progreso de esta sesión puede perderse al cerrar.</p>}
      {welcome ? <>
        <button className={styles.primary} type="button" onClick={() => onSettings({ introSeen: true, minimized: false })}>Empezar mi ruta</button>
        <button className={styles.secondary} type="button" onClick={() => onSettings({ introSeen: true, minimized: true })}>Explorar por mi cuenta</button>
      </> : <button className={styles.primary} type="button" disabled={!ready && !reviewing} onClick={reviewing ? () => setReview(undefined) : onAction}>{reviewing ? "Volver al paso actual" : ready ? action.label : "Cargando el mapa…"}</button>}
    </footer>}
  </section></>;
}
