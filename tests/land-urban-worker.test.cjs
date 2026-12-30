const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const webRequire = createRequire(path.resolve(__dirname, '../apps/web/package.json'));
const ts = webRequire('typescript');
const base = path.resolve(__dirname, '../apps/web/components');

function load(name, globals = {}, imports = {}) {
  const source = fs.readFileSync(path.join(base, name + '.ts'), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
  } }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports, require: id => imports[id], Uint8ClampedArray, Uint8Array,
    AbortController, setTimeout, clearTimeout, ...globals,
  });
  return exports;
}

const colors = load('land-urban-colors');
function image() {
  const data = new Uint8ClampedArray(256 * 256 * 4);
  for (let p = 0; p < data.length / 4; p++) data.set([42, 80 + 19 * (p % 3), 45, 255], p * 4);
  return data;
}
async function until(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.fail('Worker did not complete');
}
function worker(fetch) {
  const messages = [];
  const scope = { postMessage: data => messages.push(data) };
  load('land-urban.worker', {
    self: scope, fetch,
    createImageBitmap: async () => ({ close() {} }),
    OffscreenCanvas: class {
      getContext() { return {
        drawImage() {}, fillRect() {}, getImageData: () => ({ data: image() }),
      }; }
    },
  }, { './land-urban-colors': colors });
  return { send: data => scope.onmessage({ data }), messages };
}

test('worker retains canopy colours and caches independent transferable copies', async () => {
  let fetches = 0;
  const { send, messages } = worker(async () => {
    fetches++;
    return { ok: true, status: 200, blob: async () => ({}) };
  });
  send({ id: 1, url: 'tile', zoom: 16 });
  await until(() => messages.length === 1);
  const expected = image();
  colors.urbanColors(expected, 16);
  assert.deepEqual(new Uint8ClampedArray(messages[0].pixels), expected);
  new Uint8ClampedArray(messages[0].pixels).fill(0);
  send({ id: 2, url: 'tile', zoom: 16 });
  await until(() => messages.length === 2);
  assert.equal(fetches, 1);
  assert.deepEqual(new Uint8ClampedArray(messages[1].pixels), expected);
});

test('aborting active and queued tiles releases the worker for current tiles', async () => {
  const fetched = [];
  const { send, messages } = worker((url, { signal }) => {
    fetched.push(url);
    if (!url.startsWith('slow')) return Promise.resolve({ ok: true, status: 200, blob: async () => ({}) });
    return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  });
  send({ id: 1, url: 'slow', zoom: 16 });
  send({ id: 4, url: 'slow-2', zoom: 16 });
  send({ id: 5, url: 'slow-3', zoom: 16 });
  send({ id: 2, url: 'obsolete', zoom: 16 });
  send({ cancel: 2 });
  send({ cancel: 1 });
  send({ cancel: 4 });
  send({ cancel: 5 });
  send({ id: 3, url: 'current', zoom: 16 });
  await until(() => messages.length === 1);
  assert.deepEqual(fetched, ['slow', 'slow-2', 'slow-3', 'current']);
  assert.equal(messages[0].id, 3);
});

test('uniform roofs, shadows and grass stay grey across distance levels', () => {
  for (const zoom of [10, 12, 16, 18]) {
    for (const rgb of [[37, 82, 44], [35, 31, 26], [178, 153, 95]]) {
      const data = image();
      for (let i = 0; i < data.length; i += 4) data.set([...rgb, 255], i);
      colors.urbanColors(data, zoom);
      assert.ok(Math.max(...data.slice(0, 3)) - Math.min(...data.slice(0, 3)) < 3);
      assert.equal(data[3], 255);
    }
  }
});

test('close and distant canopy retain the approved green palette', () => {
  const close = image(), far = image();
  colors.urbanColors(close, 16);
  colors.urbanColors(far, 11);
  assert.deepEqual(Array.from(close.slice(0, 3)), [73, 129, 62]);
  assert.deepEqual(Array.from(far.slice(0, 3)), [55, 163, 72]);
});

