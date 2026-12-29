"use client";

import Image from "next/image";
import { useId, useMemo } from "react";
import type { Farm, Land } from "./land-model";
import { farmMissions, learningImpact, missionAction, missionProgress } from "./land-missions";
import styles from "./land-guide.module.css";

const number = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
type Settings = NonNullable<Land["guide"]>;

export function LandGuide({ land, farm, busy, ready, writeError, onSettings, onAction }: {
  land: Land; farm?: Farm; busy: boolean; ready: boolean; writeError: boolean;
  onSettings: (settings: Partial<Settings>) => void;
  onAction: () => void;
}) {
  const id = useId();
  const progress = useMemo(() => missionProgress(land, farm), [land, farm]);
  const impact = useMemo(() => farm ? learningImpact(land, farm) : null, [land, farm]);
  const done = progress.filter(mission => mission.complete).length;
  const next = progress.find(mission => !mission.complete);
  const action = missionAction(land, farm);
  const welcome = land.guide?.introSeen !== true;
  const collapsed = busy || land.guide?.minimized === true;
  if (collapsed) return <div className={styles.launcher}>
    <button type="button" disabled={busy} aria-expanded="false"
      title={busy ? "Cierra la acción actual para abrir la guía" : "Abrir misiones e impacto educativo"}
      onClick={() => onSettings({ minimized: false })}>
      <span aria-hidden="true">✦</span> {busy ? "Guía · acción en curso" : "Mi ruta de finca"}
      <small>{done}/3</small>
    </button>
  </div>;
  return <section id={id} className={styles.card} aria-label="Guía y misiones de Symmetry Land">
    <header className={styles.header}>
      <div><small>SYMMETRY LAND · APRENDER HACIENDO</small><strong>{welcome ? "Tu finca empieza contigo" : farm?.name ?? "Tu primera finca"}</strong></div>
      <button type="button" aria-label="Minimizar guía" onClick={() => onSettings({ introSeen: true, minimized: true })}>−</button>
    </header>
    <div className={styles.body}>
      {welcome ? <>
        <Image className={styles.hero} src="/land/models/finca-primer-plano.png" width={160} height={160} alt="" unoptimized />
        <h2>Construye, siembra y cuida.</h2>
        <p>Tres misiones para poner tu finca en marcha y descubrir cómo tus decisiones se relacionan con el clima.</p>
        <ol className={styles.intro}>{farmMissions.map(mission => <li key={mission.id}>{mission.title}</li>)}</ol>
        {farm && <p className={styles.note}>Reconocemos lo que ya construiste. Tu finca y tus animales se conservan.</p>}
      </> : <>
        <div className={styles.progress}>
          <span role="status">{done === 3 ? "¡Tres misiones completadas!" : `${done} de 3 misiones completadas`}</span>
          <progress max={3} value={done} aria-label="Progreso de las misiones de esta finca" />
        </div>
        <ol className={styles.missions}>
          {progress.map((mission, index) => <li key={mission.id} data-state={mission.complete ? "complete" : mission.available ? "current" : "locked"}>
            <span className={styles.step} aria-hidden="true">{mission.complete ? "✓" : index + 1}</span>
            <div><strong>{mission.title}</strong><small>{mission.complete ? "Logro del juego completado" : mission.available ? "Tu siguiente paso" : "Después de la misión anterior"}</small></div>
          </li>)}
        </ol>
        {next ? <div className={styles.task} key={next.id}>
          <Image src={`/land/models/${next.model}.png`} width={68} height={68} alt="" unoptimized />
          <p>{next.detail}</p>
        </div> : <p className={styles.success}>Ganaste el reconocimiento <strong>Finca en marcha</strong>. Sigue explorando y vuelve a esta tarjeta para revisar tus decisiones.</p>}
        <details className={styles.impact}>
          <summary>Mi finca y el impacto climático <span>APRENDIZAJE</span></summary>
          <p>{next?.learning ?? "Ya registraste un territorio, una siembra y una mejora de recursos. Puedes seguir ampliando tu registro agrícola."}</p>
          {impact && <dl>
            <div><dt>Superficie planificada</dt><dd>{number.format(impact.area)} m²</dd></div>
            <div><dt>Superficie sembrada actual</dt><dd>{number.format(impact.plantedArea)} m²</dd></div>
            <div><dt>Cultivos activos</dt><dd>{impact.crops}</dd></div>
            <div><dt>Captación de lluvia</dt><dd>{impact.water ? "Registrada en el juego" : "Sin instalar"}</dd></div>
            <div><dt>Energía solar</dt><dd>{impact.solar ? "Registrada en el juego" : "Sin instalar"}</dd></div>
          </dl>}
          <p className={styles.pending}><strong>Huella de emisiones · pendiente de datos</strong>Para estimarla necesitamos actividades, cantidades y un período de referencia. Los logros y el verde del mapa no representan CO₂ capturado ni ahorros verificados.</p>
        </details>
      </>}
      <p className={styles.note}>{writeError ? "El navegador no pudo guardar. Tu progreso de esta sesión puede perderse al cerrar." : "Progreso guardado en este navegador. Cada finca tiene sus propias misiones."}</p>
    </div>
    <footer className={styles.footer}>
      {welcome ? <>
        <button className={styles.primary} type="button" onClick={() => onSettings({ introSeen: true, minimized: false })}>Empezar mi ruta</button>
        <button className={styles.secondary} type="button" onClick={() => onSettings({ introSeen: true, minimized: true })}>Explorar por mi cuenta</button>
      </> : <button className={styles.primary} type="button" disabled={!ready} onClick={onAction}>{ready ? action.label : "Cargando el mapa…"}</button>}
    </footer>
  </section>;
}
