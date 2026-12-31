"use client";
import { useId } from "react";
import { guidePose, type GuideCharacter } from "./land-guide-characters";
import type { SamiGesture } from "./land-sami";

export function GuidePortrait({ character, gesture = "welcome", className }: { character: GuideCharacter; gesture?: SamiGesture; className?: string }) {
  const id = useId();
  const [x, y] = guidePose[gesture];
  return <svg className={className} viewBox={`${x} ${y} 1 1`} preserveAspectRatio="xMidYMax meet" role="img" aria-label={`${character.name}, tu acompañante de campo`} data-guide-portrait>
    <title>{character.name}</title>
    <defs><clipPath id={id}><rect x={x} y={y} width="1" height="1" /></clipPath></defs>
    <image href={`/land/guides/${character.image}`} x="0" y="0" width="2" height="2" preserveAspectRatio="none" clipPath={`url(#${id})`} />
  </svg>;
}
