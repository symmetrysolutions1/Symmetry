import { VectorTile } from "@mapbox/vector-tile";
import { addProtocol, removeProtocol, type Map as MapLibre, type VectorTileSource } from "maplibre-gl";
import Pbf from "pbf";
import { createUrbanProcessor } from "./land-urban-processor";
import { appendUrbanAreas, createUrbanAreas, urbanAreaMinZoom, urbanTileBounds } from "./land-urban-areas";

const developed = new Set(["residential", "commercial", "industrial", "retail", "garages",
  "suburb", "quarter", "neighbourhood", "urban", "built_up", "construction", "parking",
  "school", "college", "university", "kindergarten", "library", "hospital", "clinic",
  "bus_station", "railway", "stadium", "sports_centre", "marketplace", "place_of_worship"]);
const side = 256;
let nextId = 0;

function tileUrl(template: string, z: number, x: number, y: number) {
  return template.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
}

function urbanPath(bytes: ArrayBuffer) {
  const landuse = new VectorTile(new Pbf(bytes)).layers.landuse;
  if (!landuse) return;
  let path: Path2D | undefined;
  const scale = side / landuse.extent;
  for (let i = 0; i < landuse.length; i++) {
    const feature = landuse.feature(i);
    if (feature.type !== 3 || !developed.has(String(feature.properties.class))) continue;
    path ??= new Path2D();
    for (const ring of feature.loadGeometry()) {
      path.moveTo(ring[0].x * scale, ring[0].y * scale);
      for (let j = 1; j < ring.length; j++) path.lineTo(ring[j].x * scale, ring[j].y * scale);
      path.closePath();
    }
  }
  return path;
}

