import type { Land } from "./land-model";

export const guideCharacters = [
  { id: "isidro", name: "Don Isidro", image: "isidro-render-v3.webp" },
  { id: "aurelio", name: "Don Aurelio", image: "aurelio-render-v3.webp" },
  { id: "benicio", name: "Don Benicio", image: "benicio-render-v3.webp" },
  { id: "elias", name: "Don Elías", image: "elias-render-v3.webp" },
  { id: "jacinto", name: "Don Jacinto", image: "jacinto-v3.webp" },
] as const;
export type GuideCharacter = (typeof guideCharacters)[number];
export type GuideCharacterId = GuideCharacter["id"];

export function selectedGuide(settings?: Land["guide"]): GuideCharacter {
  return guideCharacters.find(character => character.id === settings?.characterId)
    ?? (settings?.samiSeen ? guideCharacters.find(character => character.id === "jacinto")! : guideCharacters[0]);
}

export function adjacentGuide(id: GuideCharacterId, direction: -1 | 1): GuideCharacter {
  const index = guideCharacters.findIndex(character => character.id === id);
  return guideCharacters[(index + direction + guideCharacters.length) % guideCharacters.length];
}

// Equal sprite quadrants: welcome, explanation, planting, celebration.
export const guidePose = { welcome: [0, 0], point: [1, 0], plant: [0, 1], celebrate: [1, 1] } as const;
