import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

// MGN urban areas are cabeceras and centros poblados, not municipal territory.
const source = "https://geoportal.dane.gov.co/mparcgis/rest/services/Divipola/Serv_DIVIPOLA_MGN_2025/FeatureServer/305";
const departments = ["05", "08", "11", "13", "15", "17", "18", "19", "20", "23", "25", "27", "41", "44", "47", "50", "52", "54", "63", "66", "68", "70", "73", "76", "81", "85", "86", "88", "91", "94", "95", "97", "99"];
const destination = fileURLToPath(new URL("../apps/web/public/maps/colombia-urban/", import.meta.url));

async function query(parameters) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(source + "/query?" + new URLSearchParams(parameters), { signal: AbortSignal.timeout(60_000) });
      assert.ok(response.ok, "DANE HTTP " + response.status);
      const data = await response.json();
      assert.ok(!data.error, JSON.stringify(data.error));
      return data;
    } catch (error) {
      if (attempt >= 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
}

function bounds(geometry) {
  const result = [Infinity, Infinity, -Infinity, -Infinity];
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  for (const polygon of polygons) for (const ring of polygon) for (const [x, y] of ring) {
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && x >= -82 && x <= -66 && y >= -5 && y <= 14);
    result[0] = Math.min(result[0], x); result[1] = Math.min(result[1], y);
    result[2] = Math.max(result[2], x); result[3] = Math.max(result[3], y);
  }
  assert.ok(result.every(Number.isFinite));
  return result;
}

const { count } = await query({ f: "json", where: "OBJECTID > 0", returnCountOnly: "true" });
const results = [];
let next = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  while (next < departments.length) {
    const code = departments[next++];
    const collection = await query({
      f: "geojson", where: `DPTO_CCDGO = '${code}'`, outFields: "OBJECTID,ZU_CDIVI,ZU_CNMBRE,CLAS_CCDGO", outSR: "4326",
      maxAllowableOffset: "0.00006", geometryPrecision: "5", returnGeometry: "true",
    });
    assert.ok(!collection.exceededTransferLimit && collection.features?.length, "Incomplete department " + code);
    const features = collection.features.map(feature => {
      assert.ok(feature.geometry && ["Polygon", "MultiPolygon"].includes(feature.geometry.type), "Missing urban geometry");
      const properties = feature.properties;
      assert.ok(["1", "2"].includes(properties.CLAS_CCDGO));
      return { type: "Feature", id: feature.id ?? properties.OBJECTID, bbox: bounds(feature.geometry), properties: {
        code: properties.ZU_CDIVI, name: properties.ZU_CNMBRE,
        kind: properties.CLAS_CCDGO === "1" ? "seat" : "settlement",
      }, geometry: feature.geometry };
    });
    const box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const feature of features) {
      box[0] = Math.min(box[0], feature.bbox[0]); box[1] = Math.min(box[1], feature.bbox[1]);
      box[2] = Math.max(box[2], feature.bbox[2]); box[3] = Math.max(box[3], feature.bbox[3]);
    }
    results.push({ code, bounds: box, features });
    console.log(code, features.length);
  }
}));
const features = results.flatMap(department => department.features);
assert.equal(features.length, count, "National count must match the official service");
assert.equal(new Set(features.map(feature => feature.id)).size, count, "Duplicate source features");
await fs.mkdir(destination, { recursive: true });
for (const department of results) await fs.writeFile(path.join(destination, department.code + ".geojson"), JSON.stringify({ type: "FeatureCollection", features: department.features }));
await fs.writeFile(path.join(destination, "index.json"), JSON.stringify({
  source, version: 2025, count, toleranceDegrees: .00006,
  departments: results.sort((a, b) => a.code.localeCompare(b.code)).map(({ code, bounds, features: items }) => ({ code, bounds, count: items.length })),
}));
console.log(JSON.stringify({ count, seats: features.filter(feature => feature.properties.kind === "seat").length, settlements: features.filter(feature => feature.properties.kind === "settlement").length }));
