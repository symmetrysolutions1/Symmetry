"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { loadMapLibre, type MapLibreMap } from "@/components/nature-viewers/fire-map";
import { LandWorkspace } from "./land-workspace";
import { FARM_PLACEMENT_HEIGHT } from "./land-model";
import { addLandGeography, setLandGeographyLabels } from "./land-geography";
import { addLandscape } from "./land-landscape";
import { ViewerAltitudeReadout } from "@/components/nature-viewers/viewer-altitude";
import { addPlaceLabels, setPlaceLabelsVisibility } from "./explore-place-labels";
import styles from "./game-console.module.css";

type SatelliteId = "terra" | "noaa20" | "sentinel2" | "sentinel1" | "noaa21" | "aqua" | "suomiNpp" | "goes19" | "gpmCore";
type Screen = "orbit" | "satellite" | "farm";
type GlobeCenterRequest = { kind: "global" } | { kind: "gps"; coordinates: [number, number] } | { kind: "city"; coordinates: [number, number] };

const quickCities: Array<{ name: string; coordinates: [number, number] }> = [
  { name: "Bogotá", coordinates: [-74.0721, 4.711] }, { name: "Cali", coordinates: [-76.532, 3.4516] },
  { name: "Medellín", coordinates: [-75.5636, 6.2518] }, { name: "Barranquilla", coordinates: [-74.7813, 10.9685] },
  { name: "Cartagena", coordinates: [-75.5144, 10.391] }, { name: "Bucaramanga", coordinates: [-73.1198, 7.1193] },
  { name: "Palmira", coordinates: [-76.3036, 3.5394] }, { name: "Jamundí", coordinates: [-76.5386, 3.2607] },
  { name: "Cartago", coordinates: [-75.9117, 4.7464] }, { name: "Pereira", coordinates: [-75.6961, 4.8143] },
  { name: "Manizales", coordinates: [-75.5174, 5.0703] }, { name: "Santa Marta", coordinates: [-74.199, 11.2408] },
];
export type CountrySelection = { name: string; code?: string; coordinates: [number, number] };
export type DepartmentSelection = { name: string; code: string; coordinates: [number, number] };
type EarthClickEvent = { point: { x: number; y: number }; lngLat: { lng: number; lat: number } };
type EarthRenderedFeature = { geometry: unknown; properties?: Record<string, unknown> };
type DepartmentPolygonGeometry = { type: "Polygon"; coordinates: number[][][] } | { type: "MultiPolygon"; coordinates: number[][][][] };
type EarthMap = Omit<MapLibreMap, "on"> & {
  on(event: "click", listener: (event: EarthClickEvent) => void): void;
  on(event: "zoom" | "move" | "moveend", listener: () => void): void;
  on(event: "zoomend", listener: () => void): void;
  on(event: "idle", listener: () => void): void;
  on(event: "dragstart" | "drag" | "touchstart" | "touchmove" | "wheel" | "dblclick", listener: () => void): void;
  queryRenderedFeatures(point: { x: number; y: number }, options: { layers: string[] }): EarthRenderedFeature[];
  setProjection(projection: { type: "globe" | "mercator" }): void;
  setCenter(center: [number, number]): void;
  setMaxZoom(zoom: number): void;
  getMaxZoom(): number;
  getPitch(): number;
  getBearing(): number;
  calculateCameraOptionsFromTo(from: { lng: number; lat: number }, fromAltitude: number, to: { lng: number; lat: number }, toAltitude: number): { zoom?: number };
  setLayoutProperty(id: string, property: string, value: unknown): void;
  setFilter(id: string, filter: unknown): void;
  easeTo(options: { pitch: number; duration: number; center?: [number, number]; zoom?: number }): void;
  resize(): void;
  addImage(id: string, image: ImageData): void;
  flyTo(options: { center: [number, number]; zoom: number; duration: number; pitch?: number; bearing?: number }): void;
  fitBounds(bounds: [[number, number], [number, number]], options: { padding: number | { top: number; right: number; bottom: number; left: number }; maxZoom: number; duration: number; pitch?: number }): void;
  queryTerrainElevation(coordinates: [number, number]): number | null;
  triggerRepaint(): void;
};

function zoomAtMinimumExploreHeight(map: EarthMap, minimumHeight = EXPLORE_MINIMUM_HEIGHT_METERS) {
  const location = map.getCenter();
  const pitch = map.getPitch() * Math.PI / 180;
  const distance = minimumHeight / Math.cos(pitch);
  const { zoom } = map.calculateCameraOptionsFromTo(location, distance, location, 0);
  return zoom;
}

function updateExploreZoomLimit(map: EarthMap, minimumHeight = EXPLORE_MINIMUM_HEIGHT_METERS) {
  const limit = zoomAtMinimumExploreHeight(map, minimumHeight);
  if (typeof limit === "number" && Number.isFinite(limit) && Math.abs(map.getMaxZoom() - limit) > .00001) {
    map.setMaxZoom(limit);
  }
}

function exploreCameraHeight(map: MapLibreMap, minimumHeight = EXPLORE_MINIMUM_HEIGHT_METERS) {
  const closestZoom = zoomAtMinimumExploreHeight(map as EarthMap, minimumHeight);
  return typeof closestZoom === "number" && Number.isFinite(closestZoom)
    ? minimumHeight * 2 ** (closestZoom - map.getZoom())
    : undefined;
}

function landCameraHeight(map: MapLibreMap) {
  return exploreCameraHeight(map, LAND_MINIMUM_HEIGHT_METERS);
}

function fitNoticePrompt(element: HTMLSpanElement | null, reset = true) {
  const text = element?.firstChild;
  if (!element || !text || text.nodeType !== Node.TEXT_NODE) return;
  const range = document.createRange();
  range.selectNodeContents(text);
  const initialSize = reset ? 11 : Number.parseFloat(element.style.fontSize) || 11;
  for (let size = initialSize; size >= 4.5; size -= .1) {
    element.style.fontSize = `${size}px`;
    const lineTops = new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top)));
    const style = window.getComputedStyle(element);
    const availableHeight = element.clientHeight - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom);
    if (lineTops.size <= 4 && range.getBoundingClientRect().height <= availableHeight + .5) break;
  }
}

function setDepartmentHighlight(map: EarthMap, name?: string) {
  const filter = name
    ? ["any", ["==", "dpto_nombre", name], ["==", "DPTO_CNMBR", name]]
    : ["==", "divipola_dep", "__none__"];
  for (const id of ["col-department-selected-fill", "col-department-selected"]) {
    if (map.getLayer(id)) map.setFilter(id, filter);
  }
}

function geometryBounds(geometry: unknown): [[number, number], [number, number]] | null {
  const coordinates = (geometry as { coordinates?: unknown } | null)?.coordinates;
  if (!coordinates) return null;
  const positions: number[][] = [];
  const collect = (value: unknown) => {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === "number" && typeof value[1] === "number") positions.push(value as number[]);
    else value.forEach(collect);
  };
  collect(coordinates);
  if (!positions.length) return null;
  const longitudes = positions.map(([longitude]) => longitude);
  const latitudes = positions.map(([, latitude]) => latitude);
  return [[Math.min(...longitudes), Math.min(...latitudes)], [Math.max(...longitudes), Math.max(...latitudes)]];
}

// Precomputed from Colombia's bounds (-81.7356,-4.2294 to -66.8485,13.3945),
// a 448×448 grid, and a 64 px target cell; keep render-time zoom math out.
const EXPLORE_MINIMUM_HEIGHT_METERS = 32_400;
const LAND_MINIMUM_HEIGHT_METERS = 200;
const EARTH_ROTATION_PERIOD_SECONDS = 300;
// Keep satellite motion proportional to the globe and make it 10% faster.
const SATELLITE_ORBIT_TIME_SCALE = (230 / 360) * 1.1 * 0.9 * 0.9;
const WORLD_IMAGERY_TILES = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

type Satellite = {
  id: SatelliteId;
  name: string;
  agency: string;
  sensor: string;
  purpose: string;
  detail: string;
  color: string;
  altitude: string;
  tag: string;
  image: string;
  shortName: string;
  orbitWidth: number;
  orbitHeight: number;
  orbitAngle: number;
  orbitPeriod: number;
  orbitPhase: number;
  orbitDirection: "normal" | "reverse";
};

const satellites: Satellite[] = [
  {
    id: "terra",
    name: "Terra · MODIS",
    agency: "NASA",
    sensor: "MODIS",
    purpose: "Alerta de riesgo de fuego",
    detail: "Detecta focos térmicos regionales. Verifica las alertas de fuego con otras fuentes.",
    color: "#f05252",
    altitude: "705 km",
    tag: "FIRE RISK ALERT · MODIS",
    image: "/satellites/terra-modis.jpg",
    shortName: "TERRA",
    orbitWidth: 104,
    orbitHeight: 38,
    orbitAngle: -24,
    orbitPeriod: 95,
    orbitPhase: 0,
    orbitDirection: "normal",
  },
  {
    id: "noaa20",
    name: "NOAA‑20 · VIIRS",
    agency: "NOAA · NASA",
    sensor: "VIIRS",
    purpose: "Alerta de riesgo de fuego",
    detail: "VIIRS detecta focos térmicos regionales en la órbita JPSS‑1 para orientar la revisión.",
    color: "#f05252",
    altitude: "824 km",
    tag: "FIRE RISK ALERT · JPSS‑1",
    image: "/satellites/noaa-20-viirs.jpg",
    shortName: "NOAA‑20",
    orbitWidth: 80,
    orbitHeight: 116,
    orbitAngle: 42,
    orbitPeriod: 105,
    orbitPhase: 16,
    orbitDirection: "reverse",
  },
  {
    id: "sentinel2",
    name: "Sentinel‑2",
    agency: "ESA · Copernicus",
    sensor: "MSI · multiespectral",
    purpose: "Alerta de cambios en el bosque",
    detail: "Compara la vegetación en el tiempo y señala cambios de cobertura para verificar en campo.",
    color: "#62c783",
    altitude: "786 km",
    tag: "DEFORESTATION LINES · MSI",
    image: "/satellites/sentinel-2.jpg",
    shortName: "SENTINEL‑2",
    orbitWidth: 118,
    orbitHeight: 53,
    orbitAngle: 14,
    orbitPeriod: 118,
    orbitPhase: 25,
    orbitDirection: "normal",
  },
  {
    id: "sentinel1",
    name: "Sentinel‑1",
    agency: "ESA · Copernicus",
    sensor: "Radar SAR",
    purpose: "Observa el flujo de agua terrestre",
    detail: "SAR observa inundaciones y cambios de agua de día, de noche y bajo nubes.",
    color: "#54b9ef",
    altitude: "693 km",
    tag: "WATER FLOW TERRESTRE · SAR",
    image: "/satellites/sentinel-1.jpg",
    shortName: "SENTINEL‑1",
    orbitWidth: 91,
    orbitHeight: 124,
    orbitAngle: -48,
    orbitPeriod: 124,
    orbitPhase: 11,
    orbitDirection: "reverse",
  },
  {
    id: "noaa21",
    name: "NOAA‑21 · VIIRS",
    agency: "NOAA · NASA",
    sensor: "VIIRS",
    purpose: "Alerta de riesgo de fuego",
    detail: "VIIRS registra focos térmicos regionales que sirven como alerta para verificar en campo.",
    color: "#f05252",
    altitude: "824 km",
    tag: "FIRE RISK ALERT · JPSS‑2",
    image: "/satellites/noaa-21-viirs.jpg",
    shortName: "NOAA‑21",
    orbitWidth: 104,
    orbitHeight: 38,
    orbitAngle: -24,
    orbitPeriod: 110,
    orbitPhase: 23,
    orbitDirection: "reverse",
  },
  {
    id: "aqua",
    name: "Aqua · MODIS",
    agency: "NASA",
    sensor: "MODIS",
    purpose: "Alerta de riesgo de fuego",
    detail: "MODIS observa señales de fuego y cambios regionales durante el pase vespertino.",
    color: "#f05252",
    altitude: "705 km",
    tag: "FIRE RISK ALERT · MODIS",
    image: "/satellites/aqua-modis.jpg",
    shortName: "AQUA",
    orbitWidth: 118,
    orbitHeight: 53,
    orbitAngle: 14,
    orbitPeriod: 130,
    orbitPhase: 37,
    orbitDirection: "reverse",
  },
  {
    id: "suomiNpp",
    name: "Suomi‑NPP · VIIRS",
    agency: "NOAA · NASA",
    sensor: "VIIRS",
    purpose: "Alerta de riesgo de fuego",
    detail: "VIIRS monitorea focos térmicos y cambios regionales desde una órbita polar.",
    color: "#f05252",
    altitude: "824 km",
    tag: "FIRE RISK ALERT · VIIRS",
    image: "/satellites/suomi-npp-viirs.jpg",
    shortName: "SUOMI‑NPP",
    orbitWidth: 91,
    orbitHeight: 124,
    orbitAngle: -48,
    orbitPeriod: 135,
    orbitPhase: 31,
    orbitDirection: "normal",
  },
  {
    id: "goes19",
    name: "GOES‑19 · ABI",
    agency: "NOAA · NASA",
    sensor: "ABI · infrarrojo y visible",
    purpose: "Monitorea el riesgo de fuego en tiempo casi real",
    detail: "Desde 75,2° O, ABI sigue cambios rápidos en las Américas para monitorear incendios.",
    color: "#f05252",
    altitude: "35.786 km",
    tag: "FIRE RISK ALERT · ABI",
    image: "/satellites/goes-19-abi.jpg",
    shortName: "GOES‑19",
    orbitWidth: 142,
    orbitHeight: 48,
    orbitAngle: 0,
    orbitPeriod: 150,
    orbitPhase: 7,
    orbitDirection: "normal",
  },
  {
    id: "gpmCore",
    name: "GPM Core",
    agency: "JAXA · NASA",
    sensor: "DPR · GMI",
    purpose: "Observa el flujo de agua atmosférico",
    detail: "Combina radar y microondas para estudiar la precipitación y el agua atmosférica.",
    color: "#54b9ef",
    altitude: "407 km",
    tag: "WATER FLOW ATMOSFÉRICO · DPR / GMI",
    image: "/satellites/gpm-core.jpg",
    shortName: "GPM CORE",
    orbitWidth: 80,
    orbitHeight: 116,
    orbitAngle: 42,
    orbitPeriod: 98,
    orbitPhase: 30,
    orbitDirection: "normal",
  },
];