test('landscape uses flat urban roofs and preserves farm exclusion and forest layers', () => {
  const imports = {
    'maplibre-gl': { addProtocol() {}, removeProtocol() {} },
    '@mapbox/vector-tile': {}, pbf: {},
    './land-urban-processor': { createUrbanProcessor: () => ({ dispose() {} }) },
    './land-model': { farmBoundary: farm => farm.points },
    './land-landscape-textures': { landscapeTexture: () => true },
  };
  imports['./land-urban-areas'] = load('land-urban-areas');
  imports['./land-relief'] = load('land-relief', {}, imports);
  const { addLandscape, reserveLandscape } = load('land-landscape', {}, imports);
  const layers = [{ id: 'earth-hillshade', type: 'hillshade', source: 'earth-hillshade-dem' }];
  const sources = { 'earth-hillshade-dem': { type: 'raster-dem', url: 'https://example.org/dem.json' } };
  const map = {
    addSource(id, source) { sources[id] = source; },
    getZoom: () => 0,
    getBounds: () => ({ getWest: () => 0, getSouth: () => 0, getEast: () => 1, getNorth: () => 1 }),
    addImage() {}, on() {}, off() {},
    addLayer(layer, before) {
      const index = layers.findIndex(item => item.id === before);
      assert.ok(!before || index >= 0);
      layers.splice(index < 0 ? layers.length : index, 0, layer);
    },
    getSource: () => ({ tiles: ['https://example.org/{z}/{x}/{y}.pbf'] }),
    getLayer: id => layers.find(layer => layer.id === id),
    setLayoutProperty(id, key, value) { this.getLayer(id).layout = { [key]: value }; },
    setFilter(id, filter) { this.getLayer(id).filter = filter; },
  };
  const dispose = addLandscape(map, 'https://example.org/{z}/{x}/{y}.jpg');
  assert.equal(layers.some(layer => layer.type === 'fill-extrusion'), false);
  assert.equal(map.getLayer('land-rooftops').type, 'fill');
  assert.ok(map.getLayer('terrain-wood-landcover'));
  assert.ok(map.getLayer('land-forest-distance-landcover'));
  assert.ok(map.getLayer('land-urban-perimeters'));
  assert.ok(layers.indexOf(map.getLayer('land-urban-perimeters')) < layers.indexOf(map.getLayer('terrain-park-landuse')));
  assert.ok(layers.indexOf(map.getLayer('land-surface')) < layers.indexOf(map.getLayer('terrain-wood-landuse')));
  reserveLandscape(map, [], [], true);
  assert.equal(map.getLayer('land-rooftops').layout.visibility, 'none');
  reserveLandscape(map, [], [{ points: [[0, 0], [0, 1], [1, 1]] }], false);
  assert.equal(map.getLayer('land-rooftops').layout.visibility, 'visible');
  assert.match(JSON.stringify(map.getLayer('land-rooftops').filter), /distance/);
  const store = path.resolve(__dirname, '../node_modules/.pnpm');
  const spec = fs.readdirSync(store).find(name => name.startsWith('@maplibre+maplibre-gl-style-spec@'));
  const { validateStyleMin } = require(path.join(store, spec, 'node_modules/@maplibre/maplibre-gl-style-spec'));
  assert.deepEqual(validateStyleMin({ version: 8, sources, layers,
    glyphs: 'https://example.org/{fontstack}/{range}.pbf',
  }).map(error => error.message), []);
  dispose();
});

test('national urban snapshot contains every advertised settlement and no municipal territory', () => {
  const folder = path.resolve(__dirname, '../apps/web/public/maps/colombia-urban');
  const index = JSON.parse(fs.readFileSync(path.join(folder, 'index.json'), 'utf8'));
  assert.equal(index.departments.length, 33);
  assert.equal(index.version, 2025);
  const features = index.departments.flatMap(region => {
    const data = JSON.parse(fs.readFileSync(path.join(folder, region.code + '.geojson'), 'utf8'));
    assert.equal(data.features.length, region.count);
    return data.features;
  });
  assert.equal(features.length, index.count);
  assert.equal(new Set(features.map(feature => feature.id)).size, index.count);
  for (const feature of features) {
    assert.ok(['Polygon', 'MultiPolygon'].includes(feature.geometry.type));
    assert.ok(['seat', 'settlement'].includes(feature.properties.kind));
    assert.equal(feature.properties.code.length, 8);
    assert.ok(feature.bbox.length === 4 && feature.bbox.every(Number.isFinite));
  }
  for (const code of ['05001000', '11001000', '76001000', '76147000', '91001000']) {
    assert.ok(features.some(feature => feature.properties.code === code), 'Missing urban centre ' + code);
  }
});

