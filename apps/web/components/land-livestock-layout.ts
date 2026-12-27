import type { Coordinate, LivestockBuild } from "./land-model";

type Box = { west: number; east: number; south: number; north: number };
type Shelter = { center: Coordinate; widthScale: number; depthScale: number; box: Box };
type Kind = LivestockBuild["id"];

// Maximum horizontal reach of the animal in any direction, including its tail.
const animalSize: Record<Kind, { clearance: number; gap: number; spacing: number; speed: number; roam: [number, number] }> = {
  chickens: { clearance: .51, gap: .32, spacing: 2.5, speed: .72, roam: [3, 10] },
  pigs: { clearance: 1.28, gap: .45, spacing: 5, speed: .62, roam: [4, 13] },
  cattle: { clearance: 1.86, gap: .55, spacing: 8, speed: .56, roam: [5, 17] },
};

export type HerdActivity = "graze" | "rest" | "walk";
export type HerdAnimal = { position: Coordinate; target: Coordinate; heading: number; activity: HerdActivity; remaining: number; phase: number; gait: number; blocked: number };
export type LivestockHerd = { polygon: Coordinate[]; bounds: Box; shelter: Box; kind: Kind; agents: HerdAnimal[]; randomState: number; lastTime: number };

function extent(points: Coordinate[]): Box {
  return {
    west: Math.min(...points.map(([x]) => x)), east: Math.max(...points.map(([x]) => x)),
    south: Math.min(...points.map(([, y]) => y)), north: Math.max(...points.map(([, y]) => y)),
  };
}

function around([x, y]: Coordinate, halfWidth: number, halfDepth: number): Box {
  return { west: x - halfWidth, east: x + halfWidth, south: y - halfDepth, north: y + halfDepth };
}

function inside([x, y]: Coordinate, polygon: Coordinate[]) {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = polygon[i], [c, d] = polygon[j];
    if ((b > y) !== (d > y) && x < a + (c - a) * (y - b) / (d - b)) result = !result;
  }
  return result;
}

function crossesBox(start: Coordinate, end: Coordinate, box: Box) {
  let enter = 0, leave = 1;
  for (const [axis, min, max] of [[0, box.west, box.east], [1, box.south, box.north]] as const) {
    const delta = end[axis] - start[axis];
    if (Math.abs(delta) < 1e-7) {
      if (start[axis] <= min || start[axis] >= max) return false;
      continue;
    }
    const a = (min - start[axis]) / delta, b = (max - start[axis]) / delta;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter >= leave) return false;
  }
  return true;
}

function boxFits(box: Box, polygon: Coordinate[]) {
  const corners: Coordinate[] = [[box.west, box.south], [box.east, box.south], [box.east, box.north], [box.west, box.north]];
  return corners.every((corner) => inside(corner, polygon))
    && !polygon.some((point, i) => crossesBox(point, polygon[(i + 1) % polygon.length], box));
}

function overlaps(a: Box, b: Box) {
  return a.west < b.east && a.east > b.west && a.south < b.north && a.north > b.south;
}

function penGrid(bounds: Box, columns: number, rows: number): Coordinate[] {
  const points: Coordinate[] = [];
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    points.push([
      bounds.west + (bounds.east - bounds.west) * (column + .5) / columns,
      bounds.north - (bounds.north - bounds.south) * (row + .5) / rows,
    ]);
  }
  return points;
}

export function placeLivestockShelter(polygon: Coordinate[], spec: LivestockBuild, size: Coordinate): Shelter | undefined {
  if (polygon.length < 3) return;
  const bounds = extent(polygon);
  const width = bounds.east - bounds.west, depth = bounds.north - bounds.south;
  if (width <= 0 || depth <= 0 || size.some((value) => !Number.isFinite(value) || value <= 0)) return;

  const inset = Math.min(.8, width * .05, depth * .05);
  for (const fit of [1, .82, .64, .46]) {
    const widthScale = width / spec.width * fit;
    const depthScale = Math.min(depth / spec.depth * fit, size[0] * widthScale / size[1]);
    const halfWidth = size[0] * widthScale / 2, halfDepth = size[1] * depthScale / 2;
    const west = bounds.west + inset + halfWidth, east = bounds.east - inset - halfWidth;
    const north = bounds.north - inset - halfDepth, south = bounds.south + inset + halfDepth;
    // Prefer the back-left corner. The remaining candidates keep older,
    // irregular footprints usable when the preferred corner was cut off.
    const anchors: Coordinate[] = [[west, north], [east, north], [west, south], [east, south], ...penGrid(bounds, 10, 10)];
    for (const center of anchors) {
      if (!boxFits(around(center, halfWidth + inset * .5, halfDepth + inset * .5), polygon)) continue;
      return { center, widthScale, depthScale, box: around(center, halfWidth, halfDepth) };
    }
  }
}

