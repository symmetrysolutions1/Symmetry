// Character shapes in Land's x-forward, y-up coordinates. Mesh order follows
// the articulated parts in land-farm-scene.ts.
import { appendSculpt, eyeColor, noseColor, smileColor } from "./land-animal-surfaces.mjs";

const TAU = Math.PI * 2;
const clamp = (value) => Math.max(0, Math.min(1, value));
const mix = (a, b, amount) => a.map((value, axis) => value + (b[axis] - value) * amount);
const subtract = (a, b) => a.map((value, axis) => value - b[axis]);
const unit = (v) => {
  const length = Math.hypot(...v) || 1;
  return v.map((value) => value / length);
};
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
const linearByte = (s) => Math.round(255 * (clamp(s / 255) ** 2.2));

function section(rows, t) {
  // Cubic interpolation between artist-authored cross-sections.
  const index = Math.min(rows.length - 2, Math.floor(t * (rows.length - 1)));
  const u = t * (rows.length - 1) - index;
  return rows[index].map((b, axis) => {
    const a = rows[Math.max(0, index - 1)][axis];
    const c = rows[index + 1][axis];
    const d = rows[Math.min(rows.length - 1, index + 2)][axis];
    return b + .5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * b - a - 3 * c + d)));
  });
}

function part(build) {
  const positions = [], normals = [], colors = [], indices = [];
  function surface(point, paint, rings, sides) {
    const base = positions.length / 3;
    for (let row = 0; row <= rings; row++) for (let side = 0; side < sides; side++) {
      const t = row / rings, angle = side * TAU / sides;
      const p = point(t, angle);
      const sample = Math.max(.0001, Math.min(.9999, t));
      const axial = subtract(point(clamp(sample + .0001), angle), point(clamp(sample - .0001), angle));
      const around = subtract(point(sample, angle + .0001), point(sample, angle - .0001));
      positions.push(...p);
      normals.push(...unit(cross(around, axial)));
      colors.push(...(typeof paint === "function" ? paint(p, t, angle) : paint).map(linearByte), 255);
    }
    for (let row = 0; row < rings; row++) for (let side = 0; side < sides; side++) {
      const a = base + row * sides + side, b = base + row * sides + (side + 1) % sides;
      const c = b + sides, d = a + sides;
      if (row) indices.push(a, b, d);
      if (row < rings - 1) indices.push(b, c, d);
    }
  }
  const orb = (center, radii, paint, rings = 18, sides = 24, yaw = 0, tilt = 0, profile = 1) => {
    const cos = Math.cos(yaw), sin = Math.sin(yaw), pitchCos = Math.cos(tilt), pitchSin = Math.sin(tilt);
    const round = (value) => Math.sign(value) * Math.abs(value) ** profile;
    surface((t, angle) => {
      const x = -radii[0] * round(Math.cos(t * Math.PI)), ring = Math.sin(t * Math.PI);
      const y = radii[1] * round(ring * Math.cos(angle)), z = radii[2] * round(ring * Math.sin(angle));
      const along = x * pitchCos - y * pitchSin;
      return [center[0] + along * cos - z * sin, center[1] + x * pitchSin + y * pitchCos, center[2] + along * sin + z * cos];
    }, paint, rings, sides);
  };
  // Each knot stores a center and the two radii of the cross-section.
  const tube = (knots, paint, rings = 22, sides = 16, guide = [0, 0, 1]) => {
    surface((t, angle) => {
      const [x, y, z, width, depth] = section(knots, t);
      const tangent = unit(subtract(section(knots, clamp(t + .001)).slice(0, 3), section(knots, clamp(t - .001)).slice(0, 3)));
      const up = unit(cross(guide, tangent)), across = cross(tangent, up);
      const radius = Math.max(0, width) * Math.cos(angle), lateral = Math.max(0, depth) * Math.sin(angle);
      return [x, y, z].map((value, axis) => value + up[axis] * radius + across[axis] * lateral);
    }, paint, rings, sides);
  };
  const mesh = { positions, normals, colors, indices };
  build({ orb, tube, sculpt: (...args) => appendSculpt(mesh, ...args) });
  return mesh;
}