type OrbitLineCollection = {
  type: "FeatureCollection";
  features: Array<{ type: "Feature"; properties: { color: string }; geometry: { type: "LineString"; coordinates: [number, number][] } }>;
};

function satellitePosition(satellite: Satellite, elapsedSeconds: number): [number, number] {
  if (satellite.id === "goes19") return [-75.2, 0];
  const inclination = satellite.id === "gpmCore" ? 65 : 98;
  const node = satellite.orbitAngle * 1.7;
  const direction = satellite.orbitDirection === "normal" ? 1 : -1;
  const phase = (satellite.orbitPhase / satellite.orbitPeriod + (elapsedSeconds / satellite.orbitPeriod) * direction) * Math.PI * 2;
  const inc = inclination * Math.PI / 180;
  const latitude = Math.asin(Math.sin(inc) * Math.sin(phase)) * 180 / Math.PI;
  const longitude = node + Math.atan2(Math.cos(inc) * Math.sin(phase), Math.cos(phase)) * 180 / Math.PI;
  return [((longitude + 540) % 360) - 180, latitude];
}

function satelliteOrbitLines(): OrbitLineCollection {
  const features: OrbitLineCollection["features"] = [];
  for (const satellite of satellites) {
    const coordinates: [number, number][] = [];
    if (satellite.id === "goes19") {
      for (let longitude = -180; longitude <= 180; longitude += 3) coordinates.push([longitude, 0]);
    } else {
      for (let index = 0; index <= 240; index += 1) coordinates.push(satellitePosition(satellite, (index / 240) * satellite.orbitPeriod));
    }
    let segment: [number, number][] = [];
    let previousLongitude: number | null = null;
    for (const coordinate of coordinates) {
      if (previousLongitude !== null && Math.abs(coordinate[0] - previousLongitude) > 180) {
        if (segment.length > 1) features.push({ type: "Feature", properties: { color: satellite.color }, geometry: { type: "LineString", coordinates: segment } });
        segment = [];
      }
      segment.push(coordinate);
      previousLongitude = coordinate[0];
    }
    if (segment.length > 1) features.push({ type: "Feature", properties: { color: satellite.color }, geometry: { type: "LineString", coordinates: segment } });
  }
  return { type: "FeatureCollection", features };
}

function isOnVisibleHemisphere(position: [number, number], center: { lng: number; lat: number }) {
  const toRadians = Math.PI / 180;
  const lat = position[1] * toRadians;
  const centerLat = center.lat * toRadians;
  const longitudeDelta = (position[0] - center.lng) * toRadians;
  return Math.sin(lat) * Math.sin(centerLat) + Math.cos(lat) * Math.cos(centerLat) * Math.cos(longitudeDelta) > -0.02;
}

const defaultFarmCenter: [number, number] = [-76.553, 3.455];

const satelliteModel: Record<SatelliteId, string> = {
  terra: "terra",
  noaa20: "noaa-20",
  sentinel2: "sentinel-2",
  sentinel1: "sentinel-1",
  noaa21: "noaa-21",
  aqua: "aqua",
  suomiNpp: "suomi-npp",
  goes19: "goes-19",
  gpmCore: "gpm-core",
};

const satelliteModelsPath = "/satellites/models";
const focusedOrbitSpeed = 0.09;

function OrbitSatelliteArt({ accent }: { accent: string }) {
  return (
    <svg viewBox="0 0 180 130" aria-hidden="true">
      <g transform="rotate(-25 90 65)" strokeLinecap="round" strokeLinejoin="round">
        <path d="M66 60H31m83 0h35" fill="none" stroke="#b9c6c7" strokeWidth="3" />
        <path d="M14 39h50v42H14z" fill="#10253a" stroke="#91a8b5" strokeWidth="2" />
        <path d="M116 39h50v42h-50z" fill="#10253a" stroke="#91a8b5" strokeWidth="2" />
        <path d="M26.5 40v40m12.5-40v40M51.5 40v40m77-40v40M141 40v40m12.5-40v40M15 53h48m-48 14h48m53-14h48m-48 14h48" fill="none" stroke="#53748a" strokeWidth="1.4" />
        <path d="M16 42h46m56 0h46" fill="none" stroke="#d3e1df" strokeWidth="1" opacity=".8" />
        <path d="m67 48 17-7 26 8v32l-25 8-18-8z" fill="#d5d7cc" stroke="#f1efe2" strokeWidth="2" />
        <path d="m67 48 17-7v32l-17 8z" fill="#aeb8b5" stroke="#e2e2d7" strokeWidth="1.4" />
        <path d="m84 41 26 8-17 8-26-9z" fill="#f0e8d0" stroke="#faf2dc" strokeWidth="1.4" />
        <path d="m93 57 17-8v31l-17 8z" fill="#bd5543" stroke="#e98764" strokeWidth="1.5" />
        <path d="m72 51 8-3v22l-8 3z" fill="#71828a" stroke="#dce2da" strokeWidth="1" />
        <path d="M88 41V29m0 0-7-7m7 7 7-7" fill="none" stroke="#d8d6c9" strokeWidth="2" />
        <path d="M82 88v11m12-14v14" fill="none" stroke="#d4c6a6" strokeWidth="2" />
        <circle cx="88" cy="27" r="3.5" fill={accent} stroke="#f4eee0" strokeWidth="1.2" />
        <circle cx="88" cy="64" r="3" fill={accent} stroke="#fff2d2" strokeWidth="1" />
      </g>
      <path d="M25 36h29m95 48h18" stroke="#f6ecd2" strokeWidth="1" opacity=".65" />
    </svg>
  );
}

function SatelliteArt({ id }: { id: SatelliteId }) {
  return <Image className={styles.satelliteArt} src={`${satelliteModelsPath}/${satelliteModel[id]}.png`} width={400} height={250} alt="" unoptimized />;
}

const countryGeoJsonUrl = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson";
const colombiaDepartmentsUrl = "https://raw.githubusercontent.com/ytolosa/mapas-colombia/main/output/geojson/col_departamentos_real_nacional.geojson";
const copernicusTerrainTileJsonUrl = "https://tiles.mapterhorn.com/tilejson.json";

function installTerrain(map: MapLibreMap) {
  map.addSource("earth-dem", {
    type: "raster-dem",
    url: copernicusTerrainTileJsonUrl,
    encoding: "terrarium",
  });
  map.addSource("earth-hillshade-dem", {
    type: "raster-dem",
    url: copernicusTerrainTileJsonUrl,
    encoding: "terrarium",
  });
  map.addLayer({
    id: "earth-hillshade",
    type: "hillshade",
    source: "earth-hillshade-dem",
    paint: {
      "hillshade-exaggeration": 0.34,
      "hillshade-shadow-color": "#17291e",
      "hillshade-highlight-color": "#c8d4a1",
      "hillshade-illumination-direction": 315,
      "hillshade-illumination-anchor": "map",
    },
  });
  (map as MapLibreMap & { setTerrain: (options: { source: string; exaggeration: number }) => void }).setTerrain({ source: "earth-dem", exaggeration: 1.45 });
}

type DepartmentReliefMap = MapLibreMap & {
  queryTerrainElevation(coordinates: [number, number]): number | null;
  triggerRepaint(): void;
};
type ReliefRenderArgs = {
  shaderData: { variantName: string; vertexShaderPrelude: string; define: string };
  defaultProjectionData: {
    mainMatrix: ArrayLike<number>;
    fallbackMatrix: ArrayLike<number>;
    tileMercatorCoords: number[];
    clippingPlane: number[];
    projectionTransition: number;
  };
};

