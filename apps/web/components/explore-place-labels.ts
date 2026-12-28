import type { CircleLayerSpecification, LineLayerSpecification, SymbolLayerSpecification } from "maplibre-gl";
import type { MapLibreMap } from "@/components/nature-viewers/fire-map";

const placeLabelSource = "earth-place-names";
const colombiaMunicipalitySource = "earth-colombia-municipalities";
const colombiaMunicipalityLayer = "earth-colombia-municipality-names";
const colombiaMunicipalityBoundaryLayer = "earth-colombia-municipality-boundaries";
const departmentCapitalSource = "earth-colombia-department-capitals";
const departmentCapitalLayer = "earth-colombia-department-capital-names";
const titleCaseTextField = ["concat", ["upcase", ["slice", ["get", "name"], 0, 1]], ["downcase", ["slice", ["get", "name"], 1]]] as unknown as NonNullable<SymbolLayerSpecification["layout"]>["text-field"];

const departmentCapitals: Array<{ name: string; coordinates: [number, number] }> = [
  { name: "Leticia", coordinates: [-69.94017, -4.18633] },
  { name: "Arauca", coordinates: [-70.75886, 7.07682] },
  { name: "Tunja", coordinates: [-73.35884, 5.53801] },
  { name: "Manizales", coordinates: [-75.49321, 5.05804] },
  { name: "Florencia", coordinates: [-75.60505, 1.61792] },
  { name: "Yopal", coordinates: [-72.39381, 5.33345] },
  { name: "Popayán", coordinates: [-76.6125, 2.44455] },
  { name: "Valledupar", coordinates: [-73.2657, 10.46643] },
  { name: "Quibdó", coordinates: [-76.64766, 5.68871] },
  { name: "Montería", coordinates: [-75.88435, 8.75047] },
  { name: "Inírida", coordinates: [-67.92328, 3.86987] },
  { name: "San José del Guaviare", coordinates: [-72.64092, 2.56312] },
  { name: "Neiva", coordinates: [-75.27895, 2.9331] },
  { name: "Riohacha", coordinates: [-72.90851, 11.52907] },
  { name: "Santa Marta", coordinates: [-74.19764, 11.22561] },
  { name: "Villavicencio", coordinates: [-73.6235, 4.13178] },
  { name: "Pasto", coordinates: [-77.27977, 1.21083] },
  { name: "Mocoa", coordinates: [-76.65217, 1.15246] },
  { name: "Armenia", coordinates: [-75.6999, 4.52234] },
  { name: "Pereira", coordinates: [-75.73303, 4.80683] },
  { name: "San Andrés", coordinates: [-81.70633, 12.58514] },
  { name: "Sincelejo", coordinates: [-75.39594, 9.30246] },
  { name: "Ibagué", coordinates: [-75.19216, 4.4388] },
  { name: "Mitú", coordinates: [-70.23337, 1.25696] },
  { name: "Puerto Carreño", coordinates: [-67.48383, 6.1861] },
];
const placeLabelLayout = {
  "text-field": ["get", "name"],
  "text-font": ["Open Sans Semibold"],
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
  filter: ["all", ["==", ["get", "kind"], "city"], ["<=", ["get", "rank"], 1]],
  paint: { "circle-radius": 2, "circle-color": "#a6aaad", "circle-stroke-color": "#a6aaad", "circle-stroke-width": .65 },
};

const colombiaMunicipalityNames: SymbolLayerSpecification = {
  id: colombiaMunicipalityLayer,
  type: "symbol",
  source: colombiaMunicipalitySource,
  filter: ["==", ["geometry-type"], "Point"],
  layout: {
    "text-field": titleCaseTextField, "text-font": ["Open Sans Semibold"],
    "text-size": ["interpolate", ["linear"], ["zoom"], 9, 7.986, 14, 11.1804],
    "text-padding": 4,
  },
  paint: { "text-color": "#a6aaad", "text-halo-color": "#000000", "text-halo-width": .7 },
};

