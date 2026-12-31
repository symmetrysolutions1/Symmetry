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
const { missionProgress, reconcileMissions, missionAction, learningImpact, missionStepProgress, missionSteps } = load('land-missions', { './land-model': model });
const { guideMapTarget } = load('land-guide-map', { './land-model': model, './land-missions': { missionProgress } });
const { samiCue, guideName, guideCheckpoint, shouldExplain } = load('land-sami', { './land-missions': { missionStepProgress } });
const { guideCharacters, selectedGuide, adjacentGuide } = load('land-guide-characters');
const { animalJourney, completeAnimalProduction } = load('land-animal-journey', { './land-model': model });
const { walkthroughStorage, landStorageKey, previewStorageKey } = load('land-storage');
const { initialBuildPoint } = load('land-build-placement', { './land-model': model });
const { missionGuideChain, animalGuideChain } = load('land-guide-progress', { './land-missions': { missionSteps } });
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

test('character order wraps, persists the choice and preserves the legacy guide', () => {
  assert.deepEqual(guideCharacters.map(item => item.id), ['isidro', 'aurelio', 'benicio', 'elias', 'jacinto']);
  assert.equal(selectedGuide().name, 'Don Isidro');
  assert.equal(selectedGuide({ samiSeen: true }).name, 'Don Jacinto');
  assert.equal(selectedGuide({ characterId: 'benicio', samiSeen: true }).name, 'Don Benicio');
  assert.equal(selectedGuide({ characterId: 'unknown' }).id, 'isidro');
  assert.equal(adjacentGuide('isidro', -1).id, 'jacinto');
  assert.equal(adjacentGuide('isidro', 1).id, 'aurelio');
  assert.equal(adjacentGuide('aurelio', 1).id, 'benicio');
  assert.equal(adjacentGuide('jacinto', 1).id, 'isidro');
  assert.equal(selectedGuide({ characterId: 'jacinto' }).image, 'jacinto-v3.webp');
  const welcome = samiCue({ mission: 'territory', step: 0, stepTitle: '', welcome: true, characterName: 'Don Isidro' });
  assert.equal(welcome.title, 'Hola, soy Don Isidro');
});

test('the linked dots follow guide choice, actual mission steps and completed-step review', () => {
  const start = missionStepProgress(land());
  const welcome = missionGuideChain(start, 0, 0, true, false);
  assert.equal(welcome.steps.length, 1 + missionSteps.flat().length);
  assert.equal(welcome.active, 0);
  assert.equal(welcome.title, 'Elige tu guía');
  assert.equal(welcome.steps.filter(step => step.complete).length, 0);
  const locate = missionGuideChain(start, 0, 0, false, false);
  assert.equal(locate.active, 1);
  assert.equal(locate.steps[0].complete, true);
  assert.equal(locate.title, 'Ubica tu finca');
  const owner = farm(), game = land([owner], [plot(owner)]);
  const cropChoice = missionGuideChain(missionStepProgress(game, owner), 1, 1, false, false);
  assert.equal(cropChoice.active, 4);
  assert.equal(cropChoice.title, 'Elige tu cultivo');
  assert.equal(cropChoice.steps.filter(step => step.complete).length, 4);
  game.plots[0].crop = 'Café'; owner.improvements.push('water');
  const progress = missionStepProgress(game, owner);
  const finish = missionGuideChain(progress, 2, 1, false, false);
  assert.equal(finish.complete, true);
  assert.ok(finish.steps.every(step => step.complete));
  const review = missionGuideChain(progress, 0, 0, false, true);
  assert.equal(review.complete, false);
  assert.equal(review.active, 1);
  assert.equal(review.title, 'Ubica tu finca');
});

test('animal dots retain out-of-order achievements without marking other products complete', () => {
  const owner = farm(), game = land([owner]);
  game.animalProduction = [{ id: 'eggs-first', farmId: owner.id, product: 'eggs', at: time }];
  const chain = animalGuideChain(animalJourney(game, owner));
  assert.equal(chain.active, 0);
  assert.equal(chain.steps.find(step => step.id === 'eggs').complete, true);
  assert.equal(chain.steps.find(step => step.id === 'beef').complete, false);
  assert.match(chain.title, /Leche/);
  assert.equal(game.animalProduction.length, 1);
});

