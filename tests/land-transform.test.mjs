import assert from "node:assert/strict";
import test from "node:test";
import {
  createFarm, farmBoundary, farmHouseFootprint, farmNumber, fromFarmMeters,
  nextFarmNumber, plotAt, toFarmMeters, transformFarmGeometry,
} from "../apps/web/components/land-model.ts";

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.03, `${actual} ≠ ${expected}`);

test("moving and rotating a farm carries its house and plots without changing their local footprint", () => {
  const base = createFarm([-76.5, 3.45], 8, undefined, 100, 80, 0);
  const farm = { ...base, houseLocation: fromFarmMeters(base, 12, -5), houseBearing: 30 };
  const plot = plotAt(farm, fromFarmMeters(farm, -20, 15), 1, 20, 20);
  const moved = transformFarmGeometry(farm, [plot], [-76.49, 3.46], 90);

  assert.deepEqual(moved.farm.center, [-76.49, 3.46]);
  assert.equal(moved.farm.houseBearing, 120);
  const [houseEast, houseNorth] = toFarmMeters(moved.farm, moved.farm.houseLocation);
  near(houseEast, 12);
  near(houseNorth, -5);
  farmBoundary(farm).forEach((point, index) => {
    const [oldEast, oldNorth] = toFarmMeters(farm, point);
    const [newEast, newNorth] = toFarmMeters(moved.farm, moved.farm.boundary[index]);
    near(newEast, oldEast);
    near(newNorth, oldNorth);
  });
  plot.points.forEach((point, index) => {
    const [oldEast, oldNorth] = toFarmMeters(farm, point);
    const [newEast, newNorth] = toFarmMeters(moved.farm, moved.plots[0].points[index]);
    near(newEast, oldEast);
    near(newNorth, oldNorth);
  });
});

test("rotating only the house leaves the farm boundary unchanged", () => {
  const farm = createFarm([-76.5, 3.45], 0);
  const rotated = { ...farm, houseBearing: 90 };
  assert.deepEqual(farmBoundary(rotated), farmBoundary(farm));
  assert.notDeepEqual(farmHouseFootprint(rotated), farmHouseFootprint(farm));
});

test("farm numbers use the first available slot and keep finca 09's identity", () => {
  const nine = createFarm([-76.5, 3.45], 8);
  assert.equal(farmNumber(nine.name), 9);
  assert.equal(nextFarmNumber([nine]), 1);
  assert.equal(nextFarmNumber([nine, createFarm([-76.6, 3.5], 0)]), 2);
});
