const side = 256;

// At city scale a pixel already averages several crowns. Require a textured
// green cluster even at that scale to avoid tinting shadows and uniform roofs.
export function urbanColors(data: Uint8ClampedArray, z: number) {
  const green = new Uint8Array(side * side);
  const distance = Math.min(1, Math.max(0, (16 - z) / 4));
  if (z >= 11) {
    for (let p = 0; p < green.length; p++) {
      const i = p * 4, r = data[i], g = data[i + 1], b = data[i + 2];
      if (g > 33 && g < 156 && g > r * 1.07 && g > b * 1.13 && 2 * g - r - b > 24) green[p] = g;
    }
  }
  const radius = z >= 18 ? 2 : 1;
  for (let p = 0; p < green.length; p++) {
    const i = p * 4;
    let canopy = false;
    if (green[p]) {
      const x = p % side, y = Math.floor(p / side);
      let count = 0, min = 255, max = 0, total = 0;
      for (let v = y - radius; v <= y + radius; v += radius) {
        if (v < 0 || v >= side) continue;
        for (let u = x - radius; u <= x + radius; u += radius) {
          if (u < 0 || u >= side) continue;
          total++;
          const value = green[v * side + u];
          if (!value) continue;
          count++;
          min = Math.min(min, value);
          max = Math.max(max, value);
        }
      }
      canopy = count >= total * .65 && max - min >= 12 - 4 * distance;
    }
    if (canopy) {
      data[i] = 39 + green[p] * .42 - 18 * distance;
      data[i + 1] = 83 + green[p] * .57 + 34 * distance;
      data[i + 2] = 43 + green[p] * .24 + 10 * distance;
    } else {
      // Compress satellite shadows before applying the original 20% urban grey.
      const light = .21 * data[i] + .72 * data[i + 1] + .07 * data[i + 2];
      const base = (168 + (light - 120) * .38) * .8;
      data[i] = base + 168 * .2;
      data[i + 1] = base + 170 * .2;
      data[i + 2] = base + 173 * .2;
    }
  }
}

