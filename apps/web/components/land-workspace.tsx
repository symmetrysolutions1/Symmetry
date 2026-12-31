"use client";

import Image from "next/image";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import viewerStyles from "./game-console.module.css";
import type { MapLibreMap as ViewerMap } from "@/components/nature-viewers/fire-map";
import { LngLat, type Map as MapLibre, type MapMouseEvent } from "maplibre-gl";
import {
  area, createFarm, emptyLand, farmBoundary, farmContainsPoint, farmNumber, farmPlacementFeatures, farmsIntersect, farmsOverlap, farmStructureError, FARM_PLACEMENT_HEIGHT,
  findPlot, animalStructureFootprint, farmBoundaryClearance, farmContainsFootprint, farmHouseFootprint, farmHousePlacementError, footprintPlacementFeatures, fromFarmMeters, improvements, landFeatures, livestock, lotPlacementFeatures, nextFarmNumber, plotAt, plotByNumber, resizeFarmBoundary, toFarmMeters, toMeters, transformFarmGeometry, validateAnimalArea, validatePlot,
  cropCycles, fertilizers, plantingMethods, type AnimalProduct, type Coordinate, type ExportStage, type Fertilizer, type Farm, type FarmMissionId, type FarmStructure, type Harvest, type Land, type LandResource, type LivestockBuild, type Planting, type Plot, type SolarInstallation,
} from "./land-model";
import { addFarmScene, readFarmRelief } from "./land-farm-scene";
import { reserveLandscape } from "./land-landscape";
import { PlotStatus } from "./land-plot-status";
import { LandGuide, type RouteAction } from "./land-guide";
import { LessonFacts, SamiScene } from "./land-sami-scene";
import { GuidePortrait } from "./land-guide-portrait";
import { guideCharacters, selectedGuide, type GuideCharacterId } from "./land-guide-characters";
import { missionProgress, reconcileMissions } from "./land-missions";
import { costs, exportPricePerKg, exportEstimate, harvestProgress } from "./land-harvest-guide";
import { lessonSettings, lessonPlot } from "./land-welcome";
import { guideMapTarget } from "./land-guide-map";
import { animalJourney, completeAnimalProduction, firstAnimalProducts } from "./land-animal-journey";
import { landStorageKey, walkthroughStorage } from "./land-storage";
import { initialBuildPoint } from "./land-build-placement";
import { solarCost, solarFootprint, solarInstallationError, solarRoofCenter } from "./land-solar";
import styles from "./land-workspace.module.css";

const storageKey = landStorageKey;
const previousStorageKey = "symmetry.explore.land.v1";
const sourceId = "land-workspace";
const placementSource = "land-farm-placement";
const dimensionSource = "land-edit-dimensions";
const focusSource = "land-focused-element";

function animalAreaAt(land: Land, point: Coordinate): { farmId: string; structure: FarmStructure; points: Coordinate[] } | undefined {
  for (const farm of land.farms) for (const structure of farm.structures ?? []) {
    const points = animalStructureFootprint(farm, structure);
    if (farmContainsPoint({ ...farm, boundary: points }, point)) return { farmId: farm.id, structure, points };
  }
}
const tools = [
  { id: "farm", name: "Finca" },
  { id: "lot", name: "Lote" },
  { id: "plant", name: "Siembra" },
  { id: "resources", name: "Recursos" },
] as const;
const panels = ["Billetera", "Fincas y lotes", "Agenda de notas", "Exportar mercados", "Costos operativos", "Almacenamiento"] as const;
type SubmenuPage = "root" | "farm-edit" | "farm-upgrades" | "farm-animals" | "lot-add" | "plant-start" | "plant-harvest" | "plant-fertilize";
type MapAction = "upgrades" | "animals" | "plant" | "harvest" | "fertilizer";
type GuidedSite = { asset: FocusedAsset; action: "intro-home" | "animal-stock" | "stock" | "market" | "improve" | "animal" };
type FocusedAsset = { kind: "farm" | "house" | "animal" | "plot"; id: string; farmId: string; title: string; center: Coordinate; points: Coordinate[] };
type AnimalBuildOption = Omit<LivestockBuild, "width" | "depth"> & { width: number; depth: number };
type Panel = (typeof panels)[number];
const panelModels: Record<Panel, string> = {
  Billetera: "billetera",
  "Fincas y lotes": "fincas-y-lotes",
  "Agenda de notas": "agenda-de-notas",
  "Exportar mercados": "exportar-mercados",
  "Costos operativos": "costos-operativos",
  Almacenamiento: "almacenamiento",
};
const landModels = {
  farm: { image: "finca-primer-plano.png", width: 320, height: 320 },
  lot: { image: "lote-listo.png", width: 400, height: 250 },
  plant: { image: "siembra-primer-plano.png", width: 320, height: 320 },
  resources: { image: "recursos.png", width: 400, height: 250 },
} as const;
type LandTool = keyof typeof landModels;
const improvementModels = { water: "mejora-agua", solar: "mejora-solar", pen: "mejora-corral" } as const;

const animalEconomy: Record<LivestockBuild["id"], { feed: number; sale: number; product: string }> = {
  chickens: { feed: 12000, sale: 26000, product: "huevos" },
  pigs: { feed: 40000, sale: 155000, product: "carne de cerdo" },
  cattle: { feed: 85000, sale: 360000, product: "carne de res" },
};
const chickenMeatSale = 22000;
const cropChoices = cropCycles.map((crop) => crop.name);
const harvestQuantities = [25, 50, 100, 250];
const money = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
const number = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });
const exportJourney: Array<{ id: ExportStage; label: string; status: string }> = [
  { id: "bodega", label: "COSECHA", status: "EN BODEGA" },
  { id: "logistica", label: "LOGÍSTICA", status: "CAMIÓN EN RUTA" },
  { id: "puerto", label: "PUERTO", status: "LISTO PARA EMBARQUE" },
  { id: "mar", label: "TRANSPORTE MARÍTIMO", status: "EN TRÁNSITO" },
  { id: "exportado", label: "EXPORTACIÓN", status: "ENTREGA COMPLETADA" },
];


function harvestStage(harvest: Harvest): ExportStage {
  return harvest.exportStage ?? "bodega";
}

function exportStageIndex(stage: ExportStage) {
  return exportJourney.findIndex((item) => item.id === stage);
}

const journeyModels: Record<ExportStage, string> = {
  bodega: "almacenamiento",
  logistica: "exportacion-camion",
  puerto: "exportacion-puerto",
  mar: "exportar-mercados",
  exportado: "exportacion-entrega",
};

function JourneyModel({ stage, crop }: { stage: ExportStage; crop: string }) {
  const model = journeyModels[stage];
  const label = exportJourney[exportStageIndex(stage)]?.status ?? "EN BODEGA";
  const motion = stage === "logistica" ? styles.truckMotion : stage === "mar" ? styles.shipMotion : undefined;
  return <a className={styles.journeyVisual} href={`/satellites/models/viewer.html?modelo=${model}`}
    target="_blank" rel="noreferrer" aria-label={`Ver maqueta 3D: ${crop}, ${label.toLowerCase()}`}>
    <Image className={[styles.journeyGraphic, motion].filter(Boolean).join(" ")}
      src={`/land/models/${model}.png`} width={400} height={250} unoptimized alt="" />
    <strong>{label}</strong><small>{crop}</small>
  </a>;
}