test('urban geometry keeps polygon holes and lines up at parent and child tile zooms', () => {
  const areas = load('land-urban-areas');
  const box = areas.urbanTileBounds(10, 294, 502);
  assert.equal(areas.urbanBoundsIntersect(box, box), true);
  assert.equal(areas.urbanBoundsIntersect(box, [0, 0, 1, 1]), false);
  const points = [[box[0], box[3]], [(box[0] + box[2]) / 2, box[3]], [(box[0] + box[2]) / 2, box[1]], [box[0], box[3]]];
  const collection = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [points, points.slice().reverse()] } }] };
  function draw(z, x, y) {
    const coordinates = []; let closes = 0;
    areas.appendUrbanAreas({ moveTo: (...xy) => coordinates.push(xy), lineTo: (...xy) => coordinates.push(xy), closePath: () => closes++ }, collection, z, x, y);
    return { coordinates, closes };
  }
  const parent = draw(10, 294, 502), child = draw(11, 588, 1004);
  assert.equal(parent.closes, 2);
  assert.ok(Math.abs(parent.coordinates[0][0]) < 1e-7 && Math.abs(parent.coordinates[0][1]) < 1e-7);
  for (let i = 0; i < parent.coordinates.length; i++) for (let axis = 0; axis < 2; axis++) {
    assert.ok(Math.abs(child.coordinates[i][axis] - parent.coordinates[i][axis] * 2) < 1e-6);
  }
  function signedArea(points) { return points.slice(1).reduce((sum, point, i) => sum + points[i][0] * point[1] - point[0] * points[i][1], 0); }
  assert.ok(signedArea(parent.coordinates.slice(0, 4)) > 0);
  assert.ok(signedArea(parent.coordinates.slice(4)) < 0);
  collection.features[0].geometry.coordinates = collection.features[0].geometry.coordinates.map(ring => ring.slice().reverse());
  const reversed = draw(10, 294, 502);
  assert.ok(signedArea(reversed.coordinates.slice(0, 4)) > 0);
  assert.ok(signedArea(reversed.coordinates.slice(4)) < 0);
});

test('urban loader shares requests, selects only intersecting centres and cancels on disposal', async () => {
  const requested = [];
  const a = { type: 'Feature', id: 1, bbox: [-76.6, 3.3, -76.5, 3.5], properties: {}, geometry: { type: 'Polygon', coordinates: [] } };
  const b = { ...a, id: 2, bbox: [-76.4, 3.1, -76.3, 3.2] };
  const { createUrbanAreas } = load('land-urban-areas', { fetch: async url => {
    requested.push(url);
    return { ok: true, json: async () => url.endsWith('index.json')
      ? { departments: [{ code: '76', bounds: [-77, 3, -76, 4] }, { code: '05', bounds: [-76, 5, -74, 8] }] }
      : { type: 'FeatureCollection', features: [a, b] } };
  } });
  const loader = createUrbanAreas();
  await loader.read([0, 0, 1, 1]);
  assert.equal(requested.length, 0);
  const [first, second] = await Promise.all([loader.read([-76.65, 3.35, -76.55, 3.45]), loader.read([-76.65, 3.35, -76.55, 3.45])]);
  assert.equal(first.features.length, 1);
  assert.equal(first.features[0].id, 1);
  assert.equal(second.features[0].id, 1);
  assert.deepEqual(requested, ['/maps/colombia-urban/index.json', '/maps/colombia-urban/76.geojson']);
  loader.dispose();
  await assert.rejects(loader.read([-77, 3, -76, 4]), /abort/i);
});
