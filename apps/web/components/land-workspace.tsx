"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import viewerStyles from "./game-console.module.css";
import type { MapLibreMap as ViewerMap } from "@/components/nature-viewers/fire-map";
import type { Map as MapLibre, MapMouseEvent } from "maplibre-gl";
import {
  area, createFarm, emptyLand, farmBoundary, farmContainsPoint, farmPlacementFeatures, farmsOverlap, farmStructureError, FARM_PLACEMENT_HEIGHT,
  fertilizers, findPlot, improvements, landFeatures, plotByNumber, resizeFarmBoundary, resizePlot, validatePlot,
  type Coordinate, type Land, type LivestockBuild, type Plot,
} from "./land-model";
import { createLandMapModels } from "./land-map-models";
import { addFarmScene, readFarmRelief } from "./land-farm-scene";
import { AnimalFarmForm, FertilizingForm, HarvestForm, PlantingForm } from "./land-operation-panels";
import styles from "./land-workspace.module.css";

const storageKey = "symmetry.explore.land.v1";
const sourceId = "land-workspace";
const placementSource = "land-farm-placement";
const tools = [
  { id: "farm", name: "Finca" },
  { id: "lot", name: "Lote" },
  { id: "plant", name: "Siembra" },
] as const;
const panels = ["Billetera", "Fincas y lotes", "Agenda de notas", "Exportar mercados", "Costos operativos"] as const;
type Panel = (typeof panels)[number] | "Costos operativos" | "Compras y mejoras"
  | "Granja para animales" | "Iniciar nueva siembra" | "Cosechar siembra" | "Fertilizar";
const panelModels: Record<(typeof panels)[number], string> = {
  Billetera: "billetera",
  "Fincas y lotes": "fincas-y-lotes",
  "Agenda de notas": "agenda-de-notas",
  "Exportar mercados": "exportar-mercados",
  "Costos operativos": "costos-operativos",
};
const landModels = {
  farm: { image: "granja.png", width: 400, height: 250 },
  lot: { image: "lote-listo.png", width: 400, height: 250 },
  plant: { image: "planta-sembrada.png", width: 400, height: 250 },
} as const;
type LandTool = keyof typeof landModels;
const costs = { prepare: 8000, plant: 12000, harvest: 6500 };
const money = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });
const number = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });

