// Props, farm upgrades and logistics scenes in the same materials as the Land buildings.
export function buildLandOperations({ mesh, triangle, quad, box, building, fence, tree, pond, field, place, shade, palette, house }) {
  const navy = palette.stable;
  const blue = palette.house;
  const teal = palette.pig;
  const sky = palette.chicken;
  const steel = palette.roof;
  const gold = palette.gold;
  const wood = palette.timber;
  const linen = [215, 195, 147];
  const paper = [225, 219, 189];
  const rubber = [37, 39, 39];
  const green = [69, 122, 60];

  function platform(target, width, depth, top = palette.grass) {
    box(target, 0, -.75, 0, width, .61, depth, palette.soil);
    box(target, 0, -.14, 0, width, .14, depth, top);
  }

  function beam(target, a, b, width, color) {
    const [dx, dy, dz] = b.map((value, i) => value - a[i]);
    const length = Math.hypot(dx, dy, dz);
    if (!length) return;
    const reference = Math.abs(dy / length) > .95 ? [1, 0, 0] : [0, 1, 0];
    const u = [dy * reference[2] - dz * reference[1], dz * reference[0] - dx * reference[2], dx * reference[1] - dy * reference[0]];
    const scale = width / (2 * Math.hypot(...u));
    const side = u.map((value) => value * scale);
    const down = [(dy * side[2] - dz * side[1]) / length, (dz * side[0] - dx * side[2]) / length, (dx * side[1] - dy * side[0]) / length];
    const ring = (p) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => p.map((v, i) => v + s * side[i] + t * down[i]));
    const first = ring(a), last = ring(b);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(target, first[i], first[j], last[j], last[i], shade(color, 1 - i * .045));
    }
    quad(target, ...first, color);
    quad(target, ...last.toReversed(), color);
  }

  function cylinder(target, x, y, z, radius, length, color, axis = "y", sides = 14) {
    const point = (i, level) => {
      const a = i / sides * Math.PI * 2;
      const u = Math.cos(a) * radius, v = Math.sin(a) * radius;
      return axis === "y" ? [x + u, y + level, z + v] : [x + u, y + v, z + level];
    };
    for (let i = 0; i < sides; i++) {
      const j = i + 1;
      const a = point(i, 0), b = point(j, 0), c = point(j, length), d = point(i, length);
      const start = [x, y, z], end = axis === "y" ? [x, y + length, z] : [x, y, z + length];
      if (axis === "y") {
        quad(target, a, d, c, b, shade(color, .85 + (i % 4) * .055));
        triangle(target, end, c, d, shade(color, 1.06));
        triangle(target, start, a, b, color);
      } else {
        quad(target, a, b, c, d, shade(color, .85 + (i % 4) * .055));
        triangle(target, end, d, c, shade(color, 1.06));
        triangle(target, start, b, a, color);
      }
    }
  }

  function arrow(target, x, y, z, angle, color = gold) {
    const coordinates = [[-.28, -.98], [.28, -.98], [.28, .18], [.63, .18], [0, 1], [-.63, .18], [-.28, .18]];
    const points = (up) => coordinates.map(([u, v]) => [x + u * Math.cos(angle) + v * Math.sin(angle), up, z - u * Math.sin(angle) + v * Math.cos(angle)]);
    const top = points(y + .16), low = points(y);
    quad(target, top[0], top[6], top[2], top[1], color);
    triangle(target, top[5], top[4], top[3], color);
    for (let i = 0; i < top.length; i++) {
      const j = (i + 1) % top.length;
      quad(target, low[i], low[j], top[j], top[i], shade(color, .74));
    }
  }

  function crate(target, x, y, z, scale = 1, color = wood, produce = green) {
    box(target, x, y + .09 * scale, z, 2.05 * scale, .14 * scale, 1.63 * scale, wood);
    for (let row = 0; row < 3; row++) {
      const level = y + (.24 + row * .21) * scale;
      for (const side of [-1, 1]) {
        box(target, x, level, z + .78 * scale * side, 2.08 * scale, .165 * scale, .09 * scale, shade(color, .88 + row * .105));
        box(target, x + .99 * scale * side, level, z, .09 * scale, .165 * scale, 1.53 * scale, shade(color, .82 + row * .105));
      }
    }
    for (const dx of [-.94, .94]) for (const dz of [-.73, .73]) {
      box(target, x + dx * scale, y + .12 * scale, z + dz * scale, .19 * scale, .73 * scale, .19 * scale, palette.trim);
      box(target, x + dx * scale, y, z + dz * scale, .26 * scale, .09 * scale, .26 * scale, steel);
    }
    if (produce) for (const dx of [-.58, 0, .58]) for (const dz of [-.41, .23]) {
      cylinder(target, x + dx * scale, y + .68 * scale, z + dz * scale, .245 * scale, .18 * scale, produce, "y", 7);
    }
  }

  function plotTool(name, kind) {
    const target = mesh(name);
    platform(target, 9, 7, palette.soil);
    place(target, field("Surcos", 6.5, 4.8, kind === "plant" ? green : null), -.55, -.2);
    for (const x of [-3.82, 3.72]) for (const z of [-2.84, 2.84]) {
      box(target, x, 0, z, .22, .81, .22, wood);
      box(target, x, .76, z, .31, .14, .31, kind === "cancel" ? [181, 85, 67] : gold);
    }
    if (kind === "adjust") {
      beam(target, [-3.5, .98, 2.7], [3.2, 1.35, -2.1], .15, sky);
      beam(target, [-2, 1.2, -.3], [1.8, 1.95, -.3], .33, blue);
      beam(target, [1.8, 1.95, -.3], [2.35, 2.05, -.3], .22, gold);
    } else if (kind === "ruler") {
      box(target, 0, .18, 2.4, 6.9, .27, .6, palette.trim);
      for (let i = 0; i < 17; i++) box(target, (i - 8) * .36, .45, 2.46, .051, .031, i % 4 === 0 ? .43 : .23, steel);
    } else if (kind === "expand" || kind === "add") {
      arrow(target, 3.24, .16, 0, Math.PI / 2);
      arrow(target, -2.65, .17, 1.55, -Math.PI / 2);
      if (kind === "add") {
        box(target, 1.36, .15, 1.54, 1.34, .25, .35, gold);
        box(target, 1.36, .155, 1.54, .35, .25, 1.34, gold);
      }
    } else if (kind === "select") {
      for (const x of [-2.9, 2.4]) box(target, x, .18, .13, .14, .14, 4.44, sky);
      for (const z of [-2.09, 2.35]) box(target, -.25, .18, z, 5.34, .14, .14, sky);
    } else if (kind === "save" || kind === "cancel") {
      box(target, .85, .24, .91, 2.8, .36, 2.4, navy);
      if (kind === "save") {
        beam(target, [.12, .66, .92], [.70, .66, 1.52], .23, gold);
        beam(target, [.70, .66, 1.52], [1.65, .66, .4], .23, gold);
      } else {
        const clay = [223, 123, 95];
        beam(target, [.1, .66, .18], [1.6, .66, 1.65], .23, clay);
        beam(target, [.1, .66, 1.65], [1.6, .66, .18], .23, clay);
      }
    } else if (kind === "plant") {
      crate(target, 2.66, 0, 2.35, .58, blue, [139, 176, 77]);
    }
    return target;
  }

  function notebook(name, costs = false) {
    const target = mesh(name);
    box(target, 0, 0, 0, 5.7, .29, 4, navy);
    box(target, .11, .29, 0, 5.34, .42, 3.78, paper);
    box(target, -2.7, .23, 0, .29, .61, 3.96, blue);
    for (let i = 0; i < 5; i++) {
      box(target, -.08, .71, -1.27 + i * .57, 3.36, .019, .036, [149, 145, 118]);
      beam(target, [-2.83, .89, -1.56 + i * .77], [-2.37, .89, -1.56 + i * .77], .105, gold);
    }
    if (costs) {
      box(target, .92, .76, .2, 2.08, .23, 2.45, steel);
      box(target, .92, .99, -.54, 1.73, .045, .58, sky);
      for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
        box(target, .44 + col * .48, 1.01, .08 + row * .36, .35, .10, .23, row === 2 && col === 2 ? gold : linen);
      }
    } else {
      beam(target, [-1.44, .8, 1.85], [2.35, .97, -.56], .17, blue);
      beam(target, [2.35, .97, -.56], [2.65, .98, -.75], .13, gold);
    }
    return target;
  }

  function wallet() {
    const target = mesh("Billetera Symmetry");
    box(target, 0, 0, 0, 5.3, .66, 3.42, navy);
    box(target, 0, .64, -.62, 5.23, .21, 2.14, blue);
    box(target, 0, .62, .8, 4.69, .085, 1.4, [138, 163, 103]);
    for (const z of [-1.48, .43]) for (let x = -2.27; x < 2.3; x += .26) {
      box(target, x, .85, z, .13, .028, .039, linen);
    }
    box(target, 2.25, .71, -.49, 1.12, .21, .97, navy);
    cylinder(target, 2.2, .91, -.46, .16, .06, gold);
    for (const [x, z, n] of [[1.9, 2.34, 2], [-.2, 2.47, 3], [-1.58, 2.2, 1]]) {
      for (let i = 0; i < n; i++) cylinder(target, x, i * .11, z, .46, .105, shade(gold, .89 + i * .07));
    }
    return target;
  }

  function solar(target, x, z) {
    for (const side of [-1, 1]) beam(target, [x + side * 1.15, 0, z], [x + side * 1.15, 1.45, z], .13, steel);
    const xy = (u, v) => [x + u, 1.45 + v * .48, z + v];
    quad(target, xy(-1.82, -1.02), xy(-1.82, 1.02), xy(1.82, 1.02), xy(1.82, -1.02), sky);
    for (let col = 0; col < 6; col++) for (let row = 0; row < 4; row++) {
      const a = -1.73 + col * .58, b = -.95 + row * .48;
      const panel = (u, v) => [x + u, 1.471 + v * .48, z + v];
      quad(target, panel(a, b), panel(a, b + .448), panel(a + .542, b + .448), panel(a + .542, b), shade(navy, .86 + ((row + col) % 3) * .13));
    }
  }

  function tank(target, x, z) {
    box(target, x, 0, z, 2.28, .28, 2.28, palette.stone);
    cylinder(target, x, .28, z, .96, 1.72, teal);
    for (const level of [.44, 1.13, 1.91]) cylinder(target, x, level, z, .984, .08, shade(teal, 1.18));
    cylinder(target, x, 2, z, .43, .16, steel);
    beam(target, [x + .88, 1.69, z], [x + 1.52, 1.69, z], .11, steel);
    beam(target, [x + 1.52, 1.69, z], [x + 1.52, .32, z], .11, steel);
    box(target, x + 1.51, .42, z, .26, .14, .19, gold);
  }

  function pen(target, x, z) {
    fence(target, x, z, 4.2, 3.45, 1.1);
    box(target, x, .06, z - .71, .93, .42, .41, teal);
    box(target, x, .48, z - .71, .66, .054, .24, linen);
    for (const side of [-1, 1]) {
      const px = x + side * 1.02;
      beam(target, [px, .13, z + 1.6], [px, 1.04, z + 1.6], .155, blue);
    }
  }

  function fertilizer() {
    const target = mesh("Fertilizante y herramientas");
    platform(target, 7, 5.2, palette.soil);
    for (const [x, z, tint] of [[-1.05, -.3, blue], [.46, -.54, teal]]) {
      box(target, x, 0, z, 1.49, 2.08, .86, tint);
      box(target, x, 1.94, z, 1.31, .23, .68, shade(tint, .79));
      box(target, x, .75, z + .445, 1.13, .68, .044, linen);
      box(target, x, .95, z + .48, .52, .12, .022, green);
    }
    beam(target, [.83, .33, 1.41], [2.61, .67, 1.41], .18, wood);
    box(target, .49, .05, 1.41, .94, .26, .57, steel);
    for (const x of [-1.94, -1.65, -1.35, -1.12]) cylinder(target, x, .047, 1.65, .073, .075, linen, "y", 6);
    return target;
  }

  function cargoTruck(target, x, z) {
    box(target, x, .57, z, 6.6, .31, 2.23, steel);
    box(target, x - 1.02, .87, z, 4.21, 1.73, 2.13, navy);
    for (let row = 0; row < 5; row++) for (const side of [-1, 1]) {
      box(target, x - 1.02, .89 + row * .33, z + 1.08 * side, 4.16, .071, .086, shade(blue, .82 + row * .065));
    }
    box(target, x - 1.02, 2.58, z, 4.24, .11, 2.18, steel);
    box(target, x + 2.37, .86, z, 2.15, 1.59, 2.13, blue);
    for (const side of [-1, 1]) {
      box(target, x + 2.66, 1.64, z + 1.075 * side, 1.08, .61, .055, [101, 149, 175]);
      box(target, x + 3.43, 1.55, z + .59 * side, .053, .66, .85, [110, 161, 187]);
      box(target, x + 3.46, .99, z + .74 * side, .055, .21, .32, gold);
      for (const ax of [-2.12, 2.36]) {
        cylinder(target, x + ax, .52, z + side * 1.07 - .16, .51, .32, rubber, "z");
        cylinder(target, x + ax, .52, z + side * 1.24 - (side < 0 ? .044 : 0), .23, .05, palette.seam, "z");
      }
    }
    box(target, x + 3.46, .64, z, .16, .27, 2.15, steel);
  }

  function container(target, x, y, z, color) {
    box(target, x, y, z, 2.33, .87, 1.36, color);
    for (let i = -4; i <= 4; i++) for (const side of [-1, 1]) {
      box(target, x + i * .245, y + .085, z + side * .69, .05, .71, .06, shade(color, 1.24));
    }
    for (const side of [-1, 1]) box(target, x + side * 1.14, y + .85, z, .095, .13, 1.43, steel);
  }

  function vessel(target) {
    const ring = [[-4.85, -1.25], [2.9, -1.49], [4.95, 0], [2.9, 1.49], [-4.85, 1.25]];
    const top = ring.map(([x, z]) => [x, 1.14, z]);
    const low = ring.map(([x, z]) => [x * .87, .14, z * .76]);
    for (let i = 0; i < ring.length; i++) {
      const next = (i + 1) % ring.length;
      quad(target, low[i], low[next], top[next], top[i], navy);
      triangle(target, [0, 1.14, 0], top[i], top[next], steel);
      beam(target, [top[i][0], 1.06, top[i][2]], [top[next][0], 1.06, top[next][2]], .077, gold);
    }
    for (const [x, y, z, color] of [
      [-1.80, 1.14, -.67, teal], [-1.80, 1.14, .67, blue], [.60, 1.14, -.67, blue],
      [.60, 1.14, .67, [165, 112, 59]], [-1.80, 2.03, -.67, sky], [.60, 2.03, .67, teal],
    ]) container(target, x, y, z, color);
    box(target, -3.57, 1.14, 0, 1.2, 1.75, 1.94, palette.seam);
    box(target, -3.48, 2.9, 0, 1.58, .27, 2.05, linen);
    box(target, -2.69, 2.96, 0, .065, .16, 1.64, sky);
    beam(target, [-3.71, 3.17, 0], [-3.71, 3.85, 0], .095, steel);
    beam(target, [-4.01, 3.63, 0], [-3.36, 3.63, 0], .08, gold);
  }

  function warehouse(name, delivery = false) {
    const target = mesh(name);
    platform(target, 13, 11, [114, 117, 112]);
    place(target, building(name, 8.8, 5.4, 3.1, 1.41, delivery ? teal : blue, "stable"), 0, -1.7);
    crate(target, -3.84, 0, 2.6, .89, wood, delivery ? [178, 142, 65] : green);
    crate(target, -2.53, 0, 3.48, .68, teal, [180, 142, 66]);
    crate(target, 3.15, 0, 2.54, .81, blue, green);
    if (delivery) {
      arrow(target, .5, .05, 3.63, Math.PI, gold);
      box(target, 4.46, 0, 3.78, .125, 2.56, .125, steel);
      box(target, 4.86, 1.91, 3.78, .85, .61, .072, navy);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        box(target, 4.86 + Math.cos(a) * .19, 2.20 + Math.sin(a) * .19, 3.828, .05, .045, .022, gold);
      }
    }
    return target;
  }

  const insertFarm = mesh("Añadir finca");
  platform(insertFarm, 21, 18);
  place(insertFarm, house, 0, -1.08);
  for (const x of [-8.7, 8.7]) box(insertFarm, x, 0, 7.67, .25, 1.25, .25, gold);
  const farmAndFields = mesh("Fincas y lotes");
  platform(farmAndFields, 37, 29);
  fence(farmAndFields, 0, 0, 36, 28, 5);
  place(farmAndFields, house, -9.4, -5.2);
  place(farmAndFields, field("Lote sembrado", 14, 9.5, green), 9, 6.9);
  place(farmAndFields, field("Lote preparado", 12, 8.9), 9, -7.6);
  fence(farmAndFields, 9, 6.9, 14.6, 10.1, 2.6);
  tree(farmAndFields, -11.7, 8.2, 4.2, 7);

  const upgrade = mesh("Compras y mejoras");
  platform(upgrade, 13, 8.8);
  tank(upgrade, -3.93, -.97);
  solar(upgrade, .04, -1.17);
  pen(upgrade, 3.73, 1.96);
  const waterUpgrade = mesh("Captación y reúso de agua");
  platform(waterUpgrade, 6.2, 5.2);
  tank(waterUpgrade, -.68, -.38);
  crate(waterUpgrade, 1.71, 0, 1.34, .51, blue, null);
  const solarUpgrade = mesh("Paneles solares");
  platform(solarUpgrade, 8.3, 5.2);
  solar(solarUpgrade, -1.92, -.1);
  solar(solarUpgrade, 1.93, -.1);
  const penUpgrade = mesh("Corral");
  platform(penUpgrade, 5.3, 4.7);
  pen(penUpgrade, 0, 0);

  const forest = mesh("Recurso forestal");
  platform(forest, 9.8, 8.3);
  for (const [x, z, height, seed] of [[-2.9, -1.75, 4.1, 1], [0, -1.9, 4.82, 4], [2.77, -.85, 4.51, 7], [-1.42, 1.54, 3.2, 3], [2.1, 1.89, 2.59, 6]]) tree(forest, x, z, height, seed);
  const water = mesh("Recurso hídrico");
  platform(water, 9.8, 8.3);
  pond(water, -.32, .63, 6.7, 4.67);
  tree(water, 2.92, -1.8, 3.28, 21);
  const resources = mesh("Recursos de la finca");
  platform(resources, 12, 8.7);
  pond(resources, 2.04, 1.29, 5.5, 4.48);
  for (const [x, z, height, seed] of [[-3.8, -1.8, 4.13, 11], [-.61, -2.3, 4.5, 4], [-2.72, 1.56, 3.39, 13]]) tree(resources, x, z, height, seed);

  const harvest = mesh("Cosechar");
  platform(harvest, 8.7, 6.2, palette.soil);
  crate(harvest, -1.24, 0, -.57, 1.03, wood, [184, 148, 61]);
  crate(harvest, 1.34, 0, .9, .95, blue, green);
  beam(harvest, [-2.28, .23, 2.15], [1.08, .44, 2.26], .18, wood);
  beam(harvest, [1.08, .44, 2.26], [2.04, .44, 1.92], .12, steel);
  beam(harvest, [2.04, .44, 1.92], [2.21, .44, 1.22], .11, steel);
  const harvestReview = mesh("Revisar cosecha");
  crate(harvestReview, -1.45, 0, -.02, .9, wood, green);
  box(harvestReview, 1.15, .04, .03, 2.61, .21, 2.08, navy);
  box(harvestReview, 1.15, .26, .08, 2.29, .14, 1.76, palette.seam);
  box(harvestReview, 1.15, .27, 1.15, 1.37, .27, .43, navy);
  box(harvestReview, 1.15, .53, 1.15, .9, .038, .27, [147, 187, 155]);
  crate(harvestReview, 1.15, .4, -.15, .63, teal, [179, 134, 74]);

  const storage = warehouse("Inventario y almacenamiento");
  const logistics = mesh("Camión en ruta");
  platform(logistics, 10.5, 5.6, [116, 116, 99]);
  box(logistics, 0, .009, 0, 10.5, .04, 3.65, [73, 80, 83]);
  for (let x = -4.4; x < 5; x += 1.37) box(logistics, x, .051, 1.43, .75, .015, .073, linen);
  cargoTruck(logistics, 0, -.25);
  const port = mesh("Puerto de embarque");
  platform(port, 12, 8, [112, 118, 113]);
  box(port, 0, .015, -2.95, 12, .035, 2, palette.water);
  cargoTruck(port, .77, 2.04);
  container(port, -3.87, .054, -.86, blue);
  container(port, -3.87, .965, -.86, teal);
  for (const x of [-2.3, 2.71]) beam(port, [x, .05, -1.61], [x, 3.8, -1.61], .22, gold);
  beam(port, [-2.4, 3.8, -1.61], [3.88, 3.8, -1.61], .23, gold);
  beam(port, [2.74, 3.75, -1.61], [3.65, 2.89, -1.62], .16, steel);
  beam(port, [3.66, 3.75, -1.61], [3.66, 2.22, -1.61], .07, steel);
  const sea = mesh("Transporte marítimo");
  platform(sea, 12.8, 6.1, palette.water);
  vessel(sea);
  for (const [x, z, size] of [[-4.64, -1.83, 2.2], [1.7, 2.04, 2.5], [4.5, -2.07, 1.83], [-2.81, 2.32, 1.59]]) {
    box(sea, x, .017, z, size, .017, .082, [102, 169, 175]);
  }

  const eggs = mesh("Cesta de huevos");
  crate(eggs, 0, 0, 0, 1.29, wood, null);
  for (const x of [-.69, 0, .69]) for (const z of [-.48, .32]) {
    cylinder(eggs, x, .81, z, .246, .37, paper, "y", 9);
    cylinder(eggs, x, 1.15, z, .17, .11, linen, "y", 9);
  }
  const meat = (name, color) => {
    const target = mesh(name);
    box(target, 0, 0, 0, 3.37, .22, 2.45, blue);
    box(target, 0, .22, 0, 3.08, .058, 2.18, paper);
    for (const side of [-1, 1]) {
      cylinder(target, side * .65, .28, 0, .59, .25, color, "y", 9);
      cylinder(target, side * .65, .53, 0, .37, .12, shade(color, 1.16), "y", 9);
    }
    return target;
  };

  return {
    "insertar-finca": insertFarm,
    "fincas-y-lotes": farmAndFields,
    "seleccionar-lote": plotTool("Seleccionar lote", "select"),
    "ajustar-vertices": plotTool("Ajustar vértices", "adjust"),
    "definir-tamano": plotTool("Definir tamaño", "ruler"),
    "ampliar-lote": plotTool("Ampliar lote", "expand"),
    "anadir-lote": plotTool("Añadir lote", "add"),
    "guardar-vertices": plotTool("Guardar contorno", "save"),
    "cancelar-accion": plotTool("Cancelar", "cancel"),
    "nueva-siembra": plotTool("Nueva siembra", "plant"),
    fertilizar: fertilizer(),
    "cosechar-siembra": harvest,
    "revisar-cosecha": harvestReview,
    "mejoras-innovaciones": upgrade,
    "mejora-agua": waterUpgrade,
    "mejora-solar": solarUpgrade,
    "mejora-corral": penUpgrade,
    "recurso-forest": forest,
    "recurso-water": water,
    recursos: resources,
    billetera: wallet(),
    "agenda-de-notas": notebook("Agenda de notas"),
    "costos-operativos": notebook("Costos operativos", true),
    almacenamiento: storage,
    "exportar-mercados": sea,
    "exportacion-camion": logistics,
    "exportacion-puerto": port,
    "exportacion-entrega": warehouse("Entrega en destino", true),
    "cesta-huevos": eggs,
    "carne-pollo": meat("Carne de pollo", [210, 158, 130]),
    "carne-res": meat("Carne de res", [149, 69, 63]),
  };
}
