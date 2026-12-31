import type { GuideChain } from "./land-guide-progress";
import styles from "./land-sami-scene.module.css";

export function RouteStar() {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true" data-route-star><path d="m12 1 2.5 8.5L23 12l-8.5 2.5L12 23l-2.5-8.5L1 12l8.5-2.5Z" /></svg>;
}

export function GuideConversationIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-6 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" /><path d="M7 9h10M7 13h6" /></svg>;
}

export function GuideStepChain({ chain, onSelect }: { chain: GuideChain; onSelect?: (id: string) => void }) {
  return <ol className={styles.stepChain} aria-label="Pasos del recorrido">
    {chain.steps.map((step, index) => {
      const state = index === chain.active ? "active" : step.complete ? "done" : "pending";
      const available = step.available ?? (step.complete || index === chain.active || chain.complete);
      return <li key={step.id} data-state={state}>
        <button type="button" disabled={!available || !onSelect} aria-current={index === chain.active ? "step" : undefined}
          aria-label={`${step.title} · ${step.complete ? "completado, repasar" : index === chain.active ? "paso actual" : "pendiente"}`}
          title={step.title} onClick={() => onSelect?.(step.id)}><span /></button>
      </li>;
    })}
  </ol>;
}

export function reviewNeighbors(chain: GuideChain) {
  const available = (index: number) => chain.steps[index].available ?? (chain.steps[index].complete || index === chain.active || chain.complete);
  const previous = chain.steps.filter((_, index) => index < chain.active && available(index)).pop();
  const next = chain.steps.find((_, index) => index > chain.active && available(index));
  return { previous, next };
}

export function GuideActionBar({ label, disabled, onAction, onPrevious, onNext, tone = "sky" }: {
  label: string; disabled?: boolean; onAction: () => void; onPrevious?: () => void; onNext?: () => void; tone?: "sky" | "orange";
}) {
  return <div className={styles.actionBar} role="group" aria-label="Acciones del paso" data-guide-action-bar data-tone={tone}>
    <button className={`${styles.navArrow} ${styles.arrowPrevious}`} type="button" aria-label="Paso anterior" disabled={!onPrevious} onClick={onPrevious}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
    </button>
    <button className={styles.mainAction} type="button" disabled={disabled} title={label} onClick={onAction}>{label}</button>
    <button className={`${styles.navArrow} ${styles.arrowNext}`} type="button" aria-label="Paso siguiente" disabled={!onNext} onClick={onNext}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
    </button>
  </div>;
}
