import type { FilterSpecification, Map as MapLibre, LayerSpecification, ExpressionSpecification } from "maplibre-gl";
import type { MapLibreMap } from "./nature-viewers/fire-map";
import { landscapeTexture, type LandscapeMaterial } from "./land-landscape-textures";
import { addLandRelief } from "./land-relief";
import { farmBoundary, type Farm, type LandResource } from "./land-model";

export const scenerySource = "land-scenery";
const buildings = "land-town-buildings";
const rooftops = "land-rooftops";
const urbanTrees = "land-urban-trees";
const buildingFilter: ExpressionSpecification = ["!=", ["to-string", ["get", "hide_3d"]], "true"];
export const landscapeLabels = ["land-river-names", "land-peak-names", "land-lake-names"];

function classes(...values: string[]): ExpressionSpecification {
  return ["in", ["get", "class"], ["literal", values]];
}

const agriculture = ["farmland", "farm", "cultivated", "crop", "orchard", "vineyard", "allotments", "plant_nursery"];
const agriculturalCover: ExpressionSpecification = ["any", classes(...agriculture),
  ["in", ["get", "subclass"], ["literal", agriculture]]];
const woodland: ExpressionSpecification = ["any", classes("wood", "forest", "woodland"),
  ["in", ["get", "subclass"], ["literal", ["wood", "forest", "woodland"]]]];
const greenSpace = ["park", "garden", "village_green", "recreation_ground", "grass", "greenfield", "flowerbed"];
const greenCover: ExpressionSpecification = ["any", classes("park", "garden", "village_green", "recreation_ground", "flowerbed"),
  ["all", classes("grass", "grassland"), ["in", ["get", "subclass"], ["literal", greenSpace]]]];

const surfaces: [LandscapeMaterial, string, FilterSpecification, number, number][] = [
  ["meadow", "landcover", ["all", classes("grass", "scrub", "wetland", "meadow", "grassland"),
    ["!", agriculturalCover], ["!", greenCover]], 6, .9],
  ["park", "landuse", classes(...greenSpace), 10, .85],
  ["park", "landcover", greenCover, 10, .85],
  ["field", "landuse", classes(...agriculture), 9, .98],
  ["field", "landcover", agriculturalCover, 9, .98],
  ["wood", "landuse", woodland, 9, 1],
  ["wood", "landcover", woodland, 5, 1],
  ["rock", "landcover", classes("rock", "bare_rock", "sand", "scree"), 6, .78],
  ["ice", "landcover", classes("ice", "glacier", "snow"), 2, .96],
  ["sea", "water", classes("ocean"), 0, .98],
  ["lake", "water", ["!=", ["get", "class"], "ocean"], 0, .96],
];

