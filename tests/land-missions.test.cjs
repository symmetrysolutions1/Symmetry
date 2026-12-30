const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const requireWeb = createRequire(path.resolve(__dirname, '../apps/web/package.json'));
const ts = requireWeb('typescript');
function load(name, imports = {}) {
  const out = {};
  const source = fs.readFileSync(path.resolve(__dirname, '../apps/web/components/' + name + '.ts'), 'utf8');
  new Function('exports', 'require', ts.transpileModule(source, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
  } }).outputText)(out, id => imports[id]);
  return out;
}
const model = load('land-model');
const { missionProgress, reconcileMissions, missionAction, learningImpact, missionStepProgress } = load('land-missions', { './land-model': model });
const { guideMapTarget } = load('land-guide-map', { './land-model': model, './land-missions': { missionProgress } });
const time = '2026-12-29T12:00:00.000Z';
function farm(id = 'nine', improvements = []) {
  return { id, name: id === 'nine' ? 'Finca 09' : 'Finca 01', center: [-76.53, 3.44], width: 100, depth: 100, improvements,
    structures: [{ kind: 'cattle', location: [-76.53, 3.44] }] };
}
function land(farms = [], plots = [], harvests = []) {
  return { ...model.emptyLand, farms, plots, harvests };
}
function plot(owner, crop) {
  return { id: 'plot-' + owner.id, farmId: owner.id, name: 'Lote 1', prepared: true, crop,
    points: [[-10, -10], [10, -10], [10, 10], [-10, 10]].map(([x, y]) => model.fromFarmMeters(owner, x, y)) };
}

test('guide starts with farm creation and follows actions in the selected farm', () => {
  assert.equal(missionAction(land()).kind, 'create-farm');
  assert.equal(missionProgress(land()).filter(item => item.complete).length, 0);
  const owner = farm();
  let game = land([owner]);
  assert.equal(missionAction(game, owner).kind, 'add-plot');
  game.plots = [plot(owner)];
  assert.equal(missionAction(game, owner).kind, 'plant');
  game.plots[0].crop = 'Café';
  assert.equal(missionAction(game, owner).kind, 'improve');
  owner.improvements = ['water'];
  assert.equal(missionAction(game, owner).kind, 'review');
});

test('horizontal mission progress follows placement, plot and crop selection without granting achievements', () => {
  assert.equal(missionStepProgress(land())[0].percent, 0);
  assert.equal(missionStepProgress(land(), undefined, 'farm-placement')[0].percent, 50);
  const owner = farm();
  const game = land([owner], [plot(owner)]);
  assert.equal(missionStepProgress(game, owner)[0].percent, 100);
  assert.equal(missionStepProgress(game, owner)[1].completed, 1);
  assert.equal(missionStepProgress(game, owner, 'crop-chosen')[1].completed, 2);
  assert.equal(missionProgress(game, owner)[1].complete, false);
  game.plots[0].crop = 'Café';
  assert.equal(missionStepProgress(game, owner)[1].percent, 100);
  assert.equal(missionStepProgress(game, owner, 'improvements')[2].percent, 50);
  assert.equal(missionProgress(game, owner)[2].complete, false);
  owner.improvements.push('water');
  assert.deepEqual(missionStepProgress(game, owner).map(item => item.percent), [100, 100, 100]);
});

test('another farm cannot complete a mission or provide the planting target', () => {
  const owner = farm(), other = farm('one', ['water']);
  const game = land([owner, other], [plot(other, 'Café')]);
  assert.deepEqual(missionProgress(game, owner).map(item => item.complete), [true, false, false]);
  assert.equal(missionAction(game, owner).kind, 'add-plot');
  assert.deepEqual(missionProgress(game, other).map(item => item.complete), [true, true, true]);
});

test('map guidance targets the selected farm and advances from the lot to resource care', () => {
  const owner = farm(), other = farm('one');
  other.center = [-76.54, 3.45];
  const game = land([owner, other], [plot(other), plot(owner)]);
  assert.equal(guideMapTarget(game), undefined);
  const planting = guideMapTarget(game, owner);
  assert.match(planting.data.features[1].properties.label, /aquí va tu siembra/);
  assert.deepEqual(planting.data.features[0].geometry.coordinates[0].slice(0, -1), game.plots[1].points);
  game.plots[1].crop = 'Café';
  assert.match(guideMapTarget(game, owner).data.features[1].properties.label, /agua o la energía/);
  const review = guideMapTarget(game, owner, 'planting');
  assert.match(review.data.features[1].properties.label, /Café/);
  assert.deepEqual(review.center, owner.center);
});

test('water or solar qualifies, and a pen does not replace the climate learning action', () => {
  for (const upgrade of ['water', 'solar', 'pen']) {
    const owner = farm('nine', [upgrade]);
    const game = land([owner], [plot(owner, 'Cacao')]);
    assert.equal(missionProgress(game, owner)[2].complete, upgrade !== 'pen');
  }
  const owner = farm('nine', ['solar']);
  assert.equal(missionProgress(land([owner]), owner)[2].complete, false);
});

test('achievements survive harvest, reload and removal without altering the existing farm', () => {
  const owner = farm('nine', ['water']);
  const original = land([owner], [plot(owner, 'Banano')]);
  original.guide = { introSeen: true, minimized: true };
  original.notes = [{ id: 'note', text: 'Conservar la finca del celular' }];
  const saved = reconcileMissions(original, time);
  assert.notEqual(saved, original);
  assert.equal(original.farms[0].journey, undefined);
  assert.deepEqual(saved.farms[0].structures, owner.structures);
  const loaded = JSON.parse(JSON.stringify({ ...saved, plots: [] }));
  assert.equal(reconcileMissions(loaded, '2027-01-01T12:00:00Z'), loaded);
  assert.deepEqual(missionProgress(loaded, loaded.farms[0]).map(item => item.complete), [true, true, true]);
  assert.deepEqual(loaded.guide, original.guide);
  assert.deepEqual(loaded.notes, original.notes);
  assert.equal(loaded.farms[0].name, 'Finca 09');
});

test('older harvests count as learning, invalid history does not unlock future missions', () => {
  const owner = farm();
  let game = land([owner], [], [{ id: 'h', farmId: owner.id, plotName: 'Lote 1', crop: 'Piña', kg: 25 }]);
  assert.equal(missionProgress(game, owner)[1].complete, true);
  owner.journey = { completed: { planting: 'invalid date', care: time } };
  game = land([owner]);
  assert.deepEqual(missionProgress(game, owner).map(item => item.complete), [true, false, false]);
});

test('impact shows current areas and installed practices without manufacturing carbon credits', () => {
  const owner = farm('nine', ['solar']), other = farm('one');
  const game = land([owner, other], [plot(owner, 'Café'), plot(other, 'Cacao')]);
  const impact = learningImpact(game, owner);
  assert.equal(Math.round(impact.area), 10000);
  assert.equal(Math.round(impact.plantedArea), 400);
  assert.equal(impact.crops, 1);
  assert.equal(impact.water, false);
  assert.equal(impact.solar, true);
  assert.equal('co2' in impact, false);
  const empty = land([owner]);
  assert.equal(learningImpact(empty, owner).plantedArea, 0);
});