export function addLandRelief(map: MapLibre, scenery: string, imagery: string) {
  const urbanAreas = createUrbanAreas();
  const urbanSource = "land-urban-perimeters";
  const beforeUrban = "terrain-park-landuse";
  map.addSource(urbanSource, { type: "geojson", data: { type: "FeatureCollection", features: [] }, maxzoom: 14, buffer: 16,
    attribution: '<a href="https://geoportal.dane.gov.co/mparcgis/rest/services/Divipola/Serv_DIVIPOLA_MGN_2025/FeatureServer/305">DANE · MGN 2025 · Zonas urbanas</a>' });
  map.addLayer({ id: urbanSource, type: "fill", source: urbanSource, minzoom: urbanAreaMinZoom,
    paint: { "fill-color": "#a8aaad" } }, beforeUrban);
  let revision = 0;
  let visibleAreas = "";
  async function updateUrbanAreas() {
    const request = ++revision;
    const zoom = map.getZoom();
    try {
      const bounds = map.getBounds();
      const data = zoom < urbanAreaMinZoom ? { type: "FeatureCollection" as const, features: [] }
        : await urbanAreas.read([bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()]);
      const key = data.features.map(feature => feature.id).sort().join(",");
      if (request === revision && key !== visibleAreas) {
        map.getSource<import("maplibre-gl").GeoJSONSource>(urbanSource)?.setData(data);
        visibleAreas = key;
      }
    } catch {
      // Mapped land-use and flat building footprints remain available offline.
    }
  }
  map.on("moveend", updateUrbanAreas);
  void updateUrbanAreas();
  // Keep the native elevation palette below all land cover, including the
  // urban satellite cutout. Roads, water, fields and mapped woods stay above it.
  map.addLayer({
    id: "land-elevation", type: "color-relief", source: "earth-hillshade-dem",
    paint: {
      "color-relief-opacity": ["interpolate", ["linear"], ["zoom"], 4, .58, 10, .74, 16, .6],
      "color-relief-color": ["interpolate", ["linear"], ["elevation"],
        -400, "#afaf73", 0, "#556B2F", 350, "#4A5D23", 1050, "#556B2F",
        1550, "#769f51", 2350, "#447c52", 3150, "#779458", 3750, "#a6a063",
        4200, "#967f67", 4650, "#a9acaa", 4900, "#dae9ef", 5300, "#fffefa"],
    },
  }, "terrain-meadow-landcover");
  // The satellite cutout loads separately from the vector tiles. Cover the
  // warm relief even if imagery is late or temporarily unavailable.
  map.addLayer({
    id: "land-urban-base", type: "fill", source: scenery, "source-layer": "landuse", minzoom: 5,
    filter: ["in", ["get", "class"], ["literal", [...developed]]],
    paint: { "fill-color": "#a8aaad" },
  }, beforeUrban);
  const protocol = "land-urban-" + ++nextId;
  const masks = new Map<string, Promise<Path2D | undefined>>();
  const lifetime = new AbortController();
  const processor = createUrbanProcessor();
  function mask(url: string, z: number, x: number, y: number) {
    const cached = masks.get(url);
    if (cached) return cached;
    const mapped = fetch(url, { signal: lifetime.signal }).then(async response => {
      if (response.status === 404 || response.status === 204) return;
      if (!response.ok) throw new Error("No se pudo cargar la delimitación urbana");
      return urbanPath(await response.arrayBuffer());
    });
    const official = z < urbanAreaMinZoom ? Promise.resolve(undefined) : urbanAreas.read(urbanTileBounds(z, x, y));
    const pending = Promise.allSettled([mapped, official]).then(([mapped, official]) => {
      if (mapped.status === "rejected" && official.status === "rejected") throw mapped.reason;
      let path = mapped.status === "fulfilled" ? mapped.value : undefined;
      if (official.status === "fulfilled" && official.value?.features.length) {
        path ??= new Path2D();
        appendUrbanAreas(path, official.value, z, x, y);
      }
      return path;
    }).catch(error => {
      masks.delete(url);
      throw error;
    });
    if (masks.size >= 48) masks.delete(masks.keys().next().value!);
    masks.set(url, pending);
    return pending;
  }
  function install() {
    const template = map.getSource<VectorTileSource>(scenery)?.tiles?.[0];
    if (!template) return;
    map.off("sourcedata", install);
    addProtocol(protocol, async ({ url }, { signal }) => {
      const [z, x, y] = url.slice(protocol.length + 3).split("/").map(Number);
      // One vector mask serves all its higher-resolution imagery tiles.
      const level = Math.min(z, 14);
      const factor = 2 ** (z - level);
      const path = await mask(tileUrl(template, level, Math.floor(x / factor), Math.floor(y / factor)), level, Math.floor(x / factor), Math.floor(y / factor));
      signal.throwIfAborted();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = side;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      if (path) {
        const imageUrl = tileUrl(imagery, z, x, y) + (z >= 10 ? "?blankTile=false" : "");
        const pixels = await processor.read(imageUrl, z, signal);
        signal.throwIfAborted();
        ctx.putImageData(new ImageData(pixels, side, side), 0, 0);
        ctx.globalCompositeOperation = "destination-in";
        ctx.setTransform(factor, 0, 0, factor, -(x % factor) * side, -(y % factor) * side);
        ctx.fill(path, "nonzero");
      }
      return { data: await createImageBitmap(canvas) };
    });
    map.addSource("land-surface", { type: "raster", tiles: [protocol + "://{z}/{x}/{y}"], tileSize: side, minzoom: 5, maxzoom: 18 });
    map.addLayer({
      id: "land-surface", type: "raster", source: "land-surface", minzoom: 5,
      paint: { "raster-fade-duration": 0 },
    }, beforeUrban);
  }
  map.on("sourcedata", install);
  install();
  return () => {
    map.off("sourcedata", install);
    map.off("moveend", updateUrbanAreas);
    revision++;
    urbanAreas.dispose();
    lifetime.abort();
    masks.clear();
    processor.dispose();
    removeProtocol(protocol);
  };
}