function furShade([x, y, z]) {
  const curve = Math.sin(x * 11 + y * 13);
  const grain = Math.sin(x * 25 + y * 79 + z * 103 + curve * 3) * Math.cos(y * 39 - z * 87);
  const locks = Math.sin(x * 21 + y * 39 + z * 30 + Math.sin(z * 27)) * Math.sin(y * 34 + x * 14);
  return .983 + grain * .020 + locks * .029;
}

function cowHide(point, _t, angle) {
  const [x, y] = point;
  const distance = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const spots = [[-.56, .98, .34, .57], [.28, 1.74, .32, .65], [.65, -.96, .36, .67], [-.69, -1.65, .30, .91], [-.04, -.34, .22, .56]];
  let mask = 0;
  for (const [cx, azimuth, width, length] of spots) {
    const u = (x - cx) / width, v = distance(angle, azimuth) / length;
    const edge = 1 + .116 * Math.sin(u * 6 - v * 3) + .09 * Math.cos(v * 6 + u * 4);
    mask = Math.max(mask, clamp((edge - Math.hypot(u, v)) * 12 + .5));
  }
  const coat = mix(mix([221, 187, 148], [255, 240, 215], clamp(y - .32)), mix([127, 63, 30], [173, 102, 54], clamp(y - .35)), mask);
  return coat.map((channel) => channel * furShade(point));
}

function skinShade([x, y, z], light, shadow, lift) {
  const pores = .987 + .013 * Math.sin(x * 151 + y * 115) * Math.sin(z * 153 - x * 131);
  const skinTone = .015 * Math.sin(x * 21 + Math.sin(y * 35) + z * 19);
  return mix(shadow, light, clamp(lift + skinTone)).map((channel) => channel * pores);
}

function featherShade([x, y, z], light, shadow, amount, frequency = 19) {
  const arc = y * frequency + Math.sin(x * frequency * .77 + z * frequency) * .42;
  const layers = .075 * Math.cos(arc * Math.PI * 2) + .024 * Math.sin((x * 109 + z * 137) * Math.PI * 2);
  return mix(shadow, light, clamp(amount + layers));
}

function hoof(m, center, size, paint) {
  m.orb(center, size, ([x, y, z]) => {
    const horn = mix([52, 34, 29], paint, clamp(.75 + (y - center[1]) / size[1]));
    const cleft = clamp((x - center[0]) / size[0]) * clamp(1 - Math.abs(z - center[2]) / (size[2] * .22));
    return mix(horn, [50, 32, 27], cleft * .52);
  }, 23, 28, 0, 0, .65);
}

