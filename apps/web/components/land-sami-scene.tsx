"use client";

import { useEffect, useId, useRef } from "react";
import Image from "next/image";
import type { GuideFacts } from "./land-welcome";
import type { SamiCue } from "./land-sami";
import { adjacentGuide, guideCharacters, type GuideCharacter, type GuideCharacterId } from "./land-guide-characters";
import { GuidePortrait } from "./land-guide-portrait";
import { GuideActionBar, GuideStepChain } from "./land-guide-chain";
import type { GuideChain } from "./land-guide-progress";
import styles from "./land-sami-scene.module.css";

export function LessonFacts({ facts }: { facts: GuideFacts }) {
  return <dl className={styles.facts}>{facts.map(([key, value]) =>
    <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>;
}

export function SamiScene({ facts, cue, stepLabel, chain, showChain = false, actionLabel, ready, welcome, character, illustration, onShowMap, onSelectCharacter, onStepSelect, onPrevious, onNext, onAction, onDismiss }: {
  facts?: GuideFacts; cue: SamiCue; stepLabel: string; actionLabel: string; ready: boolean; welcome: boolean;
  chain: GuideChain;
  showChain?: boolean;
  onStepSelect?: (id: string) => void;
  onPrevious?: () => void; onNext?: () => void;
  illustration?: { model: string; label: string }; onShowMap?: () => void;
  character: GuideCharacter; onSelectCharacter?: (id: GuideCharacterId) => void;
  onAction: () => void; onDismiss: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const guideName = character.name;
  function changeCharacter(direction: -1 | 1) {
    onSelectCharacter?.(adjacentGuide(character.id, direction).id);
  }

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => {
      if (element?.open) element.close();
    };
  }, []);

  useEffect(() => {
    for (const item of guideCharacters) {
      const image = new window.Image();
      image.decoding = "async";
      image.src = `/land/guides/${item.image}`;
      void image.decode().catch(() => undefined);
    }
  }, []);

  function finish(callback: () => void) { callback(); }

  return <dialog ref={dialog} className={styles.dialog} data-sami-scene aria-labelledby={id + "-title"} aria-describedby={id + "-message"}
    onCancel={event => { event.preventDefault(); finish(onDismiss); }}>
    <div className={styles.scene} data-gesture={cue.gesture} data-character={character.id} data-speaking={!onSelectCharacter}
      onKeyDown={event => {
        if (!onSelectCharacter || !["ArrowLeft", "ArrowRight"].includes(event.key) || (event.target as HTMLElement).closest("ol")) return;
        event.preventDefault(); changeCharacter(event.key === "ArrowLeft" ? -1 : 1);
      }}>
      <button className={styles.close} type="button" aria-label={`Cerrar explicación de ${guideName}`} onClick={() => finish(onDismiss)}>×</button>
      <div className={styles.character}>
        <GuidePortrait className={styles.portrait} character={character} gesture={cue.gesture} />
      {onSelectCharacter && <>
        <button className={`${styles.characterArrow} ${styles.previous}`} type="button" aria-label="Guía anterior" onClick={() => changeCharacter(-1)}>
          <svg viewBox="0 0 60 60" aria-hidden="true"><path d="M36 7 Q38 5 40 8 Q42 10 40 12 L23 30 40 48 Q42 50 40 52 Q38 55 36 53 L15 33 Q12 30 15 27Z" /></svg>
        </button>
        <button className={`${styles.characterArrow} ${styles.next}`} type="button" aria-label="Guía siguiente" onClick={() => changeCharacter(1)}>
          <svg viewBox="0 0 60 60" aria-hidden="true"><path d="M24 7 Q22 5 20 8 Q18 10 20 12 L37 30 20 48 Q18 50 20 52 Q22 55 24 53 L45 33 Q48 30 45 27Z" /></svg>
        </button>
      </>}
      </div>
      <div className={styles.speechBubble}>
      <section className={styles.speech} data-welcome={welcome}>
        <div className={styles.speechHeader}>
          <div className={styles.speaker}><strong>{guideName}</strong></div>
          <div className={styles.routeProgress} aria-label={stepLabel}>
            <div className={styles.progressHeading}>
              <span className={styles.activeStep} aria-live="polite">{chain.title}</span>
              <small className={styles.progressCount} aria-live="polite">{welcome
                ? `${guideCharacters.findIndex(item => item.id === character.id) + 1}/${guideCharacters.length}`
                : `${chain.active + 1}/${chain.steps.length}`}</small>
            </div>
            {showChain && chain.steps.length > 1 && <GuideStepChain chain={chain} onSelect={onStepSelect ? id => finish(() => onStepSelect(id)) : undefined} />}
          </div>
        </div>
        <div className={styles.lessonHeading}>
          <h2 id={id + "-title"}>{cue.title}</h2>
          {illustration && (onShowMap ? <button className={styles.lessonModel} type="button" aria-label={`Ver ${illustration.label.toLocaleLowerCase("es-CO")} en el mapa`} onClick={() => finish(onShowMap)}>
            <Image src={`/land/models/${illustration.model}.png`} alt={`Ilustración de ${illustration.label}`} width={80} height={80} unoptimized />
          </button> : <Image className={styles.lessonModel} src={`/land/models/${illustration.model}.png`} alt={`Ilustración de ${illustration.label}`} width={80} height={80} unoptimized />)}
        </div>
        {facts && <LessonFacts facts={facts} />}
        <p id={id + "-message"}>{cue.message}</p>
        <GuideActionBar label={ready ? actionLabel : "Cargando el mapa…"} disabled={!ready} onAction={() => finish(onAction)}
          onPrevious={onPrevious ? () => finish(onPrevious) : undefined} onNext={onNext ? () => finish(onNext) : undefined} />
      </section>
      </div>
    </div>
  </dialog>;
}