function exportInventory(land: Land) {
  const rows = [["Finca", "Lote", "Producto", "kg disponibles", "Destino reservado", "Código de reserva"], ...land.harvests.filter((item) => !item.sold).map((item) =>
    [land.farms.find((farm) => farm.id === item.farmId)?.name ?? "", item.plotName, item.crop, String(item.kg), item.euReservation?.destination ?? "", item.euReservation?.id ?? ""] )];
  const csv = rows.map((row) => row.map((value) => {
    const safe = /^[\s]*[=+@-]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.download = "inventario-land.csv";
  link.href = url;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type ActionIconBadge = "plus" | "pencil" | "shopping" | "animal" | "prepare" | "fertilizer" | "harvest";

function LandAction({ model, iconBadge, whiteLabel, children, className, ...props }: ComponentProps<"button"> & {
  model: string;
  iconBadge?: ActionIconBadge;
  whiteLabel?: boolean;
}) {
  return <button type="button" className={[className, whiteLabel && styles.whiteAction].filter(Boolean).join(" ")} {...props}>
    <span className={styles.actionBubble} aria-hidden="true">
      <span className={styles.actionBubbleImage}><Image src={`/land/models/${model}.png`} alt="" width={400} height={250} unoptimized /></span>
      {iconBadge && <span className={[styles.actionOrb, styles[`actionOrb_${iconBadge}`]].join(" ")}>
        {iconBadge === "plus" && <svg viewBox="0 0 12 12"><path d="M6 2v8M2 6h8" /></svg>}
        {iconBadge === "pencil" && <svg viewBox="0 0 12 12"><path d="m2 8.8-.4 1.6 1.7-.4 6.1-6.1-1.3-1.3zM7.5 3.2l1.3 1.3" /></svg>}
        {iconBadge === "shopping" && <svg viewBox="0 0 12 12"><path d="M2 4h8l-.7 6H2.7zM4 4V3a2 2 0 0 1 4 0v1" /></svg>}
        {iconBadge === "animal" && <svg viewBox="0 0 12 12"><path d="M2 10c.2-2.1.6-4.2 2.1-5.4 1-.9 2.3-1.1 3.2-.7l1.1-1.6.8 2.1c.9.2 1.7.7 2.3 1.5l-1.1 1 1.6.7-1.8.7c-.2 1.6-1.4 2.7-3 2.7z" /><circle cx="7.7" cy="5.8" r=".35" fill="currentColor" stroke="none" /></svg>}
        {iconBadge === "prepare" && <svg viewBox="0 0 12 12"><path d="M8.5 2 6.5 7m-3.5 0h7M3.5 7v2m2-2v2m2-2v2" /></svg>}
        {iconBadge === "fertilizer" && <svg viewBox="0 0 12 12"><path d="M6 1.3S2.4 5.2 2.4 7.3a3.6 3.6 0 1 0 7.2 0C9.6 5.2 6 1.3 6 1.3Z" /><path d="M4.2 8.1c.7-.8 1.5-1 2.5-.8" /></svg>}
        {iconBadge === "harvest" && <svg viewBox="0 0 12 12"><path d="M8.5 2 6.5 7m-3.5 0h7M3.5 7v2m2-2v2m2-2v2" /></svg>}
      </span>}
    </span>
    <span>{children}</span>
  </button>;
}

function FourWayMoveIcon() {
  return <svg viewBox="0 0 64 64" focusable="false" aria-hidden="true">
    <circle cx="32" cy="32" r="29" />
    <circle cx="32" cy="32" r="22" />
    <path d="M32 27V13m0 0-7 7m7-7 7 7M32 37v14m0 0-7-7m7 7 7-7M27 32H13m0 0 7-7m-7 7 7 7M37 32h14m0 0-7-7m7 7-7 7" />
  </svg>;
}

function FarmTransformControl({ label, position, onStart, onMove, onEnd, onKeyDown }: {
  label: string;
  position: { x: number; y: number };
  onStart: (action: "move" | "rotate", event: ReactPointerEvent<HTMLButtonElement>) => void;
  onMove: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onEnd: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onKeyDown: (action: "move" | "rotate", event: ReactKeyboardEvent<HTMLButtonElement>) => void;
}) {
  return <div className={styles.transformControl} style={{ left: position.x, top: position.y }}>
    <button className={styles.rotateRing} type="button" aria-label={`Girar ${label} 360 grados`} title={`Girar ${label}`}
      onPointerDown={(event) => onStart("rotate", event)} onPointerMove={onMove} onPointerUp={onEnd} onPointerCancel={onEnd}
      onKeyDown={(event) => onKeyDown("rotate", event)}>
      <svg viewBox="0 0 80 80" focusable="false" aria-hidden="true">
        <path d="m67 35 6 6 3-8 M13 45 7 39 4 47" />
      </svg>
    </button>
    <button className={styles.moveOrb} type="button" aria-label={`Mover ${label}`} title={`Mover ${label}`}
      onPointerDown={(event) => onStart("move", event)} onPointerMove={onMove} onPointerUp={onEnd} onPointerCancel={onEnd}
      onKeyDown={(event) => onKeyDown("move", event)}><FourWayMoveIcon /></button>
    <span className={styles.transformLabel}>{label}</span>
  </div>;
}

function coordinateInsidePolygon(point: Coordinate, polygon: Coordinate[]) {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const [x, y] = polygon[index];
    const [previousX, previousY] = polygon[previous];
    const crosses = (y > point[1]) !== (previousY > point[1])
      && point[0] < ((previousX - x) * (point[1] - y)) / (previousY - y || Number.EPSILON) + x;
    if (crosses) inside = !inside;
  }
  return inside;
}

function measureFarm(farm: Farm, points: Coordinate[]) {
  if (points.length < 3) return null;
  const world = points.map((point) => toMeters(farm, point));
  const edgeEast = world[1][0] - world[0][0], edgeNorth = world[1][1] - world[0][1];
  const bearing = Math.atan2(edgeNorth, edgeEast) * 180 / Math.PI;
  const radians = -bearing * Math.PI / 180;
  const local = world.map(([east, north]) => [east * Math.cos(radians) - north * Math.sin(radians), east * Math.sin(radians) + north * Math.cos(radians)] as Coordinate);
  const width = Math.max(...local.map(([east]) => east)) - Math.min(...local.map(([east]) => east));
  const depth = Math.max(...local.map(([, north]) => north)) - Math.min(...local.map(([, north]) => north));
  return { width, depth, bearing };
}

function resourceRectangle(center: Coordinate, latitude: number): Coordinate[] {
  const halfWidth = 50, halfHeight = 16, corner = 8;
  const metersPerDegreeLat = 111_320;
  const metersPerDegreeLng = metersPerDegreeLat * Math.max(.15, Math.cos(latitude * Math.PI / 180));
  const offsets: Array<[number, number]> = [
    [-halfWidth + corner, -halfHeight], [halfWidth - corner, -halfHeight],
    [halfWidth, -halfHeight + corner], [halfWidth, halfHeight - corner],
    [halfWidth - corner, halfHeight], [-halfWidth + corner, halfHeight],
    [-halfWidth, halfHeight - corner], [-halfWidth, -halfHeight + corner],
  ];
  return offsets.map(([east, north]) => [center[0] + east / metersPerDegreeLng, center[1] + north / metersPerDegreeLat]);
}

function placementCenter(map: MapLibre): Coordinate {
  const canvas = map.getCanvas();
  const { lng, lat } = map.unproject([canvas.clientWidth / 2, canvas.clientHeight / 2]).wrap();
  return [lng, lat];
}

function isCoordinate(value: unknown): value is Coordinate {
  return Array.isArray(value) && value.length >= 2 && Number.isFinite(value[0]) && Number.isFinite(value[1]);
}

export function LandWorkspace({ map, menuAnchor, onCloseMenu, onPlacementLimitChange, onFocusLimitChange }: {
  map: ViewerMap | null;
  menuAnchor: HTMLElement | null;
  onCloseMenu: () => void;
  onPlacementLimitChange: (active: boolean) => void;
  onFocusLimitChange: (height: number | null) => void;
}) {
  const [land, setLand] = useState(emptyLand);
  const [loaded, setLoaded] = useState(false);
  const storageKeyRef = useRef(storageKey);
  const [walkthrough, setWalkthrough] = useState(false);
  const animalGuideActive = useRef(false);
  const [guideMission, setGuideMission] = useState<{ mission: FarmMissionId; key: string } | null>(null);
  const [tool, setTool] = useState<LandTool | null>(null);
  const [submenuPage, setSubmenuPage] = useState<SubmenuPage>("root");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [guidePicker, setGuidePicker] = useState<GuideCharacterId | null>(null);
  const [farmId, setFarmId] = useState("");
  const [farmSelectorOpen, setFarmSelectorOpen] = useState(false);
  const [selected, setSelected] = useState<Plot>();
  const [selectedAnimal, setSelectedAnimal] = useState<{ farmId: string; kind: LivestockBuild["id"] } | null>(null);
  const [site, setSite] = useState<GuidedSite>();
  const [practice, setPractice] = useState<{ action: "harvest" | "resize-plot" | "plant" | "inspect-crop"; id: string }>();
  const [mode, setMode] = useState<"guide-site" | "guide-plot" | "insert" | "build-animal" | "solar-place" | "add-lot" | "vertex" | "resource-draw" | "select-plot-vertex" | "farm-vertex" | "harvest" | "select-farm-lot" | "select-farm-upgrades" | "select-farm-animals" | "select-plant-lot" | "select-fertilizer-lot" | null>(null);
  const [solarDraft, setSolarDraft] = useState<(SolarInstallation & { farmId: string })>();
  const [focusedAsset, setFocusedAsset] = useState<FocusedAsset | null>(null);
  const [pendingFocusDelete, setPendingFocusDelete] = useState(false);
  const focusReturn = useRef<{ center: Coordinate; zoom: number; pitch: number; bearing: number } | null>(null);
  const focusActionsRef = useRef<HTMLElement>(null);
  const statusDialog = useRef<HTMLDialogElement>(null);
  const [mapAction, setMapAction] = useState<MapAction | null>(null);
  const [plantChoice, setPlantChoice] = useState<string | null>(null);
  const [plantMethod, setPlantMethod] = useState<Planting["method"]>("Semilla");
  const [harvestQuantity, setHarvestQuantity] = useState(50);
  const [farmVertexAction, setFarmVertexAction] = useState<number | null>(null);
  const [houseJoystick, setHouseJoystick] = useState<{ x: number; y: number } | null>(null);
  const [farmVertexPosition, setFarmVertexPosition] = useState<{ x: number; y: number } | null>(null);
  const [placementBlocked, setPlacementBlocked] = useState(false);
  const [placementStatus, setPlacementStatus] = useState("");
  const [farmWidth, setFarmWidth] = useState(100);
  const [farmDepth, setFarmDepth] = useState(100);
  const [editingFarmSize, setEditingFarmSize] = useState(false);
  const [farmSizeDraft, setFarmSizeDraft] = useState({ width: "100", depth: "100" });
  const [lotWidth, setLotWidth] = useState(20);
  const [lotDepth, setLotDepth] = useState(20);
  const [editingAssetSize, setEditingAssetSize] = useState(false);
  const [assetSizeDraft, setAssetSizeDraft] = useState({ width: "20", depth: "20" });
  const [confirmFarmDelete, setConfirmFarmDelete] = useState(false);
  const [pendingFarmRemoval, setPendingFarmRemoval] = useState(false);
  const [pendingLotRemoval, setPendingLotRemoval] = useState(false);
  const [animalBuild, setAnimalBuild] = useState<AnimalBuildOption | null>(null);
  const [resourceKind, setResourceKind] = useState<LandResource["kind"] | null>(null);
  const [vertex, setVertex] = useState(0);
  const [draft, setDraft] = useState<Coordinate[]>();
  const [farmDraft, setFarmDraft] = useState<Coordinate[]>();
  const [houseDraft, setHouseDraft] = useState<Coordinate>();
  const [farmEdit, setFarmEdit] = useState<{ farm: Farm; plots: Plot[] } | null>(null);
  const [terrainJoystick, setTerrainJoystick] = useState<{ x: number; y: number } | null>(null);
  const [size, setSize] = useState("");
  const [harvestIds, setHarvestIds] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [writeError, setWriteError] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const farmSelector = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLElement>(null);
  const submenu = useRef<HTMLElement>(null);
  const selectionMarkerRef = useRef<HTMLSpanElement>(null);
  const farmScene = useRef<ReturnType<typeof addFarmScene>>(null);
  const guideActionRef = useRef<"care" | null>(null);
  const farmDraftRef = useRef<Coordinate[] | undefined>(undefined);
  const plotDraftRef = useRef<Coordinate[] | undefined>(undefined);
  const houseDraftRef = useRef<Coordinate | undefined>(undefined);
  const farmDragVertex = useRef<number | null>(null);
  const farmDragTarget = useRef<"vertex" | "house" | "area" | null>(null);
  const farmDragAreaStart = useRef<Coordinate | null>(null);
  const farmDragAreaPointsStart = useRef<Coordinate[] | null>(null);
  const farmDragMoved = useRef(false);
  const farmDragStart = useRef<[number, number] | null>(null);
  const farmDragReset = useRef<number | null>(null);
  const transformGesture = useRef<{ pointerId: number; target: "farm" | "house"; action: "move" | "rotate";
    startX: number; startY: number; lastAngle: number; angleDelta: number; farm: Farm; plots: Plot[] } | null>(null);
  const hasFarms = land.farms.length > 0;
  const farm = land.farms.find((item) => item.id === farmId);
  const activeFarm = farm ?? land.farms[0];
  const practicePlot = practice && land.plots.find(item => item.id === practice.id && item.farmId === activeFarm?.id);
  const guideProgressKey = [activeFarm?.id, ...missionProgress(land, activeFarm).map(item => Number(item.complete))].join("/");
  const guideTarget = useMemo(() => guideMapTarget(land, activeFarm, guideMission?.key === guideProgressKey ? guideMission.mission : null, mode === "guide-plot" ? practicePlot?.id : undefined), [land, activeFarm, guideMission, guideProgressKey, mode, practicePlot]);
  const farmTransformVisible = mode === "farm-vertex" || focusedAsset?.kind === "farm";
  const editingFarm = farmTransformVisible && farmEdit && farm && farmEdit.farm.id === farm.id ? farmEdit.farm : farm;
  const proposedFarm = useMemo(() => editingFarm && farmDraft
    ? { ...editingFarm, boundary: farmDraft, houseLocation: houseDraft ?? editingFarm.houseLocation }
    : undefined, [editingFarm, farmDraft, houseDraft]);
  const workingLand = useMemo(() => farmEdit && proposedFarm && farmTransformVisible
    ? { ...land, farms: land.farms.map((item) => item.id === proposedFarm.id ? proposedFarm : item), plots: farmEdit?.plots ?? land.plots }
    : land, [land, farmEdit, proposedFarm, farmTransformVisible]);
  const farmEditCutsLots = mode === "farm-vertex" && proposedFarm
    ? workingLand.plots.some((plot) => plot.farmId === proposedFarm.id && !farmContainsFootprint(proposedFarm, plot.points))
    : false;
  const farmEditCutsAnimals = mode === "farm-vertex" && proposedFarm
    ? proposedFarm.structures?.some((structure) => !farmContainsFootprint(proposedFarm, animalStructureFootprint(proposedFarm, structure))) ?? false
    : false;
  const farmEditCutsSolar = mode === "farm-vertex" && proposedFarm
    ? proposedFarm.solarInstallations?.some(item => item.mount === "ground" && !farmContainsFootprint(proposedFarm, solarFootprint(proposedFarm, item.location, item.width, item.depth))) ?? false
    : false;
  const farmEditCutsAreas = farmEditCutsLots || farmEditCutsAnimals || farmEditCutsSolar;
  const farmMeasurements = proposedFarm && farmDraft ? measureFarm(proposedFarm, farmDraft) : null;
  const farmEditSizeError = farmMeasurements && (!Number.isFinite(farmMeasurements.width + farmMeasurements.depth)
    || farmMeasurements.width < 20 || farmMeasurements.depth < 20 || farmMeasurements.width > 10_000 || farmMeasurements.depth > 10_000)
    ? "El terreno debe medir entre 20 y 10.000 m de ancho y de largo." : "";
  const farmEditOverlaps = proposedFarm ? land.farms.some((item) => item.id !== proposedFarm.id && farmsIntersect(proposedFarm, item)) : false;
  const farmEditHouseError = proposedFarm
    ? farmHousePlacementError(proposedFarm, houseDraft ?? proposedFarm.houseLocation ?? proposedFarm.center, workingLand.plots)
    : "";
  const farmEditWarning = farmEditCutsLots
    ? "No puedes recortar los lotes que ya tienes montados. Primero elimina el lote."
    : farmEditCutsAnimals ? "No puedes recortar las áreas de animales que ya tienes montadas. Primero modifica o elimina el área animal."
      : farmEditCutsSolar ? "No puedes recortar un área solar instalada. Modifica sus dimensiones o ubicación primero."
      : farmEditOverlaps ? "La finca no puede superponerse a otra finca."
        : farmEditSizeError || farmEditHouseError;
  const farmEditInvalid = farmEditCutsAreas || farmEditOverlaps || Boolean(farmEditSizeError || farmEditHouseError);
  const houseJoystickOpen = houseJoystick !== null;
  const selectingMapTarget = mode === "guide-site" || mode === "guide-plot" || mode === "select-farm-lot" || mode === "select-farm-upgrades" || mode === "select-farm-animals"
    || mode === "select-plant-lot" || mode === "select-fertilizer-lot"
    || mode === "select-plot-vertex" || mode === "harvest";
  const plantingLots = land.plots.filter((plot) => plot.prepared && !plot.crop && !plot.harvested);
  const plantedLots = land.plots.filter((plot) => plot.crop && !plot.harvested);
  const harvestLots = plantedLots.filter((plot) => harvestIds.includes(plot.id));
  const inventory = land.harvests.filter((item) => !item.sold);
  const completedExports = land.harvests.filter((item) => item.sold);
  const storedByCrop = inventory.reduce<Record<string, number>>((totals, harvest) => {
    totals[harvest.crop] = (totals[harvest.crop] ?? 0) + harvest.kg;
    return totals;
  }, {});
  const storedKg = inventory.reduce((total, harvest) => total + harvest.kg, 0);
  const income = land.movements.reduce((sum, item) => sum + Math.max(0, item.amount), 0);
  const expenses = land.movements.reduce((sum, item) => sum - Math.min(0, item.amount), 0);

  useEffect(() => { farmDraftRef.current = farmDraft; }, [farmDraft]);
  useEffect(() => { plotDraftRef.current = draft; }, [draft]);
  useEffect(() => { houseDraftRef.current = houseDraft; }, [houseDraft]);

  useEffect(() => {
    if (!farmSelectorOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (!farmSelector.current?.contains(event.target as Node)) setFarmSelectorOpen(false);
    };
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFarmSelectorOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeEscape);
    };
  }, [farmSelectorOpen]);

  const closeMapFocus = useCallback(() => {
    setSite(undefined);
    setPractice(undefined);
    animalGuideActive.current = false;
    setFocusedAsset(null);
    setPendingFocusDelete(false);
    const previous = focusReturn.current;
    focusReturn.current = null;
    onFocusLimitChange(null);
    if (map && previous) {
      const native = map as unknown as MapLibre;
      const target = new LngLat(previous.center[0], previous.center[1]);
      const { zoom } = native.calculateCameraOptionsFromTo(target, 450 / Math.cos(previous.pitch * Math.PI / 180), target, 0);
      native.flyTo({ ...previous, zoom: typeof zoom === "number" ? Math.min(native.getMaxZoom(), zoom) : previous.zoom, duration: 650 });
    }
  }, [map, onFocusLimitChange]);

  const openMapFocus = useCallback((asset: FocusedAsset) => {
    if (!map) return;
    const native = map as unknown as MapLibre;
    if (!focusReturn.current) {
      const location = native.getCenter();
      focusReturn.current = { center: [location.lng, location.lat], zoom: native.getZoom(),
        pitch: native.getPitch(), bearing: native.getBearing() };
    }
    const owner = land.farms.find((item) => item.id === asset.farmId);
    setFocusedAsset(asset);
    if (asset.kind === "farm" && owner) {
      setFarmEdit({ farm: owner, plots: land.plots });
      setFarmDraft(farmBoundary(owner));
      setHouseDraft(owner.houseLocation ?? owner.center);
    }
    setPendingFocusDelete(false);
    setMessage("");
    const detailedAsset = asset.kind === "animal" || asset.kind === "plot";
    onFocusLimitChange(detailedAsset ? 70 : 80);
    const target = new LngLat(asset.center[0], asset.center[1]);
    const pitch = 50;
    const focusHeight = asset.kind === "farm" && owner
      ? Math.max(180, Math.max(owner.width ?? 100, owner.depth ?? 100) * 2.5)
      : asset.kind === "house" ? 150 : detailedAsset ? 92 : 110;
    const { zoom } = native.calculateCameraOptionsFromTo(target, focusHeight / Math.cos(pitch * Math.PI / 180), target, 0);
    const compactViewport = native.getCanvas().clientWidth < 620;
    native.flyTo({ center: asset.center, zoom: typeof zoom === "number" ? Math.min(native.getMaxZoom(), zoom) : native.getMaxZoom(), pitch,
      offset: compactViewport ? [Math.min(56, native.getCanvas().clientWidth * .16), Math.min(56, native.getCanvas().clientHeight * .12)] : [0, 0],
      duration: 750 });
  }, [map, onFocusLimitChange, land.farms, land.plots]);

  const enterSite = useCallback((target: GuidedSite) => {
    setMode(null);
    setFarmId(target.asset.farmId);
    animalGuideActive.current = target.action === "animal";
    openMapFocus(target.asset);
  }, [openMapFocus]);

  const focusPlot = useCallback((plot: Plot) => {
    setSelected(plot);
    setFarmId(plot.farmId);
    setMode(null);
    const center = plot.points.reduce<Coordinate>((sum, p) =>
      [sum[0] + p[0] / plot.points.length, sum[1] + p[1] / plot.points.length], [0, 0]);
    openMapFocus({ kind: "plot", id: plot.id, farmId: plot.farmId,
      title: plot.crop && !plot.harvested ? plot.crop.toLocaleUpperCase("es-CO") : "LOTE PARA SIEMBRA",
      center, points: plot.points });
  }, [openMapFocus]);

  useEffect(() => {
    if (!focusedAsset) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !statusDialog.current?.open) closeMapFocus();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [focusedAsset, closeMapFocus]);

  useEffect(() => {
    if (!mode || !focusedAsset) return;
    const frame = requestAnimationFrame(() => {
      setFocusedAsset(null);
      focusReturn.current = null;
      onFocusLimitChange(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [mode, focusedAsset, onFocusLimitChange]);

  useEffect(() => () => onFocusLimitChange(null), [onFocusLimitChange]);

  useEffect(() => {
    if (!map || !focusedAsset) return;
    const native = map as unknown as MapLibre;
    const menu = focusActionsRef.current;
    if (!menu) return;
    const update = () => {
      const canvas = native.getCanvas();
      const width = menu.offsetWidth, height = menu.offsetHeight;
      let scale = Math.max(.62, Math.min(1.1, 1.1 * 2 ** ((native.getZoom() - 17.5) * .2)));
      const projected = focusedAsset.points.map((coordinate) => native.project(coordinate));
      const bounds = projected.reduce((result, item) => ({
        left: Math.min(result.left, item.x), right: Math.max(result.right, item.x),
        top: Math.min(result.top, item.y), bottom: Math.max(result.bottom, item.y),
      }), { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity });
      const assetInView = bounds.right >= 0 && bounds.left <= canvas.clientWidth
        && bounds.bottom >= 0 && bounds.top <= canvas.clientHeight;
      menu.style.visibility = assetInView ? "visible" : "hidden";
      if (!assetInView) return;
      let scaledWidth = width * scale, scaledHeight = height * scale;
      const rightSpace = canvas.clientWidth - bounds.right - 16;
      const leftSpace = bounds.left - 16;
      if (Math.max(rightSpace, leftSpace) < scaledWidth && Math.max(rightSpace, leftSpace) > width * .46) {
        scale = Math.max(.46, Math.min(scale, Math.max(rightSpace, leftSpace) / width));
        scaledWidth = width * scale;
        scaledHeight = height * scale;
      }
      menu.style.setProperty("--focus-menu-scale", String(scale));
      const safeTop = 75, safeBottom = 45;
      const overlapsAsset = (left: number, top: number, boxWidth: number, boxHeight: number) =>
        left < bounds.right + 8 && left + boxWidth > bounds.left - 8
        && top < bounds.bottom + 8 && top + boxHeight > bounds.top - 8;
      const preferredLeft = bounds.left - scaledWidth - 8;
      const anchorBottom = bounds.top + Math.min((bounds.bottom - bounds.top) * .25, 32);
      const preferredTop = anchorBottom - scaledHeight;
      const sideTop = Math.max(safeTop, Math.min(preferredTop, canvas.clientHeight - scaledHeight - safeBottom));
      const rightFits = bounds.right + 8 + scaledWidth <= canvas.clientWidth - 8;
      const leftFits = bounds.left - 8 - scaledWidth >= 8;
      let left: number;
      let top: number;
      if (preferredLeft + scaledWidth <= canvas.clientWidth - 8
        && preferredTop >= safeTop && preferredTop + scaledHeight <= canvas.clientHeight - safeBottom
        && !overlapsAsset(preferredLeft, preferredTop, scaledWidth, scaledHeight)) {
        left = preferredLeft;
        top = preferredTop;
      } else if (leftFits) {
        left = bounds.left - scaledWidth - 8;
        top = sideTop;
      } else if (rightFits) {
        left = bounds.right + 8;
        top = sideTop;
      } else {
        const horizontal = Math.max(8, Math.min(bounds.left, canvas.clientWidth - scaledWidth - 8));
        const below = bounds.bottom + 8;
        const above = bounds.top - scaledHeight - 8;
        left = horizontal;
        if (below + scaledHeight <= canvas.clientHeight - safeBottom) top = below;
        else if (above >= safeTop) top = above;
        else {
          // On a tight view, clamp the controls to the visible edge.
          left = Math.max(8, Math.min(bounds.left, canvas.clientWidth - scaledWidth - 8));
          top = Math.max(safeTop, Math.min(bounds.bottom + 8, canvas.clientHeight - scaledHeight - safeBottom));
        }
      }
      menu.style.left = left + (width - scaledWidth) / 2 + "px";
      menu.style.top = top + (height - scaledHeight) / 2 + "px";
    };
    native.on("move", update);
    native.on("resize", update);
    native.on("zoom", update);
    native.on("rotate", update);
    update();
    return () => { native.off("move", update); native.off("resize", update); native.off("zoom", update); native.off("rotate", update); };
  }, [map, focusedAsset, pendingFocusDelete, message]);

  useEffect(() => {
    if (!map || (mode !== "farm-vertex" && mode !== "vertex" && mode !== "resource-draw")) return;
    const native = map as unknown as MapLibre;
    const setCursor = (cursor: string) => { native.getCanvas().style.cursor = cursor; };
    const getVertices = () => mode === "farm-vertex" ? farmDraftRef.current : plotDraftRef.current;
    const setVertices = (points: Coordinate[] | undefined) => mode === "farm-vertex" ? setFarmDraft(points) : setDraft(points);
    const onDown = (event: MapMouseEvent) => {
      if ("button" in event.originalEvent && (event.originalEvent as MouseEvent).button !== 0) return;
      const vertices = getVertices();
      if (!vertices?.length) return;
      if (mode === "farm-vertex" && farm) {
        const house = native.project(houseDraftRef.current ?? farm.houseLocation ?? farm.center);
        if (Math.hypot(event.point.x - house.x, event.point.y - house.y) <= 28) {
          farmDragTarget.current = "house";
          farmDragVertex.current = null;
          farmDragMoved.current = false;
          farmDragStart.current = [event.point.x, event.point.y];
          setHouseJoystick({ x: house.x, y: house.y });
          setFarmVertexAction(null);
          native.dragPan.disable();
          setCursor("grabbing");
          event.preventDefault();
          return;
        }
      }
      const nearest = vertices.map((position, index) => ({ index, screen: native.project(position) }))
        .map(({ index, screen }) => ({ index, distance: Math.hypot(event.point.x - screen.x, event.point.y - screen.y) }))
        .sort((a, b) => a.distance - b.distance)[0];
      if ((!nearest || nearest.distance > 18) && mode === "resource-draw" && coordinateInsidePolygon([event.lngLat.wrap().lng, event.lngLat.lat], vertices)) {
        farmDragTarget.current = "area";
        farmDragVertex.current = null;
        farmDragMoved.current = false;
        farmDragStart.current = [event.point.x, event.point.y];
        farmDragAreaStart.current = [event.lngLat.wrap().lng, event.lngLat.lat];
        farmDragAreaPointsStart.current = vertices.slice();
        native.dragPan.disable();
        setCursor("grab");
        event.preventDefault();
        return;
      }
      if ((!nearest || nearest.distance > 18) && mode === "vertex" && farm && farmContainsPoint({ ...farm, boundary: vertices }, [event.lngLat.wrap().lng, event.lngLat.lat])) {
        farmDragTarget.current = "area";
        farmDragVertex.current = null;
        farmDragMoved.current = false;
        farmDragStart.current = [event.point.x, event.point.y];
        farmDragAreaStart.current = [event.lngLat.wrap().lng, event.lngLat.lat];
        farmDragAreaPointsStart.current = vertices.slice();
        native.dragPan.disable();
        setCursor("grab");
        event.preventDefault();
        return;
      }
      if (!nearest || nearest.distance > 18) return;
      farmDragVertex.current = nearest.index;
      farmDragTarget.current = "vertex";
      farmDragMoved.current = false;
      farmDragStart.current = [event.point.x, event.point.y];
      setVertex(nearest.index);
      setFarmVertexAction(null);
      setFarmVertexPosition(null);
      native.dragPan.disable();
      setCursor("grabbing");
      event.preventDefault();
    };
    const onMove = (event: MapMouseEvent) => {
      if (farmDragTarget.current === "house" && farm) {
        const start = farmDragStart.current;
        if (start && Math.hypot(event.point.x - start[0], event.point.y - start[1]) > 2) farmDragMoved.current = true;
        const point: Coordinate = [event.lngLat.wrap().lng, event.lngLat.lat];
        setHouseDraft(point);
        setHouseJoystick(native.project(point));
        farmScene.current?.update(land.farms, land.plots, undefined, { farmId: farm.id, location: point });
        setCursor("grabbing");
        event.preventDefault();
        return;
      }
      if (farmDragTarget.current === "area" && farmDragAreaStart.current && farmDragAreaPointsStart.current) {
        const start = farmDragStart.current;
        if (start && Math.hypot(event.point.x - start[0], event.point.y - start[1]) > 2) farmDragMoved.current = true;
        const current: Coordinate = [event.lngLat.wrap().lng, event.lngLat.lat];
        const deltaLng = current[0] - farmDragAreaStart.current[0];
        const deltaLat = current[1] - farmDragAreaStart.current[1];
        const moved = farmDragAreaPointsStart.current.map(([lng, lat]) => [lng + deltaLng, lat + deltaLat] as Coordinate);
        if (mode === "vertex" && farm && !farmContainsFootprint(farm, moved)) {
          setMessage("Mantén el área dentro del perímetro de la finca.");
          return;
        }
        setVertices(moved);
        const center = moved.reduce(([lng, lat], [x, y]) => [lng + x / moved.length, lat + y / moved.length], [0, 0] as Coordinate);
        setHouseJoystick(native.project(center));
        setCursor("grabbing");
        event.preventDefault();
        return;
      }
      const index = farmDragVertex.current;
      if (index === null) {
        const vertices = getVertices();
        const nearest = vertices?.map((position) => native.project(position))
          .map((screen) => Math.hypot(event.point.x - screen.x, event.point.y - screen.y))
          .sort((a, b) => a - b)[0] ?? Infinity;
        const insideArea = mode === "vertex" && farm && vertices
          ? farmContainsPoint({ ...farm, boundary: vertices }, [event.lngLat.wrap().lng, event.lngLat.lat])
          : mode === "resource-draw" && vertices
            ? coordinateInsidePolygon([event.lngLat.wrap().lng, event.lngLat.lat], vertices)
            : false;
        setCursor(nearest <= 18 || insideArea ? "grab" : "");
        return;
      }
      const start = farmDragStart.current;
      if (start && Math.hypot(event.point.x - start[0], event.point.y - start[1]) > 2) farmDragMoved.current = true;
      const point: Coordinate = [event.lngLat.wrap().lng, event.lngLat.lat];
      setVertices(getVertices()?.map((position, item) => item === index ? point : position));
    };
    const onUp = () => {
      if (farmDragTarget.current === null) return;
      farmDragVertex.current = null;
      farmDragTarget.current = null;
      farmDragStart.current = null;
      farmDragAreaStart.current = null;
      farmDragAreaPointsStart.current = null;
      native.dragPan.enable();
      setCursor("");
      if (farmDragMoved.current) {
        if (farmDragReset.current !== null) window.clearTimeout(farmDragReset.current);
        farmDragReset.current = window.setTimeout(() => { farmDragMoved.current = false; farmDragReset.current = null; }, 180);
      }
    };
    native.on("mousedown", onDown);
    native.on("mousemove", onMove);
    native.on("mouseup", onUp);
    native.on("touchstart", onDown);
    native.on("touchmove", onMove);
    native.on("touchend", onUp);
    return () => {
      native.off("mousedown", onDown);
      native.off("mousemove", onMove);
      native.off("mouseup", onUp);
      native.off("touchstart", onDown);
      native.off("touchmove", onMove);
      native.off("touchend", onUp);
      if (farmDragTarget.current !== null) native.dragPan.enable();
      farmDragVertex.current = null;
      farmDragTarget.current = null;
      farmDragStart.current = null;
      farmDragAreaStart.current = null;
      farmDragAreaPointsStart.current = null;
      if (farmDragReset.current !== null) window.clearTimeout(farmDragReset.current);
      setCursor("");
    };
  }, [map, mode, farm, land.farms, land.plots]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const session = walkthroughStorage(window.location.search, window.location.hostname);
        storageKeyRef.current = session.key;
        setWalkthrough(session.preview);
        if (!session.preview) localStorage.removeItem(previousStorageKey);
        if (session.reset) {
          localStorage.removeItem(session.key);
          window.history.replaceState(window.history.state, "", `${window.location.pathname}?${session.search}${window.location.hash}`);
        }
        const raw = localStorage.getItem(session.key);
        if (raw) {
          const saved = JSON.parse(raw) as Land;
          const farms = (saved.farms ?? []).filter((item) => isCoordinate(item.center)).map((item) => ({
            ...item,
            name: item.name.replace(/^Granja (?=\d+$)/, "Finca "),
            houseLocation: isCoordinate(item.houseLocation) ? item.houseLocation : undefined,
            structures: (item.structures ?? []).filter((building) => isCoordinate(building.location)).map((building) => ({
              ...building,
              points: building.points?.length && building.points.length >= 3 && building.points.every(isCoordinate)
                ? building.points : animalStructureFootprint(item, building),
            })),
            solarInstallations: (item.solarInstallations ?? []).filter((installation) => isCoordinate(installation.location)
              && (installation.mount === "ground" || installation.mount === "roof") && Number.isFinite(installation.width)
              && Number.isFinite(installation.depth) && Number.isInteger(installation.count)),
          }));
          const farmIds = new Set(farms.map((item) => item.id));
          const plots = (saved.plots ?? []).filter((plot) => farmIds.has(plot.farmId) && Array.isArray(plot.points) && plot.points.length >= 3 && plot.points.every(isCoordinate))
            .map((plot) => plot.harvested ? { ...plot, prepared: true, crop: undefined, harvested: false, planting: undefined, fertilizer: undefined } : { ...plot, prepared: true });
          const resources = (Array.isArray(saved.resources) ? saved.resources : []).filter((item) => (item.kind === "forest" || item.kind === "water")
            && typeof item.name === "string" && Array.isArray(item.points) && item.points.length >= 3 && item.points.every(isCoordinate));
          const animalProduction = (Array.isArray(saved.animalProduction) ? saved.animalProduction : [])
            .filter(event => farmIds.has(event.farmId) && ["milk", "beef", "eggs", "chicken", "pork"].includes(event.product) && Number.isFinite(Date.parse(event.at)));
          setLand({ ...emptyLand, ...saved, farms, plots, resources, animalProduction });
          setFarmId((current) => current || farms[0]?.id || "");
        }
      } catch {
        setWriteError(true);
      }
      setLoaded(true);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setLand(current => reconcileMissions(current));
    });
    return () => { cancelled = true; };
  }, [land, loaded]);

  useEffect(() => {
    if (!loaded || writeError) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        localStorage.setItem(storageKeyRef.current, JSON.stringify(land));
      } catch {
        setWriteError(true);
      }
    });
    return () => { cancelled = true; };
  }, [land, loaded, writeError]);

  useEffect(() => {
    const native = dialog.current;
    if (panel && native && !native.open) native.showModal();
  }, [panel]);

  useLayoutEffect(() => {
    if (!tool) return;
    const menu = submenu.current;
    const button = dock.current?.querySelector('button[aria-expanded="true"]');
    const container = menu?.offsetParent;
    if (!menu || !button || !container) return;
    const position = () => {
      const anchor = button.getBoundingClientRect();
      const viewer = container.getBoundingClientRect();
      const edge = 12;
      const safeTop = Math.min(72, Math.floor(viewer.height / 3));
      const preferredWidth = Math.min(190, Math.max(0, viewer.width - edge * 2));
      const left = Math.max(edge, Math.min(anchor.right - viewer.left + 9, viewer.width - edge - preferredWidth));
      menu.style.left = left + "px";
      const label = button.querySelector("small");
      if (label) menu.style.setProperty("--land-tool-label-size", getComputedStyle(label).fontSize);
      menu.style.maxWidth = Math.max(0, viewer.width - left - edge) + "px";
      menu.style.setProperty("--land-menu-room", Math.max(0, viewer.height - safeTop - edge) + "px");
      const bottom = viewer.bottom - edge;
      const menuHeight = menu.offsetHeight;
      const lastLotAction = tool === "lot" && submenuPage === "root"
        ? menu.querySelector<HTMLElement>(":scope > button:last-of-type") : null;
      const lastLotCenter = lastLotAction
        ? lastLotAction.getBoundingClientRect().top + lastLotAction.offsetHeight / 2 - menu.getBoundingClientRect().top : null;
      const top = lastLotCenter !== null ? anchor.top + anchor.height / 2 - lastLotCenter
        : anchor.top + menuHeight <= bottom ? anchor.top : anchor.bottom - menuHeight;
      menu.style.top = Math.max(safeTop, Math.min(top - viewer.top, bottom - viewer.top - menuHeight)) + "px";
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(menu);
    observer.observe(button);
    observer.observe(container);
    window.addEventListener("resize", position);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
    };
  }, [tool, submenuPage]);

  useEffect(() => {
    if (!map || map.getSource(sourceId)) return;
    map.addSource(sourceId, { type: "geojson", data: landFeatures(emptyLand) });
    map.addLayer({ id: sourceId + "-fill", type: "fill", source: sourceId, filter: ["all", ["!=", ["get", "kind"], "grid"], ["!=", ["get", "kind"], "farm-grid"]],
      paint: { "fill-color": ["match", ["get", "kind"], "farm", "#6d7020", "animal", "#412b19", "plot", "#d8c49f", "prepared", "#b78b5e", "crop", "#76a84a", "resource-forest", "#3c6336", "resource-water", "#267d9b", "resource-draft-forest", "#7ac56a", "resource-draft-water", "#63c9e8", "selected", "#8edfff", ["draft", "harvest"], "#ffcb70", "#bedb95"],
        "fill-opacity": ["match", ["get", "kind"], "farm", .2, "animal", 1, "plot", .58, "prepared", .62, "crop", .62, "resource-forest", .46, "resource-water", .42, "resource-draft-forest", .3, "resource-draft-water", .3, "selected", .16, "draft", .32, "harvest", .32, .32] } });
    map.addLayer({ id: sourceId + "-farm-grid", type: "line", source: sourceId, filter: ["==", ["get", "kind"], "farm-grid"],
      paint: { "line-color": "#d2c69a", "line-width": .65, "line-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0, 18, .1] } });
    map.addLayer({ id: sourceId + "-outline", type: "line", source: sourceId, filter: ["all", ["!=", ["get", "kind"], "grid"], ["!=", ["get", "kind"], "farm-grid"]],
      paint: { "line-color": ["match", ["get", "kind"], "farm", "#eab15d", "animal", "#bd8a52", "resource-forest", "#92c87a", "resource-water", "#79d7ec", "resource-draft-forest", "#b4f3a2", "resource-draft-water", "#9aeaff", "selected", "#8edfff", ["draft", "harvest"], "#ffcb70", "#d1ec9c"], "line-width": ["case", ["==", ["get", "kind"], "farm"], 1.8, ["==", ["get", "kind"], "animal"], 2.2, 1.8] } });
    map.addLayer({ id: sourceId + "-vertices", type: "circle", source: sourceId, filter: ["==", ["get", "kind"], "vertex"],
      paint: { "circle-color": "#ffcb70", "circle-radius": 4, "circle-stroke-color": "#1b2227", "circle-stroke-width": 1 } });
    map.addLayer({ id: sourceId + "-farm-vertices", type: "circle", source: sourceId, filter: ["==", ["get", "kind"], "farm-vertex"],
      paint: { "circle-color": "#82d8ff", "circle-radius": 6, "circle-stroke-color": "#10222c", "circle-stroke-width": 1.5 } });
    map.addSource(placementSource, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({ id: placementSource + "-fill", type: "fill", source: placementSource,
      paint: { "fill-color": ["match", ["get", "kind"], "blocked", "#ff5c5c", "lot-placement", "#d8c49f", "#8deaff"],
        "fill-opacity": ["match", ["get", "kind"], "lot-placement", .64, "blocked", .2, .16] } });
    map.addLayer({ id: placementSource + "-line", type: "line", source: placementSource,
      paint: { "line-color": ["match", ["get", "kind"], "blocked", "#ff5c5c", "lot-placement", "#d0b891", "#8deaff"],
        "line-width": ["case", ["==", ["get", "kind"], "grid"], .8, 2.2], "line-opacity": .88 } });
    map.addSource(dimensionSource, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({ id: dimensionSource + "-labels", type: "symbol", source: dimensionSource,
      layout: { "text-field": ["get", "distance"], "text-font": ["Open Sans Semibold"], "text-size": 12,
        "text-allow-overlap": true, "text-ignore-placement": true, "text-pitch-alignment": "viewport",
        "text-rotation-alignment": "viewport", "text-offset": [0, -1] },
      paint: { "text-color": "#b9efff", "text-halo-color": "#10222c", "text-halo-width": 2.5 } });
    map.addSource(focusSource, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({ id: focusSource + "-outline", type: "line", source: focusSource,
      paint: { "line-color": "#9deaff", "line-width": 3, "line-opacity": .95, "line-dasharray": [2, 1] } });
  }, [map]);

  useEffect(() => {
    map?.getSource(sourceId)?.setData?.(landFeatures(workingLand, mode === "harvest" || mode === "select-plot-vertex" ? undefined : selected, draft, harvestIds, farmDraft, mode === "resource-draw" ? resourceKind ?? undefined : undefined));
  }, [map, workingLand, selected, draft, mode, harvestIds, farmDraft, resourceKind]);

  useEffect(() => {
    const points = mode === "farm-vertex" ? farmDraft : mode === "vertex" || mode === "resource-draw" ? draft : undefined;
    const features = points && farm ? points.map((point, index) => {
      const next = points[(index + 1) % points.length];
      const [east, north] = toMeters(farm, point);
      const [nextEast, nextNorth] = toMeters(farm, next);
      const meters = Math.hypot(nextEast - east, nextNorth - north);
      return { type: "Feature", properties: { distance: `${Number(meters.toFixed(1)).toLocaleString("es-CO")} m` },
        geometry: { type: "Point", coordinates: [(point[0] + next[0]) / 2, (point[1] + next[1]) / 2] } };
    }) : [];
    map?.getSource(dimensionSource)?.setData?.({ type: "FeatureCollection", features });
  }, [map, mode, farm, farmDraft, draft]);

  useEffect(() => {
    map?.getSource(focusSource)?.setData?.({ type: "FeatureCollection", features: focusedAsset ? [{
      type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[...focusedAsset.points, focusedAsset.points[0]]] },
    }] : [] });
  }, [map, focusedAsset]);

  useEffect(() => {
    if (!map) return;
    const layer = addFarmScene(map as unknown as MapLibre);
    farmScene.current = layer;
    return () => {
      layer.dispose();
      farmScene.current = null;
    };
  }, [map]);

  const editingLandscape = mode === "insert" || mode === "farm-vertex" || mode === "resource-draw" || Boolean(farmEdit && farmTransformVisible);
  useEffect(() => {
    if (!map) return;
    farmScene.current?.setEditingLandscape(editingLandscape);
    reserveLandscape(map as unknown as MapLibre, land.farms, land.resources, editingLandscape);
  }, [map, land.farms, land.resources, editingLandscape]);

  useEffect(() => {
    farmScene.current?.update(workingLand.farms, workingLand.plots);
  }, [map, workingLand]);

  useEffect(() => {
    farmScene.current?.updateResources(land.resources);
  }, [map, land.resources]);

  useEffect(() => {
    if (!map || !loaded || !land.farms.some((item) => !item.relief)) return;
    const native = map as unknown as MapLibre;
    const hydrateRelief = () => {
      const reliefByFarm = new Map<string, NonNullable<Land["farms"][number]["relief"]>>();
      for (const item of land.farms) {
        if (item.relief || !native.getBounds().contains(item.center)) continue;
        const relief = readFarmRelief(native, item.center, item.width ?? 100, item.depth ?? 100, item.bearing ?? 0);
        if (relief) reliefByFarm.set(item.id, relief);
      }
      if (!reliefByFarm.size) return;
      setLand((current) => ({ ...current, farms: current.farms.map((item) => {
        const relief = reliefByFarm.get(item.id);
        return !item.relief && relief ? { ...item, relief } : item;
      }) }));
    };
    hydrateRelief();
    native.on("idle", hydrateRelief);
    return () => { native.off("idle", hydrateRelief); };
  }, [map, loaded, land.farms]);

  useEffect(() => {
    if (!map || (mode !== "insert" && mode !== "add-lot" && mode !== "build-animal" && mode !== "solar-place")) return;
    const native = map as unknown as MapLibre;
    let frame = 0;
    const update = () => {
      frame = 0;
      const point = placementCenter(native);
      let blocked = false;
      if (mode === "insert") {
        blocked = land.farms.some((item) => farmsOverlap(item, point, farmWidth, farmDepth, native.getBearing()));
        map.getSource(placementSource)?.setData?.(farmPlacementFeatures(point, blocked, farmWidth, farmDepth, native.getBearing()));
      } else if (farm) {
        if (mode === "add-lot") {
          const candidate = plotAt(farm, point, land.plots.filter((plot) => plot.farmId === farm.id).length + 1, lotWidth, lotDepth);
          const error = validatePlot(farm, candidate, candidate.points, land.plots)
            || (!farmBoundaryClearance(farm, candidate.points) ? "Deja 5 m entre el lote y el borde de la finca." : "");
          blocked = Boolean(error);
          setPlacementStatus(error);
          map.getSource(placementSource)?.setData?.(lotPlacementFeatures(farm, point, blocked, lotWidth, lotDepth));
        } else if (mode === "solar-place" && solarDraft) {
          const candidate = { ...solarDraft, location: point, mount: "ground" as const };
          const error = solarInstallationError(farm, land, candidate);
          blocked = Boolean(error);
          setPlacementStatus(error);
          map.getSource(placementSource)?.setData?.(footprintPlacementFeatures(farm, point, blocked, solarDraft.width, solarDraft.depth));
        } else if (animalBuild) {
          const error = farmStructureError(farm, point, land.plots, animalBuild);
          blocked = Boolean(error);
          setPlacementStatus(error);
          map.getSource(placementSource)?.setData?.(footprintPlacementFeatures(farm, point, blocked, animalBuild.width, animalBuild.depth));
        } else {
          blocked = true;
          map.getSource(placementSource)?.setData?.({ type: "FeatureCollection", features: [] });
        }
      } else {
        blocked = true;
        map.getSource(placementSource)?.setData?.({ type: "FeatureCollection", features: [] });
      }
      setPlacementBlocked(blocked);
      if (mode === "build-animal" && animalBuild && farm) {
        farmScene.current?.update(land.farms, land.plots, { build: animalBuild, location: point, blocked, farmId: farm.id });
      }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    native.on("move", schedule);
    native.on("resize", schedule);
    native.on("rotate", schedule);
    return () => {
      native.off("move", schedule);
      native.off("resize", schedule);
      native.off("rotate", schedule);
      if (frame) cancelAnimationFrame(frame);
      map.getSource(placementSource)?.setData?.({ type: "FeatureCollection", features: [] });
        farmScene.current?.update(land.farms, land.plots);
    };
  }, [map, mode, land, land.farms, land.plots, farm, farmWidth, farmDepth, lotWidth, lotDepth, animalBuild, solarDraft, houseDraft]);

  useEffect(() => {
    if (mode === "insert" || mode === "add-lot" || mode === "build-animal" || mode === "solar-place") return () => onPlacementLimitChange(false);
  }, [mode, onPlacementLimitChange]);

  useEffect(() => {
    if (!map || !farmTransformVisible || !editingFarm || !farmDraft?.length) return;
    const native = map as unknown as MapLibre;
    const update = () => {
      const house = native.project(houseDraftRef.current ?? editingFarm.houseLocation ?? editingFarm.center);
      const terrain = native.project([(farmDraft[0][0] + farmDraft[1][0]) / 2, (farmDraft[0][1] + farmDraft[1][1]) / 2]);
      setHouseJoystick((current) => !current || current.x !== house.x || current.y !== house.y ? { x: house.x, y: house.y } : current);
      setTerrainJoystick((current) => !current || current.x !== terrain.x || current.y !== terrain.y ? { x: terrain.x, y: terrain.y } : current);
    };
    native.on("move", update);
    native.on("rotate", update);
    native.on("resize", update);
    update();
    return () => {
      native.off("move", update);
      native.off("rotate", update);
      native.off("resize", update);
    };
  }, [map, farmTransformVisible, editingFarm, farmDraft, houseDraft]);

  useEffect(() => {
    if (!map || mode !== "vertex" || !draft || !houseJoystickOpen) return;
    const native = map as unknown as MapLibre;
    const update = () => {
      const center = draft.reduce(([lng, lat], [x, y]) => [lng + x / draft.length, lat + y / draft.length], [0, 0] as Coordinate);
      const projected = native.project(center);
      setHouseJoystick((current) => current && (current.x !== projected.x || current.y !== projected.y) ? projected : current);
    };
    native.on("move", update);
    native.on("rotate", update);
    native.on("resize", update);
    update();
    return () => {
      native.off("move", update);
      native.off("rotate", update);
      native.off("resize", update);
    };
  }, [map, mode, draft, houseJoystickOpen]);

  useEffect(() => {
    if (!map || mode !== "resource-draw" || !draft || !houseJoystickOpen) return;
    const native = map as unknown as MapLibre;
    const update = () => {
      const center = draft.reduce(([lng, lat], [x, y]) => [lng + x / draft.length, lat + y / draft.length], [0, 0] as Coordinate);
      const projected = native.project(center);
      setHouseJoystick((current) => current && (current.x !== projected.x || current.y !== projected.y) ? projected : current);
    };
    native.on("move", update);
    native.on("rotate", update);
    native.on("resize", update);
    update();
    return () => {
      native.off("move", update);
      native.off("rotate", update);
      native.off("resize", update);
    };
  }, [map, mode, draft, houseJoystickOpen]);

  useEffect(() => {
    const points = mode === "farm-vertex" ? farmDraft : mode === "vertex" ? draft : undefined;
    if (!map || !points || farmVertexAction === null) return;
    const native = map as unknown as MapLibre;
    const update = () => {
      const projected = native.project(points[farmVertexAction]);
      setFarmVertexPosition((current) => current && (current.x !== projected.x || current.y !== projected.y) ? { x: projected.x, y: projected.y } : current);
    };
    native.on("move", update);
    native.on("rotate", update);
    native.on("resize", update);
    update();
    return () => {
      native.off("move", update);
      native.off("rotate", update);
      native.off("resize", update);
    };
  }, [map, mode, farmDraft, draft, farmVertexAction]);

  useEffect(() => {
    if (!map || !loaded) return;
    const native = map as unknown as MapLibre;
    function handleClick({ lngLat, point: screenPoint }: MapMouseEvent) {
      if (tool) { setTool(null); setSubmenuPage("root"); }
      const point: Coordinate = [lngLat.wrap().lng, lngLat.lat];
      if (mode === "insert" || mode === "add-lot" || mode === "build-animal" || mode === "solar-place") return;
      if ((mode === "farm-vertex" || mode === "vertex" || mode === "resource-draw") && farmDragMoved.current) { farmDragMoved.current = false; return; }
      if (mode === "resource-draw") {
        const nearest = (draft ?? []).map((position, index) => ({ index, screen: native.project(position) }))
          .map(({ index, screen }) => ({ index, distance: Math.hypot(screenPoint.x - screen.x, screenPoint.y - screen.y) }))
          .sort((a, b) => a.distance - b.distance)[0];
        if (nearest && nearest.distance <= 24) {
          setVertex(nearest.index);
          setFarmVertexAction(nearest.index);
          setFarmVertexPosition({ x: screenPoint.x, y: screenPoint.y });
          return;
        }
        setFarmVertexAction(null);
        setFarmVertexPosition(null);
        return;
      }
      if (mode === "select-farm-lot" || mode === "select-farm-upgrades" || mode === "select-farm-animals") {
        const chosenFarm = land.farms.find((item) => farmContainsPoint(item, point));
        if (!chosenFarm) { setMessage("Toca dentro del perímetro de una finca."); return; }
        setFarmId(chosenFarm.id);
        setSelected(undefined);
        setSize("");
        if (mode === "select-farm-lot") {
          setMapAction(null);
          setMode("add-lot");
          setPlacementBlocked(false);
          setPlacementStatus("");
          setMessage("Desplaza el mapa y ubica el lote dentro de " + chosenFarm.name + ".");
        } else {
          setMode(null);
          setMapAction(mode === "select-farm-upgrades" ? "upgrades" : "animals");
          setMessage(mode === "select-farm-upgrades" ? "Selecciona una mejora para " + chosenFarm.name + "." : "Selecciona el tipo de animal para " + chosenFarm.name + ".");
        }
        const placementPoint = mode === "select-farm-lot"
          ? initialBuildPoint(chosenFarm, land, { width: lotWidth, depth: lotDepth }, "lot")
          : chosenFarm.center;
        const height = Math.max(FARM_PLACEMENT_HEIGHT, Math.max(chosenFarm.width ?? 100, chosenFarm.depth ?? 100) * 1.3);
        const placementLngLat = new LngLat(placementPoint[0], placementPoint[1]);
        const { zoom } = native.calculateCameraOptionsFromTo(placementLngLat, height, placementLngLat, 0);
        native.flyTo({ center: placementPoint, zoom, pitch: 24, duration: 650 });
        return;
      }
      if (mode === "select-plant-lot" || mode === "select-fertilizer-lot") {
        const plot = findPlot(land, point);
        const valid = mode === "select-plant-lot" ? Boolean(plot?.prepared && !plot.crop && !plot.harvested) : Boolean(plot?.crop && !plot.harvested);
        if (!plot || !valid) {
          setMessage(mode === "select-plant-lot" ? "Selecciona un lote preparado y sin cultivo." : "Selecciona un lote con un cultivo activo.");
          return;
        }
        setSelected(plot);
        setFarmId(plot.farmId);
        setMode(null);
        setMapAction(mode === "select-plant-lot" ? "plant" : "fertilizer");
        setMessage(mode === "select-plant-lot" ? "Define la siembra para " + plot.name + "." : "Elige el fertilizante para " + plot.name + ".");
        return;
      }
      if (mode === "select-plot-vertex") {
        const candidate = findPlot(land, point);
        const plot = land.plots.find((item) => item.id === candidate?.id);
        const animalArea = plot ? undefined : animalAreaAt(land, point);
        if (!plot && !animalArea) { setMessage("Selecciona un lote o un área de animales dentro de una finca."); return; }
        const owner = land.farms.find((item) => item.id === (plot?.farmId ?? animalArea?.farmId));
        if (!owner) return;
        const points = plot?.points ?? animalArea?.points;
        if (!points) return;
        setFarmId(owner.id);
        setSelected(plot);
        setSelectedAnimal(animalArea ? { farmId: owner.id, kind: animalArea.structure.kind } : null);
        setVertex(0);
        setFarmVertexAction(null);
        setFarmVertexPosition(null);
        setDraft(points);
        setMode("vertex");
        setMessage("Arrastra directamente los vértices del área para ajustar el contorno.");
        native.flyTo({ center: points.reduce(([lng, lat], [x, y]) => [lng + x / points.length, lat + y / points.length], [0, 0] as Coordinate), zoom: 19, pitch: 25, duration: 650 });
        return;
      }
      if (mode === "farm-vertex" && farmDraft && farm) {
        const tappedFarm = land.farms.find((item) => farmContainsPoint(item, point));
        if (tappedFarm && tappedFarm.id !== farm.id) {
          setFarmId(tappedFarm.id);
          setFarmDraft(farmBoundary(tappedFarm));
          setHouseDraft(tappedFarm.houseLocation ?? tappedFarm.center);
          setFarmEdit({ farm: tappedFarm, plots: land.plots });
          setFarmVertexAction(null);
          setFarmVertexPosition(null);
          setHouseJoystick(null);
          setMessage(tappedFarm.name + " seleccionada. Toca un vértice o la casa.");
          return;
        }
        const house = native.project(houseDraft ?? farm.houseLocation ?? farm.center);
        if (Math.hypot(screenPoint.x - house.x, screenPoint.y - house.y) < 28) {
          setHouseJoystick({ x: house.x, y: house.y });
          setFarmVertexAction(null);
          setMessage("Arrastra la casa para reubicarla.");
          return;
        }
        const nearest = farmDraft.map((position, index) => ({ index, screen: native.project(position) }))
          .map(({ index, screen }) => ({ index, distance: Math.hypot(screenPoint.x - screen.x, screenPoint.y - screen.y) }))
          .sort((a, b) => a.distance - b.distance)[0];
        if (nearest && nearest.distance < 24) {
          setVertex(nearest.index);
          setFarmVertexAction(nearest.index);
          setFarmVertexPosition({ x: screenPoint.x, y: screenPoint.y });
          setHouseJoystick(null);
          setMessage("Vértice " + (nearest.index + 1) + " seleccionado.");
          return;
        }
        setFarmVertexAction(null);
        setFarmVertexPosition(null);
        return;
      }
      if (mode === "vertex" && draft) {
        const nearest = draft.map((position, index) => ({ index, screen: native.project(position) }))
          .map(({ index, screen }) => ({ index, distance: Math.hypot(screenPoint.x - screen.x, screenPoint.y - screen.y) }))
          .sort((a, b) => a.distance - b.distance)[0];
        if (!nearest || nearest.distance > 24) {
          setFarmVertexAction(null);
          setFarmVertexPosition(null);
          return;
        }
        setVertex(nearest.index);
        setFarmVertexAction(nearest.index);
        setFarmVertexPosition({ x: screenPoint.x, y: screenPoint.y });
        setMessage("Arrastra el punto para ajustar el contorno.");
        return;
      }
      if (mode === "harvest") {
        if (practice?.action === "harvest") return;
        const plot = findPlot(land, point);
        if (!plot?.crop || plot.harvested) {
          setMessage("Selecciona en el mapa un lote con cultivo activo.");
          return;
        }
        setHarvestIds((current) => current.includes(plot.id) ? current.filter((id) => id !== plot.id) : [...current, plot.id]);
        setMessage("Toca un lote para añadirlo o quitarlo de la cosecha.");
        return;
      }
      if (mode === "guide-site" && site) {
        const owner = land.farms.find(item => item.id === site.asset.farmId);
        if (owner && farmContainsPoint({ ...owner, boundary: site.asset.points }, point)) enterSite(site);
        else setMessage("Toca el elemento marcado o usa el botón para acercarte.");
        return;
      }
      if (mode === "guide-plot") {
        if (practicePlot && findPlot(land, point)?.id === practicePlot.id) focusPlot(practicePlot);
        else setMessage("Toca el lote marcado o usa Abrir lote.");
        return;
      }
      if (!mode && !mapAction && !panel) {
        const house = land.farms.find((item) => farmContainsPoint({ ...item, boundary: farmHouseFootprint(item) }, point));
        if (house) {
          openMapFocus({ kind: "house", id: house.id, farmId: house.id, title: "CASA DE " + house.name.toLocaleUpperCase("es-CO"),
            center: house.houseLocation ?? house.center, points: farmHouseFootprint(house) });
          setFarmId(house.id);
          return;
        }
        const animal = animalAreaAt(land, point);
        if (animal) {
          const build = livestock.find((item) => item.id === animal.structure.kind);
          if (build) {
            openMapFocus({ kind: "animal", id: animal.structure.kind, farmId: animal.farmId,
              title: build.structure.toLocaleUpperCase("es-CO"), center: animal.structure.location, points: animal.points });
            setFarmId(animal.farmId);
            return;
          }
        }
        const plotAtPoint = findPlot(land, point);
        const savedPlot = land.plots.find((item) => item.id === plotAtPoint?.id);
        if (savedPlot) { focusPlot(savedPlot); return; }
        const parcel = land.farms.find((item) => farmContainsPoint(item, point));
        if (parcel) {
          openMapFocus({ kind: "farm", id: parcel.id, farmId: parcel.id,
            title: parcel.name.toLocaleUpperCase("es-CO"), center: parcel.center, points: farmBoundary(parcel) });
          setFarmId(parcel.id);
          return;
        }
        if (focusedAsset) { setFocusedAsset(null); focusReturn.current = null; onFocusLimitChange(null); }
      }
      const picked = findPlot(land, point);
      if (!picked) return;
      setSelected(picked);
      setFarmId(picked.farmId);
      setSize("");
      setMessage("");
    }
    const handleDragStart = () => { if (tool) { setTool(null); setSubmenuPage("root"); } };
    native.on("click", handleClick);
    native.on("dragstart", handleDragStart);
    return () => { native.off("click", handleClick); native.off("dragstart", handleDragStart); };
  }, [map, loaded, land, farm, farmDraft, draft, houseDraft, mode, selected, vertex, tool, mapAction, panel, focusedAsset, openMapFocus, focusPlot, practicePlot, practice, site, enterSite, onFocusLimitChange, lotWidth, lotDepth]);

  useEffect(() => {
    if (!map || !loaded) return;
    const native = map as unknown as MapLibre;
    const canvas = native.getCanvas();
    const marker = selectionMarkerRef.current;
    let target: Coordinate | null = null;
    const editingVertices = mode === "farm-vertex" || mode === "vertex";
    if (editingVertices) return;
    const setCursor = (value: string) => { canvas.style.cursor = value; };
    const onDown = () => setCursor("grabbing");
    const onUp = () => setCursor("grab");
    const clear = () => { target = null; if (marker) marker.style.display = "none"; };
    if (!selectingMapTarget) {
      clear();
      setCursor("grab");
      native.on("mousedown", onDown);
      native.on("mouseup", onUp);
      return () => {
        native.off("mousedown", onDown);
        native.off("mouseup", onUp);
        setCursor("");
      };
    }
    const showSelectionTarget = (point: Coordinate, x: number, y: number, dragging: boolean) => {
      let selectable = false;
      if (mode === "select-farm-lot" || mode === "select-farm-upgrades" || mode === "select-farm-animals") {
        selectable = land.farms.some((item) => farmContainsPoint(item, point));
      } else {
        const plot = findPlot(land, point);
        if (mode === "guide-site" && site) {
          const owner = land.farms.find(farm => farm.id === site.asset.farmId);
          selectable = Boolean(owner && farmContainsPoint({ ...owner, boundary: site.asset.points }, point));
        } else if (mode === "guide-plot") selectable = Boolean(plot && plot.id === practicePlot?.id);
        else if (mode === "select-plant-lot") selectable = Boolean(plot?.prepared && !plot.crop && !plot.harvested);
        else if (mode === "select-fertilizer-lot") selectable = Boolean(plot?.crop && !plot.harvested);
        else if (mode === "harvest") selectable = Boolean(plot?.crop && !plot.harvested);
        else selectable = Boolean(plot && land.plots.some((item) => item.id === plot.id)) || Boolean(animalAreaAt(land, point));
      }
      setCursor(dragging ? "grabbing" : selectable ? "pointer" : "grab");
      if (!marker) return;
      target = point;
      marker.dataset.eligible = String(selectable);
      marker.style.left = x + "px";
      marker.style.top = y + "px";
      marker.style.display = "block";
    };
    const trackTerrain = () => {
      if (!marker || !target) return;
      const projected = native.project(target);
      marker.style.left = projected.x + "px";
      marker.style.top = projected.y + "px";
    };
    const onMove = (event: MapMouseEvent) => showSelectionTarget(
      [event.lngLat.wrap().lng, event.lngLat.lat], event.point.x, event.point.y,
      Boolean((event.originalEvent as MouseEvent).buttons),
    );
    const onTouchPointer = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      const bounds = canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
      const point = native.unproject([x, y]);
      showSelectionTarget([point.lng, point.lat], x, y, event.buttons > 0);
    };
    setCursor("grab");
    native.on("mousemove", onMove);
    native.on("render", trackTerrain);
    native.on("mouseout", clear);
    native.on("mousedown", onDown);
    native.on("mouseup", onUp);
    canvas.addEventListener("pointerdown", onTouchPointer);
    canvas.addEventListener("pointermove", onTouchPointer);
    return () => {
      native.off("mousemove", onMove);
      native.off("render", trackTerrain);
      native.off("mouseout", clear);
      native.off("mousedown", onDown);
      native.off("mouseup", onUp);
      canvas.removeEventListener("pointerdown", onTouchPointer);
      canvas.removeEventListener("pointermove", onTouchPointer);
      clear();
      setCursor("");
    };
  }, [map, loaded, land, mode, selectingMapTarget, practicePlot, site]);

  function setPlot(plot: Plot, operation?: { name: string; cost: number }) {
    const movement = operation && { id: crypto.randomUUID(), farmId: plot.farmId, concept: operation.name, amount: -operation.cost };
    setLand((current) => ({
      ...current,
      plots: [...current.plots.filter((item) => item.id !== plot.id), plot],
      movements: movement ? [...current.movements, movement] : current.movements,
    }));
    setSelected(plot);
  }

  function registerHarvest(weights: { plot: Plot; kg: number }[]) {
    const movements: Land["movements"] = [];
    const harvests: Land["harvests"] = [];
    const ids = new Set<string>();
    for (const { plot, kg } of weights) {
      if (!plot.crop || plot.harvested || ids.has(plot.id)) continue;
      ids.add(plot.id);
      movements.push({ id: crypto.randomUUID(), farmId: plot.farmId, concept: "Cosecha de " + plot.crop, amount: -costs.harvest });
      harvests.push({ id: crypto.randomUUID(), farmId: plot.farmId, plotId: plot.id, plotName: plot.name, crop: plot.crop, kg });
    }
    if (!ids.size) return;
    setLand((current) => ({
      ...current,
      plots: current.plots.map((plot) => ids.has(plot.id) ? { ...plot, crop: undefined, harvested: false, prepared: true, planting: undefined, fertilizer: undefined } : plot),
      movements: [...current.movements, ...movements],
      harvests: [...current.harvests, ...harvests],
    }));
    if (selected && ids.has(selected.id)) setSelected(undefined);
    setMode(null);
    setHarvestIds([]);
    setMapAction(null);
    setPractice(undefined);
    setGuideMission(null);
    setMessage(ids.size === 1 ? "Cosecha registrada en el inventario." : ids.size + " cosechas registradas en el inventario.");
  }

  function reserveHarvestForEu(harvestId: string) {
    const reservation = { id: "EU-" + crypto.randomUUID().slice(0, 8).toUpperCase(), destination: "Unión Europea" as const, reservedAt: new Date().toISOString() };
    setLand((current) => ({
      ...current,
      harvests: current.harvests.map((item) => item.id === harvestId && !item.sold && !item.euReservation ? { ...item, euReservation: reservation } : item),
    }));
    setMessage("Producto reservado para exportación a la Unión Europea.");
  }

  function progressExportJourney(harvestId: string) {
    const target = land.harvests.find((item) => item.id === harvestId);
    if (!target || !target.euReservation || target.sold) return;
    const stage = harvestStage(target);
    const next = exportJourney[Math.min(exportStageIndex(stage) + 1, exportJourney.length - 1)].id;
    const farmName = land.farms.find((item) => item.id === target.farmId)?.name ?? "Finca";
    const estimate = exportEstimate(target);
    const movement = next === "exportado"
      ? { id: crypto.randomUUID(), farmId: target.farmId, concept: `Exportación UE · ${target.crop} · ${target.euReservation.id}`, amount: estimate.income }
      : {
          id: crypto.randomUUID(),
          farmId: target.farmId,
          concept: next === "logistica" ? `Transporte terrestre · ${farmName} a puerto` : next === "puerto" ? "Recepción y manejo portuario" : "Transporte marítimo a la Unión Europea",
          amount: next === "logistica" ? -estimate.road : next === "puerto" ? -estimate.port : -estimate.sea,
        };
    setLand((current) => {
      const latest = current.harvests.find((item) => item.id === harvestId);
      if (!latest || latest.sold || !latest.euReservation || harvestStage(latest) !== stage) return current;
      return {
        ...current,
        harvests: current.harvests.map((item) => item.id === harvestId
          ? { ...item, exportStage: next, sold: next === "exportado" }
          : item),
        movements: [...current.movements, movement],
      };
    });
    const status = exportJourney[exportStageIndex(next)].status;
    setMessage(next === "exportado"
      ? `${target.crop} llegó a la Unión Europea. El ingreso quedó registrado en la billetera.`
      : `${target.crop}: ${status.toLowerCase()}.`);
  }

  function releaseEuReservation(harvestId: string) {
    setLand((current) => ({
      ...current,
      harvests: current.harvests.map((item) => {
        if (item.id !== harvestId) return item;
        const available = { ...item };
        delete available.euReservation;
        return available;
      }),
    }));
    setMessage("Reserva de exportación liberada.");
  }

  function plantSelected(crop: string, initialSizeMm?: number) {
    if (!selected || !selected.prepared || selected.crop || selected.harvested) return;
    const planting: Planting = { method: plantMethod, date: new Date().toLocaleDateString("sv-SE"), initialSizeMm };
    setPractice(undefined);
    setPlot({ ...selected, crop, planting, harvested: false }, { name: "Siembra de " + crop, cost: costs.plant });
    setMapAction(null);
    setPlantChoice(null);
    setMessage(crop + " sembrado en " + selected.name + ".");
  }

  function fertilizeSelected(fertilizer: Fertilizer) {
    if (!selected?.crop || selected.harvested) return;
    setPlot({ ...selected, fertilizer }, { name: "Fertilización · " + (fertilizers.find((item) => item.id === fertilizer)?.name ?? fertilizer), cost: 4500 });
    setMapAction(null);
    setMessage("Fertilizante aplicado a " + selected.name + ".");
  }

  function completeSelectedHarvest() {
    if (!harvestLots.length) return;
    registerHarvest(harvestLots.map((plot) => ({ plot, kg: harvestQuantity })));
  }

  function registerFarmOption(item: { id: string; name: string; cost: number }) {
    if (!farm) return;
    if (item.id === "solar") { startSolarSetup(); return; }
    const entry = { id: crypto.randomUUID(), farmId: farm.id, concept: item.name, amount: -item.cost };
    setLand((current) => {
      if (current.farms.find((target) => target.id === farm.id)?.improvements.includes(item.id)) return current;
      return {
        ...current,
        farms: current.farms.map((target) => target.id === farm.id
          ? { ...target, improvements: [...target.improvements, item.id] } : target),
        movements: [...current.movements, entry],
      };
    });
    if (guideActionRef.current === "care" && (item.id === "water" || item.id === "solar")) {
      guideActionRef.current = null;
      setSite(undefined);
      setTool(null);
      setMapAction(null);
      setMessage("Mejora registrada. Revisa el progreso de tu finca en la guía.");
    }
  }

  function startSolarSetup(existing?: SolarInstallation) {
    const target = farm ?? activeFarm;
    if (!target) return;
    setFarmId(target.id);
    setSolarDraft({ farmId: target.id, id: existing?.id ?? crypto.randomUUID(), mount: existing?.mount ?? "roof",
      roof: existing?.roof ?? "house", location: existing?.location ?? target.houseLocation ?? target.center,
      width: existing?.width ?? 6, depth: existing?.depth ?? 4, count: existing?.count ?? 8 });
    setMode(null);
    setMapAction("upgrades");
    setTool(null);
    onCloseMenu();
    setMessage("");
  }

  function saveSolarInstallation(location?: Coordinate) {
    if (!solarDraft) return;
    const target = land.farms.find(item => item.id === solarDraft.farmId);
    if (!target) return;
    const installation: SolarInstallation = { ...solarDraft,
      location: location ?? (solarDraft.mount === "roof" && solarDraft.roof ? solarRoofCenter(target, solarDraft.roof) : undefined) ?? solarDraft.location };
    const error = solarInstallationError(target, land, installation);
    if (error) { setPlacementBlocked(true); setPlacementStatus(error); setMessage(error); return; }
    const existing = target.solarInstallations?.some(item => item.id === installation.id);
    const cost = solarCost + (installation.count - 1) * 75000;
    setLand(current => ({ ...current,
      farms: current.farms.map(item => item.id !== target.id ? item : {
        ...item, improvements: item.improvements.includes("solar") ? item.improvements : [...item.improvements, "solar"],
        solarInstallations: [...(item.solarInstallations ?? []).filter(entry => entry.id !== installation.id), installation],
      }),
      movements: existing ? current.movements : [...current.movements, { id: crypto.randomUUID(), farmId: target.id, concept: `Paneles solares · ${installation.count}`, amount: -cost }],
    }));
    setSolarDraft(undefined); setMode(null); setMapAction(null); setPlacementStatus(""); setPlacementBlocked(false);
    if (guideActionRef.current === "care") { guideActionRef.current = null; setSite(undefined); }
    setMessage(`${installation.count} paneles solares instalados en ${installation.mount === "roof" ? "el techo" : "el terreno"}.`);
  }

  function startSolarGround() {
    if (!solarDraft || !map) return;
    const target = land.farms.find(item => item.id === solarDraft.farmId);
    if (!target) return;
    setSolarDraft({ ...solarDraft, mount: "ground", roof: undefined });
    setMode("solar-place"); setMapAction(null); setTool(null); setPlacementStatus(""); setPlacementBlocked(false);
    onCloseMenu();
    const point = target.solarInstallations?.some(item => item.id === solarDraft.id) ? solarDraft.location
      : initialBuildPoint(target, land, { width: solarDraft.width, depth: solarDraft.depth }, "lot");
    map.flyTo({ center: point, zoom: 18, pitch: 0, duration: 650 });
  }

  function applyFarmTransformation(source: { farm: Farm; plots: Plot[] }, center: Coordinate, bearing: number) {
    const transformed = transformFarmGeometry(source.farm, source.plots, center, ((bearing % 360) + 360) % 360);
    setFarmEdit(transformed);
    setFarmDraft(transformed.farm.boundary);
    setHouseDraft(transformed.farm.houseLocation);
  }

  function startTransform(target: "farm" | "house", action: "move" | "rotate", event: ReactPointerEvent<HTMLButtonElement>) {
    if (!map || !farmEdit || !farmTransformVisible) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    transformGesture.current = {
      pointerId: event.pointerId, target, action, startX: event.clientX, startY: event.clientY,
      lastAngle: Math.atan2(event.clientY - rect.top - rect.height / 2, event.clientX - rect.left - rect.width / 2),
      angleDelta: 0,
      farm: { ...farmEdit.farm, boundary: farmDraft, houseLocation: houseDraft ?? farmEdit.farm.houseLocation },
      plots: farmEdit.plots,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveTransform(event: ReactPointerEvent<HTMLButtonElement>) {
    const gesture = transformGesture.current;
    if (!map || !gesture || gesture.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    if (gesture.action === "rotate") {
      const rect = event.currentTarget.getBoundingClientRect();
      const angle = Math.atan2(event.clientY - rect.top - rect.height / 2, event.clientX - rect.left - rect.width / 2);
      let step = angle - gesture.lastAngle;
      if (step > Math.PI) step -= 2 * Math.PI;
      if (step < -Math.PI) step += 2 * Math.PI;
      gesture.angleDelta += step * 180 / Math.PI;
      gesture.lastAngle = angle;
      if (gesture.target === "farm") {
        applyFarmTransformation({ farm: gesture.farm, plots: gesture.plots }, gesture.farm.center, (gesture.farm.bearing ?? 0) - gesture.angleDelta);
      } else {
        setFarmEdit((current) => current ? { ...current, farm: { ...current.farm,
          houseBearing: (((gesture.farm.houseBearing ?? gesture.farm.bearing ?? 0) - gesture.angleDelta) % 360 + 360) % 360 } } : current);
      }
      return;
    }
    const native = map as unknown as MapLibre;
    const bounds = native.getCanvas().getBoundingClientRect();
    const start = native.unproject([gesture.startX - bounds.left, gesture.startY - bounds.top]);
    const end = native.unproject([event.clientX - bounds.left, event.clientY - bounds.top]);
    const deltaLng = end.lng - start.lng, deltaLat = end.lat - start.lat;
    if (gesture.target === "farm") {
      applyFarmTransformation({ farm: gesture.farm, plots: gesture.plots },
        [gesture.farm.center[0] + deltaLng, gesture.farm.center[1] + deltaLat], gesture.farm.bearing ?? 0);
    } else {
      const house = gesture.farm.houseLocation ?? gesture.farm.center;
      const location: Coordinate = [house[0] + deltaLng, house[1] + deltaLat];
      setHouseDraft(location);
      setFarmEdit((current) => current ? { ...current, farm: { ...current.farm, houseLocation: location } } : current);
    }
  }

  function endTransform(event: ReactPointerEvent<HTMLButtonElement>) {
    if (transformGesture.current?.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    transformGesture.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (focusedAsset?.kind === "farm") {
      setFocusedAsset(null);
      focusReturn.current = null;
      onFocusLimitChange(null);
      setMode("farm-vertex");
    }
    setMessage("Posición ajustada. Pulsa Guardar finca para conservar el cambio.");
  }

  function keyboardTransform(target: "farm" | "house", action: "move" | "rotate", event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (!farmEdit || !map) return;
    const arrows: Record<string, Coordinate> = { ArrowUp: [0, 2], ArrowDown: [0, -2], ArrowLeft: [-2, 0], ArrowRight: [2, 0] };
    if (!arrows[event.key]) return;
    event.preventDefault();
    event.stopPropagation();
    if (focusedAsset?.kind === "farm") {
      setFocusedAsset(null);
      focusReturn.current = null;
      onFocusLimitChange(null);
      setMode("farm-vertex");
    }
    if (action === "rotate") {
      const delta = event.key === "ArrowLeft" || event.key === "ArrowDown" ? 15 : -15;
      if (target === "farm") applyFarmTransformation(farmEdit, farmEdit.farm.center, (farmEdit.farm.bearing ?? 0) + delta);
      else setFarmEdit((current) => current ? { ...current, farm: { ...current.farm,
        houseBearing: (((current.farm.houseBearing ?? current.farm.bearing ?? 0) + delta) % 360 + 360) % 360 } } : current);
    } else {
      const [east, north] = arrows[event.key];
      if (target === "farm") applyFarmTransformation(farmEdit, fromFarmMeters({ center: farmEdit.farm.center, bearing: 0 }, east, north), farmEdit.farm.bearing ?? 0);
      else {
        const house = houseDraft ?? farmEdit.farm.houseLocation ?? farmEdit.farm.center;
        const location = fromFarmMeters({ center: house, bearing: 0 }, east, north);
        setHouseDraft(location);
        setFarmEdit((current) => current ? { ...current, farm: { ...current.farm, houseLocation: location } } : current);
      }
    }
  }

  function selectFarmForOperations(id: string) {
    if (id === farmId) return;
    setFarmId(id);
    setSelected(undefined);
    setMode(null);
    setDraft(undefined);
    setFarmDraft(undefined);
    setHarvestIds([]);
  }

  function focusFarmFromSelector(id: string) {
    const target = land.farms.find((item) => item.id === id);
    if (!target) return;
    setFarmId(id);
    setFarmSelectorOpen(false);
    openMapFocus({ kind: "farm", id, farmId: id, title: target.name.toLocaleUpperCase("es-CO"),
      center: target.center, points: farmBoundary(target) });
  }

  function resetFarmsExceptNine() {
    const kept = land.farms.find((item) => farmNumber(item.name) === 9);
    if (!kept) { setMessage("La finca 09 no está guardada en este navegador."); return; }
    try {
      localStorage.setItem("symmetry.explore.land.before-reset.v1", JSON.stringify(land));
    } catch {
      setMessage("No se pudo guardar una copia local. No se reiniciaron las fincas.");
      return;
    }
    setLand((current) => ({ ...current,
      farms: current.farms.filter((item) => item.id === kept.id).map((item) => ({ ...item, name: "Finca 09" })),
      plots: current.plots.filter((item) => item.farmId === kept.id),
      movements: current.movements.filter((item) => item.farmId === kept.id),
      harvests: current.harvests.filter((item) => item.farmId === kept.id),
    }));
    setFarmId(kept.id);
    setFarmSelectorOpen(false);
    setFocusedAsset(null);
    setMode(null);
    setMessage("Se conservó la finca 09. El siguiente número disponible será 01.");
  }

  function saveGeometry(points: Coordinate[]) {
    if (!farm) return;
    if (selectedAnimal) {
      const structure = farm.structures?.find((item) => item.kind === selectedAnimal.kind);
      if (!structure) return;
      const error = validateAnimalArea(farm, structure, points, land.plots);
      if (error) { setMessage(error); return; }
      const location = points.reduce<Coordinate>((center, point) =>
        [center[0] + point[0] / points.length, center[1] + point[1] / points.length], [0, 0]);
      setLand((current) => ({ ...current, farms: current.farms.map((item) => item.id !== farm.id ? item : {
        ...item, structures: item.structures?.map((building) => building.kind === selectedAnimal.kind ? { ...building, points, location } : building),
      }) }));
      setSelectedAnimal(null);
      setDraft(undefined);
      setPendingLotRemoval(false);
      setMode(null);
      setMessage("Área animal guardada · " + number.format(area(farm, points)) + " m².");
      return;
    }
    if (!selected) return;
    const error = validatePlot(farm, selected, points, land.plots);
    if (error) {
      setMessage(error);
      return;
    }
    setPlot({ ...selected, points });
    if (practice?.action === "resize-plot" && practice.id === selected.id) {
      completePractice(farm, "lot-purpose");
    }
    setDraft(undefined);
    setPendingLotRemoval(false);
    setMode(null);
    setMessage("Contorno guardado · " + number.format(area(farm, points)) + " m².");
  }

  function startFarmPlacement() {
    if (!map) return;
    const native = map as unknown as MapLibre;
    native.stop();
    native.jumpTo({ pitch: 0 });
    onPlacementLimitChange(true);
    const center = native.getCenter();
    const { zoom } = native.calculateCameraOptionsFromTo(center, FARM_PLACEMENT_HEIGHT, center, 0);
    setTool(null);
    setDraft(undefined);
    setFarmDraft(undefined);
    setPlacementBlocked(false);
    setPlacementStatus("");
    setFarmWidth(100);
    setFarmDepth(100);
    setHouseJoystick(null);
    setFarmVertexAction(null);
    setFarmSizeDraft({ width: "100", depth: "100" });
    setEditingFarmSize(false);
    setMode("insert");
    setMapAction(null);
    setMessage("");
    onCloseMenu();
    native.easeTo({ center, pitch: 0, zoom, duration: 650 });
  }

  function applyFarmDimensions() {
    const width = Number(farmSizeDraft.width), depth = Number(farmSizeDraft.depth);
    if (!Number.isInteger(width) || !Number.isInteger(depth) || width < 20 || depth < 20 || width > 10_000 || depth > 10_000 || width % 20 || depth % 20) {
      setPlacementStatus("Usa medidas de 20 m en 20 m, entre 20 y 10.000 m.");
      return;
    }
    setFarmWidth(width);
    setFarmDepth(depth);
    setEditingFarmSize(false);
    setPlacementStatus("");
    if (map && mode === "insert") {
      const native = map as unknown as MapLibre;
      const center = placementCenter(native);
      const height = Math.max(FARM_PLACEMENT_HEIGHT, Math.max(width, depth) * 1.35);
      const centerLngLat = new LngLat(center[0], center[1]);
      const { zoom } = native.calculateCameraOptionsFromTo(centerLngLat, height, centerLngLat, 0);
      native.easeTo({ center, pitch: 0, zoom, duration: 350 });
    }
  }

  function applyAssetDimensions() {
    const width = Number(assetSizeDraft.width), depth = Number(assetSizeDraft.depth);
    if (!Number.isInteger(width) || !Number.isInteger(depth) || width < 5 || depth < 5 || width > 2000 || depth > 2000) {
      setPlacementStatus("Usa medidas enteras entre 5 y 2.000 m.");
      return;
    }
    if (mode === "add-lot") { setLotWidth(width); setLotDepth(depth); }
    if (mode === "build-animal") setAnimalBuild((current) => current ? { ...current, width, depth } : current);
    setEditingAssetSize(false);
    setPlacementStatus("");
  }

  function confirmLotPlacement() {
    if (!map || mode !== "add-lot" || !farm) return;
    const native = map as unknown as MapLibre;
    const center = placementCenter(native);
    const lot = plotAt(farm, center, land.plots.filter((plot) => plot.farmId === farm.id).length + 1, lotWidth, lotDepth);
    const error = validatePlot(farm, lot, lot.points, land.plots)
      || (!farmBoundaryClearance(farm, lot.points) ? "Deja 5 m entre el lote y el borde de la finca." : "");
    if (error) { setPlacementBlocked(true); setPlacementStatus(error); return; }
    setPlot(lot, { name: "Añadir lote", cost: costs.lot });
    setMode(null);
    setPlacementStatus("");
    setMessage(`Lote de ${lotWidth} × ${lotDepth} m añadido a ${farm.name}.`);
  }

  function confirmAnimalBuild() {
    if (!map || mode !== "build-animal" || !farm || !animalBuild) return;
    const native = map as unknown as MapLibre;
    const location = placementCenter(native);
    const error = farmStructureError(farm, location, land.plots, animalBuild);
    if (error) { setPlacementBlocked(true); setPlacementStatus(error); return; }
    const [east, north] = toFarmMeters(farm, location);
    const animalPoints = [
      fromFarmMeters(farm, east - animalBuild.width / 2, north - animalBuild.depth / 2),
      fromFarmMeters(farm, east + animalBuild.width / 2, north - animalBuild.depth / 2),
      fromFarmMeters(farm, east + animalBuild.width / 2, north + animalBuild.depth / 2),
      fromFarmMeters(farm, east - animalBuild.width / 2, north + animalBuild.depth / 2),
    ];
    const expense = { id: crypto.randomUUID(), farmId: farm.id, concept: animalBuild.structure, amount: -animalBuild.cost };
    setLand((current) => {
      const target = current.farms.find((item) => item.id === farm.id);
      if (!target || target.structures?.some((entry) => entry.kind === animalBuild.id)) return current;
      const bought = target.improvements.includes(animalBuild.id);
      return {
        ...current,
        farms: current.farms.map((item) => item.id !== target.id ? item : {
          ...item,
          structures: [...(item.structures ?? []), { kind: animalBuild.id, location,
            points: animalPoints }],
          improvements: bought ? item.improvements : [...item.improvements, animalBuild.id],
        }),
        movements: bought ? current.movements : [...current.movements, expense],
      };
    });
    setAnimalBuild(null);
    setMode(null);
    setPlacementStatus("");
    setMessage(animalBuild.structure + " construido.");
  }

  function openFarmEditMenu() {
    const target = farm ?? land.farms[0];
    if (!target) {
      setMessage("Añade una finca para poder modificarla.");
      return;
    }
    setFarmId(target.id);
    setSelected(undefined);
    setSize("");
    setFarmDraft(farmBoundary(target));
    setHouseDraft(target.houseLocation ?? target.center);
    setFarmEdit({ farm: target, plots: land.plots });
    setConfirmFarmDelete(false);
    setSubmenuPage("farm-edit");
    setTool(null);
    onCloseMenu();
    setFarmVertexAction(null);
    setHouseJoystick(null);
    setVertex(0);
    setMode("farm-vertex");
    setMessage("Toca un vértice para editarlo o toca la casa para moverla.");
    if (map) {
      const native = map as unknown as MapLibre;
      const height = Math.max(FARM_PLACEMENT_HEIGHT, Math.max(target.width ?? 100, target.depth ?? 100) * 1.3);
      const center = new LngLat(target.center[0], target.center[1]);
      const { zoom } = native.calculateCameraOptionsFromTo(center, height, center, 0);
      native.flyTo({ center: target.center, zoom, pitch: 24, duration: 650 });
    }
  }

  function selectFarmAction(action: "upgrades" | "animals") {
    if (!land.farms.length) { setMessage("Añade una finca antes de continuar."); return; }
    setMapAction(action === "animals" ? "animals" : null);
    setMode(action === "upgrades" ? "select-farm-upgrades" : null);
    setTool(null);
    onCloseMenu();
    setMessage(action === "upgrades" ? "Toca en el mapa la finca que quieres mejorar." : "Elige cerdo, pollo o res y ubica el área dentro de una finca.");
    if (map && farm) {
      const height = Math.max(FARM_PLACEMENT_HEIGHT, Math.max(farm.width ?? 100, farm.depth ?? 100) * 1.3);
      const center = new LngLat(farm.center[0], farm.center[1]);
      const { zoom } = (map as unknown as MapLibre).calculateCameraOptionsFromTo(center, height, center, 0);
      (map as unknown as MapLibre).flyTo({ center: farm.center, zoom, pitch: 24, duration: 650 });
    }
  }

  function selectPlantingAction(kind: "plant" | "fertilizer" | "harvest") {
    setMapAction(kind === "harvest" ? "harvest" : null);
    setHarvestIds([]);
    setMode(kind === "plant" ? "select-plant-lot" : kind === "fertilizer" ? "select-fertilizer-lot" : "harvest");
    setTool(null);
    onCloseMenu();
    setMessage(kind === "plant" ? "Toca un lote preparado para iniciar la siembra." :
      kind === "fertilizer" ? "Toca un lote sembrado para elegir el fertilizante." : "Toca en el mapa los lotes que vas a cosechar.");
  }

  function startMoveHouse() {
    if (!map || !farm) return;
    setFarmDraft(farmBoundary(farm));
    setHouseDraft(farm.houseLocation ?? farm.center);
    setFarmEdit({ farm, plots: land.plots });
    setMode("farm-vertex");
    setTool(null);
    onCloseMenu();
    setHouseJoystick((map as unknown as MapLibre).project(farm.houseLocation ?? farm.center));
    setFarmVertexAction(null);
    setMessage("Arrastra la casa directamente por el mapa para reubicarla.");
    const native = map as unknown as MapLibre;
    native.flyTo({ center: farm.houseLocation ?? farm.center, zoom: 19, pitch: 24, duration: 650 });
  }

  function startFarmVertexEdit() {
    if (!map || !farm) return;
    setPendingFarmRemoval(false);
    setFarmDraft(farmBoundary(farm));
    setHouseDraft(farm.houseLocation ?? farm.center);
    setFarmEdit({ farm, plots: land.plots });
    setFarmVertexAction(null);
    setHouseJoystick((map as unknown as MapLibre).project(farm.center));
    setMode("farm-vertex");
    setTool(null);
    onCloseMenu();
    setVertex(0);
    setMessage("Toca un vértice para editarlo o toca la casa para moverla.");
    const native = map as unknown as MapLibre;
    const height = Math.max(FARM_PLACEMENT_HEIGHT, Math.max(farm.width ?? 100, farm.depth ?? 100) * 1.3);
    const center = new LngLat(farm.center[0], farm.center[1]);
    const { zoom } = native.calculateCameraOptionsFromTo(center, height, center, 0);
    native.flyTo({ center: farm.center, zoom, pitch: 24, duration: 650 });
  }

  function closeMapAction() {
    setPractice(undefined);
    setSite(undefined);
    guideActionRef.current = null;
    if (mode === "harvest") {
      setMode(null);
      setHarvestIds([]);
    }
    setMapAction(null);
    setMessage("");
  }

  function addFarmVertex() {
    if (!farmDraft || farmVertexAction === null) return;
    const index = farmVertexAction;
    const next = (index + 1) % farmDraft.length;
    const midpoint: Coordinate = [
      (farmDraft[index][0] + farmDraft[next][0]) / 2,
      (farmDraft[index][1] + farmDraft[next][1]) / 2,
    ];
    const updated = farmDraft.slice();
    updated.splice(index + 1, 0, midpoint);
    setFarmDraft(updated);
    setVertex(index + 1);
    setFarmVertexAction(index + 1);
    setMessage("Vértice añadido. Puedes moverlo o guardar el contorno.");
  }

  function deleteFarmVertex() {
    if (!farmDraft || farmVertexAction === null || farmDraft.length <= 3) {
      setMessage("La finca debe conservar al menos tres vértices.");
      return;
    }
    const updated = farmDraft.filter((_, index) => index !== farmVertexAction);
    setFarmDraft(updated);
    setFarmVertexAction(null);
    setVertex(Math.min(vertex, updated.length - 1));
    setMessage("Vértice eliminado. Guarda el contorno para aplicar el cambio.");
  }

  function addPlotVertex() {
    if (!draft || farmVertexAction === null) return;
    const index = farmVertexAction;
    const next = (index + 1) % draft.length;
    const midpoint: Coordinate = [(draft[index][0] + draft[next][0]) / 2, (draft[index][1] + draft[next][1]) / 2];
    const updated = draft.slice();
    updated.splice(index + 1, 0, midpoint);
    setDraft(updated);
    setVertex(index + 1);
    setFarmVertexAction(index + 1);
    setFarmVertexPosition(map ? (map as unknown as MapLibre).project(midpoint) : null);
    setMessage("Vértice añadido. Arrástralo para ajustar el contorno.");
  }

  function deletePlotVertex() {
    if (!draft || farmVertexAction === null || draft.length <= 3) {
      setMessage("El lote debe conservar al menos tres vértices.");
      return;
    }
    const updated = draft.filter((_, index) => index !== farmVertexAction);
    setDraft(updated);
    setFarmVertexAction(null);
    setFarmVertexPosition(null);
    setVertex(Math.min(vertex, updated.length - 1));
    setMessage("Vértice eliminado. Guarda el contorno para aplicar el cambio.");
  }

  function deleteFarm() {
    if (!farm) return;
    const removedId = farm.id;
    setLand((current) => ({
      ...current,
      farms: current.farms.filter((item) => item.id !== removedId),
      plots: current.plots.filter((plot) => plot.farmId !== removedId),
      movements: current.movements.filter((entry) => entry.farmId !== removedId),
      harvests: current.harvests.filter((entry) => entry.farmId !== removedId),
    }));
    setFarmId(land.farms.find((item) => item.id !== removedId)?.id ?? "");
    setSelected(undefined);
    setFarmDraft(undefined);
    setHouseDraft(undefined);
    setHouseJoystick(null);
    setPendingFarmRemoval(false);
    setMode(null);
    setConfirmFarmDelete(false);
    setSubmenuPage("root");
    setMessage(farm.name + " eliminada.");
  }

  function deleteLot() {
    if (selectedAnimal) {
      const removed = selectedAnimal;
      setLand((current) => ({ ...current, farms: current.farms.map((item) => item.id !== removed.farmId ? item : {
        ...item, structures: item.structures?.filter((structure) => structure.kind !== removed.kind),
        solarInstallations: item.solarInstallations?.filter(installation => installation.roof !== removed.kind),
      }) }));
      setSelectedAnimal(null);
      setDraft(undefined);
      setPendingLotRemoval(false);
      setMode(null);
      setMessage("Área animal eliminada.");
      return;
    }
    if (!selected) return;
    const removedId = selected.id;
    setLand((current) => ({ ...current, plots: current.plots.filter((plot) => plot.id !== removedId) }));
    setSelected(undefined);
    setDraft(undefined);
    setFarmVertexAction(null);
    setFarmVertexPosition(null);
    setPendingLotRemoval(false);
    setMode(null);
    setMessage("Lote eliminado.");
  }

  function saveFarmBoundary() {
    if (!farm || !editingFarm || !farmDraft || farmDraft.length < 3) return;
    if (farmEditInvalid) { setMessage(farmEditWarning); return; }
    const measured = measureFarm(editingFarm, farmDraft);
    if (!measured) { setMessage("La finca necesita al menos tres vértices."); return; }
    const width = Math.round(measured.width), depth = Math.round(measured.depth), bearing = measured.bearing;
    const nextHouseLocation = houseDraft ?? editingFarm.houseLocation ?? editingFarm.center;
    const nextFarm = { ...editingFarm, boundary: farmDraft, width, depth, bearing,
      houseBearing: (((editingFarm.houseBearing ?? editingFarm.bearing ?? 0) + bearing - (editingFarm.bearing ?? 0)) % 360 + 360) % 360 };
    const houseError = farmHousePlacementError(nextFarm, nextHouseLocation, farmEdit?.plots ?? land.plots);
    if (houseError) { setMessage(houseError); return; }
    const relief = map ? readFarmRelief(map as unknown as MapLibre, nextFarm.center, width, depth, bearing) : undefined;
    setLand((current) => ({ ...current, farms: current.farms.map((item) => item.id === farm.id ? { ...nextFarm, relief, houseLocation: nextHouseLocation } : item),
      plots: current.plots.map((plot) => farmEdit?.plots.find((item) => item.id === plot.id) ?? plot) }));
    setFarmDraft(undefined);
    setHouseDraft(undefined);
    setFarmEdit(null);
    setTerrainJoystick(null);
    setFarmVertexAction(null);
    setHouseJoystick(null);
    setPendingFarmRemoval(false);
    setMode(null);
    setMessage("Contorno de finca guardado.");
  }

  function cancelFarmEdit() {
    setFarmDraft(undefined);
    setHouseDraft(undefined);
    setFarmEdit(null);
    setTerrainJoystick(null);
    setFarmVertexAction(null);
    setFarmVertexPosition(null);
    setHouseJoystick(null);
    setPendingFarmRemoval(false);
    farmScene.current?.update(land.farms, land.plots);
    setMode(null);
    setMessage("Edición de finca cancelada.");
  }

  function expandFarm() {
    if (!farm || !size) return;
    const targetArea = Number(size);
    if (!Number.isFinite(targetArea) || targetArea <= area(farm, farmBoundary(farm))) {
      setMessage("Indica un área mayor que la actual.");
      return;
    }
    const boundary = resizeFarmBoundary(farm, targetArea);
    const expanded = { ...farm, boundary };
    if (land.plots.some((plot) => plot.farmId === farm.id && plot.points.some((point) => !farmContainsPoint(expanded, point)))) {
      setMessage("La ampliación debe contener todos los lotes existentes.");
      return;
    }
    setFarmDraft(boundary);
    setVertex(0);
    setMode("farm-vertex");
    setMessage("Revisa el nuevo contorno y guarda el cambio.");
  }

  function confirmFarmPlacement() {
    if (!map || mode !== "insert") return;
    const native = map as unknown as MapLibre;
    native.stop();
    const point = placementCenter(native);
    if (land.farms.some((item) => farmsOverlap(item, point, farmWidth, farmDepth, native.getBearing()))) {
      setPlacementBlocked(true);
      return;
    }
    const bearing = native.getBearing();
    // Place the farm immediately. DEM samples are hydrated after the map finishes
    // loading; the draped GeoJSON fill already gives the user a visible boundary.
    const farm = createFarm(point, nextFarmNumber(land.farms) - 1, undefined, farmWidth, farmDepth, bearing);
    setLand((current) => ({ ...current, farms: [...current.farms, farm] }));
    setFarmId(farm.id);
    setSelected(undefined);
    setMode(null);
    setMessage(farm.name + " definida.");
    const center = native.getCenter();
    const pitch = 28;
    const height = Math.max(FARM_PLACEMENT_HEIGHT, Math.max(farmWidth, farmDepth) * 1.35) / Math.cos(pitch * Math.PI / 180);
    const { zoom } = native.calculateCameraOptionsFromTo(center, height, center, 0);
    native.easeTo({ center: point, pitch, zoom, duration: 430 });
  }

  function startAnimalBuild(option: LivestockBuild) {
    const target = farm ?? land.farms[0];
    if (!map || !target) { setMessage("Añade una finca antes de ubicar animales."); return; }
    setFarmId(target.id);
    setAnimalBuild({ ...option, width: option.width, depth: option.depth });
    setMode("build-animal");
    setPlacementBlocked(false);
    setPlacementStatus("");
    setTool(null);
    setMapAction(null);
    onCloseMenu();
    setMessage("Elige un espacio libre dentro de " + target.name + ".");
    closePanel();
    const start = initialBuildPoint(target, land, option, option);
    map.flyTo({ center: start, zoom: 17.8, pitch: 25, duration: 650 });
  }

  function startNewPlot() {
    if (!map) return;
    const target = farm ?? land.farms[0];
    setTool(null);
    setMapAction(null);
    setMode("add-lot");
    setSelected(undefined);
    setDraft(undefined);
    setPlacementBlocked(false);
    setPlacementStatus("");
    onCloseMenu();
    if (target) {
      setFarmId(target.id);
      const native = map as unknown as MapLibre;
      const height = Math.max(FARM_PLACEMENT_HEIGHT, Math.max(target.width ?? 100, target.depth ?? 100) * 1.25);
      const start = initialBuildPoint(target, land, { width: lotWidth, depth: lotDepth }, "lot");
      const placementCenter = new LngLat(start[0], start[1]);
      const { zoom } = native.calculateCameraOptionsFromTo(placementCenter, height, placementCenter, 0);
      native.flyTo({ center: start, zoom, pitch: 0, duration: 650 });
      setMessage(`Desplaza el mapa para ubicar un lote de ${lotWidth} × ${lotDepth} m dentro de la finca.`);
    } else {
      setMode(null);
      setMessage("Añade una finca antes de crear lotes.");
    }
  }

  function openLotAddPage() {
    if (!land.farms.length) { setMessage("Añade una finca antes de crear lotes."); return; }
    setSubmenuPage("root");
    startNewPlot();
  }

  function startPlotVertexEdit() {
    if (!map) return;
    setPendingLotRemoval(false);
    setSubmenuPage("root");
    setTool(null);
    onCloseMenu();
    setMapAction(null);
    setDraft(undefined);
    setSelected(undefined);
    setSelectedAnimal(null);
    setMode("select-plot-vertex");
    setMessage("Ve al mapa y selecciona el lote o el área de animales que quieres ajustar.");
  }

  function chooseTool(next: (typeof tools)[number]["id"]) {
    setPractice(undefined);
    setSite(undefined);
    setTool(tool === next ? null : next);
    setSubmenuPage("root");
    setMode(null);
    setMapAction(null);
    setDraft(undefined);
    setFarmDraft(undefined);
    setHarvestIds([]);
    setResourceKind(null);
    setHouseJoystick(null);
    setFarmVertexAction(null);
    setFarmVertexPosition(null);
    setMessage("");
    onCloseMenu();
  }

  function startResourceDefinition(kind: LandResource["kind"]) {
    setResourceKind(kind);
    const native = map as unknown as MapLibre | null;
    const center = native?.getCenter();
    const centerCoordinate: Coordinate = center ? [center.lng, center.lat] : [0, 0];
    const points = resourceRectangle(centerCoordinate, centerCoordinate[1]);
    setDraft(points);
    setSelected(undefined);
    setSelectedAnimal(null);
    setFarmVertexAction(null);
    setFarmVertexPosition(null);
    setHouseJoystick(native ? native.project(centerCoordinate) : null);
    setMapAction(null);
    setFocusedAsset(null);
    onFocusLimitChange(null);
    setTool(null);
    setMode("resource-draw");
    onCloseMenu();
    setMessage(kind === "forest" ? "Ajusta los ocho vértices del área forestal; arrastra el centro para moverla." : "Ajusta los ocho vértices de la cuenca hídrica; arrastra el centro para moverla.");
  }

  function addResourceVertex() {
    if (!draft || farmVertexAction === null) return;
    const index = farmVertexAction;
    const next = (index + 1) % draft.length;
    const midpoint: Coordinate = [(draft[index][0] + draft[next][0]) / 2, (draft[index][1] + draft[next][1]) / 2];
    const updated = draft.slice();
    updated.splice(index + 1, 0, midpoint);
    setDraft(updated);
    setVertex(index + 1);
    setFarmVertexAction(index + 1);
    setFarmVertexPosition(map ? (map as unknown as MapLibre).project(midpoint) : null);
    setMessage("Vértice añadido. Arrástralo para ajustar el área.");
  }

  function deleteResourceVertex() {
    if (!draft || farmVertexAction === null || draft.length <= 3) {
      setMessage("El área debe conservar al menos tres vértices.");
      return;
    }
    const updated = draft.filter((_, index) => index !== farmVertexAction);
    setDraft(updated);
    setFarmVertexAction(null);
    setFarmVertexPosition(null);
    setVertex(Math.min(vertex, updated.length - 1));
    setMessage("Vértice eliminado. Ajusta el área y guárdala.");
  }

  function saveResourceArea() {
    if (!resourceKind || !draft || draft.length < 3) {
      setMessage("Marca al menos tres vértices para definir el área.");
      return;
    }
    const label = resourceKind === "forest" ? "Recurso forestal" : "Recurso hídrico";
    const count = land.resources.filter((item) => item.kind === resourceKind).length + 1;
    const resource: LandResource = { id: crypto.randomUUID(), kind: resourceKind, name: `${label} ${String(count).padStart(2, "0")}`, points: draft };
    setLand((current) => ({ ...current, resources: [...current.resources, resource] }));
    setDraft(undefined);
    setResourceKind(null);
    setFarmVertexAction(null);
    setFarmVertexPosition(null);
    setHouseJoystick(null);
    setMode(null);
    setMessage(`${resource.name} delimitado y guardado en el mapa.`);
  }

  function openPanel(next: Panel) {
    onCloseMenu();
    setPanel(next);
  }

  function closePanel() {
    dialog.current?.close();
    setPanel(null);
    setSite(undefined);
    setLookupError("");
  }

  function pickFarm(id: string, plot?: Plot) {
    const next = land.farms.find((item) => item.id === id);
    if (!next) return;
    setFarmId(id);
    setSelected(plot);
    setMode(null);
    setDraft(undefined);
    setHarvestIds([]);
    setTool("lot");
    closePanel();
    map?.flyTo({ center: next.center, zoom: 17.7, pitch: 25, duration: 650 });
  }

  function leaveFocusForAction() {
    setFocusedAsset(null);
    setPendingFocusDelete(false);
    focusReturn.current = null;
    onFocusLimitChange(null);
  }

  function runFocusAction(action: "improve" | "edit-farm" | "move-house" | "wallet" | "storage" | "edit-area" | "plant" | "fertilize" | "harvest" | "status" | "feed" | "milk" | "sell" | "sell-eggs" | "sell-chicken") {
    if (!focusedAsset) return;
    const owner = land.farms.find((item) => item.id === focusedAsset.farmId);
    if (!owner) return;
    if (action === "edit-farm") { leaveFocusForAction(); startFarmVertexEdit(); return; }
    if (action === "move-house") { leaveFocusForAction(); startMoveHouse(); return; }
    if (action === "wallet") { leaveFocusForAction(); openPanel("Billetera"); return; }
    if (action === "improve") {
      leaveFocusForAction();
      setFarmId(owner.id);
      if (site?.action === "improve") {
        guideActionRef.current = "care";
        setLand(current => ({ ...current, guide: { ...current.guide, ...lessonSettings(current, owner, "resources-started") } }));
      }
      setMapAction("upgrades");
      return;
    }
    if (action === "storage") { leaveFocusForAction(); openPanel("Almacenamiento"); return; }
    const plot = focusedAsset.kind === "plot" ? land.plots.find((item) => item.id === focusedAsset.id) : undefined;
    const structure = focusedAsset.kind === "animal"
      ? owner.structures?.find((item) => item.kind === focusedAsset.id) : undefined;
    if (action === "edit-area") {
      const points = plot?.points ?? (structure ? animalStructureFootprint(owner, structure) : undefined);
      if (!points) return;
      leaveFocusForAction();
      setFarmId(owner.id);
      setSelected(plot);
      setSelectedAnimal(structure ? { farmId: owner.id, kind: structure.kind } : null);
      setDraft(points);
      const focusCenter = points.reduce<Coordinate>((total, point) => [total[0] + point[0] / points.length, total[1] + point[1] / points.length], [0, 0]);
      setHouseJoystick((map as unknown as MapLibre).project(focusCenter));
      setFarmVertexAction(null);
      setFarmVertexPosition(null);
      setPendingLotRemoval(false);
      setMode("vertex");
      setMessage("Arrastra los vértices del área directamente en el mapa.");
      return;
    }
    if (action === "status" && plot) {
      statusDialog.current?.showModal();
      return;
    }
    if (plot && (action === "plant" || action === "fertilize" || action === "harvest")) {
      leaveFocusForAction();
      setSelected(plot);
      setFarmId(owner.id);
      if (action === "plant") { setPlantChoice(null); setMapAction("plant"); }
      if (action === "fertilize") setMapAction("fertilizer");
      if (action === "harvest") { setHarvestIds([plot.id]); setMapAction("harvest"); setMode("harvest"); }
      return;
    }
    if (!structure || !["feed", "milk", "sell", "sell-eggs", "sell-chicken"].includes(action)) return;
    if (action === "milk" && structure.kind !== "cattle") return;
    const economy = animalEconomy[structure.kind];
    const maximum = structure.kind === "pigs" ? 10 : 12;
    if ((structure.soldAnimals ?? 0) >= maximum) {
      setMessage("No quedan animales disponibles para esta venta simulada.");
      return;
    }
    if (action === "feed") {
      if (structure.lastFedAt) { setMessage("Los animales ya recibieron alimento para este ciclo."); return; }
      const fedAt = new Date().toISOString();
      setLand((current) => ({ ...current,
        farms: current.farms.map((item) => item.id !== owner.id ? item : { ...item,
          structures: item.structures?.map((entry) => entry.kind === structure.kind ? { ...entry, lastFedAt: fedAt } : entry) }),
        movements: [...current.movements, { id: crypto.randomUUID(), farmId: owner.id,
          concept: `Alimentación de ${structure.kind}`, amount: -economy.feed }],
      }));
      setMessage(`Alimento registrado · costo simulado ${money.format(economy.feed)}.`);
      if (animalGuideActive.current) { animalGuideActive.current = false; setSite(undefined); leaveFocusForAction(); }
      return;
    }
    if (!structure.lastFedAt) { setMessage("Alimenta los animales antes de registrar su producción."); return; }
    const production: AnimalProduct = action === "milk" ? "milk" : structure.kind === "cattle" ? "beef"
      : structure.kind === "pigs" ? "pork" : action === "sell-chicken" ? "chicken" : "eggs";
    const event = { id: crypto.randomUUID(), at: new Date().toISOString() };
    if (action === "milk") {
      setLand(current => completeAnimalProduction(current, owner.id, production, event) ?? current);
      setMessage("Ordeñada registrada · actividad simulada.");
      if (animalGuideActive.current) { animalGuideActive.current = false; setSite(undefined); leaveFocusForAction(); }
      return;
    }
    const product = structure.kind === "chickens" ? action === "sell-chicken" ? "carne de pollo" : "huevos" : economy.product;
    const saleValue = structure.kind === "chickens" && action === "sell-chicken" ? chickenMeatSale : economy.sale;
    const movement = { id: crypto.randomUUID(), farmId: owner.id, concept: `Venta simulada de ${product}`, amount: saleValue };
    setLand(current => {
      const updated = completeAnimalProduction(current, owner.id, production, event);
      return updated ? { ...updated, movements: [...updated.movements, movement] } : current;
    });
    setMessage(`Venta simulada de ${product} · ${money.format(saleValue)}.`);
    if (animalGuideActive.current) { animalGuideActive.current = false; setSite(undefined); leaveFocusForAction(); }
  }

  function confirmFocusedDeletion() {
    if (!focusedAsset || !pendingFocusDelete) return;
    const target = focusedAsset;
    closeMapFocus();
    if (target.kind === "house" || target.kind === "farm") {
      setLand((current) => ({ ...current,
        farms: current.farms.filter((item) => item.id !== target.farmId),
        plots: current.plots.filter((item) => item.farmId !== target.farmId),
        movements: current.movements.filter((item) => item.farmId !== target.farmId),
        harvests: current.harvests.filter((item) => item.farmId !== target.farmId),
        animalProduction: current.animalProduction?.filter(item => item.farmId !== target.farmId),
      }));
      setFarmId(land.farms.find((item) => item.id !== target.farmId)?.id ?? "");
      setSelected(undefined);
      setMessage("Finca eliminada.");
    } else if (target.kind === "animal") {
      setLand((current) => ({ ...current, farms: current.farms.map((item) => item.id !== target.farmId ? item : {
        ...item, structures: item.structures?.filter((entry) => entry.kind !== target.id),
        solarInstallations: item.solarInstallations?.filter(installation => installation.roof !== target.id),
      }) }));
      setMessage("Granja para animales eliminada.");
    } else {
      setLand((current) => ({ ...current, plots: current.plots.filter((item) => item.id !== target.id) }));
      setSelected(undefined);
      setMessage("Lote eliminado.");
    }
  }

  const focusedPlot = focusedAsset?.kind === "plot" ? land.plots.find((item) => item.id === focusedAsset.id) : undefined;
  const plotOwner = focusedPlot && land.farms.find((item) => item.id === focusedPlot.farmId);
  const focusedAnimal = focusedAsset?.kind === "animal"
    ? land.farms.find((item) => item.id === focusedAsset.farmId)?.structures?.find((item) => item.kind === focusedAsset.id)
    : undefined;
  const focusedMenuTitle = focusedAsset?.kind === "house" || focusedAsset?.kind === "farm"
    ? land.farms.find((item) => item.id === focusedAsset.farmId)?.name ?? "Finca"
    : focusedAsset?.kind === "animal"
      ? focusedAnimal?.kind === "cattle" ? "Granja de reses" : focusedAnimal?.kind === "pigs" ? "Granja de cerdos" : "Granja de pollos"
      : focusedPlot?.crop && !focusedPlot.harvested ? `Siembra de ${focusedPlot.crop}` : "Lote para siembra";

  useEffect(() => {
    if (!map) return;
    const native = map as unknown as MapLibre;
    const source = "land-mission-focus";
    native.addSource(source, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    native.addLayer({ id: source + "-area", source, type: "line", filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "line-color": "#62ddff", "line-width": 3, "line-dasharray": [3, 2] } });
    native.addLayer({ id: source + "-point", source, type: "circle", filter: ["==", ["geometry-type"], "Point"],
      paint: { "circle-radius": 6, "circle-color": "#62ddff", "circle-stroke-color": "#07101a", "circle-stroke-width": 2 } });
    native.addLayer({ id: source + "-label", source, type: "symbol", filter: ["==", ["geometry-type"], "Point"],
      layout: { "text-field": ["get", "label"], "text-font": ["Open Sans Semibold"], "text-size": 12, "text-offset": [0, -2], "text-allow-overlap": true },
      paint: { "text-color": "#92e8ff", "text-halo-color": "#07101a", "text-halo-width": 2 } });
    return () => {
      if (!native.style) return;
      for (const id of [source + "-label", source + "-point", source + "-area"]) if (native.getLayer(id)) native.removeLayer(id);
      if (native.getSource(source)) native.removeSource(source);
    };
  }, [map]);

  useEffect(() => {
    if (!map) return;
    const native = map as unknown as MapLibre;
    const source = native.getSource<import("maplibre-gl").GeoJSONSource>("land-mission-focus");
    const show = land.guide?.introSeen && !land.guide.minimized && !focusedAsset && (!mode || mode === "guide-plot" || mode === "insert" || mode === "add-lot");
    if (site && mode === "guide-site") {
      const { center, title, points } = site.asset;
      source?.setData({ type: "FeatureCollection", features: [
        { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[...points, points[0]]] } },
        { type: "Feature", properties: { label: title }, geometry: { type: "Point", coordinates: center } },
      ] });
      return;
    }
    source?.setData(show && guideTarget ? guideTarget.data : { type: "FeatureCollection", features: [] });
  }, [map, guideTarget, land.guide, focusedAsset, mode, site]);

  function focusGuideMission(mission?: FarmMissionId) {
    if (mission) setGuideMission({ mission, key: guideProgressKey });
    const target = guideMapTarget(land, activeFarm, mission);
    if (!map || !target || !activeFarm) return;
    const native = map as unknown as MapLibre;
    const center = new LngLat(target.center[0], target.center[1]);
    const height = Math.max(FARM_PLACEMENT_HEIGHT, Math.max(activeFarm.width ?? 100, activeFarm.depth ?? 100) * 1.3);
    const { zoom } = native.calculateCameraOptionsFromTo(center, height, center, 0);
    native.flyTo({ center: target.center, zoom: Math.min(native.getMaxZoom(), zoom ?? native.getZoom()), pitch: 0,
      offset: native.getCanvas().clientWidth < 700 ? [-45, 140] : [-90, 35], duration: 650 });
  }

  function completePractice(owner: Farm, lesson: "lot-purpose" | "plant-status") {
    setPractice(undefined);
    setGuideMission(null);
    setLand(current => ({ ...current, guide: { ...current.guide, ...lessonSettings(current, owner, lesson) } }));
  }

  function continueGuide(requested: RouteAction) {
    setPractice(undefined);
    animalGuideActive.current = false;
    setGuideMission(null);
    setSite(undefined);
    const action = requested;
    guideActionRef.current = null;
    setFocusedAsset(null);
    setPanel(null);
    setMode(null);
    setMapAction(null);
    setTool(null);
    setSelectedAnimal(null);
    onCloseMenu();
    if (action === "create-farm") { startFarmPlacement(); return; }
    if (!activeFarm) return;
    setFarmId(activeFarm.id);
    if (action === "inspect-home") {
      targetSite({ action: "intro-home", asset: { kind: "house", id: activeFarm.id, farmId: activeFarm.id,
        title: "CASA DE " + activeFarm.name, center: activeFarm.houseLocation ?? activeFarm.center, points: farmHouseFootprint(activeFarm) } });
    } else if (action === "add-plot") {
      startNewPlot();
    } else if (action === "plant" || action === "resize-plot" || action === "inspect-crop" || action === "harvest") {
      const plot = lessonPlot(land, activeFarm, action === "harvest" ? "inspect-crop" : action);
      if (!plot) { if (action !== "inspect-crop") startNewPlot(); return; }
      setPractice({ id: plot.id, action });
      setGuideMission({ mission: "planting", key: guideProgressKey });
      setMessage("");
      focusPlot(plot);
    } else {
      targetSite({ action, asset: { kind: "house", id: activeFarm.id, farmId: activeFarm.id, title: "CASA DE " + activeFarm.name,
        center: activeFarm.houseLocation ?? activeFarm.center, points: farmHouseFootprint(activeFarm) } });
    }
  }

  function targetSite(target: GuidedSite) {
    if (!map) return;
    setSite(target);
    setPractice(undefined);
    setMessage("");
    enterSite(target);
  }

  function continueAnimalGuide() {
    if (!map || !activeFarm) return;
    const journey = animalJourney(land, activeFarm);
    if (!journey.next) { pickFarm(activeFarm.id); return; }
    setFarmId(activeFarm.id);
    setSite(undefined);
    setTool(null); setPanel(null); setMapAction(null); setMode(null);
    onCloseMenu();
    if (!journey.structure) {
      const build = livestock.find(item => item.id === journey.next?.species);
      if (build) startAnimalBuild(build);
      return;
    }
    targetSite({ action: "animal", asset: { kind: "animal", id: journey.structure.kind, farmId: activeFarm.id,
      title: livestock.find(item => item.id === journey.structure?.kind)?.structure ?? "Granja de animales",
      center: journey.structure.location, points: animalStructureFootprint(activeFarm, journey.structure) } });
  }

  const companion = selectedGuide(land.guide);
  const siteFocus = site && site.asset.id === focusedAsset?.id && site.asset.farmId === activeFarm?.id ? site.action : undefined;
  const guidedInventory = panel === "Almacenamiento" && activeFarm && site?.asset.farmId === activeFarm.id &&
    (site.action === "stock" || site.action === "market") ? harvestProgress(land, activeFarm).item : undefined;
  const guidedAnimalInventory = panel === "Almacenamiento" && activeFarm && site?.asset.farmId === activeFarm.id && site.action === "animal-stock";
  const estimate = guidedInventory && exportEstimate(guidedInventory);
  const animalStep = siteFocus === "animal" && activeFarm ? animalJourney(land, activeFarm) : undefined;
  const animalButton = animalStep?.phase === "feed" ? "feed" : animalStep?.next?.id;
  const guidedHarvest = practice?.action === "harvest" && mode === "harvest";
  function verifyBatch(batch: Harvest, reserve = false) {
    if (!activeFarm || batch.farmId !== activeFarm.id || !site || batch.id !== guidedInventory?.id) return;
    const lesson = site.action + "/" + batch.id;
    if (reserve && site.action === "market" && !batch.euReservation && !batch.sold) reserveHarvestForEu(batch.id);
    setLand(current => ({ ...current, guide: { ...current.guide, ...lessonSettings(current, activeFarm, lesson) } }));
    closePanel();
  }
  function verifyAnimalInventory() {
    if (!activeFarm || !guidedAnimalInventory) return;
    setLand(current => ({ ...current, guide: { ...current.guide, ...lessonSettings(current, activeFarm, "animal-stock") } }));
    closePanel();
  }
  const guidedFocus = practicePlot && focusedPlot?.id === practicePlot.id ? practice?.action : undefined;
  const guidedEdit = practice?.action === "resize-plot" && selected?.id === practice.id && mode === "vertex" && !selectedAnimal;
  const guidedPlant = practice?.action === "plant" && selected?.id === practice.id && mapAction === "plant";
  const guidedPlacement = !land.guide?.minimized && land.guide?.characterConfirmed &&
    ((mode === "insert" && !hasFarms) || (mode === "add-lot" && activeFarm && !land.guide.welcomeLessons?.[activeFarm.id]?.includes("lot-expand")));
  const coaching = mode === "guide-plot" || mode === "guide-site" || siteFocus || guidedFocus || guidedEdit || guidedPlacement
    || (mode === "build-animal" && !land.guide?.minimized);
  const siteName = site?.action === "animal" ? site.asset.title.toLocaleLowerCase("es-CO") : "casa";
  return <>
    {coaching && !pendingFocusDelete && !panel && !tool && !menuAnchor && <aside className={styles.mapCoach} data-focus={Boolean(guidedFocus || siteFocus)} aria-label="Ayuda del acompañante">
      <GuidePortrait character={companion} gesture={guidedFocus === "plant" ? "plant" : "point"} />
      <div role="status"><strong>{companion.name}</strong>
        {mode === "insert" ? "Desliza el mapa.\n\nCuando el terreno esté listo, toca Definir finca."
        : mode === "add-lot" ? "Busca un espacio libre dentro de la finca.\n\nDesliza el mapa y toca Añadir lote cuando quede bien ubicado."
        : mode === "build-animal" ? "Mueve el mapa hasta que el corral quepa sin tocar otros lotes. Confirma con Ubicar."
        : mode === "guide-site" ? message || "Toca la zona marcada (" + siteName + ") para verla de cerca."
        : siteFocus === "intro-home" ? "Estamos junto a la casa.\n\nAquí están el silo y los accesos a lotes, almacenamiento y mejoras."
        : siteFocus === "improve" ? "Pulsa Mejoras. Invierte los ingresos simulados en agua o en un área de paneles solares."
        : siteFocus === "stock" ? "Pulsa Almacenamiento para comprobar los kilos de tu cosecha."
        : siteFocus === "animal-stock" ? "Pulsa Almacenamiento para revisar la producción animal registrada."
        : siteFocus === "market" ? "Abre Almacenamiento para comparar el costo y el ingreso de exportar."
        : animalStep ? animalStep.phase === "feed" ? "Pulsa Dar alimento antes de producir." : "Pulsa " + animalStep.next?.instruction + " para registrar el producto."
        : guidedFocus === "harvest" ? "Pulsa Cosechar. Después elegirás el peso que va a la bodega."
        : mode === "guide-plot" ? message || "Toca " + (practicePlot?.name ?? "el lote") + " para verlo en primer plano."
        : guidedEdit ? "Arrastra una esquina hacia afuera para ampliar o hacia dentro para reducir. Toca Guardar lote para confirmar."
        : guidedFocus === "resize-plot" ? "Ya lo vemos de cerca. Toca Modificar área para mover las esquinas."
        : guidedFocus === "plant" ? "Toca Iniciar siembra para elegir tu cultivo."
        : "Ver estado muestra el avance. Fertilizar aporta nutrientes y Cosechar registra lo recogido."}
        {(mode === "guide-plot" || mode === "guide-site") && <div>
          {site && <button type="button" onClick={() => enterSite(site)}>{site.action === "animal" ? "Ver granja" : "Ver casa"}</button>}
          {practicePlot && <button type="button" onClick={() => focusPlot(practicePlot)}>Abrir lote</button>}
          <button type="button" onClick={() => { setMode(null); setPractice(undefined); setSite(undefined); setMessage(""); setGuideMission(null); }}>Volver</button>
        </div>}
      </div>
    </aside>}
    {walkthrough && <div className={styles.walkthroughBadge} role="status">Recorrido de prueba · guardado aparte</div>}
    {loaded && <LandGuide land={land} farm={activeFarm} ready={Boolean(map)} writeError={writeError}
      activity={mode === "insert" ? "farm-placement" : mode === "add-lot" ? "lot-placement" : mapAction === "plant" ? plantChoice ? "crop-chosen" : "planting" : tool === "farm" && submenuPage === "farm-upgrades" ? "improvements" : "idle"}
      busy={Boolean(mode || tool || focusedAsset || mapAction || panel || menuAnchor || farmSelectorOpen || guidePicker)}
      onSettings={settings => setLand(current => ({ ...current, guide: { ...current.guide, ...settings } }))}
      onFocus={focusGuideMission}
      onAction={continueGuide} onAnimalAction={continueAnimalGuide} />}
    {guidePicker && <SamiScene character={guideCharacters.find(character => character.id === guidePicker)!} welcome ready
      cue={{ gesture: "welcome", title: "Tu acompañante de campo", message: "Elige quién te acompañará en Mi ruta. Tu finca, tus siembras y los pasos completados se conservan al cambiar de acompañante." }}
      chain={{ title: "Cambiar acompañante", active: 0, complete: false, steps: [{ id: "guide", title: "Acompañante", complete: false }] }}
      stepLabel="Cambiar acompañante" actionLabel="Guardar acompañante" onSelectCharacter={setGuidePicker}
      onDismiss={() => setGuidePicker(null)} onAction={() => {
        setLand(current => ({ ...current, guide: { ...current.guide, characterId: guidePicker } })); setGuidePicker(null);
      }} />}
    {land.farms.length > 0 && <div ref={farmSelector} className={styles.farmQuickSelect}>
      <span>FINCAS</span>
      <button className={styles.farmSelectButton} type="button" aria-label="Seleccionar finca en el visor Land"
        aria-expanded={farmSelectorOpen} aria-controls="land-farm-list" onClick={() => setFarmSelectorOpen((open) => !open)}>
        {(farm ?? land.farms[0]).name.toLocaleUpperCase("es-CO")} <span aria-hidden="true">▾</span>
      </button>
      {farmSelectorOpen && <div id="land-farm-list" className={styles.farmSelectList} role="group" aria-label="Lista de fincas">
        {[...land.farms].sort((left, right) => (farmNumber(left.name) ?? Infinity) - (farmNumber(right.name) ?? Infinity))
          .map((item) => <button key={item.id} type="button" aria-current={item.id === (farmId || land.farms[0].id) ? "true" : undefined}
            onClick={() => focusFarmFromSelector(item.id)}>{item.name.toLocaleUpperCase("es-CO")}</button>)}
      </div>}
    </div>}
    {focusedPlot && plotOwner && <PlotStatus key={focusedPlot.id} dialogRef={statusDialog}
      plot={focusedPlot} farm={plotOwner}
      guide={guidedFocus === "inspect-crop" ? companion : undefined}
      onFinish={guidedFocus === "inspect-crop" ? () => { completePractice(plotOwner, "plant-status"); closeMapFocus(); } : undefined}
      onSaveSize={(initialSizeMm) => {
        if (!focusedPlot.planting) return;
        const updated = { ...focusedPlot, planting: { ...focusedPlot.planting, initialSizeMm } };
        setLand((current) => ({ ...current, plots: current.plots.map((item) => item.id === updated.id ? updated : item) }));
        setSelected((current) => current?.id === updated.id ? updated : current);
      }} />}
    {focusedAsset && <section className={styles.mapFocusBar} aria-label="Elemento en primer plano en el mapa">
      <strong>{focusedAsset.title}</strong>
      <button type="button" onClick={closeMapFocus}>Volver a la vista</button>
    </section>}
    {focusedAsset && <aside ref={focusActionsRef} className={styles.mapFocusActions} aria-label={`Acciones de ${focusedAsset.title}`}>
      <strong>{focusedMenuTitle}</strong>
      {pendingFocusDelete ? <>
        <p>¿Eliminar {focusedAsset.kind === "house" || focusedAsset.kind === "farm" ? "esta finca y todo su contenido" : focusedAsset.kind === "animal" ? "esta granja de animales" : "este lote"}?</p>
        <div className={styles.mapFocusConfirmRow}>
          <button type="button" onClick={() => setPendingFocusDelete(false)}>Conservar</button>
          <button className={styles.mapFocusDanger} type="button" onClick={confirmFocusedDeletion}>Sí, eliminar</button>
        </div>
      </> : <>
        {(focusedAsset.kind === "house" || focusedAsset.kind === "farm") && <>
          <LandAction model="ajustar-vertices" iconBadge="pencil" onClick={() => runFocusAction("edit-farm")}>Modificar finca</LandAction>
          <LandAction model="casa-finca" onClick={() => runFocusAction("move-house")}>Mover casa</LandAction>
          {focusedAsset.kind === "house" && <LandAction model="mejoras-innovaciones" data-coached={siteFocus === "improve"} onClick={() => runFocusAction("improve")}>Mejoras</LandAction>}
          {focusedAsset.kind === "house" && <LandAction model="almacenamiento" data-coached={siteFocus === "stock" || siteFocus === "market" || siteFocus === "animal-stock"} onClick={() => runFocusAction("storage")}>Almacenamiento</LandAction>}
          <LandAction model="billetera" onClick={() => runFocusAction("wallet")}>Billetera</LandAction>
        </>}
        {focusedAsset.kind === "plot" && focusedPlot && <>
          <LandAction model="ajustar-vertices" iconBadge="pencil" data-coached={guidedFocus === "resize-plot"} onClick={() => runFocusAction("edit-area")}>Modificar área</LandAction>
          {focusedPlot.prepared && !focusedPlot.crop && !focusedPlot.harvested &&
            <LandAction model="nueva-siembra" iconBadge="plus" data-coached={guidedFocus === "plant"} onClick={() => runFocusAction("plant")}>Iniciar siembra</LandAction>}
          {focusedPlot.crop && !focusedPlot.harvested && <>
            <LandAction model="fertilizar" iconBadge="fertilizer" onClick={() => runFocusAction("fertilize")}>Fertilizar</LandAction>
            <LandAction model="cosechar-siembra" iconBadge="harvest" data-coached={guidedFocus === "harvest"} onClick={() => runFocusAction("harvest")}>Cosechar</LandAction>
          </>}
          <LandAction model="seleccionar-lote" data-coached={guidedFocus === "inspect-crop"} onClick={() => runFocusAction("status")}>Ver estado</LandAction>
        </>}
        {focusedAsset.kind === "animal" && focusedAnimal && <>
          <LandAction model="ajustar-vertices" iconBadge="pencil" onClick={() => runFocusAction("edit-area")}>Modificar área</LandAction>
          <LandAction model="granja-animales" iconBadge="animal" data-coached={animalButton === "feed"} onClick={() => runFocusAction("feed")}>Dar alimento</LandAction>
          {focusedAnimal.kind === "cattle" && <LandAction model="establo-res" data-coached={animalButton === "milk"} onClick={() => runFocusAction("milk")}>Ordeñar</LandAction>}
          {focusedAnimal.kind === "chickens" ? <>
            <LandAction model="cesta-huevos" iconBadge="shopping" data-coached={animalButton === "eggs"} onClick={() => runFocusAction("sell-eggs")}>Recoger y vender huevos</LandAction>
            <LandAction model="carne-pollo" iconBadge="shopping" data-coached={animalButton === "chicken"} onClick={() => runFocusAction("sell-chicken")}>Vender carne<br />de pollo</LandAction>
          </> : <LandAction model="carne-res" iconBadge="shopping" data-coached={animalButton === (focusedAnimal.kind === "pigs" ? "pork" : "beef")} onClick={() => runFocusAction("sell")}>
            Vender carne<br />de {focusedAnimal.kind === "cattle" ? "res" : "cerdo"}
          </LandAction>}
        </>}
        <button className={styles.mapFocusDeleteStrip} type="button" onClick={() => setPendingFocusDelete(true)}>
          Eliminar {focusedAsset.kind === "house" || focusedAsset.kind === "farm" ? "finca" : focusedAsset.kind === "animal" ? "granja" : "lote"}
        </button>
      </>}
      {message && <p role="status">{message}</p>}
    </aside>}
    {(mode === "insert" || mode === "add-lot" || mode === "build-animal" || mode === "solar-place") && <section className={styles.placement}
      aria-label={mode === "insert" ? "Ubicar finca en el mapa" : mode === "add-lot" ? "Ubicar lote en el mapa" : mode === "solar-place" ? "Ubicar paneles solares en el mapa" : "Ubicar construcción en el mapa"}>
      <span className={styles.placementPin} data-eligible={!placementBlocked} aria-hidden="true">
        <span className={styles.placementPinBase} />
        <svg viewBox="0 0 32 44" focusable="false"><path d="M16 1C7.7 1 1 7.7 1 16c0 11 15 27 15 27s15-16 15-27C31 7.7 24.3 1 16 1Z"/><circle cx="16" cy="16" r="7.2"/></svg>
      </span>
      <div className={styles.placementActions}>
        {mode === "insert" && <button className={styles.definePlacement} type="button" disabled={placementBlocked} onClick={confirmFarmPlacement}>Definir finca</button>}
        {mode === "add-lot" && <button className={styles.definePlacement} type="button" disabled={placementBlocked} onClick={confirmLotPlacement}>Añadir lote</button>}
        {mode === "build-animal" && <button className={styles.definePlacement} type="button" disabled={placementBlocked} onClick={confirmAnimalBuild}>Ubicar {animalBuild?.name}</button>}
        {mode === "solar-place" && <button className={styles.definePlacement} type="button" disabled={placementBlocked} onClick={() => map && saveSolarInstallation(placementCenter(map as unknown as MapLibre))}>Guardar paneles</button>}
        <button type="button" onClick={() => { setMode(null); setAnimalBuild(null); setSolarDraft(undefined); setEditingFarmSize(false); setEditingAssetSize(false); }}>Cancelar</button>
        {mode === "insert" && <div className={styles.placementDimensionsRow}>
          <p className={styles.placementDimensions} role="status">{farmWidth} × {farmDepth} m</p>
          <button className={styles.placementEditSize} type="button" aria-label="Editar dimensiones de la finca"
            aria-expanded={editingFarmSize} onClick={() => {
              setFarmSizeDraft({ width: String(farmWidth), depth: String(farmDepth) });
              setEditingFarmSize((open) => !open);
            }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16.5-.8 4.3 4.3-.8L20 7.5 16.5 4 4 16.5Z"/><path d="m14.8 5.7 3.5 3.5"/></svg>
          </button>
        </div>}
        {(mode === "add-lot" || mode === "build-animal") && <div className={styles.placementDimensionsRow}>
          <p className={styles.placementDimensions} role="status">{mode === "add-lot" ? `${lotWidth} × ${lotDepth}` : `${animalBuild?.width ?? 0} × ${animalBuild?.depth ?? 0}`} m</p>
          <button className={styles.placementEditSize} type="button" aria-label={`Editar dimensiones del ${mode === "add-lot" ? "lote" : "área de animales"}`}
            aria-expanded={editingAssetSize} onClick={() => {
              setAssetSizeDraft(mode === "add-lot" ? { width: String(lotWidth), depth: String(lotDepth) } : { width: String(animalBuild?.width ?? 20), depth: String(animalBuild?.depth ?? 20) });
              setEditingAssetSize((open) => !open);
            }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16.5-.8 4.3 4.3-.8L20 7.5 16.5 4 4 16.5Z"/><path d="m14.8 5.7 3.5 3.5"/></svg>
          </button>
        </div>}
        {(mode === "insert" || mode === "add-lot") && (placementBlocked || placementStatus) && <span className={styles.placementValidation} role="status">{placementStatus || "Mueve el mapa a un espacio disponible."}</span>}
        {mode === "build-animal" && (placementBlocked || placementStatus) && <span className={styles.placementValidation} role="status">{placementStatus || "Mueve el mapa a un espacio disponible dentro de la finca."}</span>}
        {mode === "solar-place" && <div className={styles.solarPlacementSize}><span>{solarDraft?.count} paneles · {solarDraft?.width} × {solarDraft?.depth} m</span>
          <label>Ancho <input type="number" min="2" max="200" value={solarDraft?.width ?? 6} onChange={event => setSolarDraft(current => current && { ...current, width: Number(event.target.value) })} /></label>
          <label>Largo <input type="number" min="2" max="200" value={solarDraft?.depth ?? 4} onChange={event => setSolarDraft(current => current && { ...current, depth: Number(event.target.value) })} /></label>
          <label>Paneles <input type="number" min="1" max="64" value={solarDraft?.count ?? 8} onChange={event => setSolarDraft(current => current && { ...current, count: Number(event.target.value) })} /></label>
          {placementStatus && <span className={styles.placementValidation} role="status">{placementStatus}</span>}
        </div>}
        {mode === "insert" && editingFarmSize && <div className={styles.farmSizeEditor}>
          <label>Ancho (m)<input type="number" min="20" max="10000" step="20" value={farmSizeDraft.width} onChange={(event) => setFarmSizeDraft((draft) => ({ ...draft, width: event.target.value }))} /></label>
          <label>Largo (m)<input type="number" min="20" max="10000" step="20" value={farmSizeDraft.depth} onChange={(event) => setFarmSizeDraft((draft) => ({ ...draft, depth: event.target.value }))} /></label>
          <button type="button" onClick={applyFarmDimensions}>Aplicar tamaño</button>
        </div>}
        {mode !== "insert" && editingAssetSize && <div className={styles.farmSizeEditor}>
          <label>Ancho (m)<input type="number" min="5" max="2000" step="1" value={assetSizeDraft.width} onChange={(event) => setAssetSizeDraft((draft) => ({ ...draft, width: event.target.value }))}/></label>
          <label>Largo (m)<input type="number" min="5" max="2000" step="1" value={assetSizeDraft.depth} onChange={(event) => setAssetSizeDraft((draft) => ({ ...draft, depth: event.target.value }))}/></label>
          <button type="button" onClick={applyAssetDimensions}>Aplicar tamaño</button>
        </div>}
      </div>
    </section>}
    {farmTransformVisible && farm && farmDraft && <section className={styles.mapEditOverlay} aria-label="Mover o girar finca en el mapa">
      {mode === "farm-vertex" && <div className={styles.farmEditToolbar}>
        <span className={farmEditInvalid || pendingFarmRemoval ? styles.editToolbarWarning : undefined} role={farmEditInvalid || pendingFarmRemoval ? "alert" : undefined}>{pendingFarmRemoval ? "Pulsa de nuevo la papelera para eliminar esta finca y sus lotes." : farmEditInvalid ? farmEditWarning : "Usa las burbujas para mover o girar la casa o el terreno. El terreno arrastra todo lo que contiene."}</span>
        <div className={styles.editToolbarActions}>
          <button className={styles.editSaveButton} type="button" onClick={saveFarmBoundary}>Guardar finca</button>
          <div className={styles.editCancelGroup}>
            <button type="button" onClick={cancelFarmEdit}>Cancelar</button>
            <button className={styles.editDeleteButton} type="button" onClick={() => pendingFarmRemoval ? deleteFarm() : setPendingFarmRemoval(true)} aria-label={pendingFarmRemoval ? "Confirmar eliminación de finca" : "Eliminar finca"} title={pendingFarmRemoval ? "Confirmar eliminación de finca" : "Eliminar finca"}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 5h12M7 5V3h6v2m-8 0 1 12h8l1-12M8 8v6m4-6v6" /></svg></button>
          </div>
        </div>
      </div>}
      {mode === "farm-vertex" && farmVertexAction !== null && farmVertexPosition && <div className={styles.vertexActionBubble} style={{ left: farmVertexPosition.x, top: farmVertexPosition.y }}>
        <button type="button" onClick={addFarmVertex}>Añadir vértice</button>
        <button type="button" onClick={deleteFarmVertex}>Eliminar vértice</button>
      </div>}
      {terrainJoystick && <FarmTransformControl label="terreno" position={terrainJoystick}
        onStart={(action, event) => startTransform("farm", action, event)} onMove={moveTransform} onEnd={endTransform}
        onKeyDown={(action, event) => keyboardTransform("farm", action, event)} />}
      {houseJoystick && <FarmTransformControl label="casa" position={houseJoystick}
        onStart={(action, event) => startTransform("house", action, event)} onMove={moveTransform} onEnd={endTransform}
        onKeyDown={(action, event) => keyboardTransform("house", action, event)} />}
    </section>}
    {mode === "vertex" && (selected || selectedAnimal) && draft && <section className={styles.mapEditOverlay} aria-label={selectedAnimal ? "Editar área de animales en el mapa" : "Editar lote en el mapa"}>
      <div className={`${styles.farmEditToolbar} ${styles.lotEditToolbar}`}>
        <span className={`${styles.editToolbarHelp} ${pendingLotRemoval ? styles.editToolbarWarning : ""}`} role={pendingLotRemoval ? "alert" : undefined}>{pendingLotRemoval ? `Pulsa de nuevo la papelera para eliminar ${selectedAnimal ? "esta área animal" : "este lote"}.` : guidedEdit && farm && selected ? (validatePlot(farm, selected, draft, land.plots) || "Área actual · " + number.format(area(farm, draft)) + " m² · Guarda sin mover para conservarla.") : "Arrastra los vértices sobre el mapa para editar el polígono"}</span>
        <div className={styles.editToolbarActions}>
          <button className={styles.lotEditSave} type="button" onClick={() => saveGeometry(draft)}><span>Guardar<br />{selectedAnimal ? "área" : "lote"}</span></button>
          <div className={styles.editCancelGroup}>
            <button type="button" onClick={() => { setDraft(undefined); setSelectedAnimal(null); setFarmVertexAction(null); setFarmVertexPosition(null); setPendingLotRemoval(false); setMode(null); setPractice(undefined); setMessage("Edición cancelada."); }}>Cancelar</button>
            <button className={styles.editDeleteButton} type="button" onClick={() => pendingLotRemoval ? deleteLot() : setPendingLotRemoval(true)} aria-label={pendingLotRemoval ? "Confirmar eliminación de área" : "Eliminar área"} title={pendingLotRemoval ? "Confirmar eliminación de área" : "Eliminar área"}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 5h12M7 5V3h6v2m-8 0 1 12h8l1-12M8 8v6m4-6v6" /></svg></button>
          </div>
        </div>
      </div>
      {houseJoystick && <div className={styles.houseJoystick} style={{ left: houseJoystick.x, top: houseJoystick.y }} aria-hidden="true"><FourWayMoveIcon /></div>}
      {farmVertexAction !== null && farmVertexPosition && <div className={styles.vertexActionBubble} style={{ left: farmVertexPosition.x, top: farmVertexPosition.y }}>
        <button type="button" onClick={addPlotVertex}>Añadir vértice</button>
        <button type="button" onClick={deletePlotVertex}>Eliminar vértice</button>
      </div>}
    </section>}
    {mode === "resource-draw" && draft && resourceKind && <section className={styles.mapEditOverlay} aria-label={resourceKind === "forest" ? "Delimitar área forestal" : "Delimitar cuenca hídrica"}>
      <div className={`${styles.farmEditToolbar} ${styles.resourceEditToolbar}`}>
        <span>{resourceKind === "forest" ? "ÁREA FORESTAL" : "CUENCA HÍDRICA"} · {draft.length} vértices. Arrastra los vértices o el centro para mover el perímetro.</span>
        <div className={styles.editToolbarActions}>
          <button className={styles.editSaveButton} type="button" disabled={draft.length < 3} onClick={saveResourceArea}>Guardar área</button>
          <div className={styles.editCancelGroup}>
            <button type="button" onClick={() => { setDraft(undefined); setResourceKind(null); setFarmVertexAction(null); setFarmVertexPosition(null); setHouseJoystick(null); setMode(null); setMessage("Delimitación cancelada."); }}>Cancelar</button>
          </div>
        </div>
      </div>
      {farmVertexAction !== null && farmVertexPosition && <div className={styles.vertexActionBubble} style={{ left: farmVertexPosition.x, top: farmVertexPosition.y }}>
        <button type="button" onClick={addResourceVertex}>Añadir vértice</button>
        <button type="button" onClick={deleteResourceVertex}>Eliminar vértice</button>
      </div>}
      {houseJoystick && <div className={styles.houseJoystick} style={{ left: houseJoystick.x, top: houseJoystick.y }} aria-hidden="true"><FourWayMoveIcon /></div>}
    </section>}
    {selectingMapTarget && <span ref={selectionMarkerRef} className={styles.selectionMarker}
      aria-hidden="true">
      <span className={styles.selectionMarkerBase} />
      <svg viewBox="0 0 32 44" focusable="false"><path d="M16 1C7.7 1 1 7.7 1 16c0 11 15 27 15 27s15-16 15-27C31 7.7 24.3 1 16 1Z"/><circle cx="16" cy="16" r="7.2"/></svg>
    </span>}
    {(mode === "select-farm-lot" || mode === "select-farm-upgrades" || mode === "select-farm-animals" || mode === "select-plant-lot" || mode === "select-fertilizer-lot" || mode === "select-plot-vertex" || (mode === "harvest" && !guidedHarvest)) && <section className={styles.mapPrompt} role="status">
      <span>{mode === "select-farm-lot" ? "Selecciona una finca para añadir un lote" :
        mode === "select-farm-upgrades" ? "Selecciona la finca que quieres mejorar" :
        mode === "select-farm-animals" ? "Selecciona la finca para criar animales" :
        mode === "select-plant-lot" ? "Selecciona un lote preparado para sembrar" :
        mode === "select-fertilizer-lot" ? "Selecciona un lote sembrado" :
        mode === "select-plot-vertex" ? "Selecciona un lote o un área de animales para ajustar sus vértices" :
        "Selecciona en el mapa los lotes para cosechar"}</span>
      <button type="button" onClick={() => { setMode(null); setMapAction(null); setHarvestIds([]); setMessage(""); }}>Cancelar</button>
    </section>}
    {mapAction && <section className={styles.mapActionCard} data-action={mapAction} aria-label={mapAction === "upgrades" ? "Compras y mejoras de finca" : mapAction === "animals" ? "Construcción para animales" : mapAction === "plant" ? "Registrar siembra" : mapAction === "fertilizer" ? "Fertilizar lote" : "Registrar cosecha"}>
      <header><h2>{mapAction === "upgrades" ? "COMPRAS Y MEJORAS · " + (farm?.name ?? "") : mapAction === "animals" ? "ANIMALES · " + (activeFarm?.name ?? "") : mapAction === "plant" ? "NUEVA SIEMBRA" : mapAction === "fertilizer" ? "FERTILIZANTE" : "COSECHA"}</h2>
        <button type="button" aria-label="Cerrar opciones" onClick={closeMapAction}>×</button></header>
      {mapAction === "upgrades" && site?.action === "improve" && <div className={styles.plantCoach}>
        <GuidePortrait character={companion} gesture="point" /><span>Tu producción puede generar ingresos para mejorar la finca. Compara agua lluvia y energía solar. Los paneles pueden ir en terreno libre o en un techo; define su cantidad y área. Los costos son simulados.</span>
      </div>}
      {mapAction === "upgrades" && farm && improvements.filter(item => site?.action !== "improve" || item.id !== "pen").map((item) => {
        const installed = farm.improvements.includes(item.id);
        return <LandAction key={item.id} model={improvementModels[item.id]} disabled={installed && item.id !== "solar"} onClick={() => registerFarmOption(item)}>
          {item.name} · {item.id === "solar" && installed ? "Configurar" : installed ? "Instalado" : money.format(item.cost)}
        </LandAction>;
      })}
      {mapAction === "upgrades" && farm && solarDraft?.farmId === farm.id && <section className={styles.solarSetup} aria-label="Configurar paneles solares">
        <strong>Instalación solar · {solarDraft.count} paneles</strong>
        <label>Ubicación<select value={solarDraft.mount} onChange={event => setSolarDraft({ ...solarDraft, mount: event.target.value as SolarInstallation["mount"] })}>
          <option value="roof">Techo</option><option value="ground">Terreno libre</option>
        </select></label>
        {solarDraft.mount === "roof" && <label>Edificación<select value={solarDraft.roof ?? "house"} onChange={event => setSolarDraft({ ...solarDraft, roof: event.target.value as NonNullable<SolarInstallation["roof"]> })}>
          <option value="house">Casa principal</option>
          {farm.structures?.map(building => <option key={building.kind} value={building.kind}>{livestock.find(item => item.id === building.kind)?.structure}</option>)}
        </select></label>}
        <div className={styles.solarFields}>
          <label>Ancho m<input type="number" min="2" max="200" value={solarDraft.width} onChange={event => setSolarDraft({ ...solarDraft, width: Number(event.target.value) })} /></label>
          <label>Largo m<input type="number" min="2" max="200" value={solarDraft.depth} onChange={event => setSolarDraft({ ...solarDraft, depth: Number(event.target.value) })} /></label>
          <label>Paneles<input type="number" min="1" max="64" value={solarDraft.count} onChange={event => setSolarDraft({ ...solarDraft, count: Number(event.target.value) })} /></label>
        </div>
        <small>Área: {number.format(solarDraft.width * solarDraft.depth)} m² · Costo nuevo: {money.format(solarCost + (solarDraft.count - 1) * 75000)}</small>
        {placementStatus && <p role="alert">{placementStatus}</p>}
        <button type="button" onClick={() => solarDraft.mount === "ground" ? startSolarGround() : saveSolarInstallation()}>{solarDraft.mount === "ground" ? "Ubicar área en el mapa" : "Instalar en este techo"}</button>
        <button type="button" onClick={() => { setSolarDraft(undefined); setPlacementStatus(""); }}>Cancelar</button>
      </section>}
      {mapAction === "upgrades" && farm && (farm.solarInstallations ?? []).map((installation, index) => <button key={installation.id} type="button" onClick={() => startSolarSetup(installation)}>
        Área solar {index + 1} · {installation.mount === "roof" ? "techo" : "terreno"} · {installation.count} paneles · Modificar
      </button>)}
      {mapAction === "animals" && activeFarm && livestock.map((item) => {
        const built = activeFarm.structures?.some((entry) => entry.kind === item.id);
        const purchased = activeFarm.improvements.includes(item.id);
        return <LandAction key={item.id} model={item.model} disabled={built} onClick={() => startAnimalBuild(item)}>
          {item.name} · {built ? "Construido" : purchased ? "Listo para ubicar" : money.format(item.cost)} · {item.width} × {item.depth} m
        </LandAction>;
      })}
      {mapAction === "plant" && selected && <>
        {guidedPlant ? <div className={styles.plantCoach} role="status">
          <GuidePortrait character={companion} gesture="plant" />
          <span><strong>{companion.name}</strong>{plantChoice
            ? "Revisa el método y toca Sembrar " + plantChoice + " para confirmar."
            : "Elige qué quieres cultivar en " + selected.name + ". Te mostraré cuánto tarda en dar fruto."}</span>
        </div> : <p>{selected.name} · elige el cultivo.</p>}
        <div className={styles.optionButtons}>{cropChoices.map((crop) => <button className={plantChoice === crop ? styles.optionSelected : ""} key={crop} type="button" onClick={() => setPlantChoice(crop)}>{crop}</button>)}</div>
        <p>Método de siembra</p>
        <div className={styles.optionButtons}>{plantingMethods.map((method) => <button className={plantMethod === method ? styles.optionSelected : ""} key={method} type="button" onClick={() => setPlantMethod(method)}>{method}</button>)}</div>
        {plantChoice && <LessonFacts facts={[["Primera cosecha aprox.", cropCycles.find(crop => crop.name === plantChoice)?.months ?? "Sin estimación"]]} />}
        <button type="button" disabled={!plantChoice} onClick={() => plantChoice && plantSelected(plantChoice)}>
          {plantChoice ? `Sembrar ${plantChoice}` : "Elige un cultivo para sembrar"}
        </button>
      </>}
      {mapAction === "fertilizer" && selected?.crop && <>
        <p>{selected.name} · {selected.crop}</p>
        {fertilizers.map((item) => <LandAction key={item.id} model="fertilizar" onClick={() => fertilizeSelected(item.id)}>
          {item.name} · {item.use}
        </LandAction>)}
      </>}
      {mapAction === "harvest" && <>
        {guidedHarvest && practicePlot && <div className={styles.plantCoach}>
          <GuidePortrait character={companion} gesture="plant" />
          <span>{practicePlot.crop} · {practicePlot.name}. Elige los kilos simulados. Registrar la cosecha libera este lote aunque el ciclo estimado siga en curso.</span>
        </div>}
        {!guidedHarvest && <p>{harvestLots.length ? harvestLots.length + " lote(s) seleccionado(s)." : "Toca en el mapa cada lote que quieras cosechar."}</p>}
        {harvestLots.length > 0 && <>
          <p>Cantidad simulada por lote</p>
          <div className={styles.optionButtons}>{harvestQuantities.map((kg) => <button className={harvestQuantity === kg ? styles.optionSelected : ""} key={kg} type="button" onClick={() => setHarvestQuantity(kg)}>{kg} kg</button>)}</div>
          {guidedHarvest && <LessonFacts facts={[["Peso", harvestQuantity + " kg"], ["Costo simulado", money.format(costs.harvest)]]} />}
          <button type="button" onClick={completeSelectedHarvest}>Registrar cosecha</button>
        </>}
      </>}
    </section>}
    <nav className={styles.dock} ref={dock} aria-label="Herramientas de Land">
      {tools.map((item) => <button key={item.id} type="button" aria-expanded={tool === item.id} onClick={() => chooseTool(item.id)}>
        <span aria-hidden="true">
          <Image
            src={"/land/models/" + landModels[item.id].image}
            alt=""
            width={landModels[item.id].width}
            height={landModels[item.id].height}
            unoptimized
          />
        </span>
        <small>{item.name}</small>
      </button>)}
    </nav>

    {tool && <section ref={submenu} className={[viewerStyles.quickMenu, viewerStyles.quickMenuSatellites, viewerStyles.quickMenuLand, styles.submenu].join(" ")} aria-label={tools.find((item) => item.id === tool)?.name}>
      {submenuPage !== "root" && <div className={styles.submenuHeader}>
        <button className={styles.submenuBack} type="button" aria-label="Volver al menú anterior" onClick={() => { setSubmenuPage("root"); setFarmDraft(undefined); setConfirmFarmDelete(false); setMode(null); }}>
          <span aria-hidden="true">‹</span>
        </button>
        <p className={styles.submenuTitle}>{submenuPage === "farm-edit" ? "Modificar finca" : submenuPage === "farm-upgrades" ? "Compras y mejoras" : submenuPage === "farm-animals" ? "Granja para animales" : submenuPage === "lot-add" ? "Añadir lote" : submenuPage === "plant-start" ? "Iniciar siembra" : submenuPage === "plant-harvest" ? "Cosechar siembra" : "Fertilizar"}</p>
      </div>}

      {tool === "farm" && submenuPage === "root" && <>
        <LandAction model="insertar-finca" iconBadge="plus" whiteLabel disabled={!map || !loaded} onClick={startFarmPlacement}>Añadir finca</LandAction>
        <a className={styles.panelModelLink} href="/satellites/models/viewer.html?modelo=granja" target="_blank" rel="noreferrer">Explorar finca de muestra en 3D ↗</a>
        <LandAction model="ajustar-vertices" iconBadge="pencil" disabled={!hasFarms} onClick={openFarmEditMenu}>Modificar finca</LandAction>
        <LandAction model="mejoras-innovaciones" iconBadge="shopping" disabled={!hasFarms} onClick={() => selectFarmAction("upgrades")}>Compras y mejoras</LandAction>
        <LandAction model="granja-animales" iconBadge="animal" disabled={!hasFarms} onClick={() => selectFarmAction("animals")}>Granja para animales</LandAction>
      </>}
      {tool === "farm" && submenuPage === "farm-edit" && <>
        <label className={styles.inlineField}><span>Finca</span><select value={farmId} onChange={(event) => selectFarmForOperations(event.target.value)}>
          {land.farms.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select></label>
        <LandAction model="ajustar-vertices" disabled={!map || !farm} onClick={startFarmVertexEdit}>Modificar vértices</LandAction>
        <label>Nueva área en m²<input type="number" min={farm ? Math.floor(area(farm, farmBoundary(farm))) + 1 : 1} value={size} onChange={(event) => setSize(event.target.value)} /></label>
        <LandAction model="ampliar-lote" disabled={!farm || !size} onClick={expandFarm}>Ampliar finca</LandAction>
        {farmDraft && farm && mode === "farm-vertex" && <>
          <label>Vértice de la finca <select value={vertex} onChange={(event) => setVertex(Number(event.target.value))}>
            {farmDraft.map((_, index) => <option key={index} value={index}>{index + 1}</option>)}
          </select></label>
          <p>Arrastra los vértices directamente. Para mover la casa, selecciónala y arrástrala sobre el mapa.</p>
          <div className={styles.group}>
            <LandAction model="guardar-vertices" onClick={saveFarmBoundary}>Guardar finca</LandAction>
            <LandAction model="cancelar-accion" onClick={() => { setFarmDraft(undefined); setMode(null); }}>Cancelar ampliación</LandAction>
          </div>
        </>}
        <LandAction model="ajustar-vertices" disabled={!farm} onClick={startMoveHouse}>Mover casa</LandAction>
        {!confirmFarmDelete
          ? <LandAction model="cancelar-accion" disabled={!farm} onClick={() => setConfirmFarmDelete(true)}>Eliminar finca</LandAction>
          : <div className={styles.group}><LandAction model="guardar-vertices" onClick={deleteFarm}>Confirmar eliminación</LandAction><LandAction model="cancelar-accion" onClick={() => setConfirmFarmDelete(false)}>Conservar finca</LandAction></div>}
        {land.farms.some((item) => farmNumber(item.name) === 9) &&
          <button className={styles.farmResetButton} type="button" onClick={resetFarmsExceptNine}>Conservar solo Finca 09</button>}
      </>}
      {tool === "farm" && submenuPage === "farm-upgrades" && <>
        <label className={styles.inlineField}><span>Finca</span><select value={farmId} onChange={(event) => selectFarmForOperations(event.target.value)}>
          {land.farms.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select></label>
        {improvements.map((item) => {
          const installed = farm?.improvements.includes(item.id);
          return <LandAction key={item.id} model={improvementModels[item.id]} disabled={!farm || (installed && item.id !== "solar")} onClick={() => registerFarmOption(item)}>
            {item.name} · {item.id === "solar" && installed ? "Configurar" : installed ? "Registrado" : money.format(item.cost)}
          </LandAction>;
        })}
      </>}
      {tool === "farm" && submenuPage === "farm-animals" && <>
        {livestock.map((item) => {
          const built = activeFarm?.structures?.some((entry) => entry.kind === item.id);
          const purchased = activeFarm?.improvements.includes(item.id);
          return <LandAction key={item.id} model={item.model} disabled={!activeFarm || built} onClick={() => startAnimalBuild(item)}>
            {item.name} · {built ? "Construido" : purchased ? "Listo para ubicar" : money.format(item.cost)} · {item.width} × {item.depth} m
          </LandAction>;
        })}
      </>}

      {tool === "lot" && submenuPage === "root" && <>
        <LandAction model="anadir-lote" iconBadge="plus" whiteLabel disabled={!map || !hasFarms} onClick={openLotAddPage}>Añadir lote</LandAction>
        <LandAction model="ajustar-vertices" iconBadge="pencil" disabled={!map || !hasFarms} aria-expanded={mode === "vertex" || mode === "select-plot-vertex"} onClick={startPlotVertexEdit}>Modificar área</LandAction>
      </>}
      {tool === "lot" && submenuPage === "lot-add" && <>
        <label className={styles.inlineField}><span>Finca</span><select value={farmId} onChange={(event) => selectFarmForOperations(event.target.value)}>
          {land.farms.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select></label>
        <LandAction model="anadir-lote" iconBadge="plus" disabled={!map || !farm} onClick={startNewPlot}>Ubicar lote</LandAction>
        <p className={styles.submenuDimensions}>{lotWidth} × {lotDepth} m</p>
      </>}

      {tool === "plant" && submenuPage === "root" && <>
        <LandAction model="nueva-siembra" iconBadge="plus" whiteLabel disabled={!plantingLots.length} onClick={() => selectPlantingAction("plant")}>Iniciar siembra</LandAction>
        <LandAction model="fertilizar" iconBadge="fertilizer" disabled={!plantedLots.length} onClick={() => selectPlantingAction("fertilizer")}>Fertilizar</LandAction>
        <LandAction model="cosechar-siembra" iconBadge="harvest" disabled={!plantedLots.length} onClick={() => selectPlantingAction("harvest")}>Cosechar siembra</LandAction>
      </>}
      {tool === "resources" && submenuPage === "root" && <>
        <LandAction model="recurso-forest" onClick={() => startResourceDefinition("forest")}>Recursos forestales</LandAction>
        <LandAction model="recurso-water" onClick={() => startResourceDefinition("water")}>Recursos hídricos</LandAction>
      </>}
      <p className={styles.feedback} role="status">{message}</p>
    </section>}

    {menuAnchor && createPortal(
      <nav className={`${viewerStyles.quickMenu} ${viewerStyles.quickMenuSatellites} ${viewerStyles.quickMenuLand} ${styles.landTopMenu}`} aria-label="Menú de Land">
        <div className={styles.landMenuHeading}>
          <div><small>SYMMETRY LAND</small><strong>Centro de gestión</strong><span className={styles.menuMapStatus}><i /> VISOR 3D</span></div>
          <button type="button" className={styles.menuGuide} aria-label={`Cambiar acompañante: ${selectedGuide(land.guide).name}`} onClick={() => {
            setGuidePicker(selectedGuide(land.guide).id); onCloseMenu();
          }} title={`${selectedGuide(land.guide).name} · Cambiar acompañante`}><GuidePortrait character={selectedGuide(land.guide)} /></button>
        </div>
        {panels.map((name) => <button key={name} type="button" onClick={() => openPanel(name)}>
          <small>{name}</small>
          <span className={viewerStyles.quickBubbleIcon} aria-hidden="true">
          <Image src={`/land/models/${panelModels[name]}.png`} alt="" width={400} height={250} unoptimized />
          </span>
        </button>)}
      </nav>,
      menuAnchor,
    )}

    {guidedInventory && estimate && site && <dialog ref={dialog} aria-labelledby="batch-title" className={styles.dialog}
      onCancel={event => { event.preventDefault(); closePanel(); }}>
      <header><h2 id="batch-title">{site.action === "stock" ? "Almacenamiento" : "Mercado · Unión Europea"}</h2>
        <button type="button" aria-label="Cerrar ventana" onClick={closePanel}>×</button></header>
      <div className={styles.plantCoach}><GuidePortrait character={companion} gesture="point" />
        <span><strong>{companion.name}</strong>{site.action === "stock" ? "Revisa el origen y el peso de la cosecha antes de evaluar su destino." : "Compara el ingreso con los costos de cosecha y envío. Son valores del juego en pesos colombianos."}</span>
      </div>
      <LessonFacts facts={site.action === "stock" ? [
        ["Finca", activeFarm?.name ?? ""], ["Lote", guidedInventory.plotName], ["Cultivo", guidedInventory.crop],
        ["Peso", number.format(guidedInventory.kg) + " kg"],
        ["Estado", guidedInventory.sold ? "Entregado" : guidedInventory.euReservation && harvestStage(guidedInventory) === "bodega" ? "Reservado" : exportJourney[exportStageIndex(harvestStage(guidedInventory))].status],
      ] : [
        [guidedInventory.crop + " · " + guidedInventory.kg + " kg", money.format(estimate.price) + "/kg"],
        ["Ingreso estimado", money.format(estimate.income)], ["Cosecha", money.format(costs.harvest)],
        ["Transporte y puerto", money.format(estimate.logistics)], ["Margen parcial", money.format(estimate.margin)],
      ]} />
      {site.action === "stock" ? <button type="button" onClick={() => verifyBatch(guidedInventory)}>Confirmar registro</button> : <>
        <p>{estimate.margin < 0 ? "El envío y la cosecha superan el ingreso." : "El cálculo cubre cosecha y envío."} Faltan los costos de siembra y otros gastos.</p>
        {guidedInventory.sold || guidedInventory.euReservation
          ? <button type="button" onClick={() => verifyBatch(guidedInventory)}>Confirmar revisión</button>
          : <>
            <p>La reserva deja el producto en bodega. Continúa el envío desde Exportar mercados.</p>
            <button type="button" onClick={() => verifyBatch(guidedInventory)}>Conservar en bodega</button>
            <button type="button" onClick={() => verifyBatch(guidedInventory, true)}>Reservar para la UE</button>
          </>}
      </>}
    </dialog>}
    {guidedAnimalInventory && <dialog ref={dialog} aria-labelledby="animal-stock-title" className={styles.dialog}
      onCancel={event => { event.preventDefault(); closePanel(); }}>
      <header><h2 id="animal-stock-title">Almacenamiento · producción animal</h2><button type="button" aria-label="Cerrar ventana" onClick={closePanel}>×</button></header>
      <div className={styles.plantCoach}><GuidePortrait character={companion} gesture="point" />
        <span>Reunimos aquí la leche, carne y huevos que registraste. Antes de venderlos o exportarlos habrá que medir cantidades y condiciones de conservación.</span></div>
      <LessonFacts facts={firstAnimalProducts.map(product => [product.label,
        land.animalProduction?.some(event => event.farmId === activeFarm?.id && event.product === product.id) ? "Registrado · peso pendiente" : "Sin registrar"])} />
      <button type="button" onClick={verifyAnimalInventory}>Confirmar inventario animal</button>
    </dialog>}
    {panel && !guidedInventory && !guidedAnimalInventory && <dialog ref={dialog} aria-labelledby="land-panel-title" className={styles.dialog}
      onCancel={(event) => { event.preventDefault(); closePanel(); }}>
      <header><h2 id="land-panel-title">{panel}</h2><button type="button" aria-label="Cerrar ventana" onClick={closePanel}>×</button></header>
      <a
        className={styles.panelModelLink}
        href={"/satellites/models/viewer.html?modelo=" + panelModels[panel]}
        target="_blank"
        rel="noreferrer"
      >Ver modelo 3D ↗</a>
      {panel === "Billetera" && <>
        <p>Simulación · Todas las fincas · COP</p>
        <dl className={styles.totals}><div><dt>Ingresos</dt><dd>{money.format(income)}</dd></div>
          <div><dt>Costos registrados</dt><dd>{money.format(expenses)}</dd></div>
          <div><dt>Resultado</dt><dd>{money.format(income - expenses)}</dd></div></dl>
        {land.farms.map((item) => <p key={item.id}>{item.name} · {money.format(land.movements.filter((entry) => entry.farmId === item.id).reduce((sum, entry) => sum + entry.amount, 0))}</p>)}
      </>}
      {panel === "Fincas y lotes" && <>
        {!land.farms.length && <p>Agrega una finca en el mapa para empezar.</p>}
        {land.farms.map((item) => <section className={styles.record} key={item.id}>
          <button onClick={() => pickFarm(item.id)}>{item.name} <small>· {item.width ?? 100} × {item.depth ?? 100} m</small></button>
          <form onSubmit={(event) => {
            event.preventDefault();
            const value = Number(new FormData(event.currentTarget).get("plot"));
            const plot = plotByNumber(land, item, value);
            if (plot) pickFarm(item.id, plot);
            else setLookupError(`El lote ${value} de ${item.name} no está disponible.`);
          }}>
            <label>Número de lote <input name="plot" type="number" required min="1" max={Math.floor((item.width ?? 100) / 20) * Math.floor((item.depth ?? 100) / 20)} /></label>
            <button type="submit">Ver lote en el mapa</button>
          </form>
          {land.plots.filter((plot) => plot.farmId === item.id).map((plot) => <button key={plot.id} onClick={() => pickFarm(item.id, plot)}>
            {plot.name} · {number.format(area(item, plot.points))} m²{plot.crop ? " · " + plot.crop : ""}
          </button>)}
        </section>)}
        {lookupError && <p role="status">{lookupError}</p>}
      </>}
      {panel === "Agenda de notas" && <>
        <ol className={styles.steps}>
          <li>Ubica tu finca y selecciona los lotes que vas a trabajar.</li>
          <li>Alista el terreno y revisa el costo operativo antes de sembrar.</li>
          <li>Registra lo sembrado y pesa la cosecha al ingresarla al inventario.</li>
          <li>Compara el valor de venta con los costos en la billetera.</li>
        </ol>
        <form onSubmit={(event) => {
          event.preventDefault();
          if (!note.trim()) return;
          const entry = { id: crypto.randomUUID(), text: note.trim() };
          setLand((current) => ({ ...current, notes: [entry, ...current.notes] }));
          setNote("");
        }}>
          <label>Nueva nota <textarea required maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} /></label>
          <button type="submit">Guardar nota</button>
        </form>
        {land.notes.map((item) => <p className={styles.note} key={item.id}>{item.text}</p>)}
      </>}
      {panel === "Exportar mercados" && <>
        <p>Traza cada cosecha desde la finca hasta su entrega en la Unión Europea.</p>
        {!inventory.length && <p>Registra una cosecha para agregar productos.</p>}
        {inventory.map((item) => <section className={styles.record} key={item.id}>
          <strong>{item.crop} · {number.format(item.kg)} kg</strong>
          <small>{land.farms.find((entry) => entry.id === item.farmId)?.name} · {item.plotName} · Lote de origen</small>
          <JourneyModel stage={harvestStage(item)} crop={item.crop} />
          <ol className={styles.journeyProgress} aria-label="Etapas de exportación">
            {exportJourney.map((stage, index) => <li key={stage.id} className={index === exportStageIndex(harvestStage(item)) ? styles.journeyCurrent : index < exportStageIndex(harvestStage(item)) ? styles.journeyComplete : ""}>
              <span>{index + 1}</span><small>{stage.label}</small>
            </li>)}
          </ol>
          {item.euReservation
            ? <p role="status">RESERVADO PARA EXPORTACIÓN · UNIÓN EUROPEA · {item.euReservation.id}</p>
            : <button type="button" onClick={() => reserveHarvestForEu(item.id)}>Reservar destino: Unión Europea</button>}
          {item.euReservation && <button type="button" onClick={() => progressExportJourney(item.id)}>
            {harvestStage(item) === "bodega" ? "Enviar a logística" : harvestStage(item) === "logistica" ? "Confirmar llegada al puerto" : harvestStage(item) === "puerto" ? "Embarcar producto" : "Registrar exportación"}
          </button>}
          {item.euReservation && harvestStage(item) === "bodega" && <button type="button" onClick={() => releaseEuReservation(item.id)}>Liberar reserva</button>}
        </section>)}
        {!!completedExports.length && <>
          <h3>Exportaciones completadas</h3>
          {completedExports.slice().reverse().map((item) => <section className={styles.record} key={item.id}>
            <JourneyModel stage="exportado" crop={item.crop} />
            <strong>{item.crop} · {number.format(item.kg)} kg · ENTREGA UE CONFIRMADA</strong>
            <small>{land.farms.find((entry) => entry.id === item.farmId)?.name} · Reserva {item.euReservation?.id ?? "—"} · Ingreso {money.format(item.kg * (exportPricePerKg[item.crop] ?? 4000))}</small>
          </section>)}
        </>}
        <button disabled={!inventory.length} onClick={() => exportInventory(land)}>Descargar inventario CSV</button>
        <a href="https://b2bmarketplace.procolombia.co/es" target="_blank" rel="noreferrer">Buscar proveedores en ProColombia ↗</a>
      </>}
      {panel === "Costos operativos" && <>
        <p>Tarifas por actividad para la simulación · COP</p>
        <dl className={styles.totals}>
          <div><dt>Añadir un lote listo para sembrar</dt><dd>{money.format(costs.lot)}</dd></div>
          <div><dt>Registrar siembra</dt><dd>{money.format(costs.plant)}</dd></div>
          <div><dt>Registrar cosecha</dt><dd>{money.format(costs.harvest)}</dd></div>
        </dl>
        <h3>Costos registrados</h3>
        {!expenses && <p>Aún no hay costos registrados.</p>}
        {land.movements.filter((entry) => entry.amount < 0).slice().reverse().map((entry) =>
          <p key={entry.id}>{land.farms.find((item) => item.id === entry.farmId)?.name} · {entry.concept} · {money.format(-entry.amount)}</p>)}
      </>}
      {panel === "Almacenamiento" && <>
        <p>Cosechas vegetales y producción animal de tus fincas.</p>
        <dl className={styles.totals}>
          <div><dt>En bodega</dt><dd>{number.format(storedKg)} kg</dd></div>
          <div><dt>Productos</dt><dd>{Object.keys(storedByCrop).length}</dd></div>
          <div><dt>Reservados para la UE</dt><dd>{number.format(inventory.filter((item) => item.euReservation).reduce((total, item) => total + item.kg, 0))} kg</dd></div>
        </dl>
        {!inventory.length && <p>Las cosechas aparecerán aquí antes de enviarlas a logística.</p>}
        {Object.entries(storedByCrop).map(([crop, kg]) => <p className={styles.note} key={crop}>{crop} · {number.format(kg)} kg</p>)}
        <h3>Producción animal registrada</h3>
        {firstAnimalProducts.map(product => {
          const records = land.animalProduction?.filter(event => event.product === product.id) ?? [];
          return <p className={styles.note} key={product.id}>{product.label} · {records.length} {records.length === 1 ? "registro" : "registros"} · cantidad por medir</p>;
        })}
        <button type="button" disabled={!inventory.length} onClick={() => openPanel("Exportar mercados")}>Preparar exportación</button>
      </>}
    </dialog>}
    {writeError && <p className={styles.storage} role="status">No se pudo guardar en este navegador. Los cambios durarán hasta que cierres el visor.</p>}
  </>;
}