export function cowRig() {
  const cream = [250, 230, 195], chestnut = [150, 80, 39], horn = [237, 193, 134];
  const parts = [
    part((m) => {
      m.tube([[-1.24, 1.10, 0, 0, 0], [-1.05, 1.11, 0, .40, .34], [-.73, 1.13, 0, .49, .44], [-.16, 1.12, 0, .53, .47], [.37, 1.17, 0, .58, .45], [.74, 1.29, 0, .43, .365], [1.07, 1.32, 0, 0, 0]], cowHide, 60, 72);
      m.orb([-.61, .693, 0], [.21, .128, .186],
        ([, y]) => mix([214, 144, 126], [239, 208, 176], clamp((y - .57) * 6.4)));
    }),
    part((m) => {
      const volumes = [
        [[1.00, 1.418, 0], [.438, .432, .363]],
        [[1.108, 1.288, 0], [.349, .263, .332]],
        [[1.405, 1.200, 0], [.215, .173, .292]],
        [[1.338, 1.092, 0], [.195, .111, .234]],
        [[.91, 1.846, -.060], [.145, .066, .094]],
        [[.96, 1.857, .044], [.139, .067, .087]],
      ];
      for (const side of [-1, 1]) {
        volumes.push(
          [[1.005, 1.535, side * .353], [.124, .077, .146]],
          [[1.035, 1.548, side * .463], [.096, .068, .107]],
          [[1.29, 1.515, side * .205], [.093, .102, .086]],
        );
      }
      m.sculpt(volumes, .112, .015, (point) => {
        const [x, y, z] = point;
        const az = Math.abs(z);
        const stripe = .141 + .019 * Math.sin(y * 13) + (y - 1.43) * .13;
        const blaze = clamp((stripe - Math.abs(z + .02 * Math.cos(11 * y))) * 22 + .5);
        const coat = mix([158, 92, 56], [252, 232, 200], blaze).map((channel) => channel * furShade(point));
        const tuft = clamp((y - 1.807) * 13) * clamp((.173 - az) * 42);
        const muzzle = clamp((x - 1.235) * 5.75) * clamp((1.437 - y) * 5.5);
        const skin = skinShade(point, [245, 172, 159], [213, 125, 122], .63 + (y - 1.2) * 2.0);
        let tone = mix(mix(coat, [140, 75, 44], tuft), skin, muzzle);
        const innerEar = clamp((az - .336) * 12) * clamp((.554 - az) * 18)
          * clamp(1 - Math.abs(y - 1.554) * 12) * clamp((x - 1.032) * 17);
        tone = mix(tone, [213, 136, 130], innerEar);
        tone = eyeColor(tone, point, {
          front: 1.258, center: .19, height: 1.502, width: .092, aperture: .057,
          iris: [112, 68, 41], lid: [151, 91, 64], brow: [134, 79, 54],
        });
        tone = noseColor(tone, point, { front: 1.49, separation: .117, height: 1.239, width: .034, aperture: .022, shade: [145, 76, 80] });
        return smileColor(tone, point, 1.415, 1.093, .204, .017, [145, 73, 73]);
      });
      for (const side of [-1, 1]) {
        m.tube([[.924, 1.655, side * .191, 0, 0], [.92, 1.752, side * .237, .078, .077], [.904, 1.85, side * .29, .060, .058], [.918, 1.932, side * .30, .032, .032], [.966, 1.986, side * .29, 0, 0]],
          ([, y]) => mix([174, 117, 74], horn, clamp((y - 1.70) * 4.6)), 27, 22);
      }
    }),
  ];
  const roots = [[.68, .88, -.30], [.68, .88, .30], [-.75, .82, -.29], [-.75, .82, .29]];
  roots.forEach(([x, y, z], i) => {
    const knee = i < 2 ? .48 : .45;
    parts.push(part((m) => {
      // Keep the thigh, knee and lower leg on one surface so the joint
      // can flex in the visor without leaving a seam.
      m.tube([
        [x - .04, y + .28, z, 0, 0], [x - .018, y + .15, z, .147, .124],
        [x - .023, y - .02, z, .123, .106], [x + .025, knee, z, .087, .078],
        [x + .047, .29, z, .068, .065], [x + .056, .18, z, .078, .071],
        [x + .067, .085, z, 0, 0],
      ], (point) => {
        const color = i === 2 ? mix(cream, chestnut, clamp((point[1] - knee) * 4.7)) : cream;
        return color.map((channel) => channel * furShade(point));
      }, 32, 22);
      hoof(m, [x + .085, .103, z], [.124, .103, .107], [108, 80, 60]);
    }));
  });
  parts.push(part((m) => {
    m.tube([[-.98, 1.28, 0, 0, 0], [-1.15, 1.32, .012, .057, .057], [-1.35, 1.27, .04, .043, .043], [-1.51, 1.17, .085, .031, .032], [-1.58, 1.23, .096, 0, 0]], cream, 28);
    m.tube([[-1.51, 1.18, .083, 0, 0], [-1.61, 1.20, .096, .056, .066], [-1.67, 1.25, .105, .060, .062], [-1.71, 1.34, .116, 0, 0]], chestnut);
  }));
  return parts;
}

