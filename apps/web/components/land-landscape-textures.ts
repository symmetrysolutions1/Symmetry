const ground = {
  meadow: "#556B2F", park: "#4A5D23", field: "#9c896e", wood: "#4d914c",
  rock: "#a5967a", ice: "#d7ecf1", lake: "#409eac", sea: "#267999",
};
export type LandscapeMaterial = keyof typeof ground;

// A small tileable atlas, generated once per map. Wrapping the marks across
// the edges keeps the grain, treetops and furrows continuous across tiles.
export function landscapeTexture(material: LandscapeMaterial) {
  const side = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  let state = 73471;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  ctx.fillStyle = ground[material];
  ctx.fillRect(0, 0, side, side);

  function scatter(count: number, margin: number, paint: (x: number, y: number, t: number) => void) {
    for (let i = 0; i < count; i++) {
      const x = random() * side, y = random() * side, t = random();
      const dx = x < margin ? side : x > side - margin ? -side : 0;
      const dy = y < margin ? side : y > side - margin ? -side : 0;
      paint(x, y, t);
      if (dx) paint(x + dx, y, t);
      if (dy) paint(x, y + dy, t);
      if (dx && dy) paint(x + dx, y + dy, t);
    }
  }
  function oval(x: number, y: number, radius: number, color: string, squash = 1) {
    ctx!.fillStyle = color;
    ctx!.beginPath();
    ctx!.ellipse(x, y, radius, radius * squash, 0, 0, 2 * Math.PI);
    ctx!.fill();
  }

  const tint = material === "field" ? ["#6655431c", "#c7b79824"] : ["#14372a0c", "#fff9b90d"];
  scatter(150, 32, (x, y, t) => oval(x, y, 8 + t * 23, t < .5 ? tint[0] : tint[1], .63));
  if (material === "wood") {
    scatter(540, 18, (x, y, t) => {
      const r = 4 + t * 7;
      oval(x + 2, y + 3, r * 1.15, "#20593473");
      oval(x, y, r, t < .42 ? "#357940" : "#498c45");
      oval(x - r * .14, y - r * .21, r * .82, t < .42 ? "#559c4a" : "#72ad50");
      oval(x - r * .35, y - r * .48, r * .45, "#b6ce656b", .72);
      oval(x + r * .3, y - r * .14, r * .32, "#a5c35c56");
    });
  } else if (material === "field") {
    for (let y = -side; y < side; y += 8) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(side, y + side);
      ctx.strokeStyle = "#78664f78";
      ctx.lineWidth = 2.3;
      ctx.stroke();
      ctx.strokeStyle = "#b9a78a80";
      ctx.lineWidth = .8;
      ctx.stroke();
    }
  } else if (material === "meadow" || material === "park") {
    scatter(420, 6, (x, y, t) => {
      ctx.fillStyle = t > .48 ? (material === "park" ? "#93a95548" : "#b2bd6b48") : "#436e394e";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 1.4, y - 3);
      ctx.lineTo(x + .6, y - 1);
      ctx.lineTo(x + 2.8, y - 4);
      ctx.lineTo(x + 1.6, y);
      ctx.fill();
      if (t < .06) oval(x + 2, y - 3, 1.1, "#fff6c9");
    });
  } else if (material === "rock" || material === "ice") {
    scatter(220, 30, (x, y, t) => {
      const r = 5 + t * 24;
      ctx.fillStyle = t < .55 ? "#3e527322" : "#ffffff52";
      ctx.beginPath();
      ctx.moveTo(x - r, y + r * .4);
      ctx.lineTo(x, y - r * .68);
      ctx.lineTo(x + r * .57, y + r * .15);
      ctx.fill();
    });
  } else {
    scatter(130, 18, (x, y, t) => oval(x, y, 3 + 12 * t, t < .75 ? "#b9fffa36" : "#15578235", .085));
  }
  const image = ctx.getImageData(0, 0, side, side);
  for (let i = 0; i < image.data.length; i += 4) {
    const grain = (random() - .5) * 13;
    for (let k = 0; k < 3; k++) image.data[i + k] += grain;
  }
  return image;
}