export function addLandscape(viewer: MapLibreMap, imagery: string) {
  const map = viewer as unknown as MapLibre;
  map.addSource(scenerySource, { type: "vector", url: "https://tiles.openfreemap.org/planet" });
  // Leave the terrain mesh and all coordinates in the original projection.
  const ground = (layer: LayerSpecification) => map.addLayer(layer, "earth-hillshade");
  const atlas = new Set<string>();
  for (const [material, sourceLayer, filter, minzoom, opacity] of surfaces) {
    const key = "terrain-" + material;
    if (!atlas.has(key)) {
      const texture = landscapeTexture(material);
      if (!texture) continue;
      map.addImage(key, texture, { pixelRatio: 1 });
      atlas.add(key);
    }
    ground({
      id: key + "-" + sourceLayer, type: "fill", source: scenerySource, "source-layer": sourceLayer, minzoom, filter,
      paint: { "fill-pattern": key, "fill-opacity": opacity },
    });
    if (material === "wood") {
      // The colour and fine edge recede before the close-up tree mesh appears.
      ground({
        id: "land-forest-distance-" + sourceLayer, type: "fill", source: scenerySource,
        "source-layer": sourceLayer, filter, minzoom, maxzoom: 15,
        paint: {
          "fill-color": "#19964a", "fill-outline-color": "#8de688",
          "fill-opacity": ["interpolate", ["linear"], ["zoom"], 6, .8, 11, .68, 13, .42, 15, 0],
        },
      });
    }
  }
  const disposeRelief = addLandRelief(map, scenerySource, imagery);
  // A building can have a footprint without any residential land-use polygon.
  // Keep its roof neutral even before the 3D building fades in.
  map.addLayer({
    id: rooftops, type: "fill", source: scenerySource, "source-layer": "building",
    minzoom: 13, filter: buildingFilter, paint: { "fill-color": "#a8aaad" },
  }, "terrain-wood-landuse");
  ground({
    id: "land-shore", type: "line", source: scenerySource, "source-layer": "water", minzoom: 6,
    paint: { "line-color": "#c3eee0", "line-opacity": .74, "line-width": ["interpolate", ["linear"], ["zoom"], 6, .4, 16, 2.6] },
  });
  ground({
    id: "land-rivers", type: "line", source: scenerySource, "source-layer": "waterway", minzoom: 6,
    filter: classes("river", "stream", "canal"),
    layout: { "line-join": "round", "line-cap": "round" },
    paint: { "line-color": "#359eaf", "line-width": ["interpolate", ["linear"], ["zoom"],
      6, .8, 12, ["match", ["get", "class"], "river", 3, 1], 17, ["match", ["get", "class"], "river", 8, 3]] },
  });
  // Keep the casing outside the road so the two translucent strokes don't stack.
  const roadWidth: ExpressionSpecification = ["interpolate", ["exponential", 1.6], ["zoom"], 9, .5, 14, 1.7,
    18, ["match", ["get", "class"], ["track", "path"], 5, ["service", "minor"], 11, 20]];
  const casingWidth: ExpressionSpecification = ["interpolate", ["exponential", 1.6], ["zoom"], 9, .25, 14, .65,
    18, ["match", ["get", "class"], ["track", "path"], 1, ["service", "minor"], 1.5, 2]];
  for (const edge of [true, false]) {
    ground({
      id: edge ? "land-road-edge" : "land-road", type: "line", source: scenerySource, "source-layer": "transportation", minzoom: 9,
      filter: ["all", ["!=", ["get", "brunnel"], "tunnel"], ["==", ["geometry-type"], "LineString"],
        ["any", classes("motorway", "trunk", "primary", "secondary", "tertiary"),
          ["all", [">=", ["zoom"], 13], classes("minor", "service", "track", "path")]]],
      layout: { "line-join": "round", "line-cap": "round" },
      paint: { "line-color": edge ? "#777b7e" : "#d4d6d7", "line-opacity": .4,
        "line-gap-width": edge ? roadWidth : 0, "line-width": edge ? casingWidth : roadWidth },
    });
  }
  map.addSource(urbanTrees, { type: "geojson", data: "/maps/cali-notable-trees.geojson" });
  ground({
    id: urbanTrees, type: "circle", source: urbanTrees, minzoom: 12,
    paint: {
      "circle-color": ["interpolate", ["linear"], ["zoom"], 12, "#169548", 15, "#327b3d"],
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 1.25, 15, 2.5, 19, 7],
      "circle-stroke-color": "#b9e397",
      "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 12, .35, 15, .6, 19, 1.4],
      "circle-pitch-scale": "map",
      "circle-pitch-alignment": "map",
    },
  });
  map.addLayer({
    id: buildings, type: "fill-extrusion", source: scenerySource, "source-layer": "building",
    minzoom: 14, filter: buildingFilter,
    paint: {
      "fill-extrusion-height": ["min", 160, ["to-number", ["get", "render_height"], 5]],
      "fill-extrusion-base": ["to-number", ["get", "render_min_height"], 0],
      "fill-extrusion-color": ["step", ["to-number", ["get", "render_height"], 5],
        "#a2a5a7", 6, "#989c9f", 10, "#8e9296", 18, "#84888c", 38, "#777b80"],
      "fill-extrusion-vertical-gradient": true,
      "fill-extrusion-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, .98],
    },
  });

  const name: ExpressionSpecification = ["coalesce", ["get", "name:es"], ["get", "name_es"], ["get", "name"]];
  const anchors = "land-river-anchors";
  map.addSource(anchors, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  for (const [index, id] of landscapeLabels.entries()) {
    const peak = index === 1;
    const scale = (id === "land-river-names" ? 1 / 3 : 1) * .5;
    map.addLayer({
      id, type: "symbol", minzoom: peak ? 10 : 7,
      ...(index === 0 ? { source: anchors } : { source: scenerySource, "source-layer": peak ? "mountain_peak" : "water_name" }),
      filter: ["all", ["==", ["geometry-type"], "Point"], ["has", "name"],
        index === 2 ? classes("lake", "reservoir", "sea", "ocean") : true],
      layout: { visibility: "none", "text-font": ["Open Sans Semibold"], "text-field": name,
        "text-size": ["interpolate", ["linear"], ["zoom"], 7, 11 * scale, 15, 14 * scale], "text-padding": 12,
        "text-rotation-alignment": "viewport", "text-pitch-alignment": "viewport" },
      paint: { "text-color": peak ? "#fff4cf" : "#ecffff", "text-halo-color": peak ? "#403e35" : "#134762", "text-halo-width": 2 * scale },
    });
  }
  const disposeRivers = trackRivers(map, anchors);
  return () => {
    disposeRivers();
    disposeRelief();
  };
}