export function pigRig() {
  const rose = [241, 155, 150], pale = [255, 190, 176];
  const parts = [
    part((m) => m.tube([[-.81, .69, 0, 0, 0], [-.67, .68, 0, .345, .285], [-.33, .68, 0, .425, .365], [.08, .69, 0, .415, .345], [.49, .71, 0, .29, .27], [.72, .75, 0, 0, 0]],
      (point) => {
        const [x, y, z] = point;
        const tone = (y - .22) * 1.2 + .04 * Math.sin(z * 55 + x * 23);
        return skinShade(point, pale, [213, 122, 127], tone);
      }, 42, 50)),
    part((m) => {
      const volumes = [
        [[.647, .748, 0], [.367, .337, .324]],
        [[.817, .689, 0], [.242, .203, .28]],
        [[1.039, .656, 0], [.159, .122, .209]],
        [[.933, .565, 0], [.161, .09, .185]],
      ];
      for (const side of [-1, 1]) {
        volumes.push(
          [[.65, .915, side * .197], [.134, .105, .104]],
          [[.625, 1.014, side * .249], [.093, .129, .093]],
          [[.645, 1.096, side * .306], [.061, .073, .072]],
        );
      }
      m.sculpt(volumes, .100, .011, (point) => {
        const [x, y, z] = point;
        const az = Math.abs(z);
        let tone = skinShade(point, pale, [216, 136, 136], .5 + (y - .65) * 1.06);
        const earMask = clamp((az - .183) * 12) * clamp((x - .636) * 13) * clamp((y - .934) * 10);
        tone = mix(tone, [206, 121, 128], earMask);
        const blush = clamp(1 - Math.hypot((az - .246) / .102, (y - .698) / .083)) * clamp((x - .76) * 10);
        tone = mix(tone, [235, 137, 137], blush * .72);
        tone = eyeColor(tone, point, {
          front: .866, center: .165, height: .832, width: .074, aperture: .049,
          iris: [111, 69, 48], lid: [199, 118, 124], brow: [178, 105, 110],
        });
        const snout = clamp((x - 1.069) * 8.5) * clamp((.21 - az) * 7.5) * clamp((.79 - y) * 8.6);
        tone = mix(tone, [246, 179, 169], snout);
        tone = noseColor(tone, point, { front: 1.10, separation: .085, height: .688, width: .031, aperture: .024, shade: [141, 78, 86] });
        return smileColor(tone, point, 1.006, .574, .163, .015, [171, 89, 99]);
      });
    }),
  ];
  for (const [x, y, z] of [[-.48, .52, -.24], [-.48, .52, .24], [.48, .52, -.24], [.48, .52, .24]]) {
    parts.push(part((m) => {
      m.tube([[x, y + .18, z, 0, 0], [x, y + .045, z, .133, .117], [x + .014, .28, z, .091, .078], [x + .059, .11, z, .072, .073], [x + .065, .05, z, 0, 0]], rose);
      hoof(m, [x + .085, .071, z], [.10, .071, .085], [138, 80, 72]);
    }));
  }
  parts.push(part((m) => {
    const curl = [[-.69, .75, 0, 0, 0]];
    for (let i = 0; i <= 13; i++) {
      const t = i / 13, angle = t * TAU * 1.24;
      const radius = .098 - t * .062, thickness = i === 13 ? 0 : .039 - t * .026;
      curl.push([-.78 - t * .26, .85 - Math.cos(angle) * radius, Math.sin(angle) * radius, thickness, thickness]);
    }
    m.tube(curl, rose, 56, 12);
  }));
  return parts;
}