function seededValue(seed: string) {
  let value = 2166136261;
  for (let index = 0; index < seed.length; index++) value = Math.imul(value ^ seed.charCodeAt(index), 16777619);
  return value >>> 0 || 0x6d2b79f5;
}

function random(herd: Pick<LivestockHerd, "randomState">) {
  herd.randomState = (Math.imul(herd.randomState, 1664525) + 1013904223) >>> 0;
  return herd.randomState / 4294967296;
}

function safePosition(position: Coordinate, polygon: Coordinate[], shelter: Box, clearance: number) {
  const edge = clearance + .2;
  return boxFits(around(position, edge, edge), polygon)
    && !overlaps(around(position, clearance + .35, clearance + .35), shelter);
}

function spacedFromHerd(position: Coordinate, agents: HerdAnimal[], except: number, minimum: number) {
  return agents.every((agent, index) => index === except || Math.hypot(position[0] - agent.position[0], position[1] - agent.position[1]) >= minimum);
}

function chooseTarget(herd: LivestockHerd, index: number) {
  const spec = animalSize[herd.kind];
  const minimum = spec.clearance * 2 + spec.gap;
  const current = herd.agents[index].position;
  const options: Coordinate[] = [];
  for (let attempt = 0; attempt < 180; attempt++) {
    const candidate: Coordinate = [
      herd.bounds.west + random(herd) * (herd.bounds.east - herd.bounds.west),
      herd.bounds.south + random(herd) * (herd.bounds.north - herd.bounds.south),
    ];
    const distance = Math.hypot(candidate[0] - current[0], candidate[1] - current[1]);
    if (distance < spec.roam[0] || distance > spec.roam[1] || !safePosition(candidate, herd.polygon, herd.shelter, spec.clearance)
      || !spacedFromHerd(candidate, herd.agents, index, minimum * 1.12)) continue;
    if (herd.agents.some((agent, other) => other !== index && agent.activity === "walk"
      && Math.hypot(candidate[0] - agent.target[0], candidate[1] - agent.target[1]) < minimum * 1.2)) continue;
    options.push(candidate);
  }
  if (!options.length) return;
  return options[Math.floor(random(herd) * options.length)];
}

function nextActivity(herd: LivestockHerd, index: number) {
  const agent = herd.agents[index];
  const value = random(herd);
  if (agent.activity === "walk") {
    agent.activity = value < .76 ? "graze" : "rest";
    agent.remaining = agent.activity === "graze" ? 5 + random(herd) * 10 : 2.5 + random(herd) * 6;
    return;
  }
  if (value < .34) {
    const target = chooseTarget(herd, index);
    if (target) {
      agent.activity = "walk";
      agent.target = target;
      agent.remaining = Math.hypot(target[0] - agent.position[0], target[1] - agent.position[1]) / animalSize[herd.kind].speed + 2;
      agent.blocked = 0;
      return;
    }
  }
  agent.activity = value < .81 ? "graze" : "rest";
  agent.remaining = agent.activity === "graze" ? 5 + random(herd) * 12 : 2.5 + random(herd) * 7;
}

