"use client";

import type { GuideCharacter } from "./land-guide-characters";
import type { SamiGesture } from "./land-sami";
import type { GuideFacts } from "./land-welcome";
import { GuidePortrait } from "./land-guide-portrait";
import { LessonFacts } from "./land-sami-scene";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { GuideChain } from "./land-guide-progress";
import { GuideActionBar, GuideConversationIcon, GuideStepChain, RouteStar } from "./land-guide-chain";
import { guideTextPages } from "./land-guide-pages";
import styles from "./land-guide.module.css";

function LessonVoice({ name, text, onNotice }: { name: string; text: string; onNotice: (message: string) => void }) {
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const [speaking, setSpeaking] = useState(false);
  function stop() {
    if (utterance.current) {
      utterance.current.onstart = utterance.current.onend = utterance.current.onerror = null;
      window.speechSynthesis.cancel(); utterance.current = null;
    }
  }
  useEffect(() => {
    function pause() { if (document.hidden) { stop(); setSpeaking(false); } }
    document.addEventListener("visibilitychange", pause);
    return () => { document.removeEventListener("visibilitychange", pause); stop(); };
  }, []);
  function listen() {
    if (speaking) { stop(); setSpeaking(false); return; }
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
      onNotice("La voz no está disponible. Puedes leer la explicación en esta tarjeta."); return;
    }
    onNotice("");
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = "es-CO"; speech.rate = .92; speech.pitch = .9;
    const voices = window.speechSynthesis.getVoices();
    const voice = voices.find(item => item.lang.toLowerCase() === "es-co") ?? voices.find(item => item.lang.toLowerCase().startsWith("es"));
    if (voice) speech.voice = voice;
    utterance.current = speech;
    speech.onstart = () => setSpeaking(true);
    speech.onend = () => { utterance.current = null; setSpeaking(false); };
    speech.onerror = () => { utterance.current = null; setSpeaking(false); onNotice("La voz se interrumpió. La explicación sigue disponible para leerla."); };
    setSpeaking(true); window.speechSynthesis.speak(speech);
  }
  return <button type="button" className={styles.samiCall} aria-label={speaking ? "Detener voz" : `Escuchar a ${name}`} aria-pressed={speaking} onClick={listen}><GuideConversationIcon /></button>;
}