export function chickenRig() {
  const feather = [249, 219, 157], brown = [174, 87, 38], red = [224, 62, 52], gold = [241, 157, 53];
  const parts = [
    part((m) => {
      m.sculpt([
        [[-.034, .326, 0], [.272, .221, .197]],
        [[.086, .369, 0], [.186, .194, .161]],
        [[.13, .419, 0], [.104, .122, .112]],
      ], .067, .009, (point) => featherShade(point, feather, [215, 137, 67], .45 + point[0] * .54 + point[1] * .83, 24));
    }),
    part((m) => {
      const volumes = [
        [[.151, .501, 0], [.155, .142, .125]],
        [[.213, .504, 0], [.105, .106, .109]],
        [[.304, .474, 0], [.076, .044, .061]],
        [[.128, .617, 0], [.092, .043, .032]],
        [[.173, .656, 0], [.034, .043, .028]],
        [[.106, .663, 0], [.036, .051, .030]],
        [[.217, .426, 0], [.039, .040, .052]],
      ];
      m.sculpt(volumes, .041, .006, (point) => {
        const [x, y, z] = point;
        let tone = featherShade(point, [255, 223, 169], [224, 156, 81], .72 + (y - .49) * 1.4, 30);
        const beak = clamp((x - .280) * 26) * clamp((.534 - y) * 19);
        const seam = clamp(1 - Math.abs(y - .463 - (.34 - x) * .26) * 118) * beak;
        tone = mix(tone, skinShade(point, [248, 178, 71], [220, 131, 44], (y - .435) * 13), beak);
        tone = mix(tone, [174, 93, 45], seam * .58);
        const comb = clamp((y - .617) * 42) * clamp((.051 - Math.abs(z)) * 29);
        const wattle = clamp((.444 - y) * 36) * clamp((x - .201) * 34);
        tone = mix(tone, mix([176, 52, 43], red, clamp((y - .399) * 4.4)), Math.max(comb, wattle));
        return eyeColor(tone, point, {
          front: .199, center: .083, height: .538, width: .035, aperture: .029,
          iris: [123, 74, 35], lid: [220, 154, 88], brow: [191, 121, 67],
        });
      });
    }),
  ];
  for (const side of [-1, 1]) parts.push(part((m) => {
    m.tube([[-.287, .329, side * .154, 0, 0], [-.21, .333, side * .171, .080, .036],
      [-.08, .359, side * .165, .123, .060], [.044, .377, side * .157, .101, .050],
      [.127, .391, side * .134, 0, 0]], (point) => featherShade(point, [235, 173, 101], [171, 88, 42],
      .51 + point[0] * 1.9 + point[1] * .55, 27), 34, 32);
  }));
  parts.push(part((m) => {
    for (let i = 0; i < 5; i++) {
      const spread = (i - 2) * .053;
      m.tube([[-.16, .39, 0, 0, 0], [-.24, .46, spread * .6, .054, .033], [-.34, .555 + .015 * (2 - Math.abs(i - 2)), spread, .045, .026], [-.397, .62 - .02 * Math.abs(i - 2), spread * 1.25, 0, 0]],
        i % 2 ? [224, 133, 62] : brown, 21, 16);
    }
  }));
  for (const side of [-1, 1]) parts.push(part((m) => {
    const z = side * .075;
    m.tube([[-.02, .25, z, 0, 0], [-.028, .168, z, .029, .031], [-.055, .113, z, .019, .019], [-.017, .037, z, .018, .02], [.009, .025, z, 0, 0]], gold);
    for (const toe of [-1, 0, 1]) m.tube([[-.026, .044, z, 0, 0], [.009, .030, z + toe * .012, .015, .015], [.063, .023, z + toe * .035, .010, .013], [.092 - Math.abs(toe) * .014, .016, z + toe * .043, 0, 0]], gold, 16, 10);
  }));
  return parts;
}
