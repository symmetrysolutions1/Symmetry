import type { Map as MapLibre, Point } from "maplibre-gl";
import type { Coordinate, Land, Plot } from "./land-model";

type ModelName = "lote-listo" | "planta-sembrada";
type Instance = { model: ModelName; location: Coordinate; farmId: string; plot?: Plot };
type Accessor = {
  bufferView: number;
  count: number;
  componentType: number;
  min?: number[];
  max?: number[];
};
export type MeshData = { buffer: WebGLBuffer; vertices: number; diameter: number; center: number[]; size: number[] };
type Position = { x: number; y: number; radius: number };

const vertexShader = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec3 color;
uniform vec2 viewport;
uniform vec2 anchor;
uniform vec3 center;
uniform float scale;
uniform float bearing;
uniform float harvesting;
out vec3 shade;
void main() {
  float turn = .6 + bearing;
  vec3 right = vec3(cos(turn), 0., -sin(turn));
  vec3 back = vec3(sin(turn) * .85, .5268, cos(turn) * .85);
  vec3 up = cross(back, right);
  vec3 local = (position - center) * scale;
  vec2 pixel = anchor + vec2(dot(right, local), -dot(up, local));
  gl_Position = vec4(pixel / viewport * vec2(2., -2.) + vec2(-1., 1.),
    -dot(back, local) * .003, 1.);
  float light = .49 + .57 * max(0., dot(normal, normalize(vec3(-.4, .8, .5))));
  shade = pow(clamp(mix(color, vec3(.91, .43, .08), harvesting * .48) * light, 0., 1.), vec3(.4545));
}`;
const fragmentShader = `#version 300 es
precision mediump float;
in vec3 shade;
out vec4 outColor;
void main() { outColor = vec4(shade, 1.); }`;

export function getLandModelInstances(land: Land): Instance[] {
  const plots: Instance[] = [];
  for (const plot of land.plots) {
    if (plot.harvested || (!plot.prepared && !plot.crop) || !plot.points.length) continue;
    const location = plot.points.reduce<Coordinate>((center, point) =>
      [center[0] + point[0] / plot.points.length, center[1] + point[1] / plot.points.length], [0, 0]);
    plots.push({ model: plot.crop ? "planta-sembrada" : "lote-listo", location, farmId: plot.farmId, plot });
  }
  return plots;
}

function createProgram(gl: WebGL2RenderingContext) {
  const program = gl.createProgram();
  if (!program) throw new Error("No se pudo crear el programa 3D de Land.");
  const shaders: WebGLShader[] = [];
  try {
    for (const [kind, code] of [[gl.VERTEX_SHADER, vertexShader], [gl.FRAGMENT_SHADER, fragmentShader]] as const) {
      const shader = gl.createShader(kind);
      if (!shader) throw new Error("No se pudo crear el shader de Land.");
      shaders.push(shader);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "Shader de Land");
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "Programa de Land");
    return program;
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  } finally {
    for (const shader of shaders) gl.deleteShader(shader);
  }
}

function softenLandMeshNormals(data: Float32Array) {
  const joined = new Map<string, [number, number, number, number]>();
  const keyAt = (offset: number) => [0, 1, 2, 6, 7, 8]
    .map((axis) => Math.round(data[offset + axis] * 1000)).join(":");
  for (let offset = 0; offset < data.length; offset += 9) {
    const key = keyAt(offset);
    const normal = joined.get(key) ?? [0, 0, 0, 0];
    for (let axis = 0; axis < 3; axis++) normal[axis] += data[offset + axis + 3];
    normal[3]++;
    joined.set(key, normal);
  }
  for (let offset = 0; offset < data.length; offset += 9) {
    const normal = joined.get(keyAt(offset));
    if (!normal || normal[3] < 2) continue;
    const length = Math.hypot(normal[0], normal[1], normal[2]) || 1;
    const blended = [0, 1, 2].map((axis) => data[offset + axis + 3] * .45 + normal[axis] / length * .55);
    const blendedLength = Math.hypot(...blended) || 1;
    for (let axis = 0; axis < 3; axis++) data[offset + axis + 3] = blended[axis] / blendedLength;
  }
}

export async function loadLandModel(gl: WebGL2RenderingContext, name: string, signal: AbortSignal, meshIndex?: number): Promise<MeshData> {
  const response = await fetch("/land/models/" + name + ".glb", { signal });
  if (!response.ok) throw new Error("No se pudo cargar el modelo " + name);
  const file = await response.arrayBuffer();
  signal.throwIfAborted();
  const view = new DataView(file);
  const jsonSize = view.getUint32(12, true);
  const document = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, jsonSize))) as {
    accessors: Accessor[];
    bufferViews: { byteOffset?: number }[];
    materials: { pbrMetallicRoughness: { baseColorFactor: number[] } }[];
    meshes: { primitives: { attributes: { POSITION: number; NORMAL: number; COLOR_0: number }; indices: number; material: number }[] }[];
  };
  const minimum = [Infinity, Infinity, Infinity];
  const maximum = [-Infinity, -Infinity, -Infinity];
  const start = (id: number) => 28 + jsonSize + (document.bufferViews[document.accessors[id].bufferView].byteOffset ?? 0);
  const primitives = document.meshes.flatMap((mesh, index) => meshIndex === undefined || index === meshIndex ? mesh.primitives : []);
  // The Land GLBs use identity node transforms and tightly packed vertex data.
  const data = new Float32Array(primitives.reduce((count, item) => count + document.accessors[item.indices].count, 0) * 9);
  let offset = 0;
  for (const part of primitives) {
    const { POSITION, NORMAL, COLOR_0 } = part.attributes;
    const position = document.accessors[POSITION];
    const indices = document.accessors[part.indices];
    const base = document.materials[part.material].pbrMetallicRoughness.baseColorFactor;
    const positionOffset = start(POSITION), normalOffset = start(NORMAL), colorOffset = start(COLOR_0), indexOffset = start(part.indices);
    for (let axis = 0; axis < 3; axis++) {
      minimum[axis] = Math.min(minimum[axis], position.min![axis]);
      maximum[axis] = Math.max(maximum[axis], position.max![axis]);
    }
    for (let i = 0; i < indices.count; i++) {
      const index = indices.componentType === 5123 ? view.getUint16(indexOffset + i * 2, true) : view.getUint32(indexOffset + i * 4, true);
      for (let axis = 0; axis < 3; axis++) {
        const component = index * 12 + axis * 4;
        data[offset + axis] = view.getFloat32(positionOffset + component, true);
        data[offset + axis + 3] = view.getFloat32(normalOffset + component, true);
        data[offset + axis + 6] = base[axis] * view.getUint8(colorOffset + index * 4 + axis) / 255;
      }
      offset += 9;
    }
  }
  softenLandMeshNormals(data);
  const buffer = gl.createBuffer();
  if (!buffer) throw new Error("No se pudo reservar memoria para " + name);
  const previous = gl.getParameter(gl.ARRAY_BUFFER_BINDING) as WebGLBuffer | null;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, previous);
  const center = minimum.map((value, axis) => (value + maximum[axis]) / 2);
  const size = maximum.map((value, axis) => value - minimum[axis]);
  return { buffer, vertices: data.length / 9, diameter: Math.hypot(...size), center, size };
}

function findPosition(point: Point, radius: number, placed: Position[], width: number, height: number): Position | undefined {
  const fits = (x: number, y: number) => x >= radius && x <= width - radius && y >= radius && y <= height - radius
    && placed.every((item) => Math.hypot(x - item.x, y - item.y) >= radius + item.radius + 3);
  if (fits(point.x, point.y)) return { x: point.x, y: point.y, radius };
  for (let ring = 1; ring <= 5; ring++) {
    for (let slot = 0; slot < ring * 6; slot++) {
      const angle = slot * Math.PI / (ring * 3);
      const x = point.x + Math.cos(angle) * ring * 31;
      const y = point.y + Math.sin(angle) * ring * 31;
      if (fits(x, y)) return { x, y, radius };
    }
  }
}

export function createLandMapModels(map: MapLibre, canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: false });
  if (!gl) return null;
  const program = createProgram(gl);
  const uniform = Object.fromEntries(["viewport", "anchor", "center", "scale", "bearing", "harvesting"].map((name) =>
    [name, gl.getUniformLocation(program, name)]));
  const controller = new AbortController();
  const meshes = new Map<ModelName, MeshData>();
  const requested = new Set<ModelName>();
  let instances: Instance[] = [];
  let visible: (Position & { instance: Instance })[] = [];
  let activeId: string | undefined;
  let harvestSelection = new Set<string>();
  let frame = 0;

  function render() {
    frame = 0;
    if (!gl || gl.isContextLost()) return;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const ratio = Math.min(window.devicePixelRatio, 2);
    const pixelWidth = Math.round(width * ratio), pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    gl.viewport(0, 0, pixelWidth, pixelHeight);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(program);
    gl.uniform2f(uniform.viewport, width, height);
    gl.uniform1f(uniform.bearing, map.getBearing() * Math.PI / 180);
    visible = [];

    for (const instance of instances) {
      const mesh = meshes.get(instance.model);
      if (!mesh) continue;
      const point = map.project(instance.location);
      if (point.x < 0 || point.x > width || point.y < 0 || point.y > height) continue;
      const radius = instance.plot?.id === activeId ? 27 : 18;
      const position = findPosition(point, radius, visible, width, height);
      if (!position) continue;
      visible.push({ ...position, instance });
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
      for (let attribute = 0; attribute < 3; attribute++) {
        gl.enableVertexAttribArray(attribute);
        gl.vertexAttribPointer(attribute, 3, gl.FLOAT, false, 36, attribute * 12);
      }
      gl.uniform2f(uniform.anchor, position.x, position.y);
      gl.uniform3fv(uniform.center, mesh.center);
      gl.uniform1f(uniform.scale, 2 * radius / mesh.diameter);
      gl.uniform1f(uniform.harvesting, instance.plot && harvestSelection.has(instance.plot.id) ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.vertices);
    }
  }

  function requestFrame() {
    if (!frame) frame = requestAnimationFrame(render);
  }
  map.on("render", requestFrame);
  requestFrame();

  return {
    update(land: Land, activePlot?: Plot, harvestIds: string[] = []) {
      activeId = activePlot?.id;
      harvestSelection = new Set(harvestIds);
      instances = getLandModelInstances(land).sort((a, b) =>
        Number(Boolean(a.plot)) - Number(Boolean(b.plot))
        || Number(Boolean(b.plot && b.plot.id === activeId)) - Number(Boolean(a.plot && a.plot.id === activeId)));
      for (const { model } of instances) {
        if (requested.has(model)) continue;
        requested.add(model);
        void loadLandModel(gl, model, controller.signal).then((mesh) => {
          if (controller.signal.aborted) { gl.deleteBuffer(mesh.buffer); return; }
          meshes.set(model, mesh);
          requestFrame();
        }).catch((error: unknown) => {
          if (!controller.signal.aborted) {
            requested.delete(model);
            console.warn(error);
          }
        });
      }
      requestFrame();
    },
    pick(point: Point) {
      return visible.find(({ x, y, radius }) => Math.hypot(point.x - x, point.y - y) <= radius)?.instance;
    },
    dispose() {
      controller.abort();
      map?.off?.("render", requestFrame);
      if (frame) cancelAnimationFrame(frame);
      for (const mesh of meshes.values()) gl.deleteBuffer(mesh.buffer);
      gl.deleteProgram(program);
    },
  };
}