const colombiaMunicipalityBoundaries: LineLayerSpecification = {
  id: colombiaMunicipalityBoundaryLayer,
  type: "line",
  source: colombiaMunicipalitySource,
  minzoom: 0,
  paint: {
    "line-color": "#d2e8e3",
    "line-width": .8,
    "line-opacity": .54,
  },
};

const departmentCapitalNames: SymbolLayerSpecification = {
  id: departmentCapitalLayer,
  type: "symbol",
  source: departmentCapitalSource,
  filter: ["==", ["geometry-type"], "Point"],
  layout: {
    "text-field": titleCaseTextField, "text-font": ["Open Sans Semibold"],
    "text-size": ["interpolate", ["linear"], ["zoom"], 4.7, 8.7846, 9, 12.29844],
    "text-padding": 2, "text-allow-overlap": true,
  },
  paint: { "text-color": "#a6aaad", "text-halo-color": "#000000", "text-halo-width": .7 },
};

const placeLabelLayers = (secondaryScale: number): SymbolLayerSpecification[] => [
  {
    id: "earth-water-names",
    type: "symbol",
    source: placeLabelSource,
    filter: ["==", ["get", "kind"], "water"],
    layout: {...placeLabelLayout, "text-size": 5.5 * secondaryScale, "text-letter-spacing": .05, "text-padding": 6},
    paint: {"text-color": "#a6aaad", "text-halo-color": "#000000", "text-halo-width": .7 * secondaryScale},
  },
  {
    id: "earth-city-names",
    type: "symbol",
    source: placeLabelSource,
    minzoom: 0,
    filter: ["all", ["==", ["get", "kind"], "city"], [">", ["get", "rank"], 1]],
    layout: {...placeLabelLayout, "text-field": titleCaseTextField, "text-size": ["interpolate", ["linear"], ["zoom"], 5, 7.986, 9, 11.1804], "text-padding": 4},
    paint: {"text-color": "#a6aaad", "text-halo-color": "#000000", "text-halo-width": .7},
  },
  {
    id: "earth-capital-names",
    type: "symbol",
    source: placeLabelSource,
    minzoom: 0,
    filter: ["all", ["==", ["get", "kind"], "city"], ["<=", ["get", "rank"], 1]],
    layout: {...placeLabelLayout, "text-field": titleCaseTextField, "text-size": ["interpolate", ["linear"], ["zoom"], 4.7, 8.7846, 9, 12.29844], "text-offset": [0, .9]},
    paint: {"text-color": "#a6aaad", "text-halo-color": "#000000", "text-halo-width": .7},
  },
  {
    id: "earth-country-names",
    type: "symbol",
    source: placeLabelSource,
    maxzoom: 0,
    filter: ["==", ["get", "kind"], "country"],
    layout: {...placeLabelLayout, "text-transform": "uppercase", "text-size": ["interpolate", ["linear"], ["zoom"], 1, 6.27 * secondaryScale, 4.7, 9.405 * secondaryScale], "text-padding": 8},
    paint: {"text-color": "#a6aaad", "text-halo-color": "#000000", "text-halo-width": .7 * secondaryScale},
  },
];

const globalLabels = placeLabelLayers(1);
const landLabels = placeLabelLayers(.5);