test('fresh walkthrough resets only its own localhost save and reloads without resetting again', () => {
  const fresh = walkthroughStorage('?viewZoom=13.5&recorrido=nuevo', 'localhost');
  assert.equal(fresh.key, previewStorageKey);
  assert.notEqual(fresh.key, landStorageKey);
  assert.equal(fresh.reset, true);
  assert.equal(fresh.preview, true);
  assert.match(fresh.search, /viewZoom=13.5/);
  assert.match(fresh.search, /recorrido=demo/);
  assert.equal(walkthroughStorage(fresh.search, 'localhost').reset, false);
  assert.equal(walkthroughStorage('?recorrido=nuevo', 'symmetrycol.vercel.app').key, landStorageKey);
  assert.equal(walkthroughStorage('?recorrido=nuevo', 'symmetrycol.vercel.app').reset, false);
  assert.equal(walkthroughStorage('', 'localhost').preview, false);
});

test('first productions follow construction, feeding and the right farm without completing on visits', () => {
  const owner = farm(), other = farm('one');
  owner.structures = [];
  const game = land([owner, other]);
  game.animalProduction = [{ id: 'other', farmId: other.id, product: 'milk', at: time }];
  assert.equal(animalJourney(game, owner).completed, 0);
  assert.equal(animalJourney(game, owner).phase, 'build');
  assert.equal(animalJourney(game, owner).next.id, 'milk');
  owner.structures = [{ kind: 'cattle', location: owner.center }];
  assert.equal(animalJourney(game, owner).phase, 'feed');
  assert.equal(completeAnimalProduction(game, owner.id, 'milk', { id: 'milk', at: time }), undefined);
  owner.structures[0].lastFedAt = time;
  assert.equal(animalJourney(game, owner).phase, 'produce');
  const milk = completeAnimalProduction(game, owner.id, 'milk', { id: 'milk', at: time });
  assert.equal(milk.farms[0].structures[0].soldAnimals, 0);
  assert.equal(milk.farms[0].structures[0].lastFedAt, undefined);
  assert.equal(milk.movements.length, 0);
  assert.equal(animalJourney(milk, milk.farms[0]).completed, 1);
  assert.equal(animalJourney(milk, milk.farms[0]).next.id, 'beef');
  assert.equal(completeAnimalProduction(milk, owner.id, 'beef', { id: 'beef', at: time }), undefined);
  assert.equal(animalJourney(game, owner).completed, 0, 'immutable original');
});

test('five first products survive reload, reject duplicates and do not invent quantities or savings', () => {
  const owner = farm();
  owner.structures = ['cattle', 'chickens', 'pigs'].map(kind => ({ kind, location: owner.center }));
  let game = land([owner]);
  for (const product of ['milk', 'beef', 'eggs', 'chicken', 'pork']) {
    const state = animalJourney(game, game.farms[0]);
    assert.equal(state.next.id, product);
    game.farms[0].structures.find(item => item.kind === state.next.species).lastFedAt = time;
    const saved = completeAnimalProduction(game, owner.id, product, { id: product, at: time });
    assert.ok(saved);
    assert.equal(completeAnimalProduction(saved, owner.id, product, { id: product, at: time }), undefined);
    game = saved;
  }
  const loaded = JSON.parse(JSON.stringify(game));
  assert.equal(animalJourney(loaded, loaded.farms[0]).completed, 5);
  assert.equal(animalJourney(loaded, loaded.farms[0]).phase, 'complete');
  assert.equal(loaded.farms[0].structures.find(item => item.kind === 'cattle').soldAnimals, 1);
  assert.equal(loaded.farms[0].structures.find(item => item.kind === 'chickens').soldAnimals, 1);
  assert.ok(loaded.animalProduction.every(event => !('quantity' in event) && !('co2' in event)));
  const exhausted = farm();
  exhausted.structures = [{ kind: 'cattle', location: exhausted.center, lastFedAt: time, soldAnimals: 12 }];
  assert.equal(completeAnimalProduction(land([exhausted]), exhausted.id, 'milk', { id: 'empty', at: time }), undefined);
  assert.equal(completeAnimalProduction(game, owner.id, 'eggs', { id: 'invalid', at: 'invalid' }), undefined);
});

test('a default farm has valid suggestions for its first crop and all three animal areas', () => {
  for (const bearing of [0, 120]) {
    const owner = { ...farm(), bearing, structures: [] };
    const game = land([owner]);
    const location = initialBuildPoint(owner, game, { width: 20, depth: 20 }, 'lot');
    const first = model.plotAt(owner, location, 1, 20, 20);
    assert.equal(model.validatePlot(owner, first, first.points, []), '');
    game.plots.push(first);
    for (const species of ['cattle', 'chickens', 'pigs']) {
      const build = model.livestock.find(item => item.id === species);
      const location = initialBuildPoint(owner, game, build, build);
      assert.equal(model.farmStructureError(owner, location, game.plots, build), '', species + ' stays inside and avoids the house, plot and other pens');
      owner.structures.push({ kind: species, location });
    }
  }
});