export function planLivestockHerd(polygon: Coordinate[], kind: Kind, shelter: Shelter, soldAnimals: number, seed: string, now: number): LivestockHerd {
  const bounds = extent(polygon);
  const width = bounds.east - bounds.west, depth = bounds.north - bounds.south;
  const { spacing, clearance, gap } = animalSize[kind];
  const count = Math.min(16, Math.max(2, Math.floor(depth / spacing)));
  const desired = Math.min(32, Math.max(0, count * 2 - soldAnimals));
  const herd: LivestockHerd = { polygon, bounds, shelter: shelter.box, kind, agents: [], randomState: seededValue(seed), lastTime: now };
  const candidates: Coordinate[] = [];
  for (let attempt = 0, maximum = Math.max(600, desired * 100); attempt < maximum; attempt++) {
    const candidate: Coordinate = [bounds.west + random(herd) * width, bounds.south + random(herd) * depth];
    if (safePosition(candidate, polygon, shelter.box, clearance)) candidates.push(candidate);
  }
  const minimum = clearance * 2 + gap;
  const selected: Coordinate[] = [];
  while (selected.length < desired && candidates.length) {
    let bestIndex = -1, bestScore = -Infinity;
    for (let index = 0; index < candidates.length; index++) {
      const candidate = candidates[index];
      if (!spacedFromHerd(candidate, selected.map((position) => ({ position } as HerdAnimal)), -1, minimum)) continue;
      const distance = selected.length ? Math.min(...selected.map((position) => Math.hypot(candidate[0] - position[0], candidate[1] - position[1]))) : random(herd) * minimum;
      const score = distance + random(herd) * minimum * .3;
      if (score > bestScore) { bestScore = score; bestIndex = index; }
    }
    if (bestIndex < 0) break;
    selected.push(candidates.splice(bestIndex, 1)[0]);
  }
  for (const position of selected) {
    const phase = random(herd) * Math.PI * 2;
    const activity: HerdActivity = random(herd) < .28 ? "rest" : "graze";
    herd.agents.push({ position, target: position, heading: random(herd) * 360 - 180, activity,
      remaining: 2 + random(herd) * 10, phase, gait: phase, blocked: 0 });
  }
  return herd;
}

export function advanceLivestockHerd(herd: LivestockHerd, now: number) {
  const elapsed = Math.max(0, now - herd.lastTime);
  herd.lastTime = now;
  let remaining = Math.min(elapsed, .12);
  const spec = animalSize[herd.kind];
  const separation = spec.clearance * 2 + spec.gap;
  while (remaining > .001) {
    const delta = Math.min(.05, remaining);
    remaining -= delta;
    for (let index = 0; index < herd.agents.length; index++) {
      const agent = herd.agents[index];
      agent.remaining -= delta;
      if (agent.remaining <= 0) nextActivity(herd, index);
      if (agent.activity !== "walk") continue;

      let dx = agent.target[0] - agent.position[0], dy = agent.target[1] - agent.position[1];
      const distance = Math.hypot(dx, dy);
      if (distance < .55) { agent.activity = "graze"; agent.remaining = 5 + random(herd) * 10; continue; }
      dx /= distance; dy /= distance;
      const step = Math.min(spec.speed * delta, distance);
      const turns = [0, .55, -.55, 1.05, -1.05, 1.57, -1.57, 2.35, -2.35, Math.PI];
      let moved = false;
      for (const turn of turns) {
        const cosine = Math.cos(turn), sine = Math.sin(turn);
        const candidate: Coordinate = [agent.position[0] + (dx * cosine - dy * sine) * step,
          agent.position[1] + (dx * sine + dy * cosine) * step];
        if (!safePosition(candidate, herd.polygon, herd.shelter, spec.clearance)
          || !spacedFromHerd(candidate, herd.agents, index, separation)) continue;
        const previous = agent.position;
        agent.position = candidate;
        agent.heading = Math.atan2(candidate[1] - previous[1], candidate[0] - previous[0]) * 180 / Math.PI;
        agent.gait += step * (herd.kind === "chickens" ? 15 : herd.kind === "pigs" ? 10 : 8);
        agent.blocked = 0;
        moved = true;
        break;
      }
      if (!moved) {
        agent.blocked += delta;
        if (agent.blocked > .9) {
          const target = chooseTarget(herd, index);
          if (target) {
            agent.target = target;
            agent.remaining = Math.hypot(target[0] - agent.position[0], target[1] - agent.position[1]) / spec.speed + 2;
          }
          else { agent.activity = "rest"; agent.remaining = 2 + random(herd) * 3; }
          agent.blocked = 0;
        }
      }
    }
  }
}
