const clamp = (value) => Math.max(0, Math.min(1, value));
const mix = (a, b, weight) => a.map((value, channel) => value + (b[channel] - value) * weight);
const linearByte = (channel) => Math.round(255 * (clamp(channel / 255) ** 2.2));

// Smooth unions turn the sculpt volumes into one closed surface. Surface nets
// place one vertex per crossed grid cell so adjacent faces share their edges
// and lighting doesn't reveal the volumes used to build the character.
export function appendSculpt(mesh, volumes, rounding, spacing, paint) {
  const margin = rounding + spacing * 2;
  const origin = [0, 1, 2].map((axis) => Math.min(...volumes.map(([center, size]) => center[axis] - size[axis])) - margin);
  const dimensions = origin.map((min, axis) => {
    const max = Math.max(...volumes.map(([center, size]) => center[axis] + size[axis])) + margin;
    return Math.ceil((max - min) / spacing) + 1;
  });
  const [width, height, depth] = dimensions;
  const area = width * height;
  const strides = [1, width, area];
  const distanceVolumes = volumes.map(([center, radii]) => [center, radii.map((radius) => 1 / radius), Math.min(...radii)]);
  function field(x, y, z) {
    let next = Infinity;
    for (const [[cx, cy, cz], [ix, iy, iz], radius] of distanceVolumes) {
      const dx = (x - cx) * ix, dy = (y - cy) * iy, dz = (z - cz) * iz;
      const distance = (Math.sqrt(dx * dx + dy * dy + dz * dz) - 1) * radius;
      const overlap = Math.max(0, rounding - Math.abs(next - distance)) / rounding;
      next = Math.min(next, distance) - rounding * overlap * overlap * .25;
    }
    return next;
  }

  const values = new Float32Array(area * depth);
  const cells = new Int32Array(values.length).fill(-1);
  for (let z = 0; z < depth; z++) for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const index = z * area + y * width + x;
    values[index] = field(origin[0] + x * spacing, origin[1] + y * spacing, origin[2] + z * spacing);
  }

  const corners = [0, 1, width, width + 1, area, area + 1, area + width, area + width + 1];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let z = 0; z < depth - 1; z++) for (let y = 0; y < height - 1; y++) for (let x = 0; x < width - 1; x++) {
    const index = z * area + y * width + x;
    let mask = 0;
    for (let corner = 0; corner < 8; corner++) if (values[index + corners[corner]] < 0) mask |= 1 << corner;
    if (mask === 0 || mask === 255) continue;
    const centroid = [0, 0, 0];
    let count = 0;
    for (const [a, b] of edges) {
      if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
      const valueA = values[index + corners[a]], valueB = values[index + corners[b]];
      const fraction = valueA / (valueA - valueB);
      for (let axis = 0; axis < 3; axis++) {
        const start = (a >> axis) & 1, end = (b >> axis) & 1;
        centroid[axis] += start + (end - start) * fraction;
      }
      count++;
    }
    const cell = [x, y, z];
    const p = centroid.map((sum, axis) => origin[axis] + (cell[axis] + sum / count) * spacing);
    const [px, py, pz] = p;
    const h = spacing * .22;
    const nx = field(px + h, py, pz) - field(px - h, py, pz);
    const ny = field(px, py + h, pz) - field(px, py - h, pz);
    const nz = field(px, py, pz + h) - field(px, py, pz - h);
    const magnitude = Math.hypot(nx, ny, nz) || 1;
    cells[index] = mesh.positions.length / 3;
    mesh.positions.push(...p);
    mesh.normals.push(nx / magnitude, ny / magnitude, nz / magnitude);
    mesh.colors.push(...paint(p).map(linearByte), 255);
  }

  for (let z = 1; z < depth - 1; z++) for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const index = z * area + y * width + x;
    if (cells[index] < 0) continue;
    for (let axis = 0; axis < 3; axis++) {
      const inside = values[index] < 0;
      if (inside === (values[index + strides[axis]] < 0)) continue;
      const u = strides[(axis + 1) % 3], v = strides[(axis + 2) % 3];
      const a = cells[index - u - v], b = cells[index - v], c = cells[index], d = cells[index - u];
      if (a < 0 || b < 0 || d < 0) continue;
      if (inside) mesh.indices.push(a, b, c, a, c, d);
      else mesh.indices.push(a, c, b, a, d, c);
    }
  }
}

function oval(x, y, xRadius, yRadius, softness) {
  return clamp((1 - Math.hypot(x / xRadius, y / yRadius)) / softness + .32);
}

export function eyeColor(base, [x, y, z], { front, center, height, width, aperture, iris, lid, brow }) {
  const dx = Math.abs(z) - center, dy = y - height;
  const frontMask = clamp((x - front) / (width * .75));
  if (!frontMask) return base;
  const body = mix(base, lid, oval(dx, dy - aperture * .05, width * 1.33, aperture * 1.4, .47) * frontMask * .66);
  const opening = oval(dx, dy + aperture * .10 + dx * .12, width, aperture, .23) * frontMask;
  const pupilX = dx + width * .09, pupilY = dy + aperture * .045;
  let eye = mix([238, 220, 198], iris, oval(pupilX, pupilY, width * .68, aperture * .95, .21));
  eye = mix(eye, [50, 31, 26], oval(pupilX + width * .03, pupilY, width * .46, aperture * .64, .20));
  eye = mix(eye, [255, 251, 234], oval(pupilX + width * .19, pupilY - aperture * .29, width * .23, aperture * .26, .53));
  const eyebrow = oval(dx + width * .09, dy - aperture * 1.75 + dx * .23, width * .94, aperture * .30, .67);
  return mix(mix(body, eye, opening), brow, eyebrow * frontMask * .58);
}

export function smileColor(base, [x, y, z], front, height, width, thickness, dark) {
  const u = Math.abs(z) / width;
  const center = height + thickness * .95 * u ** 2;
  const shape = clamp((1 - u) * 7) * clamp((x - front) * 34);
  const crease = clamp(1 - Math.abs(y - center) / thickness) * shape;
  const lip = clamp(1 - Math.abs(y - center + thickness * .78) / (thickness * 1.3)) * shape;
  return mix(mix(base, dark, lip * .23), dark, crease * .79);
}

export function noseColor(base, [x, y, z], { front, separation, height, width, aperture, shade }) {
  const dx = Math.abs(z) - separation, dy = y - height + dx * .24;
  const frontMask = clamp((x - front) / (width * .85));
  const softEdge = oval(dx, dy, width * 1.56, aperture * 1.5, .55) * frontMask;
  const nostril = oval(dx, dy, width, aperture, .36) * frontMask;
  return mix(mix(base, shade, softEdge * .24), shade, nostril * .8);
}
