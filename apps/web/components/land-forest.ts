import { MercatorCoordinate, type Map as MapLibre } from "maplibre-gl";
import { farmBoundary, type Coordinate, type Farm, type LandResource } from "./land-model";

type Vertex = [number, number, number];
type Triangle = (data: number[], a: Vertex, b: Vertex, c: Vertex, color: Vertex) => void;

// Rasterize a local occupancy mask in ground coordinates. Trees keep their
// world positions across camera changes and never follow the screen.
export function forestMesh(map: MapLibre, farms: Farm[], resources: LandResource[], triangle: Triangle) {
  if (map.getZoom() < 15.5) return;
  const layers = ["terrain-wood-landcover", "terrain-wood-landuse"].filter(id => map.getLayer(id));
  if (!layers.length) return;
  const woods = map.queryRenderedFeatures({ layers });
  if (!woods.length) return;
  const center = map.getCenter().toArray() as Coordinate;
  const origin = MercatorCoordinate.fromLngLat(center);
  const scale = origin.meterInMercatorCoordinateUnits();
  const elevation = map.queryTerrainElevation(center) ?? 0;
  const pixels = 512, half = pixels / 2;
  const mask = document.createElement("canvas");
  mask.width = mask.height = pixels;
  const ctx = mask.getContext("2d");
  if (!ctx) return;
  ctx.translate(half, half);
  function polygon(rings: number[][][], margin: number) {
    if (!ctx) return;
    ctx.beginPath();
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i++) {
        const point = MercatorCoordinate.fromLngLat([ring[i][0], ring[i][1]]);
        const x = (point.x - origin.x) / scale, z = (point.y - origin.y) / scale;
        if (i === 0) ctx.moveTo(x, z);
        else ctx.lineTo(x, z);
      }
      ctx.closePath();
    }
    ctx.fill("evenodd");
    if (margin) {
      ctx.lineWidth = 2 * margin;
      ctx.lineJoin = "round";
      ctx.stroke();
    }
  }
  for (const feature of woods) {
    const shape = feature.geometry;
    if (shape.type === "Polygon") polygon(shape.coordinates, 0);
    if (shape.type === "MultiPolygon") for (const rings of shape.coordinates) polygon(rings, 0);
  }
  ctx.globalCompositeOperation = "destination-out";
  for (const farm of farms) polygon([farmBoundary(farm)], 8);
  for (const resource of resources) polygon([resource.points], 5);
  for (const feature of map.queryRenderedFeatures({ layers: ["land-road", "land-rivers", "terrain-lake-water", "land-town-buildings"].filter(id => map.getLayer(id)) })) {
    const shape = feature.geometry;
    if (shape.type === "Polygon") polygon(shape.coordinates, 4);
    if (shape.type === "MultiPolygon") for (const rings of shape.coordinates) polygon(rings, 4);
    if (shape.type === "LineString" || shape.type === "MultiLineString") {
      for (const line of shape.type === "LineString" ? [shape.coordinates] : shape.coordinates) {
        ctx.beginPath();
        for (const p of line) {
          const v = MercatorCoordinate.fromLngLat([p[0], p[1]]);
          ctx.lineTo((v.x - origin.x) / scale, (v.y - origin.y) / scale);
        }
        ctx.lineWidth = 10;
        ctx.stroke();
      }
    }
  }
  const occupied = ctx.getImageData(0, 0, pixels, pixels).data;
  const data: number[] = [];
  const cell = 10 / 40075017 * Math.max(1, Math.round(1 / Math.cos(center[1] * Math.PI / 180)));
  const baseX = Math.floor(origin.x / cell), baseY = Math.floor(origin.y / cell);
  const radius = Math.ceil(half * scale / cell);
  const { clientWidth, clientHeight } = map.getCanvas();
  const limit = clientWidth < 700 ? 300 : 650;
  let trees = 0;
  // Visit cells from the centre out so the near field always wins the budget.
  for (let ring = 0; ring <= radius && trees < limit; ring++) {
    for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== ring || trees >= limit) continue;
      const u = baseX + i, v = baseY + j;
      const hash = Math.sin(u * 31.93 + v * 47.17) * 14387;
      const t = hash - Math.floor(hash);
      const location = new MercatorCoordinate((u + .5 + .34 * Math.sin(hash)) * cell, (v + .5 + .34 * Math.cos(hash * 7)) * cell);
      const x = (location.x - origin.x) / scale, z = (location.y - origin.y) / scale;
      if (Math.abs(x) >= half || Math.abs(z) >= half) continue;
      if (occupied[(Math.floor(z + half) * pixels + Math.floor(x + half)) * 4 + 3] < 200) continue;
      const geo = location.toLngLat();
      const screen = map.project(geo);
      if (screen.x < -60 || screen.y < -60 || screen.x > clientWidth + 60 || screen.y > clientHeight + 100) continue;
      const height = map.queryTerrainElevation(geo);
      if (height === null) continue;
      const y = height - elevation;
      const h = 6 + t * 6;
      const fir = height > 2400 || t < .23;
      const levels = fir ? [[.2, .29], [.55, .12], [.46, .23], [.72, .09], [.66, .16], [1, 0]]
        : [[.32, .09], [.44, .33], [.67, .4], [.88, .29], [1, .06], [1.01, 0]];
      const leaf: Vertex = fir ? [.047, .19, .095] : [.085 + t * .08, .255 + t * .14, .065];
      const point = (level: number[], side: number): Vertex => {
        const angle = side * Math.PI / 3 + t;
        const r = h * level[1] * (1 + .09 * Math.sin(3 * angle));
        return [x + r * Math.cos(angle), y + h * level[0], z + r * Math.sin(angle)];
      };
      for (let side = 0; side < 6; side++) {
        const bark: Vertex = [.19, .092, .045];
        const a = point([-.15, .043], side), b = point([-.15, .043], side + 1);
        const c = point([.52, .023], side), d = point([.52, .023], side + 1);
        triangle(data, a, c, b, bark);
        triangle(data, c, d, b, bark);
        for (let k = 1; k < levels.length; k++) {
          const left = point(levels[k - 1], side), right = point(levels[k - 1], side + 1);
          const top = point(levels[k], side), next = point(levels[k], side + 1);
          triangle(data, left, top, right, leaf);
          if (levels[k][1]) triangle(data, top, next, right, leaf);
        }
      }
      trees++;
    }
  }
  if (trees) return { data, center, elevation };
}
