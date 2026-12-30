import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";

export type UrbanBounds = [number, number, number, number];
type UrbanAreas = FeatureCollection<Polygon | MultiPolygon>;
type UrbanIndex = { departments: { code: string; bounds: UrbanBounds }[] };
const empty = (): UrbanAreas => ({ type: "FeatureCollection", features: [] });
const colombia: UrbanBounds = [-82, -5, -66, 14];
export const urbanAreaMinZoom = 9;

export function urbanBoundsIntersect(a: UrbanBounds, b: UrbanBounds) {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

export function urbanTileBounds(z: number, x: number, y: number): UrbanBounds {
  const n = 2 ** z;
  const latitude = (row: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * row / n))) * 180 / Math.PI;
  return [x / n * 360 - 180, latitude(y + 1), (x + 1) / n * 360 - 180, latitude(y)];
}

// Geographic paths use the same 256-pixel tile grid as the urban imagery.
// Preserve all rings, including holes and separate parts of an urban centre.
export function appendUrbanAreas(path: Path2D, areas: UrbanAreas, z: number, x: number, y: number) {
  const n = 2 ** z;
  for (const feature of areas.features) {
    const geometry = feature.geometry;
    const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    for (const polygon of polygons) for (const [ringIndex, ring] of polygon.entries()) {
      // MVT exteriors wind clockwise in tile pixels. Match that convention
      // when joining GeoJSON and MVT paths so overlaps cannot cancel out.
      let area = 0;
      for (let i = 1; i < ring.length; i++) area += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1];
      const reverse = ringIndex === 0 ? area > 0 : area < 0;
      for (let i = 0; i < ring.length; i++) {
        const [lng, lat] = ring[reverse ? ring.length - 1 - i : i], sin = Math.sin(lat * Math.PI / 180);
        const px = ((lng + 180) / 360 * n - x) * 256;
        const py = ((.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * n - y) * 256;
        if (i === 0) path.moveTo(px, py);
        else path.lineTo(px, py);
      }
      path.closePath();
    }
  }
}

export function createUrbanAreas() {
  const lifetime = new AbortController();
  let index: Promise<UrbanIndex> | undefined;
  const cache = new Map<string, { promise: Promise<UrbanAreas>; ready: boolean }>();
  let active = 0;
  const queue: (() => void)[] = [];
  function drain() {
    while (active < 3 && queue.length) queue.shift()!();
  }
  async function json<T>(url: string): Promise<T> {
    lifetime.signal.throwIfAborted();
    const response = await fetch(url, { signal: lifetime.signal, cache: "force-cache" });
    if (!response.ok) throw new Error("No se pudo cargar el perímetro urbano");
    return response.json();
  }
  function department(code: string) {
    const cached = cache.get(code);
    if (cached) {
      cache.delete(code); cache.set(code, cached);
      return cached.promise;
    }
    const entry = { ready: false, promise: new Promise<UrbanAreas>((resolve, reject) => {
      queue.push(() => {
        active++;
        void json<UrbanAreas>(`/maps/colombia-urban/${code}.geojson`).then(resolve, reject).finally(() => { active--; drain(); });
      });
    }) };
    cache.set(code, entry);
    void entry.promise.then(() => {
      entry.ready = true;
      // Department files are local and shared by the base fill and raster mask.
      // Bound retained geometry while panning across the country.
      while ([...cache.values()].filter(item => item.ready).length > 6) {
        const oldest = [...cache].find(([, item]) => item.ready);
        if (oldest) cache.delete(oldest[0]);
      }
    }, () => { if (cache.get(code) === entry) cache.delete(code); });
    drain();
    return entry.promise;
  }
  return {
    async read(bounds: UrbanBounds): Promise<UrbanAreas> {
      lifetime.signal.throwIfAborted();
      if (!urbanBoundsIntersect(bounds, colombia)) return empty();
      index ??= json<UrbanIndex>("/maps/colombia-urban/index.json").catch(error => { index = undefined; throw error; });
      const manifest = await index;
      const regions = manifest.departments.filter(region => urbanBoundsIntersect(bounds, region.bounds));
      const data = await Promise.all(regions.map(region => department(region.code)));
      lifetime.signal.throwIfAborted();
      return { type: "FeatureCollection", features: data.flatMap(area => area.features.filter(feature =>
        feature.bbox && urbanBoundsIntersect(bounds, feature.bbox as UrbanBounds))) };
    },
    dispose() { lifetime.abort(); cache.clear(); },
  };
}