// A river can span many vector tiles. Keep one geographic point for its
// name while it is in view, even when a neighbouring tile finishes loading.
function trackRivers(map: MapLibre, source: string) {
  type Anchor = [number, number];
  let active = new Map<string, Anchor>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  function refresh() {
    timer = undefined;
    if (map.isMoving()) return;
    const { clientWidth: w, clientHeight: h } = map.getCanvas();
    const next = new Map<string, Anchor>();
    const distances = new Map<string, number>();
    function consider(label: string, point: Anchor, keep = false) {
      const { x, y } = map.project(point);
      if (x < 26 || x > w - 26 || y < 35 || y > h - 24) return;
      const distance = keep ? -1 : (x - w / 2) ** 2 + (y - h / 2) ** 2;
      if (distance >= (distances.get(label) ?? Infinity)) return;
      distances.set(label, distance);
      next.set(label, point);
    }
    if (map.getZoom() >= 7) {
      for (const feature of map.queryRenderedFeatures({ layers: ["land-rivers"] })) {
        const p = feature.properties;
        const label = p["name:es"] || p.name_es || p.name;
        if (!label || (p.class !== "river" && map.getZoom() < 13)) continue;
        const previous = active.get(label);
        if (previous) consider(label, previous, true);
        if (distances.get(label) === -1) continue;
        const geom = feature.geometry;
        const lines = geom.type === "LineString" ? [geom.coordinates] : geom.type === "MultiLineString" ? geom.coordinates : [];
        for (const line of lines) for (let i = 1; i < line.length; i++) {
          const a = line[i - 1], b = line[i];
          // Include a point on long straight segments even at farm zoom.
          const center = map.getCenter();
          const dx = b[0] - a[0], dy = b[1] - a[1];
          const t = Math.max(0, Math.min(1, ((center.lng - a[0]) * dx + (center.lat - a[1]) * dy) / (dx * dx + dy * dy || 1)));
          consider(label, [a[0] + dx * t, a[1] + dy * t]);
        }
      }
    }
    if (next.size === active.size && [...next].every(([key, point]) => active.get(key) === point)) return;
    active = next;
    map.getSource<import("maplibre-gl").GeoJSONSource>(source)?.setData({
      type: "FeatureCollection", features: [...active].map(([name, coordinates]) => ({
        type: "Feature", properties: { name }, geometry: { type: "Point", coordinates },
      })),
    });
  }
  function schedule(event: { sourceId?: string; type: string }) {
    if (event.type === "sourcedata" && event.sourceId !== scenerySource) return;
    if (!timer) timer = setTimeout(refresh, 120);
  }
  map.on("moveend", schedule);
  map.on("sourcedata", schedule);
  return () => {
    clearTimeout(timer);
    map.off("moveend", schedule);
    map.off("sourcedata", schedule);
  };
}

export function reserveLandscape(map: MapLibre, farms: Farm[], resources: LandResource[], editing: boolean) {
  if (!map.getLayer(buildings)) return;
  const structures = [buildings, rooftops].filter(id => map.getLayer(id));
  for (const id of structures) map.setLayoutProperty(id, "visibility", editing ? "none" : "visible");
  const hasUrbanTrees = Boolean(map.getLayer(urbanTrees));
  if (hasUrbanTrees) map.setLayoutProperty(urbanTrees, "visibility", editing ? "none" : "visible");
  if (editing) return;
  const areas = [...farms.map(farmBoundary), ...resources.map(resource => resource.points)].filter(ring => ring.length >= 3);
  const mask = { type: "MultiPolygon" as const, coordinates: areas.map(ring => [[...ring, ring[0]]]) };
  for (const id of structures) map.setFilter(id, areas.length ? ["all", buildingFilter, [">", ["distance", mask], 3]] : buildingFilter);
  if (hasUrbanTrees) map.setFilter(urbanTrees, areas.length ? [">", ["distance", mask], 3] : null);
}
