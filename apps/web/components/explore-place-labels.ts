import type { SymbolLayerSpecification } from "maplibre-gl";
import type { MapLibreMap } from "@/components/nature-viewers/fire-map";

const placeLabelSource = "earth-place-names";
const placeLabelLayout = {
  "text-field": ["get", "name"],
  "text-font": ["Open Sans Semibold"],
  "text-rotation-alignment": "viewport",
  "text-pitch-alignment": "viewport",
  "symbol-sort-key": ["get", "rank"],
} satisfies SymbolLayerSpecification["layout"];

const placeLabelLayers: SymbolLayerSpecification[] = [
  {
    id: "earth-water-names",
    type: "symbol",
    source: placeLabelSource,
    filter: ["==", ["get", "kind"], "water"],
    layout: {...placeLabelLayout, "text-size": 5.5, "text-letter-spacing": .05, "text-padding": 6},
    paint: {"text-color": "#b5b5b5", "text-halo-color": "#0a1722", "text-halo-width": 1.5},
  },
  {
    id: "earth-city-names",
    type: "symbol",
    source: placeLabelSource,
    minzoom: 3,
    filter: ["all", ["==", ["get", "kind"], "city"],
      ["step", ["zoom"], false, 3, ["<=", ["get", "rank"], 1], 5, ["<=", ["get", "rank"], 2],
        6, ["<=", ["get", "rank"], 3], 7, true]],
    layout: {...placeLabelLayout, "text-size": ["interpolate", ["linear"], ["zoom"], 3, 5, 9, 7], "text-padding": 4},
    paint: {"text-color": "#c5c5c5", "text-halo-color": "#0b151a", "text-halo-width": 1.5},
  },
  {
    id: "earth-country-names",
    type: "symbol",
    source: placeLabelSource,
    filter: ["==", ["get", "kind"], "country"],
    layout: {...placeLabelLayout, "text-size": ["interpolate", ["linear"], ["zoom"], 1, 5, 6, 7.5], "text-padding": 8},
    paint: {"text-color": "#d9d9d9", "text-halo-color": "#12191d", "text-halo-width": 1.7},
  },
];

export function addPlaceLabels(map: MapLibreMap, visible: boolean) {
  map.addSource(placeLabelSource, {
    type: "geojson",
    data: "/maps/explore-place-labels.geojson",
    attribution: "Toponimia © Natural Earth",
  });
  for (const layer of placeLabelLayers) {
    map.addLayer({...layer, layout: {...layer.layout, visibility: visible ? "visible" : "none"}});
  }
}

export function setPlaceLabelsVisibility(map: MapLibreMap, visible: boolean) {
  for (const {id} of placeLabelLayers) {
    if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
  }
}