function mercatorY(latitude: number) {
  const clamped = Math.max(-85.0511, Math.min(85.0511, latitude));
  const radians = clamped * Math.PI / 180;
  return (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2;
}

type ReliefBufferBuilder<T extends Float32Array | Uint32Array> = {
  readonly length: number;
  push(...values: number[]): void;
  toArray(): T;
};

function createReliefBufferBuilder<T extends Float32Array | Uint32Array>(create: (size: number) => T): ReliefBufferBuilder<T> {
  let values = create(4096);
  let length = 0;
  return {
    get length() { return length; },
    push(...next) {
      if (length + next.length > values.length) {
        const capacity = Math.max(values.length * 2, length + next.length);
        const resized = create(capacity);
        resized.set(values.subarray(0, length));
        values = resized;
      }
      values.set(next, length);
      length += next.length;
    },
    toArray() { return values.subarray(0, length) as T; },
  };
}

function createDepartmentReliefLayer() {
  // Doubles the grid on each side so every existing tile becomes four smaller 8-bit tiles.
  const resolution = 448;
  const liftMeters = 15000;
  const heightStepMeters = 160;
  let map: DepartmentReliefMap | null = null;
  let glContext: WebGL2RenderingContext | null = null;
  let featureGeometry: DepartmentPolygonGeometry | null = null;
  let vertexBuffer: WebGLBuffer | null = null;
  let indexBuffer: WebGLBuffer | null = null;
  let wallBuffer: WebGLBuffer | null = null;
  let outlineBuffer: WebGLBuffer | null = null;
  let vertexCount = 0;
  let indexCount = 0;
  let wallVertexCount = 0;
  let outlineVertexCount = 0;
  let needsBuild = false;
  let buildRevision = 0;
  let buildRetryTimer: ReturnType<typeof setTimeout> | null = null;
  let buildRetryCount = 0;
  let terrainSample: [number, number] | null = null;
  const projectionMatrices = new Float32Array(32);
  const fallbackMatrixScratch = projectionMatrices.subarray(0, 16);
  const mainMatrixScratch = projectionMatrices.subarray(16, 32);
  const programs = new Map<string, WebGLProgram>();
  const snowCaps = [
    { longitude: -76.05, latitude: 2.9167, radiusKm: 1.1, minimumElevation: 4_900 }, // Nevado del Huila
    { longitude: -75.324, latitude: 4.892, radiusKm: 1.1, minimumElevation: 5_000 }, // Nevado del Ruiz
    { longitude: -73.6866, latitude: 10.8388, radiusKm: 1.2, minimumElevation: 5_300 }, // Sierra Nevada de Santa Marta
  ];

  function colorForElevation(elevation: number, minimum: number, maximum: number, longitude: number, latitude: number): [number, number, number] {
    const snowCap = snowCaps.some((peak) => {
      if (elevation < peak.minimumElevation) return false;
      const dx = (longitude - peak.longitude) * 111.32 * Math.cos(peak.latitude * Math.PI / 180);
      const dy = (latitude - peak.latitude) * 111.32;
      return Math.hypot(dx, dy) <= peak.radiusKm;
    });
    if (snowCap) return [0.96, 0.97, 0.94];
    const t = Math.max(0, Math.min(1, (elevation - minimum) / Math.max(1, maximum - minimum)));
    const palette: Array<[number, number, number]> = [
      [0.08, 0.23, 0.15],
      [0.12, 0.31, 0.18],
      [0.19, 0.39, 0.22],
      [0.29, 0.47, 0.27],
      [1, 0.69, 0.34],
      [0.98, 0.52, 0.19],
      [0.98, 0.42, 0.15],
      [1, 0.306, 0.1255],
    ];
    return palette[Math.round(t * (palette.length - 1))];
  }

  function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error("No se pudo crear el shader del relieve");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader) ?? "Error al compilar el relieve 3D";
      gl.deleteShader(shader);
      throw new Error(message);
    }
    return shader;
  }

  function getProgram(gl: WebGL2RenderingContext, shaderData: ReliefRenderArgs["shaderData"]) {
    const cached = programs.get(shaderData.variantName);
    if (cached) return cached;
    const vertex = compileShader(gl, gl.VERTEX_SHADER, `#version 300 es\n${shaderData.vertexShaderPrelude}\n${shaderData.define}\nin vec3 a_position; in vec3 a_color; out vec3 v_color; void main(){ gl_Position = projectTileFor3D(a_position.xy, a_position.z); v_color = a_color; }`);
    const fragment = compileShader(gl, gl.FRAGMENT_SHADER, `#version 300 es\nprecision highp float; in vec3 v_color; out vec4 fragColor; void main(){ fragColor = vec4(v_color, 1.0); }`);
    const program = gl.createProgram();
    if (!program) throw new Error("No se pudo enlazar el shader del relieve");
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(program) ?? "Error al enlazar el relieve 3D";
      gl.deleteProgram(program);
      throw new Error(message);
    }
    programs.set(shaderData.variantName, program);
    return program;
  }

  function makeVertex(target: Pick<ReliefBufferBuilder<Float32Array>, "push">, lng: number, lat: number, elevation: number, color: [number, number, number]) {
    target.push((lng + 180) / 360, mercatorY(lat), elevation, color[0], color[1], color[2]);
  }

  async function rebuildMesh(revision: number, meshResolution: number) {
    if (!map || !glContext || !vertexBuffer || !indexBuffer || !wallBuffer || !outlineBuffer || !featureGeometry) return;
    const polygons = featureGeometry.type === "Polygon" ? [featureGeometry.coordinates] : featureGeometry.coordinates;
    const positions = polygons.flat(2) as number[][];
    if (!positions.length) return;
    const longitudes = positions.map(([longitude]) => longitude);
    const latitudes = positions.map(([, latitude]) => latitude);
    const west = Math.min(...longitudes);
    const east = Math.max(...longitudes);
    const south = Math.min(...latitudes);
    const north = Math.max(...latitudes);
    if (east - west < .001 || north - south < .001) return;

    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#fff";
    for (const polygon of polygons) {
      context.beginPath();
      for (const ring of polygon) {
        ring.forEach(([longitude, latitude], index) => {
          const x = ((longitude - west) / (east - west)) * canvas.width;
          const y = ((north - latitude) / (north - south)) * canvas.height;
          if (index === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        });
        context.closePath();
      }
      context.fill("evenodd");
    }

    const maskPixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const heightResolution = meshResolution / 2;
    const heightSide = heightResolution + 1;
    const insideCells = new Uint8Array(meshResolution * meshResolution);
    const usedHeightSamples = new Uint8Array(heightSide * heightSide);
    const cellElevations = new Float32Array(meshResolution * meshResolution);
    for (let row = 0; row < meshResolution; row += 1) {
      for (let column = 0; column < meshResolution; column += 1) {
        const pixelX = Math.min(canvas.width - 1, Math.floor(((column + .5) / meshResolution) * canvas.width));
        const pixelY = Math.min(canvas.height - 1, Math.floor(((row + .5) / meshResolution) * canvas.height));
        const inside = maskPixels[(pixelY * canvas.width + pixelX) * 4] > 127;
        const cellIndex = row * meshResolution + column;
        if (!inside) continue;
        insideCells[cellIndex] = 1;
        const heightRow = Math.floor(row / 2);
        const heightColumn = Math.floor(column / 2);
        usedHeightSamples[heightRow * heightSide + heightColumn] = 1;
        usedHeightSamples[heightRow * heightSide + heightColumn + 1] = 1;
        usedHeightSamples[(heightRow + 1) * heightSide + heightColumn] = 1;
        usedHeightSamples[(heightRow + 1) * heightSide + heightColumn + 1] = 1;
      }
      if (row % 32 === 31) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        if (revision !== buildRevision) return;
      }
    }

    const heights = new Float32Array(heightSide * heightSide);
    let minimum = Number.POSITIVE_INFINITY;
    let maximum = Number.NEGATIVE_INFINITY;
    for (let row = 0; row <= heightResolution; row += 1) {
      const latitude = north - (row / heightResolution) * (north - south);
      for (let column = 0; column <= heightResolution; column += 1) {
        const sampleIndex = row * heightSide + column;
        if (!usedHeightSamples[sampleIndex]) continue;
        const longitude = west + (column / heightResolution) * (east - west);
        const height = map.queryTerrainElevation([longitude, latitude]) ?? 0;
        heights[sampleIndex] = height;
        minimum = Math.min(minimum, height);
        maximum = Math.max(maximum, height);
      }
      if (row % 32 === 31) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        if (revision !== buildRevision) return;
      }
    }

    for (let row = 0; row < heightResolution; row += 1) {
      for (let column = 0; column < heightResolution; column += 1) {
        const northWest = heights[row * heightSide + column];
        const northEast = heights[row * heightSide + column + 1];
        const southWest = heights[(row + 1) * heightSide + column];
        const southEast = heights[(row + 1) * heightSide + column + 1];
        const sampledElevation = Math.round(((northWest + northEast + southWest + southEast) / 4) / heightStepMeters) * heightStepMeters;
        for (let subRow = 0; subRow < 2; subRow += 1) {
          for (let subColumn = 0; subColumn < 2; subColumn += 1) {
            const cellIndex = (row * 2 + subRow) * meshResolution + column * 2 + subColumn;
            if (insideCells[cellIndex]) cellElevations[cellIndex] = sampledElevation;
          }
        }
      }
      if (row % 32 === 31) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        if (revision !== buildRevision) return;
      }
    }

    const vertices = createReliefBufferBuilder((size) => new Float32Array(size));
    const indices = createReliefBufferBuilder((size) => new Uint32Array(size));
    const walls = createReliefBufferBuilder((size) => new Float32Array(size));
    const outline = createReliefBufferBuilder((size) => new Float32Array(size));
    const wallColor: [number, number, number] = [.06, .13, .09];
    const outlineColor: [number, number, number] = [.3, .84, .98];
    const addStepWall = (start: [number, number], end: [number, number], low: number, high: number) => {
      const color: [number, number, number] = [.09, .17, .11];
      makeVertex(walls, start[0], start[1], low + liftMeters, color);
      makeVertex(walls, end[0], end[1], low + liftMeters, color);
      makeVertex(walls, end[0], end[1], high + liftMeters, color);
      makeVertex(walls, start[0], start[1], low + liftMeters, color);
      makeVertex(walls, end[0], end[1], high + liftMeters, color);
      makeVertex(walls, start[0], start[1], high + liftMeters, color);
    };
    for (let row = 0; row < meshResolution; row += 1) {
      const northLatitude = north - (row / meshResolution) * (north - south);
      const southLatitude = north - ((row + 1) / meshResolution) * (north - south);
      for (let column = 0; column < meshResolution; column += 1) {
        const cellIndex = row * meshResolution + column;
        if (!insideCells[cellIndex]) continue;
        const westLongitude = west + (column / meshResolution) * (east - west);
        const eastLongitude = west + ((column + 1) / meshResolution) * (east - west);
        const centerLongitude = (westLongitude + eastLongitude) / 2;
        const centerLatitude = (northLatitude + southLatitude) / 2;
        const elevation = cellElevations[cellIndex];
        const color = colorForElevation(elevation, minimum, maximum, centerLongitude, centerLatitude);
        const firstVertex = vertices.length / 6;
        makeVertex(vertices, westLongitude, northLatitude, elevation + liftMeters, color);
        makeVertex(vertices, eastLongitude, northLatitude, elevation + liftMeters, color);
        makeVertex(vertices, westLongitude, southLatitude, elevation + liftMeters, color);
        makeVertex(vertices, eastLongitude, southLatitude, elevation + liftMeters, color);
        indices.push(firstVertex, firstVertex + 2, firstVertex + 1, firstVertex + 1, firstVertex + 2, firstVertex + 3);

        const rightIndex = column < meshResolution - 1 ? cellIndex + 1 : -1;
        if (rightIndex >= 0 && insideCells[rightIndex] && cellElevations[rightIndex] !== elevation) {
          addStepWall([eastLongitude, northLatitude], [eastLongitude, southLatitude], Math.min(elevation, cellElevations[rightIndex]), Math.max(elevation, cellElevations[rightIndex]));
        }
        const lowerIndex = row < meshResolution - 1 ? cellIndex + meshResolution : -1;
        if (lowerIndex >= 0 && insideCells[lowerIndex] && cellElevations[lowerIndex] !== elevation) {
          addStepWall([westLongitude, southLatitude], [eastLongitude, southLatitude], Math.min(elevation, cellElevations[lowerIndex]), Math.max(elevation, cellElevations[lowerIndex]));
        }
      }
      if (row % 32 === 31) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        if (revision !== buildRevision) return;
      }
    }

    for (const polygon of polygons) {
      for (const ring of polygon) {
        for (let edge = 0; edge < ring.length - 1; edge += 1) {
          const start = ring[edge];
          const end = ring[edge + 1];
          const distance = Math.hypot((end[0] - start[0]) * 111, (end[1] - start[1]) * 111);
          const steps = Math.max(1, Math.ceil(distance / 2));
          for (let step = 0; step < steps; step += 1) {
            const t0 = step / steps;
            const t1 = (step + 1) / steps;
            const a: [number, number] = [start[0] + (end[0] - start[0]) * t0, start[1] + (end[1] - start[1]) * t0];
            const b: [number, number] = [start[0] + (end[0] - start[0]) * t1, start[1] + (end[1] - start[1]) * t1];
            const groundA = map.queryTerrainElevation(a) ?? 0;
            const groundB = map.queryTerrainElevation(b) ?? 0;
            makeVertex(outline, a[0], a[1], groundA + liftMeters + 180, outlineColor);
            makeVertex(outline, b[0], b[1], groundB + liftMeters + 180, outlineColor);
            makeVertex(walls, a[0], a[1], groundA, wallColor);
            makeVertex(walls, b[0], b[1], groundB, wallColor);
            makeVertex(walls, b[0], b[1], groundB + liftMeters, wallColor);
            makeVertex(walls, a[0], a[1], groundA, wallColor);
            makeVertex(walls, b[0], b[1], groundB + liftMeters, wallColor);
            makeVertex(walls, a[0], a[1], groundA + liftMeters, wallColor);
          }
        }
      }
    }

    if (revision !== buildRevision) return;
    const gl = glContext;
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices.toArray(), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices.toArray(), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, wallBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, walls.toArray(), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, outlineBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, outline.toArray(), gl.DYNAMIC_DRAW);
    vertexCount = vertices.length / 6;
    indexCount = indices.length;
    wallVertexCount = walls.length / 6;
    outlineVertexCount = outline.length / 6;
    needsBuild = false;
    map.triggerRepaint();
    const nextResolution = meshResolution < 112 ? 112 : meshResolution < resolution ? resolution : null;
    if (nextResolution) {
      void rebuildMesh(revision, nextResolution).catch((error: unknown) => {
        if (revision === buildRevision) console.error("No se pudo refinar la malla 8-bit", error);
      });
    }
  }

  function refresh() {
    if (!needsBuild || !featureGeometry || !map) return;
    if (terrainSample && map.queryTerrainElevation(terrainSample) === null) {
      // Department boundaries can load before the DEM tile at this zoom. Keep the
      // selected feature queued until MapLibre can return real terrain elevations.
      if (!buildRetryTimer && buildRetryCount < 40) {
        buildRetryCount += 1;
        buildRetryTimer = setTimeout(() => {
          buildRetryTimer = null;
          refresh();
        }, 300);
      }
      return;
    }
    needsBuild = false;
    const revision = buildRevision;
    void rebuildMesh(revision, 56).catch((error: unknown) => {
      if (revision === buildRevision) {
        needsBuild = true;
        console.error("No se pudo preparar la malla de relieve", error);
        if (!buildRetryTimer && buildRetryCount < 43) {
          buildRetryCount += 1;
          buildRetryTimer = setTimeout(() => {
            buildRetryTimer = null;
            refresh();
          }, 600);
        }
      }
    });
  }

  return {
    id: "col-department-relief-3d",
    type: "custom" as const,
    renderingMode: "3d" as const,
    onAdd(mapInstance: MapLibreMap, gl: WebGL2RenderingContext) {
      map = mapInstance as DepartmentReliefMap;
      glContext = gl;
      vertexBuffer = gl.createBuffer();
      indexBuffer = gl.createBuffer();
      wallBuffer = gl.createBuffer();
      outlineBuffer = gl.createBuffer();
    },
    onRemove(_map: MapLibreMap, gl: WebGL2RenderingContext) {
      buildRevision += 1;
      if (vertexBuffer) gl.deleteBuffer(vertexBuffer);
      if (indexBuffer) gl.deleteBuffer(indexBuffer);
      if (wallBuffer) gl.deleteBuffer(wallBuffer);
      if (outlineBuffer) gl.deleteBuffer(outlineBuffer);
      for (const program of programs.values()) gl.deleteProgram(program);
      programs.clear();
      if (buildRetryTimer) clearTimeout(buildRetryTimer);
      buildRetryTimer = null;
      map = null;
      glContext = null;
    },
    setFeature(geometry: unknown | null, sample?: [number, number]) {
      buildRevision += 1;
      if (buildRetryTimer) clearTimeout(buildRetryTimer);
      buildRetryTimer = null;
      featureGeometry = geometry as DepartmentPolygonGeometry | null;
      terrainSample = sample ?? null;
      needsBuild = Boolean(featureGeometry);
      buildRetryCount = 0;
      vertexCount = 0;
      indexCount = 0;
      wallVertexCount = 0;
      outlineVertexCount = 0;
      map?.triggerRepaint();
      if (featureGeometry) requestAnimationFrame(refresh);
    },
    refresh,
    render(gl: WebGL2RenderingContext, args: ReliefRenderArgs) {
      if (!vertexCount || !indexCount || !wallVertexCount || !outlineVertexCount) return;
      let program: WebGLProgram;
      try {
        program = getProgram(gl, args.shaderData);
      } catch (error) {
        console.error("No se pudo dibujar el relieve departamental", error);
        return;
      }
      gl.useProgram(program);
      const projection = args.defaultProjectionData;
      fallbackMatrixScratch.set(projection.fallbackMatrix);
      mainMatrixScratch.set(projection.mainMatrix);
      gl.uniformMatrix4fv(gl.getUniformLocation(program, "u_projection_fallback_matrix"), false, fallbackMatrixScratch);
      gl.uniformMatrix4fv(gl.getUniformLocation(program, "u_projection_matrix"), false, mainMatrixScratch);
      gl.uniform4f(gl.getUniformLocation(program, "u_projection_tile_mercator_coords"), ...projection.tileMercatorCoords as [number, number, number, number]);
      gl.uniform4f(gl.getUniformLocation(program, "u_projection_clipping_plane"), ...projection.clippingPlane as [number, number, number, number]);
      gl.uniform1f(gl.getUniformLocation(program, "u_projection_transition"), projection.projectionTransition);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const position = gl.getAttribLocation(program, "a_position");
      const color = gl.getAttribLocation(program, "a_color");
      const stride = 6 * Float32Array.BYTES_PER_ELEMENT;
      gl.bindBuffer(gl.ARRAY_BUFFER, wallBuffer);
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(color);
      gl.vertexAttribPointer(color, 3, gl.FLOAT, false, stride, 3 * Float32Array.BYTES_PER_ELEMENT);
      gl.drawArrays(gl.TRIANGLES, 0, wallVertexCount);
      gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
      gl.vertexAttribPointer(position, 3, gl.FLOAT, false, stride, 0);
      gl.vertexAttribPointer(color, 3, gl.FLOAT, false, stride, 3 * Float32Array.BYTES_PER_ELEMENT);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
      gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_INT, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, outlineBuffer);
      gl.vertexAttribPointer(position, 3, gl.FLOAT, false, stride, 0);
      gl.vertexAttribPointer(color, 3, gl.FLOAT, false, stride, 3 * Float32Array.BYTES_PER_ELEMENT);
      gl.lineWidth(2);
      gl.drawArrays(gl.LINES, 0, outlineVertexCount);
      gl.lineWidth(1);
    },
  };
}

