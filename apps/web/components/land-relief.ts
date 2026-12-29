import { VectorTile } from "@mapbox/vector-tile";
import { addProtocol, removeProtocol, type Map as MapLibre, type VectorTileSource } from "maplibre-gl";
import Pbf from "pbf";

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

// At city scale a pixel already averages several crowns. Require a textured
// green cluster even at that scale to avoid tinting shadows and uniform roofs.
export function urbanColors(data: Uint8ClampedArray, z: number) {
  const green = new Uint8Array(side * side);
  const distance = Math.min(1, Math.max(0, (16 - z) / 4));
  if (z >= 11) {
    for (let p = 0; p < green.length; p++) {
      const i = p * 4, r = data[i], g = data[i + 1], b = data[i + 2];
      if (g > 33 && g < 156 && g > r * 1.07 && g > b * 1.13 && 2 * g - r - b > 24) green[p] = g;
    }
  }
  const radius = z >= 18 ? 2 : 1;
  for (let p = 0; p < green.length; p++) {
    const i = p * 4;
    let canopy = false;
    if (green[p]) {
      const x = p % side, y = Math.floor(p / side);
      let count = 0, min = 255, max = 0, total = 0;
      for (let v = y - radius; v <= y + radius; v += radius) {
        if (v < 0 || v >= side) continue;
        for (let u = x - radius; u <= x + radius; u += radius) {
          if (u < 0 || u >= side) continue;
          total++;
          const value = green[v * side + u];
          if (!value) continue;
          count++;
          min = Math.min(min, value);
          max = Math.max(max, value);
        }
      }
      canopy = count >= total * .65 && max - min >= 12 - 4 * distance;
    }
    if (canopy) {
      data[i] = 39 + green[p] * .42 - 18 * distance;
      data[i + 1] = 83 + green[p] * .57 + 34 * distance;
      data[i + 2] = 43 + green[p] * .24 + 10 * distance;
    } else {
      // Compress satellite shadows before applying the original 20% urban grey.
      const light = .21 * data[i] + .72 * data[i + 1] + .07 * data[i + 2];
      const base = (168 + (light - 120) * .38) * .8;
      data[i] = base + 168 * .2;
      data[i + 1] = base + 170 * .2;
      data[i + 2] = base + 173 * .2;
    }
  }
}

export function addLandRelief(map: MapLibre, scenery: string, imagery: string) {
  // Keep the native elevation palette below all land cover, including the
  // urban satellite cutout. Roads, water, fields and mapped woods stay above it.
  map.addLayer({
    id: "land-elevation", type: "color-relief", source: "earth-hillshade-dem",
    paint: {
      "color-relief-opacity": ["interpolate", ["linear"], ["zoom"], 4, .58, 10, .74, 16, .6],
      "color-relief-color": ["interpolate", ["linear"], ["elevation"],
        -400, "#afaf73", 0, "#a1bc69", 350, "#89ad59", 1050, "#afc96b",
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
  }, "terrain-field-landuse");
  const protocol = "land-urban-" + ++nextId;
  const masks = new Map<string, Promise<Path2D | undefined>>();
  const lifetime = new AbortController();
  function mask(url: string) {
    const cached = masks.get(url);
    if (cached) return cached;
    const pending = fetch(url, { signal: lifetime.signal }).then(async response => {
      if (response.status === 404 || response.status === 204) return;
      if (!response.ok) throw new Error("No se pudo cargar la delimitación urbana");
      return urbanPath(await response.arrayBuffer());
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
      const path = await mask(tileUrl(template, level, Math.floor(x / factor), Math.floor(y / factor)));
      signal.throwIfAborted();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = side;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      if (path) {
        const imageUrl = tileUrl(imagery, z, x, y) + (z >= 10 ? "?blankTile=false" : "");
        const response = await fetch(imageUrl, { signal, cache: "force-cache" });
        if (response.ok && response.status !== 204) {
          const image = await createImageBitmap(await response.blob());
          try {
            signal.throwIfAborted();
            ctx.drawImage(image, 0, 0, side, side);
          } finally {
            image.close();
          }
          const pixels = ctx.getImageData(0, 0, side, side);
          urbanColors(pixels.data, z);
          ctx.putImageData(pixels, 0, 0);
        } else {
          ctx.fillStyle = "#a8aaad";
          ctx.fillRect(0, 0, side, side);
        }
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
    }, "terrain-field-landuse");
  }
  map.on("sourcedata", install);
  install();
  return () => {
    map.off("sourcedata", install);
    lifetime.abort();
    masks.clear();
    removeProtocol(protocol);
  };
}