function exportInventory(land: Land) {
  const rows = [["Finca", "Lote", "Producto", "kg disponibles"], ...land.harvests.filter((item) => !item.sold).map((item) =>
    [land.farms.find((farm) => farm.id === item.farmId)?.name ?? "", item.plotName, item.crop, String(item.kg)])];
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

function LandAction({ model, children, ...props }: ComponentProps<"button"> & { model: string }) {
  return <button type="button" {...props}>
    <span className={styles.actionBubble} aria-hidden="true">
      <Image src={"/land/models/" + model + ".png"} alt="" width={400} height={250} unoptimized />
    </span>
    <span>{children}</span>
  </button>;
}

function placementCenter(map: MapLibre): Coordinate {
  const canvas = map.getCanvas();
  const { lng, lat } = map.unproject([canvas.clientWidth / 2, canvas.clientHeight / 2]).wrap();
  return [lng, lat];
}

export function LandWorkspace({ map, menuAnchor, onCloseMenu, onPlacementLimitChange }: {
  map: ViewerMap | null;
  menuAnchor: HTMLElement | null;
  onCloseMenu: () => void;
  onPlacementLimitChange: (active: boolean) => void;
}) {
  const [land, setLand] = useState(emptyLand);
  const [loaded, setLoaded] = useState(false);
  const [tool, setTool] = useState<LandTool | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [farmId, setFarmId] = useState("");
  const [selected, setSelected] = useState<Plot>();
  const [mode, setMode] = useState<"insert" | "build-animal" | "add-lot" | "vertex" | "farm-vertex" | "harvest" | null>(null);
  const [placementBlocked, setPlacementBlocked] = useState(false);
  const [placementStatus, setPlacementStatus] = useState("");
  const [animalBuild, setAnimalBuild] = useState<LivestockBuild | null>(null);
  const [vertex, setVertex] = useState(0);
  const [draft, setDraft] = useState<Coordinate[]>();
  const [farmDraft, setFarmDraft] = useState<Coordinate[]>();
  const [size, setSize] = useState("");
  const [harvestIds, setHarvestIds] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [writeError, setWriteError] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [sale, setSale] = useState<{ id: string; amount: string }>();
  const dialog = useRef<HTMLDialogElement>(null);
  const dock = useRef<HTMLElement>(null);
  const submenu = useRef<HTMLElement>(null);
  const modelCanvas = useRef<HTMLCanvasElement>(null);
  const mapModels = useRef<ReturnType<typeof createLandMapModels>>(null);
  const farmScene = useRef<ReturnType<typeof addFarmScene>>(null);
  const hasFarms = land.farms.length > 0;
  const farm = land.farms.find((item) => item.id === farmId);
  const plantingLots = land.plots.filter((plot) => plot.prepared && !plot.crop && !plot.harvested);
  const plantedLots = land.plots.filter((plot) => plot.crop && !plot.harvested);
  const harvestLots = plantedLots.filter((plot) => harvestIds.includes(plot.id));
  const selectedFertilizer = fertilizers.find((item) => item.id === selected?.fertilizer);
  const inventory = land.harvests.filter((item) => !item.sold);
  const income = land.movements.reduce((sum, item) => sum + Math.max(0, item.amount), 0);
  const expenses = land.movements.reduce((sum, item) => sum - Math.min(0, item.amount), 0);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const saved = JSON.parse(raw) as Land;
          const farms = saved.farms.map((item) => ({ ...item, name: item.name.replace(/^Granja (?=\d+$)/, "Finca ") }));
          setLand({ ...saved, farms });
        }
      } catch {
        setWriteError(true);
      }
      setLoaded(true);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!loaded || writeError) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        localStorage.setItem(storageKey, JSON.stringify(land));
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
    if (!menu || !button) return;
    const position = () => {
      const anchor = button.getBoundingClientRect();
      const viewer = menu.offsetParent?.getBoundingClientRect();
      if (!viewer) return;
      const left = anchor.right - viewer.left + 9;
      menu.style.left = left + "px";
      const label = button.querySelector("small");
      if (label) menu.style.setProperty("--land-tool-label-size", getComputedStyle(label).fontSize);
      menu.style.maxWidth = Math.max(0, viewer.width - left - 12) + "px";
      const bottom = viewer.bottom - 12;
      const menuHeight = menu.offsetHeight;
      const top = anchor.top + menuHeight <= bottom ? anchor.top : anchor.bottom - menuHeight;
      menu.style.top = Math.max(72, Math.min(top - viewer.top, bottom - viewer.top - menuHeight)) + "px";
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(menu);
    observer.observe(button);
    window.addEventListener("resize", position);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
    };
  }, [tool]);

  useEffect(() => {
    if (!map || map.getSource(sourceId)) return;
    map.addSource(sourceId, { type: "geojson", data: landFeatures(emptyLand) });
    map.addLayer({ id: sourceId + "-fill", type: "fill", source: sourceId, filter: ["!=", ["get", "kind"], "grid"],
      paint: { "fill-color": ["match", ["get", "kind"], "crop", "#73c86b", "selected", "#8edfff", ["draft", "harvest"], "#ffcb70", "#bedb95"],
        "fill-opacity": ["case", ["==", ["get", "kind"], "farm"], .04, .32] } });
    map.addLayer({ id: sourceId + "-outline", type: "line", source: sourceId, filter: ["!=", ["get", "kind"], "grid"],
      paint: { "line-color": ["match", ["get", "kind"], "selected", "#8edfff", ["draft", "harvest"], "#ffcb70", "#d1ec9c"], "line-width": 1.8 } });
    map.addLayer({ id: sourceId + "-vertices", type: "circle", source: sourceId, filter: ["==", ["get", "kind"], "vertex"],
      paint: { "circle-color": "#ffcb70", "circle-radius": 4, "circle-stroke-color": "#1b2227", "circle-stroke-width": 1 } });
    map.addLayer({ id: sourceId + "-farm-vertices", type: "circle", source: sourceId, filter: ["==", ["get", "kind"], "farm-vertex"],
      paint: { "circle-color": "#82d8ff", "circle-radius": 6, "circle-stroke-color": "#10222c", "circle-stroke-width": 1.5 } });
    map.addSource(placementSource, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({ id: placementSource + "-fill", type: "fill", source: placementSource,
      paint: { "fill-color": ["case", ["==", ["get", "kind"], "blocked"], "#ff5c5c", "#ffb078"], "fill-opacity": .14 } });
    map.addLayer({ id: placementSource + "-line", type: "line", source: placementSource,
      paint: { "line-color": ["match", ["get", "kind"], "blocked", "#ff5c5c", "grid", "#fff1d5", "#ff784c"],
        "line-width": ["case", ["==", ["get", "kind"], "grid"], .8, 2.2], "line-opacity": .88 } });
  }, [map]);

  useEffect(() => {
    map?.getSource(sourceId)?.setData?.(landFeatures(land, mode === "harvest" ? undefined : selected, draft, harvestIds, farmDraft));
  }, [map, land, selected, draft, mode, harvestIds, farmDraft]);

  useEffect(() => {
    if (!map || !hasFarms) return;
    const layer = addFarmScene(map as unknown as MapLibre);
    farmScene.current = layer;
    return () => {
      layer.dispose();
      farmScene.current = null;
    };
  }, [map, hasFarms]);

  useEffect(() => {
    farmScene.current?.update(land.farms);
  }, [map, land.farms]);

  useEffect(() => {
    const canvas = modelCanvas.current;
    if (!map || !hasFarms || !canvas) return;
    try {
      const layer = createLandMapModels(map as unknown as MapLibre, canvas);
      mapModels.current = layer;
      return () => {
        layer?.dispose();
        mapModels.current = null;
      };
    } catch (error) {
      console.warn(error);
    }
  }, [map, hasFarms]);

  useEffect(() => {
    mapModels.current?.update(land, mode === "harvest" ? undefined : selected, harvestIds);
  }, [map, land, selected, mode, harvestIds]);

  useEffect(() => {
    if (!map || mode !== "insert") return;
    const native = map as unknown as MapLibre;
    let frame = 0;
    const update = () => {
      frame = 0;
      const point = placementCenter(native);
      const blocked = land.farms.some((item) => farmsOverlap(item, point));
      setPlacementBlocked(blocked);
      map.getSource(placementSource)?.setData?.(farmPlacementFeatures(point, blocked));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    native.on("move", schedule);
    native.on("resize", schedule);
    return () => {
      native.off("move", schedule);
      native.off("resize", schedule);
      if (frame) cancelAnimationFrame(frame);
      map.getSource(placementSource)?.setData?.({ type: "FeatureCollection", features: [] });
    };
  }, [map, mode, land.farms]);

  useEffect(() => {
    if (mode === "insert") return () => onPlacementLimitChange(false);
  }, [mode, onPlacementLimitChange]);

  useEffect(() => {
    if (!map || mode !== "build-animal" || !farm || !animalBuild) return;
    const native = map as unknown as MapLibre;
    function placeAnimalBuilding({ lngLat }: MapMouseEvent) {
      if (!farm || !animalBuild) return;
      const { lng, lat } = lngLat.wrap();
      const location: Coordinate = [lng, lat];
      const error = farmStructureError(farm, location, land.plots);
      if (error) { setMessage(error); return; }
      const expense = { id: crypto.randomUUID(), farmId: farm.id, concept: animalBuild.structure, amount: -animalBuild.cost };
      setLand((current) => {
        const target = current.farms.find((item) => item.id === farm.id);
        if (!target || target.structures?.some((entry) => entry.kind === animalBuild.id)) return current;
        const bought = target.improvements.includes(animalBuild.id);
        return {
          ...current,
          farms: current.farms.map((item) => item.id !== target.id ? item : {
            ...item,
            structures: [...(item.structures ?? []), { kind: animalBuild.id, location }],
            improvements: bought ? item.improvements : [...item.improvements, animalBuild.id],
          }),
          movements: bought ? current.movements : [...current.movements, expense],
        };
      });
      setAnimalBuild(null);
      setMode(null);
      setMessage(animalBuild.structure + " construido.");
    }
    native.on("click", placeAnimalBuilding);
    return () => { native.off("click", placeAnimalBuilding); };
  }, [map, mode, farm, animalBuild, land.plots]);

  useEffect(() => {
    if (!map || !loaded) return;
    const native = map as unknown as MapLibre;
    function handleClick({ lngLat, point: screenPoint }: MapMouseEvent) {
      const point: Coordinate = [lngLat.wrap().lng, lngLat.lat];
      if (mode === "insert" || mode === "build-animal") return;
      if (mode === "farm-vertex" && farmDraft && farm) {
        setFarmDraft((current) => (current ?? farmDraft).map((position, index) => index === vertex ? point : position));
        return;
      }
      if (mode === "vertex" && selected) {
        setDraft((current) => (current ?? selected.points).map((position, index) => index === vertex ? point : position));
        setMessage("Vértice movido. Guarda el contorno para aplicar el cambio.");
        return;
      }
      const hit = mapModels.current?.pick(screenPoint);
      if (mode === "add-lot") {
        if (!farm) {
          const target = land.farms.find((item) => item.id === hit?.farmId || farmContainsPoint(item, point));
          if (!target) {
            setMessage("Selecciona la finca donde quieres añadir el lote.");
            return;
          }
          setFarmId(target.id);
          native.flyTo({ center: target.center, zoom: 17.7, pitch: 25, duration: 650 });
          setMessage("Marca al menos tres vértices dentro de " + target.name + ".");
          return;
        }
        if (!farmContainsPoint(farm, point)) {
          setMessage("Marca los vértices dentro de " + farm.name + ".");
          return;
        }
        setDraft((current) => [...(current ?? []), point]);
        setMessage("");
        return;
      }
      if (mode === "harvest") {
        const plot = hit?.plot ?? findPlot(land, point);
        if (!plot?.crop || plot.harvested) {
          setMessage("Selecciona en el mapa un lote con cultivo activo.");
          return;
        }
        setHarvestIds((current) => current.includes(plot.id) ? current.filter((id) => id !== plot.id) : [...current, plot.id]);
        setMessage("Toca un lote para añadirlo o quitarlo de la cosecha.");
        return;
      }
      const groundPlot = (tool === "lot" || tool === "plant") && !hit?.plot ? findPlot(land, point) : undefined;
      if (hit && !hit.plot && !groundPlot) {
        setFarmId(hit.farmId);
        setSelected(undefined);
        setSize("");
        setMessage("");
        return;
      }
      const picked = hit?.plot ?? groundPlot ?? findPlot(land, point);
      if (!picked) return;
      setSelected(picked);
      setFarmId(picked.farmId);
      setSize("");
      setMessage("");
    }
    native.on("click", handleClick);
    return () => { native.off("click", handleClick); };
  }, [map, loaded, land, farm, farmDraft, mode, selected, vertex, tool]);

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
      harvests.push({ id: crypto.randomUUID(), farmId: plot.farmId, plotName: plot.name, crop: plot.crop, kg });
    }
    if (!ids.size) return;
    setLand((current) => ({
      ...current,
      plots: current.plots.map((plot) => ids.has(plot.id) ? { ...plot, harvested: true, prepared: false } : plot),
      movements: [...current.movements, ...movements],
      harvests: [...current.harvests, ...harvests],
    }));
    if (selected && ids.has(selected.id)) setSelected(undefined);
    setMode(null);
    setHarvestIds([]);
    closePanel();
    setMessage(ids.size === 1 ? "Cosecha registrada en el inventario." : ids.size + " cosechas registradas en el inventario.");
  }

  function registerFarmOption(item: { id: string; name: string; cost: number }) {
    if (!farm) return;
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

  function saveGeometry(points: Coordinate[]) {
    if (!farm || !selected) return;
    const error = validatePlot(farm, selected, points, land.plots);
    if (error) {
      setMessage(error);
      return;
    }
    setPlot({ ...selected, points });
    setDraft(undefined);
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
    setMode("insert");
    setMessage("");
    onCloseMenu();
    native.easeTo({ center, pitch: 0, zoom, duration: 650 });
  }

  function startFarmEdit() {
    const target = farm ?? land.farms[0];
    if (!target || !map) {
      setMessage("Añade una finca para poder modificarla.");
      return;
    }
    setFarmId(target.id);
    setSelected(undefined);
    setSize("");
    setFarmDraft(farmBoundary(target));
    setVertex(0);
    setMode("farm-vertex");
    setTool("farm");
    setMessage("Elige un vértice y toca su nueva ubicación en el mapa.");
    onCloseMenu();
    map.flyTo({ center: target.center, zoom: 17.7, pitch: 25, duration: 650 });
  }

  function saveFarmBoundary() {
    if (!farm || !farmDraft || farmDraft.length !== 4) return;
    setLand((current) => ({ ...current, farms: current.farms.map((item) => item.id === farm.id ? { ...item, boundary: farmDraft } : item) }));
    setFarmDraft(undefined);
    setMode(null);
    setMessage("Contorno de finca guardado.");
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
    setMessage("Revisa el nuevo contorno y guarda el cambio.");
  }

  function confirmFarmPlacement() {
    if (!map || mode !== "insert") return;
    const native = map as unknown as MapLibre;
    native.stop();
    const point = placementCenter(native);
    if (land.farms.some((item) => farmsOverlap(item, point))) {
      setPlacementBlocked(true);
      return;
    }
    const relief = readFarmRelief(native, point);
    if (!relief) {
      setPlacementStatus("Espera a que cargue el relieve Copernicus y vuelve a confirmar.");
      return;
    }
    const farm = createFarm(point, land.farms.length, relief);
    setLand((current) => ({ ...current, farms: [...current.farms, farm] }));
    setFarmId(farm.id);
    setSelected(undefined);
    setMode(null);
    setMessage(farm.name + " definida.");
    const center = native.getCenter();
    const pitch = 28;
    const height = FARM_PLACEMENT_HEIGHT / Math.cos(pitch * Math.PI / 180);
    const { zoom } = native.calculateCameraOptionsFromTo(center, height, center, 0);
    native.easeTo({ center: point, pitch, zoom, duration: 430 });
  }

  function startAnimalBuild(option: LivestockBuild) {
    if (!map || !farm) return;
    setAnimalBuild(option);
    setMode("build-animal");
    setTool(null);
    setMessage("Elige un espacio libre dentro de " + farm.name + ".");
    closePanel();
    map.flyTo({ center: farm.center, zoom: 17.8, pitch: 25, duration: 650 });
  }

  function startNewPlot() {
    const target = farm ?? land.farms[0];
    setMode("add-lot");
    setSelected(undefined);
    setDraft(undefined);
    if (target) {
      setFarmId(target.id);
      map?.flyTo({ center: target.center, zoom: 17.7, pitch: 25, duration: 650 });
      setMessage("Marca al menos tres vértices dentro de la finca.");
    } else {
      setMode(null);
      setMessage("Añade una finca antes de crear lotes.");
    }
  }

  function saveNewPlot() {
    if (!farm || !draft || draft.length < 3) return;
    const number = land.plots.filter((plot) => plot.farmId === farm.id && plot.id.startsWith("custom:")).length + 1;
    const plot: Plot = { id: "custom:" + crypto.randomUUID(), farmId: farm.id, name: "Lote personalizado " + number, points: draft };
    const error = validatePlot(farm, plot, draft, land.plots);
    if (error) {
      setMessage(error);
      return;
    }
    setPlot(plot);
    setSize("");
    setDraft(undefined);
    setMode(null);
    setMessage("Lote añadido.");
  }

  function setPlotSize(enlarge: boolean) {
    if (!farm || !selected) return;
    const target = Number(size);
    if (!Number.isFinite(target) || target < 1 || (enlarge && target <= area(farm, selected.points))) {
      setMessage(enlarge ? "Indica un área mayor que la actual." : "Indica un área válida en metros cuadrados.");
      return;
    }
    saveGeometry(resizePlot(farm, selected, target));
  }

  function chooseTool(next: (typeof tools)[number]["id"]) {
    setTool(tool === next ? null : next);
    setMode(null);
    setDraft(undefined);
    setFarmDraft(undefined);
    setHarvestIds([]);
    setMessage("");
    onCloseMenu();
  }

  function openPanel(next: Panel) {
    onCloseMenu();
    setPanel(next);
  }

  function closePanel() {
    dialog.current?.close();
    setPanel(null);
    setSale(undefined);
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

  return <>
    {hasFarms && <canvas className={styles.mapModels} data-placement={mode === "insert" ? "true" : undefined} ref={modelCanvas} aria-label="Modelos 3D de fincas y lotes en el mapa" />}
    {mode === "insert" && <section className={styles.placement} aria-label="Ubicar finca en el mapa">
      <span className={styles.placementPin} aria-hidden="true">📍</span>
      <div className={styles.placementActions}>
        <button type="button" disabled={placementBlocked} onClick={confirmFarmPlacement}>Definir finca</button>
        <button type="button" onClick={() => setMode(null)}>Cancelar</button>
        <p role="status">{placementBlocked ? "Desplaza el mapa hasta un espacio libre." : placementStatus || "100 × 100 m"}</p>
      </div>
    </section>}
    {mode === "build-animal" && <section className={styles.construction} aria-label={"Ubicar " + animalBuild?.structure}>
      <p role="status">{message}</p>
      <button type="button" onClick={() => { setMode(null); setAnimalBuild(null); }}>Cancelar</button>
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

    {tool && <section ref={submenu} className={[viewerStyles.quickMenu, viewerStyles.quickMenuSatellites, styles.submenu].join(" ")} aria-label={tools.find((item) => item.id === tool)?.name}>
      {tool === "farm" && <>
        <LandAction model="insertar-finca" disabled={!map || !loaded} onClick={startFarmPlacement}>Añadir finca</LandAction>
        <LandAction model="ajustar-vertices" disabled={!hasFarms} aria-expanded={mode === "farm-vertex"} onClick={startFarmEdit}>Modificar finca</LandAction>
        <LandAction model="mejoras-innovaciones" onClick={() => openPanel("Compras y mejoras")}>Compras y mejoras</LandAction>
        <LandAction model="granja-animales" disabled={!hasFarms} onClick={() => openPanel("Granja para animales")}>Granja para animales</LandAction>
        {mode === "farm-vertex" && farmDraft && farm && <>
          <label>Vértice de la finca <select value={vertex} onChange={(event) => setVertex(Number(event.target.value))}>
            {farmDraft.map((_, index) => <option key={index} value={index}>{index + 1}</option>)}
          </select></label>
          <p>Toca el mapa para mover el vértice elegido.</p>
          <label>Ampliar área en m² <input type="number" min="10001" value={size} onChange={(event) => setSize(event.target.value)} /></label>
          <div className={styles.group}>
            <LandAction model="ampliar-lote" onClick={expandFarm}>Ampliar finca</LandAction>
            <LandAction model="guardar-vertices" onClick={saveFarmBoundary}>Guardar finca</LandAction>
          </div>
          <LandAction model="cancelar-accion" onClick={() => { setFarmDraft(undefined); setSize(""); setMode(null); setMessage(""); }}>Cancelar cambios</LandAction>
        </>}
      </>}
      {tool === "lot" && <>
        <LandAction model="anadir-lote" disabled={!map || !hasFarms} aria-expanded={mode === "add-lot"} onClick={startNewPlot}>Añadir lote</LandAction>
        {mode === "add-lot" ? <>
          {draft?.length ? <p>{draft.length === 1 ? "1 vértice trazado" : draft.length + " vértices trazados"}</p> : null}
          <LandAction model="guardar-vertices" disabled={!draft || draft.length < 3} onClick={saveNewPlot}>Guardar lote</LandAction>
          <LandAction model="cancelar-accion" onClick={() => { setDraft(undefined); setMode(null); setMessage(""); }}>Cancelar trazado</LandAction>
        </> : <>
        <LandAction model="ajustar-vertices" disabled={!map || !selected} aria-expanded={mode === "vertex"} onClick={() => {
          setVertex(0); setMode("vertex"); setMessage("Elige un vértice y toca su nueva posición en el mapa.");
        }}>Ajustar vértices</LandAction>
        <LandAction model="lote-listo" disabled={!selected || Boolean((selected.prepared || selected.crop) && !selected.harvested)} onClick={() => {
          if (!selected) return;
          setPlot({ ...selected, prepared: true, crop: undefined, harvested: false, planting: undefined, fertilizer: undefined },
            { name: "Preparación del lote", cost: costs.prepare });
          setMessage("Lote arado y listo para siembra.");
        }}>Arar y preparar lote</LandAction>
        {selected && farm && <>
          <label>Área del lote en m² <input type="number" min="1" max="10000" value={size} onChange={(event) => setSize(event.target.value)} /></label>
          <div className={styles.group}><LandAction model="definir-tamano" onClick={() => setPlotSize(false)}>Definir tamaño</LandAction><LandAction model="ampliar-lote" onClick={() => setPlotSize(true)}>Ampliar lote</LandAction></div>
          {mode === "vertex" ? <>
            <label>Vértice <select value={vertex} onChange={(event) => setVertex(Number(event.target.value))}>
              {selected.points.map((_, index) => <option key={index} value={index}>{index + 1}</option>)}
            </select></label>
            <div className={styles.group}>
              <LandAction model="guardar-vertices" disabled={!draft} onClick={() => { if (draft) saveGeometry(draft); }}>Guardar vértices</LandAction>
              <LandAction model="cancelar-accion" onClick={() => { setDraft(undefined); setMode(null); setMessage("Edición cancelada."); }}>Cancelar edición</LandAction>
            </div>
          </> : null}
        </>}
        </>}
      </>}
      {tool === "plant" && <>
        <LandAction model="nueva-siembra" type="button" onClick={() => openPanel("Iniciar nueva siembra")}>Iniciar nueva siembra</LandAction>
        <LandAction model="cosechar-siembra" type="button" disabled={!map} aria-expanded={mode === "harvest"} onClick={() => {
          if (!plantedLots.length) {
            setMessage("Registra una siembra para poder cosechar.");
            return;
          }
          setMode("harvest");
          setMessage("Selecciona en el mapa los lotes que quieras cosechar.");
        }}>Cosechar siembra</LandAction>
        <LandAction model="fertilizar" type="button" onClick={() => openPanel("Fertilizar")}>Fertilizar</LandAction>
        {mode === "harvest" && <>
          <p>{harvestLots.length === 1 ? "1 lote seleccionado" : harvestLots.length + " lotes seleccionados"}</p>
          <LandAction model="revisar-cosecha" type="button" disabled={!harvestLots.length} onClick={() => openPanel("Cosechar siembra")}>Revisar cosecha</LandAction>
          <LandAction model="cancelar-accion" type="button" onClick={() => { setHarvestIds([]); setMode(null); setMessage(""); }}>Cancelar selección</LandAction>
        </>}
        {selected?.crop && !selected.harvested && mode !== "harvest" && <p>
          {selected.name} · {selected.crop}{selectedFertilizer && " · " + selectedFertilizer.effect}
        </p>}
      </>}
      <p className={styles.feedback} role="status">{message}</p>
    </section>}

    {menuAnchor && createPortal(
      <nav className={`${viewerStyles.quickMenu} ${viewerStyles.quickMenuSatellites} ${viewerStyles.quickMenuLand}`} aria-label="Menú de Land">
        {panels.map((name) => <button key={name} type="button" onClick={() => openPanel(name)}>
          <small>{name}</small>
          <span className={viewerStyles.quickBubbleIcon} aria-hidden="true">
            <Image src={"/land/models/" + panelModels[name] + ".png"} alt="" width={400} height={250} unoptimized />
          </span>
        </button>)}
      </nav>,
      menuAnchor,
    )}

    {panel && <dialog ref={dialog} aria-labelledby="land-panel-title" className={styles.dialog}
      onCancel={(event) => { event.preventDefault(); closePanel(); }}>
      <header><h2 id="land-panel-title">{panel}</h2><button type="button" aria-label="Cerrar ventana" onClick={closePanel}>×</button></header>
      {panel && panel in panelModels && <a
        className={styles.panelModelLink}
        href={"/satellites/models/viewer.html?modelo=" + panelModels[panel as keyof typeof panelModels]}
        target="_blank"
        rel="noreferrer"
      >Ver modelo 3D ↗</a>}
      {panel === "Iniciar nueva siembra" && <PlantingForm farms={land.farms} plots={plantingLots} activeId={selected?.id}
        onPlant={(plot, crop, planting) => {
          setPlot({ ...plot, crop, planting, harvested: false }, { name: "Siembra de " + crop, cost: costs.plant });
          setFarmId(plot.farmId);
          setMode(null);
          setHarvestIds([]);
          closePanel();
          setMessage("Siembra registrada en " + plot.name + ".");
        }} />}
      {panel === "Cosechar siembra" && <HarvestForm farms={land.farms} plots={harvestLots} onHarvest={registerHarvest} />}
      {panel === "Fertilizar" && <FertilizingForm farms={land.farms} plots={plantedLots} activeId={selected?.id}
        onFertilize={(plot, fertilizer) => {
          setPlot({ ...plot, fertilizer });
          setFarmId(plot.farmId);
          setMode(null);
          setHarvestIds([]);
          closePanel();
          setMessage("Fertilización registrada en " + plot.name + ".");
        }} />}
      {panel === "Granja para animales" && <AnimalFarmForm farms={land.farms} selected={farm} onFarm={selectFarmForOperations} onRegister={startAnimalBuild} />}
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
          <button onClick={() => pickFarm(item.id)}>{item.name} <small>· 100 × 100 m</small></button>
          <form onSubmit={(event) => {
            event.preventDefault();
            const value = Number(new FormData(event.currentTarget).get("plot"));
            const plot = plotByNumber(land, item, value);
            if (plot) pickFarm(item.id, plot);
            else setLookupError(`El lote ${value} de ${item.name} está ocupado por un contorno ampliado.`);
          }}>
            <label>Número de lote <input name="plot" type="number" required min="1" max="1000" /></label>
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
        <p>Inventario disponible de las cosechas registradas.</p>
        {!inventory.length && <p>Registra una cosecha para agregar productos.</p>}
        {inventory.map((item) => <section className={styles.record} key={item.id}>
          <strong>{item.crop} · {number.format(item.kg)} kg</strong>
          <small>{land.farms.find((entry) => entry.id === item.farmId)?.name} · {item.plotName}</small>
          {sale?.id === item.id ? <form onSubmit={(event) => {
            event.preventDefault();
            const amount = Number(sale.amount);
            if (!Number.isSafeInteger(amount) || amount <= 0) return;
            const entry = { id: crypto.randomUUID(), farmId: item.farmId, concept: "Venta simulada de " + item.crop, amount };
            setLand((current) => ({
              ...current, harvests: current.harvests.map((harvest) => harvest.id === item.id ? { ...harvest, sold: true } : harvest),
              movements: [...current.movements, entry],
            }));
            setSale(undefined);
          }}>
            <label>Total de la venta en COP <input type="number" min="1" step="1" required value={sale.amount}
              onChange={(event) => setSale({ id: item.id, amount: event.target.value })} /></label>
            <button type="submit">Confirmar venta simulada</button>
          </form> : <button onClick={() => setSale({ id: item.id, amount: "" })}>Registrar venta simulada</button>}
        </section>)}
        <button disabled={!inventory.length} onClick={() => exportInventory(land)}>Descargar inventario CSV</button>
        <a href="https://b2bmarketplace.procolombia.co/es" target="_blank" rel="noreferrer">Buscar proveedores en ProColombia ↗</a>
      </>}
      {panel === "Costos operativos" && <>
        <p>Tarifas por actividad para la simulación · COP</p>
        <dl className={styles.totals}>
          <div><dt>Alistar un lote</dt><dd>{money.format(costs.prepare)}</dd></div>
          <div><dt>Registrar siembra</dt><dd>{money.format(costs.plant)}</dd></div>
          <div><dt>Registrar cosecha</dt><dd>{money.format(costs.harvest)}</dd></div>
        </dl>
        <h3>Costos registrados</h3>
        {!expenses && <p>Aún no hay costos registrados.</p>}
        {land.movements.filter((entry) => entry.amount < 0).slice().reverse().map((entry) =>
          <p key={entry.id}>{land.farms.find((item) => item.id === entry.farmId)?.name} · {entry.concept} · {money.format(-entry.amount)}</p>)}
      </>}
      {panel === "Compras y mejoras" && <>
        <label>Finca <select value={farmId} onChange={(event) => selectFarmForOperations(event.target.value)}>
          <option value="">Selecciona una finca</option>
          {land.farms.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select></label>
        <p>Costos simulados en COP.</p>
        {improvements.map((item) => {
          const installed = farm?.improvements.includes(item.id);
          return <button key={item.id} disabled={!farm || installed} onClick={() => registerFarmOption(item)}>
            {item.name} · {installed ? "Registrado" : money.format(item.cost)}
          </button>;
        })}
      </>}
    </dialog>}
    {writeError && <p className={styles.storage} role="status">No se pudo guardar en este navegador. Los cambios durarán hasta que cierres el visor.</p>}
  </>;
}