function MapZoomControls({ onZoomIn, onZoomOut }: { onZoomIn: () => void; onZoomOut: () => void }) {
  return (
    <div className={styles.globeTools} role="group" aria-label="Controles de zoom">
      <button type="button" onClick={onZoomOut} aria-label="Alejar el mapa">−</button>
      <button type="button" onClick={onZoomIn} aria-label="Acercar el mapa">+</button>
    </div>
  );
}

function Globe({
  selectedCountry,
  onCountrySelect,
  onEnterFarm,
  onMapModeChange,
  selectedDepartment,
  onDepartmentSelect,
  selectedSatelliteId,
  onSatelliteSelect,
  centerRequest,
  onReturnToGlobe,
  hillshadeVisible,
  placeLabelsVisible,
  onAltitudeMapChange,
}: {
  selectedCountry: CountrySelection | null;
  onCountrySelect: (country: CountrySelection | null) => void;
  onEnterFarm: () => void;
  onMapModeChange: (isFullMap: boolean) => void;
  selectedDepartment: DepartmentSelection | null;
  onDepartmentSelect: (department: DepartmentSelection | null) => void;
  selectedSatelliteId: SatelliteId | null;
  onSatelliteSelect: (id: SatelliteId) => void;
  centerRequest: GlobeCenterRequest | null;
  onReturnToGlobe: () => void;
  hillshadeVisible: boolean;
  placeLabelsVisible: boolean;
  onAltitudeMapChange: (map: MapLibreMap | null) => void;
}) {
  const mapElement = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const satelliteButtons = useRef<Partial<Record<SatelliteId, HTMLButtonElement>>>({});
  const departmentReliefLayerRef = useRef<ReturnType<typeof createDepartmentReliefLayer> | null>(null);
  const orbitElapsed = useRef(0);
  const orbitRotationResumesAt = useRef(0);
  const followSatelliteAfter = useRef<number | null>(null);
  const lastEarthInteractionAt = useRef(0);
  const [mapReady, setMapReady] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1.2);
  const [mapMode, setMapMode] = useState(false);
  const latestCountrySelect = useRef(onCountrySelect);
  const latestDepartmentSelect = useRef(onDepartmentSelect);
  const latestSelectedCountry = useRef(selectedCountry);
  const latestSelectedDepartment = useRef(selectedDepartment);
  const latestMapModeChange = useRef(onMapModeChange);
  const lastMapMode = useRef(false);
  const latestPlaceLabelsVisible = useRef(placeLabelsVisible);

  useEffect(() => {
    latestPlaceLabelsVisible.current = placeLabelsVisible;
    if (mapRef.current) setPlaceLabelsVisibility(mapRef.current, placeLabelsVisible);
  }, [placeLabelsVisible]);

  useEffect(() => {
    latestCountrySelect.current = onCountrySelect;
    latestDepartmentSelect.current = onDepartmentSelect;
    latestSelectedCountry.current = selectedCountry;
    latestSelectedDepartment.current = selectedDepartment;
    latestMapModeChange.current = onMapModeChange;
  }, [onCountrySelect, onDepartmentSelect, selectedCountry, selectedDepartment, onMapModeChange]);

  useEffect(() => {
    const map = mapRef.current as EarthMap | null;
    if (!map || !mapReady) return;
    let frame = 0;
    let previousFrameAt = performance.now();
    let previousRotationAt = previousFrameAt;
    let lastTrackingAt = previousFrameAt;
    const selectedSatellite = satellites.find((satellite) => satellite.id === selectedSatelliteId);
    const animateSatellites = (now: number) => {
      // Integrate the speed so focusing and returning never jump along the orbit.
      const frameSeconds = Math.max(0, Math.min((now - previousFrameAt) / 1000, 0.12));
      orbitElapsed.current += frameSeconds * SATELLITE_ORBIT_TIME_SCALE * (selectedSatellite ? focusedOrbitSpeed : 1);
      previousFrameAt = now;
      const elapsed = orbitElapsed.current;
      if (selectedSatellite) {
        if (followSatelliteAfter.current !== null && now >= followSatelliteAfter.current && now - lastTrackingAt >= 80) {
          map.setCenter(satellitePosition(selectedSatellite, elapsed));
          lastTrackingAt = now;
        }
        frame = requestAnimationFrame(animateSatellites);
        return;
      }
      let center = map.getCenter();
      const zoom = map.getZoom();
      const width = map.getContainer().clientWidth;
      const height = map.getContainer().clientHeight;
      // Spin the Earth gently while the orbital view is visible. Applying the
      // longitude drift to the current camera center keeps user drags additive.
      if (zoom < 3.15 && now >= orbitRotationResumesAt.current) {
        if (now - lastEarthInteractionAt.current < 3000) {
          previousRotationAt = now;
        }
        const rotationSeconds = Math.max(0, (now - previousRotationAt) / 1000);
        if (now - lastEarthInteractionAt.current >= 3000 && rotationSeconds > 0) {
          const rotationRate = 360 / EARTH_ROTATION_PERIOD_SECONDS;
          map.setCenter([center.lng + rotationRate * rotationSeconds, center.lat]);
          center = map.getCenter();
          previousRotationAt = now;
        }
      } else {
        // Do not accumulate the close-up pause into the next globe rotation.
        previousRotationAt = now;
      }
      for (const satellite of satellites) {
        const button = satelliteButtons.current[satellite.id];
        if (!button) continue;
        const position = satellitePosition(satellite, elapsed);
        const point = map.project(position);
        const inViewport = point.x >= -64 && point.x <= width + 64 && point.y >= -64 && point.y <= height + 64;
        const frontFacing = zoom > 2.6 || isOnVisibleHemisphere(position, center);
        const visible = inViewport && frontFacing && zoom < 2.65;
        button.style.left = `${point.x}px`;
        button.style.top = `${point.y}px`;
        button.style.opacity = visible ? "1" : "0";
        button.style.pointerEvents = visible ? "auto" : "none";
        button.tabIndex = visible ? 0 : -1;
        button.setAttribute("aria-hidden", visible ? "false" : "true");
      }
      frame = requestAnimationFrame(animateSatellites);
    };
    frame = requestAnimationFrame(animateSatellites);
    return () => cancelAnimationFrame(frame);
  }, [mapReady, selectedSatelliteId]);

  const previousSatellite = useRef<SatelliteId | null>(null);
  useEffect(() => {
    const map = mapRef.current as EarthMap | null;
    if (!map || !mapReady) return;
    if (selectedSatelliteId) {
      const satellite = satellites.find((item) => item.id === selectedSatelliteId);
      if (satellite) {
        const position = satellitePosition(satellite, orbitElapsed.current);
        followSatelliteAfter.current = performance.now() + 1500;
        map.flyTo({ center: position, zoom: 2.85, duration: 1450, pitch: 8 });
      }
    } else if (previousSatellite.current) {
      followSatelliteAfter.current = null;
      const returnDuration = 1150;
      orbitRotationResumesAt.current = performance.now() + returnDuration;
      map.flyTo({ center: [-73.7, 4.2], zoom: 1.2, duration: returnDuration, pitch: 0 });
    }
    previousSatellite.current = selectedSatelliteId;
  }, [mapReady, selectedSatelliteId]);

  useEffect(() => {
    if (!mapElement.current || mapRef.current) return;
    let cancelled = false;
    let map: MapLibreMap | null = null;
    void (async () => {
      try {
        const maplibre = await loadMapLibre();
        if (cancelled || !mapElement.current) return;
        map = new maplibre.Map({
          container: mapElement.current,
          projection: { type: "globe" },
          style: {
            version: 8,
            glyphs: `${window.location.origin}/fonts/server-map/{fontstack}/{range}.pbf`,
            sources: {
              "earth-imagery": { type: "raster", tiles: [WORLD_IMAGERY_TILES], tileSize: 256, maxzoom: 18, attribution: "Tiles © Esri, Maxar, Earthstar Geographics, and the GIS User Community" },
              "earth-imagery-detail": { type: "raster", tiles: [WORLD_IMAGERY_TILES + "?blankTile=false"], tileSize: 256, minzoom: 19, maxzoom: 20 },
            },
            layers: [
              { id: "earth-imagery", type: "raster", source: "earth-imagery" },
              { id: "earth-imagery-detail", type: "raster", source: "earth-imagery-detail", minzoom: 18.5 },
            ],
          },
          center: selectedCountry?.coordinates ?? [-73.7, 4.2], zoom: selectedCountry?.name.toLowerCase() === "colombia" ? 5.15 : selectedCountry ? 3.3 : 1.2, minZoom: 0.8, renderWorldCopies: false, attributionControl: false,
          dragRotate: true, touchZoomRotate: true, touchPitch: false,
        });
        mapRef.current = map;
        onAltitudeMapChange(map);
        setMapReady(true);
        const noteEarthInteraction = () => { lastEarthInteractionAt.current = performance.now(); };
        const interactionMap = map as unknown as EarthMap;
        const updateGlobeZoomLimit = () => updateExploreZoomLimit(interactionMap);
        updateGlobeZoomLimit();
        map.on("moveend", updateGlobeZoomLimit);
        map.on("resize", updateGlobeZoomLimit);
        map.on("pitchend", updateGlobeZoomLimit);
        const syncCountryAtCamera = () => {
          if (!map || cancelled || !map.getLayer("earth-country-hit")) return;
          const globeMap = map as unknown as EarthMap;
          const zoom = globeMap.getZoom();
          const center = globeMap.getCenter();
          const centerPoint = globeMap.project([center.lng, center.lat]);
          const countryFeature = globeMap.queryRenderedFeatures(centerPoint, { layers: ["earth-country-hit"] })[0];
          const countryName = String(countryFeature?.properties?.ADMIN ?? countryFeature?.properties?.NAME ?? "").trim();
          const isColombia = countryName.toLowerCase() === "colombia";
          const shouldShowDepartments = zoom >= 3.15 && isColombia;
          const departmentVisibility = shouldShowDepartments ? "visible" : "none";
          for (const id of ["col-departments-hit", "col-departments-outline"]) {
            if (globeMap.getLayer(id)) globeMap.setLayoutProperty(id, "visibility", departmentVisibility);
          }

          if (countryFeature && zoom >= 3.15 && countryName && latestSelectedCountry.current?.name.toLowerCase() !== countryName.toLowerCase()) {
            const code = String(countryFeature.properties?.ISO_A2 ?? countryFeature.properties?.iso_a2 ?? countryFeature.properties?.WB_A2 ?? "").trim();
            const country = { name: countryName, code, coordinates: [center.lng, center.lat] as [number, number] };
            latestSelectedCountry.current = country;
            latestCountrySelect.current(country);
          }

        };
        for (const event of ["dragstart", "drag", "touchstart", "touchmove", "wheel", "dblclick"] as const) {
          interactionMap.on(event, noteEarthInteraction);
        }
        map.on("style.load", () => {
          if (!cancelled) setMapReady(true);
          (map as unknown as EarthMap).setProjection({ type: "globe" });
        });
        map.on("zoom", () => {
          if (!map || cancelled) return;
          const nextZoom = map.getZoom();
          const nextMapMode = nextZoom >= 3.15;
          setZoomLevel(nextZoom);
          setMapMode(nextMapMode);
          if (lastMapMode.current !== nextMapMode) {
            lastMapMode.current = nextMapMode;
            latestMapModeChange.current(nextMapMode);
          }
          syncCountryAtCamera();
        });
        map.on("moveend", syncCountryAtCamera);
        map.on("zoomend", () => {
          if (!map || cancelled) return;
          const settledZoom = map.getZoom();
          if (settledZoom <= 1.35 && latestSelectedCountry.current) {
            latestSelectedCountry.current = null;
            latestCountrySelect.current(null);
          }
          syncCountryAtCamera();
        });
        map.on("error", () => { if (!cancelled) setMapReady(true); });
        map.once("load", () => {
          if (cancelled || !map) return;
          installTerrain(map);
          map.addSource("earth-countries", { type: "geojson", data: countryGeoJsonUrl });
          map.addSource("satellite-orbits", { type: "geojson", data: satelliteOrbitLines() });
          map.addLayer({ id: "earth-country-hit", type: "fill", source: "earth-countries", paint: { "fill-color": "#d9ff64", "fill-opacity": 0.012 } });
          map.addLayer({ id: "earth-country-borders", type: "line", source: "earth-countries", paint: { "line-color": "rgba(231,244,220,.55)", "line-width": ["interpolate", ["linear"], ["zoom"], 0, .35, 4, .8] } });
          map.addLayer({ id: "satellite-orbit-lines", type: "line", source: "satellite-orbits", paint: { "line-color": ["get", "color"], "line-width": ["interpolate", ["linear"], ["zoom"], 0, .6, 4, 1.1], "line-dasharray": [1, 2], "line-opacity": ["interpolate", ["linear"], ["zoom"], .8, .32, 2.5, .18, 3.2, 0] } });
          map.addSource("col-departments", { type: "geojson", data: colombiaDepartmentsUrl });
          map.addLayer({ id: "col-departments-hit", type: "fill", source: "col-departments", layout: { visibility: "none" }, paint: { "fill-color": "#ffffff", "fill-opacity": .012 } });
          map.addLayer({ id: "col-departments-outline", type: "line", source: "col-departments", layout: { visibility: "none" }, paint: { "line-color": "rgba(236,242,224,.74)", "line-width": ["interpolate", ["linear"], ["zoom"], 3, .8, 7, 1.6] } });
          const noDepartmentFilter = ["==", "divipola_dep", "__none__"];
          map.addLayer({ id: "col-department-selected-fill", type: "fill", source: "col-departments", filter: noDepartmentFilter as never, layout: { visibility: "none" }, paint: { "fill-color": "#143b26", "fill-opacity": 1 } });
          map.addLayer({ id: "col-department-selected", type: "line", source: "col-departments", filter: noDepartmentFilter as never, layout: { visibility: "none" }, paint: { "line-color": "rgba(115,192,207,.22)", "line-width": ["interpolate", ["linear"], ["zoom"], 5, 1, 8, 1.5] } });
          const departmentReliefLayer = createDepartmentReliefLayer();
          departmentReliefLayerRef.current = departmentReliefLayer;
          map.addLayer(departmentReliefLayer);
          addPlaceLabels(map, latestPlaceLabelsVisible.current);
          (map as EarthMap).on("idle", () => {
            syncCountryAtCamera();
            departmentReliefLayer.refresh();
          });
          const globeMap = map as unknown as EarthMap;
          globeMap.on("click", (event) => {
            lastEarthInteractionAt.current = performance.now();
            if (lastMapMode.current && latestSelectedCountry.current?.name.toLowerCase() === "colombia") {
              const department = globeMap.queryRenderedFeatures(event.point, { layers: ["col-departments-hit"] })[0];
              const departmentName = String(department?.properties?.dpto_nombre ?? department?.properties?.DPTO_CNMBR ?? "").trim();
              const departmentCode = String(department?.properties?.divipola_dep ?? department?.properties?.DPTO_CCDGO ?? "").trim();
              if (department && departmentName && departmentCode) {
                if (latestSelectedDepartment.current?.code === departmentCode) {
                  latestSelectedDepartment.current = null;
                  latestDepartmentSelect.current(null);
                  setDepartmentHighlight(globeMap);
                  departmentReliefLayerRef.current?.setFeature(null);
                  globeMap.easeTo({ center: [-73.7, 4.2], zoom: 5.15, pitch: 0, duration: 1050 });
                  return;
                }
                const selection = { name: departmentName, code: departmentCode, coordinates: [event.lngLat.lng, event.lngLat.lat] as [number, number] };
                latestSelectedDepartment.current = selection;
                latestDepartmentSelect.current(selection);
                setDepartmentHighlight(globeMap, departmentName);
                departmentReliefLayerRef.current?.setFeature(department.geometry, [event.lngLat.lng, event.lngLat.lat]);
                for (const id of ["col-department-selected-fill", "col-department-selected"]) globeMap.setLayoutProperty(id, "visibility", "visible");
                const bounds = geometryBounds(department.geometry);
                if (bounds) {
                  const compact = window.innerWidth <= 620;
                  globeMap.fitBounds(bounds, {
                    padding: { top: 128, right: 100, bottom: compact ? 180 : 210, left: 100 },
                    maxZoom: globeMap.getMaxZoom(),
                    pitch: 55,
                    duration: 1150,
                  });
                }
                else globeMap.flyTo({ center: [event.lngLat.lng, event.lngLat.lat], zoom: Math.max(globeMap.getZoom(), 6.2), pitch: 55, duration: 1150 });
                return;
              }
              if (latestSelectedDepartment.current) {
                latestSelectedDepartment.current = null;
                latestDepartmentSelect.current(null);
                setDepartmentHighlight(globeMap);
                departmentReliefLayerRef.current?.setFeature(null);
                globeMap.easeTo({ center: [-73.7, 4.2], zoom: 5.15, pitch: 0, duration: 1050 });
                return;
              }
            }
            const feature = globeMap.queryRenderedFeatures(event.point, { layers: ["earth-country-hit"] })[0];
            const name = String(feature?.properties?.ADMIN ?? feature?.properties?.NAME ?? "").trim();
            if (!map || !feature || !name) return;
            const code = String(feature.properties?.ISO_A2 ?? feature.properties?.iso_a2 ?? feature.properties?.WB_A2 ?? "").trim();
            const country = { name, code, coordinates: [event.lngLat.lng, event.lngLat.lat] as [number, number] };
            const current = latestSelectedCountry.current;
            latestCountrySelect.current(country);
            if (current?.name !== name || map.getZoom() < 3.15) {
              if (name.toLowerCase() === "colombia") {
                latestDepartmentSelect.current(null);
                if (map) setDepartmentHighlight(map as unknown as EarthMap);
                departmentReliefLayerRef.current?.setFeature(null);
                (map as unknown as EarthMap).flyTo({ center: [-73.7, 4.2], zoom: 5.15, pitch: 0, duration: 1750 });
              } else {
                (map as unknown as EarthMap).flyTo({ center: country.coordinates, zoom: 3.3, pitch: 0, duration: 1350 });
              }
            }
          });
          setMapReady(true);
        });
      } catch {
        if (!cancelled) setMapReady(true);
      }
    })();
    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
      departmentReliefLayerRef.current = null;
      setMapReady(false);
      onAltitudeMapChange(null);
      latestMapModeChange.current(false);
    };
  }, [onAltitudeMapChange]);

  useEffect(() => {
    if (!mapReady || !mapRef.current?.getLayer("col-departments-hit")) return;
    const departmentVisibility = mapMode && selectedCountry?.name.toLowerCase() === "colombia" ? "visible" : "none";
    const selectedVisibility = selectedDepartment ? "visible" : "none";
    if (!selectedDepartment) departmentReliefLayerRef.current?.setFeature(null);
    for (const id of ["col-departments-hit", "col-departments-outline"]) {
      (mapRef.current as EarthMap).setLayoutProperty(id, "visibility", departmentVisibility);
    }
    for (const id of ["col-department-selected-fill", "col-department-selected"]) {
      (mapRef.current as EarthMap).setLayoutProperty(id, "visibility", selectedVisibility);
    }
  }, [mapReady, mapMode, selectedCountry, selectedDepartment]);

  useEffect(() => {
    const map = mapRef.current as EarthMap | null;
    if (map?.getLayer("earth-hillshade")) map.setLayoutProperty("earth-hillshade", "visibility", hillshadeVisible ? "visible" : "none");
  }, [mapReady, hillshadeVisible]);

  useEffect(() => {
    const map = mapRef.current as EarthMap | null;
    if (!map || !mapReady || !centerRequest) return;
    lastEarthInteractionAt.current = performance.now();
    if (map.getLayer("col-department-selected-fill")) setDepartmentHighlight(map);
    departmentReliefLayerRef.current?.setFeature(null);
    if (centerRequest.kind === "gps") {
      map.flyTo({ center: centerRequest.coordinates, zoom: 5.6, pitch: 0, duration: 900 });
    } else if (centerRequest.kind === "city") {
      map.flyTo({ center: centerRequest.coordinates, zoom: 10.5, pitch: 0, duration: 1100 });
    } else {
      map.flyTo({ center: [-73.7, 4.2], zoom: 1.2, pitch: 0, duration: 1500 });
    }
  }, [centerRequest, mapReady]);

  function adjustZoom(direction: "in" | "out") {
    requestAnimationFrame((now) => { lastEarthInteractionAt.current = now; });
    if (direction === "in") mapRef.current?.zoomIn({ duration: 220 });
    else if (latestSelectedDepartment.current) returnToAerialView();
    else mapRef.current?.zoomOut({ duration: 400 });
  }

  function returnToAerialView() {
    lastEarthInteractionAt.current = performance.now();
    latestSelectedDepartment.current = null;
    latestDepartmentSelect.current(null);
    onDepartmentSelect(null);
    const map = mapRef.current as unknown as EarthMap | null;
    if (map) setDepartmentHighlight(map as unknown as EarthMap);
    departmentReliefLayerRef.current?.setFeature(null);
    const isColombia = selectedCountry?.name.toLowerCase() === "colombia";
    const center = isColombia ? [-73.7, 4.2] as [number, number] : selectedCountry?.coordinates ?? [-73.7, 4.2];
    map?.easeTo({ center, zoom: isColombia ? 5.15 : 3.3, pitch: 0, duration: 1050 });
  }

  function returnToColombia() {
    lastEarthInteractionAt.current = performance.now();
    latestCountrySelect.current({ name: "Colombia", code: "CO", coordinates: [-73.7, 4.2] });
    latestSelectedCountry.current = { name: "Colombia", code: "CO", coordinates: [-73.7, 4.2] };
    latestSelectedDepartment.current = null;
    latestDepartmentSelect.current(null);
    onDepartmentSelect(null);
    const map = mapRef.current as unknown as EarthMap | null;
    if (map) setDepartmentHighlight(map as unknown as EarthMap);
    departmentReliefLayerRef.current?.setFeature(null);
    map?.easeTo({ center: [-73.7, 4.2], zoom: 5.15, pitch: 0, duration: 1100 });
  }

  return (
    <div className={`${styles.globeStage} ${mapMode ? styles.globeMapMode : ""}`} aria-label="Globo terráqueo interactivo con imágenes satelitales">
      <div className={styles.globeHalo} />
      <div className={styles.globe}>
        <div ref={mapElement} className={styles.globeMap} aria-label="Gira y acerca el mapa satelital; toca un país para seleccionarlo" role="application" />
        {!mapReady && <div className={styles.globeLoading}>CARGANDO TIERRA…</div>}
        <div className={styles.globeShade} />
      </div>
      <div className={styles.satelliteLayer} aria-label="Satélites en órbita" hidden={selectedSatelliteId !== null}>
        {satellites.map((satellite) => <button key={satellite.id} ref={(element) => { satelliteButtons.current[satellite.id] = element ?? undefined; }} className={styles.orbitSatellite} aria-label={`Enfocar ${satellite.name}`} title={`Enfocar ${satellite.name}`} type="button" aria-hidden="true" onClick={(event) => { event.stopPropagation(); lastEarthInteractionAt.current = performance.now(); onSatelliteSelect(satellite.id); }}>
          <OrbitSatelliteArt accent={satellite.color} /><span>{satellite.shortName}</span>
        </button>)}
      </div>
      <MapZoomControls onZoomOut={() => adjustZoom("out")} onZoomIn={() => adjustZoom("in")} />
      {mapMode && <nav className={styles.mapNavigation} aria-label="Navegación geográfica">
        <div className={styles.mapNavigationLeft}>
          <button type="button" onClick={onReturnToGlobe} aria-label="Volver al globo">↙ <span>VOLVER AL GLOBO</span></button>
          <button className={styles.mapNavigationColombia} type="button" onClick={returnToColombia} aria-label="Volver a Colombia">↙ <span>VOLVER A COLOMBIA</span></button>
        </div>
      </nav>}
      {selectedDepartment && <aside className={styles.departmentCard} aria-label={`Información de ${selectedDepartment.name}`}>
        <button className={styles.departmentCardClose} type="button" onClick={returnToColombia} aria-label="Cerrar departamento y volver a Colombia" title="Volver al visor Colombia">×</button>
        <span>DEPARTAMENTO · DIVIPOLA {selectedDepartment.code}</span>
        <strong>{selectedDepartment.name}</strong>
        <small>{Math.abs(selectedDepartment.coordinates[1]).toFixed(3)}° {selectedDepartment.coordinates[1] < 0 ? "S" : "N"} · {Math.abs(selectedDepartment.coordinates[0]).toFixed(3)}° {selectedDepartment.coordinates[0] < 0 ? "O" : "E"}</small>
        <p>Define granjas y delimita lotes para organizar tus cultivos y destinos.</p>
        <button type="button" onClick={onEnterFarm}><span>ENTRAR AL {selectedDepartment.name.toLocaleUpperCase("es-CO")}</span><i>↗</i></button>
      </aside>}
      {!zoomLevel || zoomLevel < 1.8 ? <><span className={`${styles.star} ${styles.starOne}`}>✦</span><span className={`${styles.star} ${styles.starTwo}`}>✧</span><span className={`${styles.star} ${styles.starThree}`}>·</span></> : null}
    </div>
  );
}