test('Don Jacinto covers the seven mission steps with context-specific gestures and instructions', () => {
  const titles = { territory: ['Ubicar', 'Guardar'], planting: ['Lote', 'Cultivo', 'Registrar'], care: ['Recursos', 'Mejora'] };
  const context = { welcome: false, reviewing: false, complete: false, allComplete: false, writeError: false };
  for (const [mission, steps] of Object.entries(titles)) for (const [step, stepTitle] of steps.entries()) {
    const cue = samiCue({ ...context, mission, step, stepTitle });
    assert.equal(cue.title, stepTitle);
    assert.ok(cue.message.length > 35);
    assert.equal(cue.gesture, mission === 'planting' && step > 0 ? 'plant' : mission === 'care' ? 'welcome' : 'point');
  }
});

test('Don Jacinto prioritises failed saves, recognises existing farms and distinguishes review from completion', () => {
  const context = { mission: 'care', step: 1, stepTitle: 'Instala tu mejora', welcome: false, reviewing: false, complete: true, allComplete: true, writeError: false };
  assert.equal(samiCue(context).gesture, 'celebrate');
  const error = samiCue({ ...context, welcome: true, writeError: true });
  assert.equal(error.gesture, 'point');
  assert.match(error.message, /no pudo guardar/);
  const welcome = samiCue({ ...context, welcome: true, farmName: 'Finca 09' });
  assert.equal(welcome.gesture, 'welcome');
  assert.equal(guideName, 'Don Jacinto');
  assert.equal(welcome.title, 'Hola, soy Don Jacinto');
  assert.match(welcome.message, /Finca 09/);
  assert.equal(samiCue({ ...context, reviewing: true }).title, 'Instala tu mejora');
  assert.match(samiCue({ ...context, reviewing: true }).message, /Elige una/);
});

test('explanations advance on saved milestones, survive reload and stay quiet after cancellation', () => {
  const owner = farm(), game = land([owner]);
  const checkpoint = guideCheckpoint(game, owner);
  game.guide = { samiSeen: true, explainedSteps: [checkpoint] };
  const state = { busy: false, minimized: false, reviewing: false, writeError: false, manual: false, newGuide: false };
  const explain = (current, busy = false) => shouldExplain({ ...state, busy,
    acknowledged: current.guide.explainedSteps.includes(guideCheckpoint(current, current.farms[0])) });
  assert.equal(explain(game), false);
  assert.equal(explain(game, true), false);
  assert.equal(explain(JSON.parse(JSON.stringify(game))), false);
  // Entering and leaving an editor changes activity, not the saved checkpoint.
  assert.equal(missionStepProgress(game, owner, 'lot-placement')[1].complete, false);
  assert.equal(guideCheckpoint(game, owner), checkpoint);
  assert.equal(explain(game), false);
  game.plots.push(plot(owner));
  assert.notEqual(guideCheckpoint(game, owner), checkpoint);
  assert.equal(explain(game, true), false);
  assert.equal(explain(game), true);
  game.guide.explainedSteps.push(guideCheckpoint(game, owner));
  assert.equal(missionStepProgress(game, owner, 'crop-chosen')[1].completed, 2);
  assert.equal(explain(game), false);
  game.plots[0].crop = 'Café';
  assert.equal(explain(game), true);
  assert.equal(guideCheckpoint(game, farm('other')), 'other/planting/0');
});

test('the active editor has priority over manual calls, errors and mission reviews', () => {
  const state = { busy: false, minimized: false, reviewing: false, writeError: false, manual: false, newGuide: false, acknowledged: false };
  assert.equal(shouldExplain(state), true);
  for (const flag of ['busy', 'minimized', 'reviewing', 'writeError', 'acknowledged']) {
    assert.equal(shouldExplain({ ...state, [flag]: true }), false, flag);
  }
  assert.equal(shouldExplain({ ...state, reviewing: true, manual: true }), true);
  assert.equal(shouldExplain({ ...state, acknowledged: true, manual: true }), true);
  assert.equal(shouldExplain({ ...state, busy: true, manual: true, newGuide: true }), false);
  assert.equal(shouldExplain({ ...state, minimized: true, manual: true }), false);
});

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
