import type { CircleLayerSpecification, SymbolLayerSpecification } from "maplibre-gl";
import type { MapLibreMap } from "@/components/nature-viewers/fire-map";

const placeLabelSource = "earth-place-names";
const placeLabelLayout = {
  "text-field": ["get", "name"],
  "text-font": ["Open Sans Semibold"],
  "text-transform": "uppercase",
  "text-rotation-alignment": "viewport",
  "text-pitch-alignment": "viewport",
  "symbol-sort-key": ["get", "rank"],
} satisfies SymbolLayerSpecification["layout"];

export function zoomAtHeight(map: MapLibreMap, heightMeters: number) {
  const camera = map as MapLibreMap & {
    calculateCameraOptionsFromTo(from: { lng: number; lat: number }, fromAltitude: number,
      to: { lng: number; lat: number }, toAltitude: number): { zoom?: number };
  };
  const center = map.getCenter();
  return camera.calculateCameraOptionsFromTo(center, heightMeters, center, 0).zoom;
}

const capitalPoints: CircleLayerSpecification = {
  id: "earth-capital-points",
  type: "circle",
  source: placeLabelSource,
  minzoom: 0,
  maxzoom: 0,
  filter: ["all", ["==", ["get", "kind"], "city"], ["<=", ["get", "rank"], 1]],
  paint: { "circle-radius": 2, "circle-color": "#92999c", "circle-stroke-color": "#ffffff", "circle-stroke-width": .65 },
};

const placeLabelLayers: SymbolLayerSpecification[] = [
  {
    id: "earth-water-names",
    type: "symbol",
    source: placeLabelSource,
    filter: ["==", ["get", "kind"], "water"],
    layout: {...placeLabelLayout, "text-size": 5.5, "text-letter-spacing": .05, "text-padding": 6},
    paint: {"text-color": "#c6cbd0", "text-halo-color": "#ffffff", "text-halo-width": .9},
  },
  {
    id: "earth-city-names",
    type: "symbol",
    source: placeLabelSource,
    minzoom: 0,
    filter: ["all", ["==", ["get", "kind"], "city"], [">", ["get", "rank"], 1]],
    layout: {...placeLabelLayout, "text-size": ["interpolate", ["linear"], ["zoom"], 5, 6.6, 9, 9.24], "text-padding": 4},
    paint: {"text-color": "#c6cbd0", "text-halo-color": "#ffffff", "text-halo-width": .9},
  },
  {
    id: "earth-capital-names",
    type: "symbol",
    source: placeLabelSource,
    minzoom: 0,
    maxzoom: 0,
    filter: ["all", ["==", ["get", "kind"], "city"], ["<=", ["get", "rank"], 1]],
    layout: {...placeLabelLayout, "text-size": ["interpolate", ["linear"], ["zoom"], 4.7, 6.6, 9, 9.24], "text-offset": [0, .9]},
    paint: {"text-color": "#c6cbd0", "text-halo-color": "#ffffff", "text-halo-width": .9},
  },
  {
    id: "earth-country-names",
    type: "symbol",
    source: placeLabelSource,
    maxzoom: 0,
    filter: ["==", ["get", "kind"], "country"],
    layout: {...placeLabelLayout, "text-size": ["interpolate", ["linear"], ["zoom"], 1, 6.6, 4.7, 9.9], "text-padding": 8},
    paint: {"text-color": "#c6cbd0", "text-halo-color": "#ffffff", "text-halo-width": .9},
  },
];

export function addPlaceLabels(map: MapLibreMap, visible: boolean) {
  const zoom1700km = zoomAtHeight(map, 1_700_000) ?? 4.7;
  const zoom500km = zoomAtHeight(map, 500_000) ?? zoom1700km + 1;
  map.addSource(placeLabelSource, {
    type: "geojson",
    data: "/maps/explore-place-labels.geojson",
    attribution: "Toponimia © Natural Earth",
  });
  map.addLayer({...capitalPoints, minzoom: zoom1700km, maxzoom: zoom500km});
  for (const layer of placeLabelLayers) {
    const scale = layer.id === "earth-country-names"
      ? { maxzoom: zoom1700km }
      : layer.id === "earth-capital-names"
        ? { minzoom: zoom1700km, maxzoom: zoom500km }
        : layer.id === "earth-city-names"
          ? { minzoom: zoom500km }
          : {};
    map.addLayer({...layer, ...scale, layout: {...layer.layout, visibility: visible ? "visible" : "none"}});
  }
}

export function setPlaceLabelsVisibility(map: MapLibreMap, visible: boolean) {
  for (const id of [capitalPoints.id, ...placeLabelLayers.map(({ id }) => id)]) {
    if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
  }
}
