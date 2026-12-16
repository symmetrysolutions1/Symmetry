import type { GeoJSONSourceSpecification, LineLayerSpecification, SymbolLayerSpecification } from "maplibre-gl";
import type { MapLibreMap } from "@/components/nature-viewers/fire-map";

const dane = '<a href="https://geoportal.dane.gov.co/mparcgis/rest/services/Divipola/Serv_DIVIPOLA_MGN_2025/MapServer">DANE · MGN 2025</a>';
const sources: Record<string, GeoJSONSourceSpecification> = {
  "land-countries": { type: "geojson", data: "/maps/land-countries.geojson", maxzoom: 12, attribution: "Natural Earth" },
  "land-departments": { type: "geojson", data: "/maps/colombia-departments.geojson", maxzoom: 13, attribution: dane },
  "land-municipalities": { type: "geojson", data: "/maps/colombia-municipalities.geojson", maxzoom: 13, attribution: dane },
};
const boundaries: LineLayerSpecification[] = [
  {
    id: "land-country-boundaries", type: "line", source: "land-countries",
    paint: { "line-color": "#f2e6d4", "line-width": 1.35, "line-opacity": .78 },
  },
  {
    id: "land-department-boundaries", type: "line", source: "land-departments", minzoom: 5,
    filter: ["==", ["geometry-type"], "Polygon"],
    paint: { "line-color": "#bae2df", "line-width": 1.05, "line-opacity": .62, "line-dasharray": [2, 1.5] },
  },
  {
    id: "land-municipal-boundaries", type: "line", source: "land-municipalities", minzoom: 8,
    filter: ["==", ["geometry-type"], "Polygon"],
    paint: { "line-color": "#d2e8e3", "line-width": .8, "line-opacity": .54 },
  },
];
const labels: SymbolLayerSpecification[] = [
  {
    id: "land-department-names", type: "symbol", source: "land-departments", minzoom: 5, maxzoom: 10,
    filter: ["==", ["geometry-type"], "Point"],
    layout: {
      "text-field": ["get", "name"], "text-font": ["Open Sans Semibold"], "text-size": 11,
      "text-letter-spacing": .09, "text-transform": "uppercase", visibility: "none",
    },
    paint: { "text-color": "#d6ebe8", "text-halo-color": "#0c171d", "text-halo-width": 1.4 },
  },
  {
    id: "land-municipal-names", type: "symbol", source: "land-municipalities", minzoom: 9,
    filter: ["==", ["geometry-type"], "Point"],
    layout: {
      "text-field": ["get", "name"], "text-font": ["Open Sans Semibold"], "text-size": ["interpolate", ["linear"], ["zoom"], 9, 10, 14, 13],
      "text-padding": 4, visibility: "none",
    },
    paint: { "text-color": "#e8f2eb", "text-halo-color": "#0c171d", "text-halo-width": 1.35 },
  },
];

export function addLandGeography(map: MapLibreMap) {
  for (const [id, source] of Object.entries(sources)) map.addSource(id, source);
  for (const layer of [...boundaries, ...labels]) map.addLayer(layer);
}

export function setLandGeographyLabels(map: MapLibreMap, visible: boolean) {
  for (const { id } of labels) {
    if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
  }
}