export type GameConsoleProps = {
  initialScreen?: Screen;
  initialCountry?: CountrySelection | null;
  initialDepartment?: DepartmentSelection | null;
  initialSatellite?: string;
};

export function GameConsole({ initialScreen = "orbit", initialCountry = null, initialDepartment = null, initialSatellite }: GameConsoleProps = {}) {
  const router = useRouter();
  const originalSatellite = initialScreen === "orbit"
    ? satellites.find(({ id }) => satelliteModel[id] === initialSatellite)?.id
    : undefined;
  const [screen, setScreen] = useState<Screen>(originalSatellite ? "satellite" : initialScreen);
  const [selected, setSelected] = useState<SatelliteId>(originalSatellite ?? "sentinel2");
  const [selectedSatelliteId, setSelectedSatelliteId] = useState<SatelliteId | null>(originalSatellite ?? null);
  const [isSatelliteImageExpanded, setIsSatelliteImageExpanded] = useState(false);
  const [satelliteImageZoom, setSatelliteImageZoom] = useState(1);
  const [satelliteImageOffset, setSatelliteImageOffset] = useState({ x: 0, y: 0 });
  const [selectedCountry, setSelectedCountry] = useState<CountrySelection | null>(initialCountry);
  const [selectedDepartment, setSelectedDepartment] = useState<DepartmentSelection | null>(initialDepartment);
  const [isFullMap, setIsFullMap] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hillshadeVisible, setHillshadeVisible] = useState(initialScreen === "farm");
  const [placeLabelsVisible, setPlaceLabelsVisible] = useState(true);
  const [centerRequest, setCenterRequest] = useState<GlobeCenterRequest | null>(null);
  const [cityQuery, setCityQuery] = useState("");
  const [gpsCoordinates, setGpsCoordinates] = useState<[number, number] | null>(null);
  const [notice, setNotice] = useState("");
  const [mapReady, setMapReady] = useState(false);
  const [altitudeMap, setAltitudeMap] = useState<MapLibreMap | null>(null);
  const [landCameraAltitude, setLandCameraAltitude] = useState<number | null>(null);
  const [farmToolMessage, setFarmToolMessage] = useState("");
  const [landReturnUrl, setLandReturnUrl] = useState<string | null>(null);
  const globalNoticePromptRef = useRef<HTMLSpanElement>(null);
  const landNoticePromptRef = useRef<HTMLSpanElement>(null);
  const farmCenter = selectedDepartment?.coordinates ?? selectedCountry?.coordinates ?? defaultFarmCenter;
  const [landMenuAnchor, setLandMenuAnchor] = useState<HTMLDivElement | null>(null);
  const mapElement = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const placingFarm = useRef(false);
  const landFocusHeight = useRef<number | null>(null);
  const setFarmPlacementLimit = useCallback((active: boolean) => {
    placingFarm.current = active;
    const map = mapRef.current;
    if (map) updateExploreZoomLimit(map as EarthMap, active ? FARM_PLACEMENT_HEIGHT : landFocusHeight.current ?? LAND_MINIMUM_HEIGHT_METERS);
  }, []);
  const setLandFocusLimit = useCallback((height: number | null) => {
    landFocusHeight.current = height;
    const map = mapRef.current;
    if (map) updateExploreZoomLimit(map as EarthMap, placingFarm.current ? FARM_PLACEMENT_HEIGHT : height ?? LAND_MINIMUM_HEIGHT_METERS);
  }, []);
  const imagePointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const imagePinchStart = useRef<{ distance: number; zoom: number } | null>(null);
  const imageDragStart = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null);
  const currentSatellite = satellites.find((satellite) => satellite.id === selected) ?? satellites[0];

  useEffect(() => {
    let saved: string | null = null;
    try { saved = window.sessionStorage.getItem("symmetry.explore.land.return"); } catch { return; }
    if (!saved || !/^\/(?:Land|explore\/inside)(?:\?|$)/.test(saved)) return;
    const frame = window.requestAnimationFrame(() => setLandReturnUrl(saved.replace(/^\/explore\/inside/, "/Land")));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  function rememberLandView() {
    const current = mapRef.current as EarthMap | null;
    const url = new URL(window.location.href);
    if (current) {
      const center = current.getCenter();
      url.searchParams.set("viewLng", String(center.lng));
      url.searchParams.set("viewLat", String(center.lat));
      url.searchParams.set("viewZoom", String(current.getZoom()));
      url.searchParams.set("viewPitch", String(current.getPitch()));
      url.searchParams.set("viewBearing", String(current.getBearing()));
    }
    const destination = url.pathname + url.search;
    try { window.sessionStorage.setItem("symmetry.explore.land.return", destination); } catch { /* Navigation still works when storage is disabled. */ }
    setLandReturnUrl(destination);
  }

  function resetSatelliteImage() {
    imagePointers.current.clear();
    imagePinchStart.current = null;
    imageDragStart.current = null;
    setSatelliteImageZoom(1);
    setSatelliteImageOffset({ x: 0, y: 0 });
    setIsSatelliteImageExpanded(false);
  }

  function focusSatellite(id: SatelliteId) {
    setSelectedDepartment(null);
    setSelected(id);
    setSelectedSatelliteId(id);
    resetSatelliteImage();
    setScreen("satellite");
    setMenuOpen(false);
  }

  function stepFocusedSatellite(direction: -1 | 1) {
    const index = satellites.indexOf(currentSatellite);
    const next = (index + direction + satellites.length) % satellites.length;
    focusSatellite(satellites[next].id);
  }

  function closeSatelliteFocus() {
    setSelectedSatelliteId(null);
    resetSatelliteImage();
    setScreen("orbit");
  }

  function openSatelliteImage() {
    imagePointers.current.clear();
    imagePinchStart.current = null;
    imageDragStart.current = null;
    setSatelliteImageZoom(1);
    setSatelliteImageOffset({ x: 0, y: 0 });
    setIsSatelliteImageExpanded(true);
  }

  function handleImagePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    imagePointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (imagePointers.current.size >= 2) {
      const [first, second] = [...imagePointers.current.values()];
      imagePinchStart.current = { distance: Math.hypot(second.x - first.x, second.y - first.y), zoom: satelliteImageZoom };
      imageDragStart.current = null;
    } else if (satelliteImageZoom > 1) {
      imageDragStart.current = { x: event.clientX, y: event.clientY, offsetX: satelliteImageOffset.x, offsetY: satelliteImageOffset.y };
    }
  }

  function handleImagePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!imagePointers.current.has(event.pointerId)) return;
    event.preventDefault();
    imagePointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (imagePointers.current.size >= 2 && imagePinchStart.current) {
      const [first, second] = [...imagePointers.current.values()];
      const distance = Math.hypot(second.x - first.x, second.y - first.y);
      const zoom = Math.max(1, Math.min(4, imagePinchStart.current.zoom * distance / Math.max(1, imagePinchStart.current.distance)));
      setSatelliteImageZoom(zoom);
      if (zoom <= 1) setSatelliteImageOffset({ x: 0, y: 0 });
      return;
    }
    if (imagePointers.current.size === 1 && imageDragStart.current) {
      const limit = 360 * (satelliteImageZoom - 1);
      setSatelliteImageOffset({
        x: Math.max(-limit, Math.min(limit, imageDragStart.current.offsetX + event.clientX - imageDragStart.current.x)),
        y: Math.max(-limit, Math.min(limit, imageDragStart.current.offsetY + event.clientY - imageDragStart.current.y)),
      });
    }
  }

  function handleImagePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    imagePointers.current.delete(event.pointerId);
    imagePinchStart.current = null;
    imageDragStart.current = null;
    if (imagePointers.current.size === 1 && satelliteImageZoom > 1) {
      const [remaining] = [...imagePointers.current.values()];
      imageDragStart.current = { x: remaining.x, y: remaining.y, offsetX: satelliteImageOffset.x, offsetY: satelliteImageOffset.y };
    }
  }

  function adjustSatelliteImageZoom(delta: number) {
    const zoom = Math.max(1, Math.min(4, satelliteImageZoom + delta));
    setSatelliteImageZoom(zoom);
    if (zoom <= 1) setSatelliteImageOffset({ x: 0, y: 0 });
  }

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const previousHtmlOverflow = html.style.overflow;
    const previousBodyOverflow = body.style.overflow;
    const previousHtmlHeight = html.style.height;
    const previousBodyHeight = body.style.height;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    html.style.height = "100%";
    body.style.height = "100%";
    return () => {
      html.style.overflow = previousHtmlOverflow;
      body.style.overflow = previousBodyOverflow;
      html.style.height = previousHtmlHeight;
      body.style.height = previousBodyHeight;
    };
  }, []);

  useEffect(() => {
    if (!isSatelliteImageExpanded) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") resetSatelliteImage();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isSatelliteImageExpanded]);

  useEffect(() => {
    if (screen !== "farm" || !mapElement.current || mapRef.current) return;
    let cancelled = false;
    let disposeLandscape: (() => void) | undefined;
    const imageryPaint = { "raster-fade-duration": 0, "raster-saturation": .26, "raster-contrast": -.08, "raster-brightness-min": .08 };
    let map: MapLibreMap | null = null;
    void (async () => {
      try {
        const maplibre = await loadMapLibre();
        if (cancelled || !mapElement.current) return;
        const view = new URLSearchParams(window.location.search);
        const viewValues = ["viewLng", "viewLat", "viewZoom", "viewPitch", "viewBearing"].map((key) => {
          const value = view.get(key);
          return value === null ? NaN : Number(value);
        });
        const restored = viewValues.every(Number.isFinite) && Math.abs(viewValues[1]) <= 90
          && viewValues[2] >= 0 && viewValues[2] <= 22 && viewValues[3] >= 0 && viewValues[3] <= 85;
        map = new maplibre.Map({
          container: mapElement.current,
          style: {
            version: 8,
            glyphs: `${window.location.origin}/fonts/server-map/{fontstack}/{range}.pbf`,
            sources: {
              "farm-imagery-base": { type: "raster", tiles: [WORLD_IMAGERY_TILES], tileSize: 256, maxzoom: 9, attribution: "Tiles © Esri, Maxar, Earthstar Geographics, and the GIS User Community" },
            },
            layers: [
              { id: "land-base", type: "background", paint: { "background-color": "#91aa62" } },
              { id: "farm-imagery-base", type: "raster", source: "farm-imagery-base", paint: imageryPaint },
            ],
          },
          center: restored ? [viewValues[0], viewValues[1]] : farmCenter,
          zoom: restored ? viewValues[2] : selectedCountry ? 9 : 9.4,
          pitch: restored ? viewValues[3] : 42, bearing: restored ? viewValues[4] : 0,
          minZoom: 2, attributionControl: false,
          pixelRatio: Math.min(window.devicePixelRatio || 1, window.innerWidth < 700 ? 1.5 : 2),
        });
        mapRef.current = map;
        setAltitudeMap(map);
        const landMap = map as EarthMap;
        const updateLandZoomLimit = () => updateExploreZoomLimit(landMap,
          placingFarm.current ? FARM_PLACEMENT_HEIGHT : landFocusHeight.current ?? LAND_MINIMUM_HEIGHT_METERS);
        updateLandZoomLimit();
        map.on("moveend", updateLandZoomLimit);
        map.on("pitchend", updateLandZoomLimit);
        map.on("resize", updateLandZoomLimit);
        let imageryFailures = 0;
        map.on("error", (event?: { error?: unknown; sourceId?: string }) => {
          if (cancelled) return;
          const imagerySources = new Set(["farm-imagery-base", "farm-imagery"]);
          if (event?.sourceId && imagerySources.has(event.sourceId)) {
            imageryFailures += 1;
            if (imageryFailures === 1) {
              console.warn("Fallaron teselas de imágenes satelitales:", event.error);
              setNotice("Algunas imágenes satelitales de alta resolución no cargaron. Revisa la conexión; el relieve sigue visible.");
            }
          } else {
            console.warn("Error recuperable del visor Land:", event?.sourceId ?? "sin fuente", event?.error);
          }
        });
        map.once("load", () => {
          if (cancelled || !map) return;
          map.addSource("farm-imagery", { type: "raster", tiles: [WORLD_IMAGERY_TILES + "?blankTile=false"], tileSize: 256, minzoom: 10, maxzoom: 20 });
          map.addLayer({ id: "farm-imagery", type: "raster", source: "farm-imagery", minzoom: 10, paint: imageryPaint });
          installTerrain(map);
          disposeLandscape = addLandscape(map, WORLD_IMAGERY_TILES);
          addLandGeography(map);
          addPlaceLabels(map, false, "land");
          setMapReady(true);
        });
      } catch {
        if (!cancelled) setNotice("El mapa satelital no cargó. Prueba otra vez más tarde.");
      }
    })();
    return () => {
      cancelled = true;
      disposeLandscape?.();
      map?.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [screen, selectedCountry, farmCenter]);

  useEffect(() => {
    if (screen !== "farm" || !mapReady) return;
    const map = mapRef.current;
    if (map?.getLayer("earth-hillshade")) map.setLayoutProperty("earth-hillshade", "visibility", hillshadeVisible ? "visible" : "none");
  }, [screen, mapReady, hillshadeVisible]);

  useEffect(() => {
    if (screen === "farm" && mapReady && mapRef.current) {
      setPlaceLabelsVisibility(mapRef.current, placeLabelsVisible);
      setLandGeographyLabels(mapRef.current, placeLabelsVisible);
    }
  }, [screen, mapReady, placeLabelsVisible]);

  useEffect(() => {
    if (screen !== "farm" || !mapReady || !altitudeMap) {
      return;
    }
    const native = altitudeMap as unknown as { on: (event: string, listener: () => void) => void; off: (event: string, listener: () => void) => void };
    let frame = 0;
    const update = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next = landCameraHeight(altitudeMap);
        setLandCameraAltitude((current) => next === undefined ? null : current !== null && Math.abs(current - next) < 1 ? current : next);
      });
    };
    for (const event of ["move", "zoom", "pitch", "rotate", "resize"]) native.on(event, update);
    update();
    return () => {
      for (const event of ["move", "zoom", "pitch", "rotate", "resize"]) native.off(event, update);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [screen, mapReady, altitudeMap]);

  useEffect(() => {
    const prompts = [globalNoticePromptRef.current, landNoticePromptRef.current].filter((item): item is HTMLSpanElement => Boolean(item));
    const fit = (reset = false) => prompts.forEach((item) => fitNoticePrompt(item, reset));
    const observer = new ResizeObserver(() => fit(false));
    prompts.forEach((item) => observer.observe(item));
    const fitOnResize = () => fit(true);
    window.addEventListener("resize", fitOnResize);
    fit(true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fitOnResize);
    };
  }, [notice, farmToolMessage, screen, selectedCountry, selectedDepartment]);

  useEffect(() => {
    if (screen === "farm" && mapReady && gpsCoordinates) {
      mapRef.current?.flyTo({ center: gpsCoordinates, zoom: 12.5, pitch: 42, duration: 1250 });
    }
  }, [screen, mapReady, gpsCoordinates]);

  function startFarm() {
    const params = new URLSearchParams();
    if (selectedCountry) {
      params.set("country", selectedCountry.name);
      params.set("countryCode", selectedCountry.code ?? "");
      params.set("countryLng", String(selectedCountry.coordinates[0]));
      params.set("countryLat", String(selectedCountry.coordinates[1]));
    }
    if (selectedDepartment) {
      params.set("department", selectedDepartment.name);
      params.set("departmentCode", selectedDepartment.code);
      params.set("departmentLng", String(selectedDepartment.coordinates[0]));
      params.set("departmentLat", String(selectedDepartment.coordinates[1]));
    }
    const query = params.toString();
    router.push(query ? `/Land?${query}` : "/Land");
  }

  function returnToGlobalViewer() {
    setMenuOpen(false);
    setSelectedDepartment(null);
    setSelectedCountry(null);
    setSelectedSatelliteId(null);
    resetSatelliteImage();
    setIsFullMap(false);
    setNotice("");
    setScreen("orbit");
    setCenterRequest({ kind: "global" });
  }

  function centerOnGps() {
    setMenuOpen(false);
    if (!navigator.geolocation) {
      const message = "Este dispositivo o navegador no ofrece acceso a la ubicación GPS.";
      if (screen === "farm") setFarmToolMessage(message);
      else setNotice(message);
      return;
    }
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const coordinates: [number, number] = [coords.longitude, coords.latitude];
      if (screen === "farm") {
        setGpsCoordinates(coordinates);
        mapRef.current?.flyTo({ center: coordinates, zoom: 12.5, pitch: 42, duration: 1250 });
        setFarmToolMessage("Visor centrado en la ubicación GPS del dispositivo.");
        return;
      }
      setSelectedCountry(null);
      setSelectedDepartment(null);
      setSelectedSatelliteId(null);
      setScreen("orbit");
      setIsFullMap(true);
      setGpsCoordinates(coordinates);
      setCenterRequest({ kind: "gps", coordinates });
      setNotice("Visor centrado en la ubicación GPS del dispositivo.");
    }, (error) => {
      const message = error.code === error.PERMISSION_DENIED
        ? "Permite el acceso a la ubicación para centrar el visor con GPS."
        : error.code === error.POSITION_UNAVAILABLE
          ? "No se pudo obtener la ubicación GPS del dispositivo."
          : "La solicitud de ubicación GPS agotó el tiempo de espera.";
      if (screen === "farm") setFarmToolMessage(message);
      else setNotice(message);
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  }

  function toggleHillshade() {
    if (screen === "satellite") closeSatelliteFocus();
    setHillshadeVisible((visible) => !visible);
  }

  function togglePlaceLabels() {
    if (screen === "satellite") closeSatelliteFocus();
    setPlaceLabelsVisible((visible) => !visible);
  }

  return (
    <main className={styles.game} data-game-page>
      <header className={styles.topbar}>
        <Link className={styles.wordmark} href="/" aria-label="Symmetry inicio"><span className={styles.brandLockup}><Image src="/brand/symmetry-field-quest.png" alt="Symmetry" width={274} height={24} priority /><i>FIELD QUEST</i></span></Link>
        <div className={styles.topProgress}><strong>{screen === "satellite" ? "OBSERVAR" : "EXPLORAR"}</strong><span className={styles.topMission}><i /> MISIÓN · TRAZABILIDAD VIVA</span></div>
        <div className={styles.menuDock} ref={setLandMenuAnchor}>
          <button className={`${styles.menuToggle} ${menuOpen ? styles.menuToggleOpen : ""}`} type="button" aria-label={menuOpen ? "Cerrar menú de funciones" : "Abrir menú de funciones"} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}><span /><span /><span /></button>
          {menuOpen && screen !== "farm" && (<div className={`${styles.quickMenu} ${styles.quickMenuSatellites} ${styles.quickMenuOrbit}`} aria-label="Satélites disponibles">
            <div className={styles.quickMenuHeading}>
              <div><small>UNIVERSO SYMMETRY</small><strong>Explora satélites</strong></div>
              <span className={styles.quickMenuLive}><i /> EN LÍNEA</span>
            </div>
            {satellites.map((satellite) => <button key={satellite.id} type="button" title={`Abrir información de ${satellite.name}`} aria-label={`Abrir información de ${satellite.name}`} aria-pressed={screen === "satellite" && currentSatellite.id === satellite.id} onClick={() => { setMenuOpen(false); focusSatellite(satellite.id); }}><small>{satellite.shortName}<span>{satellite.name}</span></small><span className={styles.quickBubbleIcon}><SatelliteArt id={satellite.id} /></span></button>)}
          </div>)}
        </div>
      </header>

      <div className={`${styles.viewerActions} ${styles.viewerActionsExplore}`} aria-label="Controles del visor">
        {screen === "farm" ? <button type="button" onClick={() => { rememberLandView(); window.location.assign("/Explore"); }} aria-label="Visor global" title="Visor global">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3.4 12h17.2M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0-18M4.8 7.3h14.4M4.8 16.7h14.4" /></svg><span>VISOR<br />GLOBAL</span>
        </button> : <button type="button" aria-label={screen === "orbit" && landReturnUrl ? "Visor central" : "Visor global"} title={screen === "orbit" && landReturnUrl ? "Volver a la vista anterior de Land" : "Visor global"} aria-pressed={!landReturnUrl && screen === "orbit" && !isFullMap && !selectedCountry} onClick={screen === "orbit" && landReturnUrl ? () => window.location.assign(landReturnUrl) : returnToGlobalViewer}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3.4 12h17.2M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0-18M4.8 7.3h14.4M4.8 16.7h14.4" /></svg><span>VISOR<br />{screen === "orbit" && landReturnUrl ? "CENTRAL" : "GLOBAL"}</span>
        </button>}
        <button type="button" aria-label="Centrar GPS" title="Centrar en la ubicación GPS del dispositivo" onClick={centerOnGps}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2" /><path d="M12 1v4M12 19v4M1 12h4m14 0h4" /></svg><span>CENTRAR<br />GPS</span></button>
        <button type="button" aria-label={hillshadeVisible ? "Sombra encendida; apagar" : "Sombra apagada; encender"} title="Sombreado del relieve" aria-pressed={hillshadeVisible} onClick={toggleHillshade}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 3v18a9 9 0 0 0 0-18Z" /></svg><span>SOMBRA<br /><b className={hillshadeVisible ? styles.shadowOn : styles.shadowOff}>{hillshadeVisible ? "ON" : "OFF"}</b></span></button>
        <button type="button" aria-label="Etiquetas geográficas" title={placeLabelsVisible ? "Ocultar nombres de lugares" : "Mostrar nombres de lugares"} aria-pressed={placeLabelsVisible} onClick={togglePlaceLabels}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h9l7 7-8 8-8-8z"/><circle cx="8.5" cy="9" r="1"/></svg>
          <span>ETIQUETAS<br /><b className={placeLabelsVisible ? styles.shadowOn : styles.shadowOff}>{placeLabelsVisible ? "ON" : "OFF"}</b></span>
        </button>
      </div>

      {screen === "farm" && <LandWorkspace map={mapReady ? altitudeMap : null} menuAnchor={menuOpen ? landMenuAnchor : null}
        onCloseMenu={() => setMenuOpen(false)} onPlacementLimitChange={setFarmPlacementLimit} onFocusLimitChange={setLandFocusLimit} />}

      {screen === "satellite" && (
        <div className={styles.satelliteFocus} style={{ "--satellite-accent": currentSatellite.color } as CSSProperties}>
          <div className={styles.satelliteStage}>
            <nav className={styles.satelliteSelector} aria-label="Explorar satélites">
              <button type="button" aria-label="Satélite anterior" onClick={() => stepFocusedSatellite(-1)}>
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m12 5-5 5 5 5" /></svg>
              </button>
              <strong title={currentSatellite.name} aria-live="polite">{currentSatellite.shortName}</strong>
              <button type="button" aria-label="Satélite siguiente" onClick={() => stepFocusedSatellite(1)}>
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m8 5 5 5-5 5" /></svg>
              </button>
            </nav>
            <iframe
              className={styles.satelliteModelFrame}
              src={`${satelliteModelsPath}/viewer.html?modelo=${satelliteModel[currentSatellite.id]}`}
              title={`Modelo 3D de ${currentSatellite.name}`}
            />
            <p className={styles.satelliteStageCaption}>Arrastra para girar 360°</p>
          </div>
          <div className={styles.satelliteConnector} aria-hidden="true" />
          <aside className={styles.satelliteCard} aria-label={`Ficha de ${currentSatellite.name}`}>
            <div className={styles.cardControls}>
              <button className={styles.backButton} onClick={closeSatelliteFocus} type="button"><span>←</span> Volver a la órbita</button>
              <button className={styles.cardClose} onClick={closeSatelliteFocus} type="button" aria-label={`Cerrar tarjeta de ${currentSatellite.name}`} title="Cerrar tarjeta">×</button>
            </div>
            <button
              className={styles.satelliteReferencePhoto}
              type="button"
              onClick={openSatelliteImage}
              aria-label={`Ampliar imagen de referencia de ${currentSatellite.name}`}
            >
              <Image className={styles.satellitePhoto} src={currentSatellite.image} alt="" fill sizes="(max-width: 680px) 53vw, 320px" />
              <span aria-hidden="true">Ampliar</span>
            </button>
            <div className={styles.cardBody}>
              <div className={styles.cardTitleRow}>
                <span className={`${styles.cardTag} ${currentSatellite.id === "gpmCore" || currentSatellite.id === "sentinel1" ? styles.cardTagThreeLines : ""}`}>{currentSatellite.tag}</span>
                <span className={styles.satelliteTitleSeparator} aria-hidden="true">&gt;</span>
                <h2 className={currentSatellite.id === "sentinel1" || currentSatellite.id === "gpmCore" ? styles.cardPurposeThreeLines : undefined} title={currentSatellite.purpose}>
                  {currentSatellite.id === "sentinel1" ? <>Observa el flujo<br />de agua<br />terrestre</> :
                    currentSatellite.id === "gpmCore" ? <>Observa el flujo<br />de agua<br />atmosférico</> : currentSatellite.purpose}
                </h2>
              </div>
              <p title={currentSatellite.detail}>{currentSatellite.detail}</p>
              <div className={styles.specGrid}>
                <div><small>SENSOR</small><strong title={currentSatellite.sensor}>{currentSatellite.sensor}</strong></div>
                <div><small>FUENTE</small><strong title={currentSatellite.agency}>{currentSatellite.agency}</strong></div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {screen === "satellite" && isSatelliteImageExpanded && <div className={styles.photoLightbox} role="dialog" aria-modal="true" aria-label={`Imagen ampliada de ${currentSatellite.name}`} onClick={resetSatelliteImage}>
        <div className={styles.photoLightboxPanel} style={{ "--satellite-accent": currentSatellite.color } as CSSProperties & { "--satellite-accent": string }} onClick={(event) => event.stopPropagation()}>
          <div className={styles.photoLightboxBar}><span>{currentSatellite.name} · REFERENCIA VISUAL</span><button className={styles.cardClose} type="button" aria-label="Cerrar imagen ampliada" title="Cerrar imagen ampliada" onClick={resetSatelliteImage}>×</button></div>
          <div className={styles.photoLightboxStage} onPointerDown={handleImagePointerDown} onPointerMove={handleImagePointerMove} onPointerUp={handleImagePointerUp} onPointerCancel={handleImagePointerUp} onWheel={(event) => { event.preventDefault(); adjustSatelliteImageZoom(event.deltaY < 0 ? .18 : -.18); }}>
            <Image className={styles.photoExpandedImage} src={currentSatellite.image} alt={`Imagen ampliada de referencia de ${currentSatellite.name}`} fill sizes="(max-width: 620px) 94vw, 880px" priority style={{ transform: `translate(${satelliteImageOffset.x}px, ${satelliteImageOffset.y}px) scale(${satelliteImageZoom})` }} />
          </div>
          <div className={styles.photoZoomControls}><span>Pellizca o usa los controles para ampliar</span><button type="button" aria-label="Alejar imagen" disabled={satelliteImageZoom <= 1} onClick={() => adjustSatelliteImageZoom(-.25)}>−</button><strong>{Math.round(satelliteImageZoom * 100)}%</strong><button type="button" aria-label="Acercar imagen" disabled={satelliteImageZoom >= 4} onClick={() => adjustSatelliteImageZoom(.25)}>+</button></div>
        </div>
      </div>}

      {screen !== "farm" ? (
        <section className={`${styles.spaceScreen} ${isFullMap ? styles.spaceMapMode : ""}`}>
          <div className={styles.spaceBackdrop} />
          <Globe selectedCountry={selectedCountry} onCountrySelect={setSelectedCountry} selectedDepartment={selectedDepartment} onDepartmentSelect={setSelectedDepartment} onEnterFarm={startFarm} onMapModeChange={setIsFullMap} selectedSatelliteId={selectedSatelliteId} onSatelliteSelect={focusSatellite} centerRequest={centerRequest} onReturnToGlobe={returnToGlobalViewer} hillshadeVisible={hillshadeVisible} placeLabelsVisible={placeLabelsVisible} onAltitudeMapChange={setAltitudeMap} />
          <ViewerAltitudeReadout map={altitudeMap} measureHeight={exploreCameraHeight} tone="sky" />
          {(screen !== "satellite" || notice) && <div className={`${styles.mapNotice} ${styles.mapNoticeGlobal}`} role="status">
            <span className={styles.mapNoticeContext}>{selectedCountry ? `VISOR ${selectedCountry.name}` : "VISOR GLOBAL"}</span>
            <span ref={globalNoticePromptRef} className={styles.mapNoticePrompt}>{notice || (selectedDepartment ? "ENTRA AL DEPARTAMENTO" : selectedCountry?.name.toLowerCase() === "colombia" && isFullMap ? "SELECCIONA UN DEPARTAMENTO" : selectedCountry ? "SELECCIONA UNA REGIÓN" : "SELECCIONA UN PAÍS")}{notice && <button onClick={() => setNotice("")} type="button" aria-label="Cerrar aviso">×</button>}</span>
            <div className={styles.citySearch}>
              <input aria-label="Buscar ciudad" list="explore-city-options" placeholder="BUSCAR CIUDAD" value={cityQuery} onChange={(event) => setCityQuery(event.target.value)} onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                const city = quickCities.find((item) => item.name.localeCompare(cityQuery.trim(), "es", { sensitivity: "base" }) === 0);
                if (city) { setCenterRequest({ kind: "city", coordinates: city.coordinates }); setNotice(""); }
              }} />
              <datalist id="explore-city-options">{quickCities.map((city) => <option key={city.name} value={city.name} />)}</datalist>
              <button type="button" aria-label="Ir a la ciudad" onClick={() => {
                const city = quickCities.find((item) => item.name.localeCompare(cityQuery.trim(), "es", { sensitivity: "base" }) === 0);
                if (city) { setCenterRequest({ kind: "city", coordinates: city.coordinates }); setNotice(""); }
              }}>↗</button>
            </div>
          </div>}

          <small className={styles.globeAttribution} title="Tiles © Esri, Maxar, Earthstar Geographics, and the GIS User Community">MAPA © ESRI · MAXAR · EARTHSTAR · NOMBRES NATURAL EARTH</small>
        </section>
      ) : (
        <section className={styles.farmScreen}>
          <div className={styles.mapWrap}>
            <div ref={mapElement} className={styles.map} />
            {!mapReady && <div className={styles.mapFallback}><span>CARGANDO VISOR SATELITAL</span></div>}
            <ViewerAltitudeReadout map={mapReady ? altitudeMap : null} measureHeight={landCameraHeight} tone="sky" />
            <MapZoomControls
              onZoomOut={() => mapRef.current?.zoomOut({ duration: 400 })}
              onZoomIn={() => mapRef.current?.zoomIn({ duration: 220 })}
            />
            {(landCameraAltitude === null || landCameraAltitude > 1500) && <nav className={`${styles.mapNavigation} ${styles.farmNavigation}`} aria-label="Navegación de Explore Inside">
              <div className={styles.mapNavigationLeft}>
                <button type="button" onClick={() => { rememberLandView(); window.location.assign("/Explore"); }} aria-label="Volver al visor global">↙ <span>VOLVER AL GLOBO</span></button>
                <button className={styles.mapNavigationColombia} type="button" onClick={() => window.location.assign("/Explore?country=Colombia")} aria-label="Volver al visor Colombia">↙ <span>VOLVER A COLOMBIA</span></button>
              </div>
            </nav>}
            <div className={`${styles.mapNotice} ${styles.mapNoticeInside}`} role="status">
              <span className={styles.mapNoticeContext}>VISOR LAND</span>
              <span ref={landNoticePromptRef} className={styles.mapNoticePrompt}>{notice || farmToolMessage || "CONSTRUYE DEFINE TU FINCA"}{(notice || farmToolMessage) && <button onClick={() => { setNotice(""); setFarmToolMessage(""); }} type="button" aria-label="Cerrar aviso">×</button>}</span>
            </div>
            <details className={styles.mapAttribution}>
              <summary aria-label="Fuentes y créditos del mapa" title="Fuentes y créditos del mapa"><span aria-hidden="true">i</span></summary>
              <div className={styles.mapCreditsPanel}>
                <strong>Fuentes del mapa</strong>
                <span><a href="https://openfreemap.org/" target="_blank" rel="noreferrer">OpenFreeMap</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a></span>
                <span><a href="https://mapterhorn.com/attribution/" target="_blank" rel="noreferrer">© Copernicus DEM / Mapterhorn</a> · © Esri · Natural Earth · <a href="https://geoportal.dane.gov.co/mparcgis/rest/services/Divipola/Serv_DIVIPOLA_MGN_2025/MapServer" target="_blank" rel="noreferrer">DANE MGN 2025</a></span>
                <span><a href="https://datos.cali.gov.co/dataset/arboles-notables-en-santiago-de-cali" target="_blank" rel="noreferrer">Árboles de Cali · DAGMA</a> · <a href="https://opendefinition.org/licenses/cc-by-sa/" target="_blank" rel="noreferrer">CC BY-SA</a></span>
              </div>
            </details>
          </div>
        </section>
      )}
    </main>
  );
}