export function LandRouteCard({ phase, farmName, chain, onStepSelect, model, title, message, kicker, guideName, actionLabel,
  disabled, onAction, onPrevious, onNext, onMinimize, writeError, onInfo, infoOpen, onGuide, impactFacts, facts, companion, gesture, routeStage, actionTone = "orange" }: {
  phase: string; farmName: string; chain: GuideChain; onStepSelect: (id: string) => void;
  model: string; title: string; message: string; kicker: string; guideName: string; actionLabel: string;
  disabled?: boolean; onAction: () => void; onPrevious?: () => void; onNext?: () => void; onMinimize: () => void;
  writeError: boolean; onInfo?: () => void; infoOpen?: boolean; onGuide?: () => void;
  companion?: GuideCharacter; gesture?: SamiGesture; facts?: GuideFacts; impactFacts?: GuideFacts;
  routeStage?: { current: number; stages: { label: string; available: boolean }[]; onSelect: (stage: number) => void };
  actionTone?: "sky" | "orange";
}) {
  const factBox = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null), header = useRef<HTMLElement>(null), footer = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null), heading = useRef<HTMLDivElement>(null), probe = useRef<HTMLParagraphElement>(null);
  const [pages, setPages] = useState(() => guideTextPages(message, text => text.length <= 120));
  const [page, setPage] = useState(0);
  const [notice, setNotice] = useState("");
  const [stagesOpen, setStagesOpen] = useState(false);
  useEffect(() => {
    const root = card.current, head = header.current, bottom = footer.current, container = body.current, top = heading.current, measure = probe.current;
    if (!root || !head || !bottom || !container || !top || !measure) return;
    let frame = 0;
    function paginate() {
      if (!root || !head || !bottom || !container || !top || !measure) return;
      const css = getComputedStyle(container);
      const rootCss = getComputedStyle(root);
      const maximum = parseFloat(rootCss.maxHeight) || Math.min(360, window.innerHeight - root.getBoundingClientRect().top - 48);
      const budget = Math.max(1, maximum - head.offsetHeight - bottom.offsetHeight - parseFloat(rootCss.borderTopWidth) - parseFloat(rootCss.borderBottomWidth) - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) - top.offsetHeight - (factBox.current?.offsetHeight ?? 0) - (parseFloat(css.rowGap) || 0) * (factBox.current ? 2 : 1));
      const nextPages = guideTextPages(message, text => { measure.textContent = text; return measure.offsetHeight <= budget; });
      measure.textContent = "";
      setPages(current => current.length === nextPages.length && current.every((text, index) => text === nextPages[index]) ? current : nextPages);
    }
    function schedule() { cancelAnimationFrame(frame); frame = requestAnimationFrame(paginate); }
    const observer = new ResizeObserver(schedule);
    if (factBox.current) observer.observe(factBox.current);
    observer.observe(container); observer.observe(top); observer.observe(head); observer.observe(bottom);
    schedule();
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [message]);
  const index = Math.min(page, pages.length - 1), more = index < pages.length - 1;
  const previous = index > 0 ? () => setPage(index - 1) : onPrevious;
  const next = more ? () => setPage(index + 1) : onNext;
  return <section ref={card} className={`${styles.card} ${styles.routeCard}`} aria-label="Guía y misiones de Symmetry Land" data-route-card onKeyDown={event => { if (event.key === "Escape" && infoOpen) { event.stopPropagation(); onInfo?.(); } }}>
    <header inert={infoOpen} ref={header} className={styles.header}>
      <div>
        <small><RouteStar /> MI RUTA · {phase.toLocaleUpperCase("es-CO")}
          {routeStage && <button type="button" className={styles.stageToggle} aria-label={`Fase ${routeStage.current} de ${routeStage.stages.length}. Elegir fase de Mi ruta`} aria-expanded={stagesOpen} onClick={() => setStagesOpen(!stagesOpen)}>{routeStage.current}/{routeStage.stages.length}</button>}
        </small>
        <div className={styles.farmStepRow}><strong title={farmName}>{farmName}</strong>
          {chain.steps.length > 1 && <GuideStepChain chain={chain} onSelect={onStepSelect} />}</div>
      </div>
      {onGuide ? <button type="button" className={styles.samiCall} aria-label={`Hablar con ${guideName}`} onClick={onGuide}><GuideConversationIcon /></button>
        : <LessonVoice key={`${title}/${index}/${pages[index]}`} name={guideName} text={`${title}. ${pages[index]}`} onNotice={setNotice} />}
      {onInfo && <button type="button" aria-label="Ver impacto climático y guardado" aria-expanded={infoOpen} onClick={onInfo}>i</button>}
      <button type="button" aria-label="Minimizar guía" onClick={onMinimize}>−</button>
    </header>
    {stagesOpen && routeStage && <nav className={styles.stagePicker} aria-label="Elegir fase de Mi ruta">{routeStage.stages.map((stage, index) => <button key={index} type="button" disabled={!stage.available} aria-current={routeStage.current === index + 1 ? "step" : undefined} onClick={() => { routeStage.onSelect(index + 1); setStagesOpen(false); }}>{index + 1}. {stage.label}</button>)}</nav>}
    <div inert={infoOpen} ref={body} className={`${styles.body} ${styles.routeBody}`}>
      <div ref={heading} className={styles.routeLessonHeading} data-companion={Boolean(companion)}>
        {companion && <GuidePortrait character={companion} gesture={gesture} className={styles.cardPortrait} />}
        <div><small data-empty-label={!kicker}>{kicker}{pages.length > 1 && <span className={styles.pageProgress} aria-label={`Página ${index + 1} de ${pages.length}`}>{index + 1}/{pages.length}</span>}</small><h2>{title}</h2></div>
        <span className={styles.lessonModelFrame} data-animal={["establo-res", "gallinero", "corral-cerdos"].includes(model)}>
          <Image src={`/land/models/${model}.png`} width={64} height={64} alt={`Ilustración 3D · ${phase}`} unoptimized />
        </span>
      </div>
      {facts && <div ref={factBox} className={styles.factBox}><LessonFacts facts={facts} /></div>}
      <p className={styles.routeCopy} aria-live="polite">{pages[index]}</p>
      <p ref={probe} className={`${styles.routeCopy} ${styles.measureCopy}`} aria-hidden="true" />
    </div>
    <footer inert={infoOpen} ref={footer} className={styles.footer}>
      {writeError && <p className={styles.error} role="alert">No se pudo guardar. Revisa el almacenamiento antes de continuar.</p>}
      {notice && <p className={styles.note} role="status">{notice}</p>}
      <GuideActionBar tone={actionTone} label={more ? "Continuar" : actionLabel} disabled={!more && disabled} onAction={more ? () => setPage(index + 1) : onAction} onPrevious={previous} onNext={next} />
    </footer>
    {infoOpen && <aside className={styles.tip} aria-label="Impacto climático y guardado">
      <button type="button" aria-label="Cerrar información" onClick={onInfo} autoFocus>×</button>
      <strong>Tu finca y el clima</strong>
      {impactFacts?.length ? <LessonFacts facts={impactFacts} /> : null}
      <p>Para calcular la huella faltan cantidades y fechas de uso. Los logros del juego no miden ahorros de CO₂.</p>
      <p>El avance de cada finca se guarda en este navegador.</p>
    </aside>}
  </section>;
}
