"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { SamiCue } from "./land-sami";
import { adjacentGuide, guideCharacters, guidePose, type GuideCharacter, type GuideCharacterId } from "./land-guide-characters";
import type { GuideChain } from "./land-guide-progress";
import styles from "./land-sami-scene.module.css";

export function SamiScene({ cue, stepLabel, chain, actionLabel, ready, welcome, character, onSelectCharacter, onAction, onDismiss }: {
  cue: SamiCue; stepLabel: string; actionLabel: string; ready: boolean; welcome: boolean;
  chain: GuideChain;
  character: GuideCharacter; onSelectCharacter?: (id: GuideCharacterId) => void;
  onAction: () => void; onDismiss: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState("");
  const guideName = character.name;
  const [poseX, poseY] = guidePose[cue.gesture];
  function changeCharacter(direction: -1 | 1) {
    stopVoice();
    onSelectCharacter?.(adjacentGuide(character.id, direction).id);
  }

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    function pauseWhenHidden() {
      if (document.hidden && utterance.current) {
        utterance.current.onstart = utterance.current.onend = utterance.current.onerror = null;
        window.speechSynthesis.cancel();
        utterance.current = null;
        setSpeaking(false);
      }
    }
    document.addEventListener("visibilitychange", pauseWhenHidden);
    return () => {
      document.removeEventListener("visibilitychange", pauseWhenHidden);
      const active = utterance.current;
      if (active) {
        active.onstart = active.onend = active.onerror = null;
        window.speechSynthesis.cancel();
        utterance.current = null;
      }
      if (element?.open) element.close();
    };
  }, []);

  function stopVoice() {
    if (utterance.current) {
      utterance.current.onstart = utterance.current.onend = utterance.current.onerror = null;
      window.speechSynthesis.cancel();
      utterance.current = null;
    }
    setSpeaking(false);
  }
  function listen() {
    if (speaking) { stopVoice(); return; }
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
      setVoiceNotice("Puedes seguir la explicación leyendo este mensaje. La voz no está disponible en este navegador.");
      return;
    }
    stopVoice();
    setVoiceNotice("");
    const speech = new SpeechSynthesisUtterance(`${cue.title}. ${cue.message}`);
    speech.lang = "es-CO";
    speech.rate = .92;
    speech.pitch = .9;
    const voices = window.speechSynthesis.getVoices();
    const voice = voices.find(item => item.lang.toLowerCase() === "es-co") ?? voices.find(item => item.lang.toLowerCase().startsWith("es"));
    if (voice) speech.voice = voice;
    utterance.current = speech;
    speech.onstart = () => setSpeaking(true);
    speech.onend = () => { utterance.current = null; setSpeaking(false); };
    speech.onerror = () => { utterance.current = null; setSpeaking(false); setVoiceNotice("La voz se interrumpió. El mensaje sigue disponible para leerlo."); };
    window.speechSynthesis.speak(speech);
  }
  function finish(callback: () => void) { stopVoice(); callback(); }

  return <dialog ref={dialog} className={styles.dialog} data-sami-scene aria-labelledby={id + "-title"} aria-describedby={id + "-message"}
    onCancel={event => { event.preventDefault(); finish(onDismiss); }}>
    <div className={styles.scene} data-gesture={cue.gesture} data-speaking={speaking} data-character={character.id}
      onKeyDown={event => {
        if (!onSelectCharacter || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
        event.preventDefault(); changeCharacter(event.key === "ArrowLeft" ? -1 : 1);
      }}>
      <button className={styles.close} type="button" aria-label={`Cerrar explicación de ${guideName}`} onClick={() => finish(onDismiss)}>×</button>
      <div className={styles.character}>
        <svg className={styles.portrait} viewBox={`${poseX} ${poseY} 1 1`} preserveAspectRatio="xMidYMax meet" role="img"
          aria-label={`${guideName}, tu guía de campo, de unos 68 años`} data-guide-portrait>
          <title>{guideName}</title>
          <defs><clipPath id={id + "-portrait-clip"}><rect x={poseX} y={poseY} width="1" height="1" /></clipPath></defs>
          <image href={`/land/guides/${character.image}`} x="0" y="0" width="2" height="2" preserveAspectRatio="none" clipPath={`url(#${id}-portrait-clip)`} />
        </svg>
      {onSelectCharacter && <>
        <button className={`${styles.characterArrow} ${styles.previous}`} type="button" aria-label="Guía anterior" onClick={() => changeCharacter(-1)}>
          <svg viewBox="0 0 60 60" aria-hidden="true"><path d="M35 5 12 30 35 55 39 51 19.5 30 39 9Z" /></svg>
        </button>
        <button className={`${styles.characterArrow} ${styles.next}`} type="button" aria-label="Guía siguiente" onClick={() => changeCharacter(1)}>
          <svg viewBox="0 0 60 60" aria-hidden="true"><path d="M25 5 48 30 25 55 21 51 40.5 30 21 9Z" /></svg>
        </button>
      </>}
      </div>
      <section className={styles.speech} data-welcome={welcome}>
        <div className={styles.speechHeader}>
          <div className={styles.speaker}><strong>{guideName}</strong><span>Tu guía de campo</span></div>
          <div className={styles.routeProgress} aria-label={stepLabel}>
            <span className={styles.activeStep} aria-live="polite">{chain.title}</span>
            <ol className={styles.stepChain} aria-label="Pasos del recorrido">
              {chain.steps.map((step, index) => {
                const state = chain.complete ? "done" : index === chain.active ? "active" : step.complete ? "done" : "pending";
                return <li key={step.id} data-state={state} aria-current={state === "active" ? "step" : undefined}
                  aria-label={`${step.title} · ${state === "active" ? "paso actual" : state === "done" ? "completado" : "pendiente"}`} title={step.title}><span /></li>;
              })}
            </ol>
            {onSelectCharacter && <small className={styles.selectorStatus} aria-live="polite">Guía {guideCharacters.findIndex(item => item.id === character.id) + 1} / {guideCharacters.length}</small>}
          </div>
        </div>
        <h2 id={id + "-title"}>{cue.title}</h2>
        <p id={id + "-message"}>{cue.message}</p>
        <button className={styles.listen} type="button" aria-pressed={speaking} onClick={listen}>{speaking ? "Detener voz" : `Escuchar a ${guideName}`}</button>
        {voiceNotice && <p className={styles.voiceNotice} role="status">{voiceNotice}</p>}
        <button className={styles.primary} type="button" disabled={!ready} onClick={() => finish(onAction)}>{ready ? actionLabel : "Cargando el mapa…"}</button>
      </section>
    </div>
  </dialog>;
}