export function addPlaceLabels(map: MapLibreMap, visible: boolean, surface: "global" | "land" = "global") {
  const zoom1700km = zoomAtHeight(map, 1_700_000) ?? 4.7;
  const zoom110km = zoomAtHeight(map, 110_000) ?? zoom1700km + 2;
  const labelColor = surface === "land" ? "#ffffff" : "#a6aaad";
  const landMunicipalitySourceExists = Boolean(map.getSource("land-municipalities"));
  const municipalitySource = landMunicipalitySourceExists ? "land-municipalities" : colombiaMunicipalitySource;
  const capitalFade = ["interpolate", ["linear"], ["zoom"], zoom1700km, 0, zoom1700km + .3, 1, zoom110km - .3, 1, zoom110km, 0];
  const detailFade = ["interpolate", ["linear"], ["zoom"], zoom110km, 0, zoom110km + .3, 1];
  map.addSource(placeLabelSource, {
    type: "geojson",
    data: "/maps/explore-place-labels.geojson",
    attribution: "Toponimia © Natural Earth",
  });
  if (!landMunicipalitySourceExists) {
    map.addSource(colombiaMunicipalitySource, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
      attribution: "DANE · MGN 2025",
    });
    let municipalityNamesLoaded = false;
    const loadMunicipalityNames = () => {
      if (municipalityNamesLoaded || map.getZoom() < zoom110km) return;
      municipalityNamesLoaded = true;
      map.getSource(colombiaMunicipalitySource)?.setData?.("/maps/colombia-municipalities.geojson");
    };
    map.on("zoomend", loadMunicipalityNames);
    loadMunicipalityNames();
  }
  if (!landMunicipalitySourceExists) {
    map.addLayer({ ...colombiaMunicipalityBoundaries, minzoom: zoom110km });
  }
  map.addSource(departmentCapitalSource, {
    type: "geojson",
    data: { type: "FeatureCollection", features: departmentCapitals.map(({ name, coordinates }) => ({
      type: "Feature", geometry: { type: "Point", coordinates }, properties: { name },
    })) },
    attribution: "DANE · MGN 2025",
  });
  map.addLayer({
    ...departmentCapitalNames,
    minzoom: zoom1700km,
    maxzoom: zoom110km,
    paint: { ...departmentCapitalNames.paint, "text-color": labelColor, "text-opacity": capitalFade },
  });
  map.addLayer({
    ...capitalPoints,
    minzoom: zoom1700km,
    maxzoom: zoom110km,
    paint: { ...capitalPoints.paint, "circle-opacity": capitalFade },
  });
  map.addLayer({
    ...colombiaMunicipalityNames,
    source: municipalitySource,
    minzoom: zoom110km,
    layout: {
      ...colombiaMunicipalityNames.layout,
      "text-size": surface === "land"
        ? ["interpolate", ["linear"], ["zoom"], 9, 12.1, 14, 15.73]
        : ["interpolate", ["linear"], ["zoom"], 9, 7.986, 14, 11.1804],
      visibility: visible ? "visible" : "none",
    },
    paint: { ...colombiaMunicipalityNames.paint, "text-color": labelColor, "text-opacity": detailFade },
  });
  for (const layer of surface === "land" ? landLabels : globalLabels) {
    const scale = layer.id === "earth-country-names"
      ? { maxzoom: zoom1700km }
      : layer.id === "earth-capital-names"
        ? { minzoom: zoom1700km, maxzoom: zoom110km }
        : layer.id === "earth-city-names"
          ? { minzoom: zoom110km }
          : {};
    const opacity = layer.id === "earth-country-names"
      ? ["interpolate", ["linear"], ["zoom"], Math.max(0, zoom1700km - .3), 1, zoom1700km, 0]
      : layer.id === "earth-capital-names" ? capitalFade
        : layer.id === "earth-city-names" ? detailFade
          : undefined;
    map.addLayer({
      ...layer, ...scale,
      layout: {...layer.layout, visibility: visible ? "visible" : "none"},
      paint: { ...layer.paint, "text-color": labelColor, ...(opacity ? { "text-opacity": opacity } : {}) },
    });
  }
}

export function setPlaceLabelsVisibility(map: MapLibreMap, visible: boolean) {
  for (const id of [capitalPoints.id, departmentCapitalLayer, colombiaMunicipalityLayer, colombiaMunicipalityBoundaryLayer, ...globalLabels.map(({ id }) => id)]) {
    if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
  }
}
