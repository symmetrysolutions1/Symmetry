import { MercatorCoordinate, type CustomLayerInterface, type Map as MapLibre } from "maplibre-gl";
import { livestock, reliefHeight, reliefOffsets, sampleFarmRelief, type Coordinate, type Farm, type FarmRelief } from "./land-model";
import { loadLandModel, type MeshData } from "./land-map-models";

type Vertex = [number, number, number];
type Geometry = Pick<MeshData, "buffer" | "vertices">;
type Parcel = { relief: FarmRelief; ground: Geometry; fence: Geometry };
type Matrix = ArrayLike<number>;
const layerId = "land-farm-structures";
const vertex = `#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 color;
uniform mat4 transform;
out vec3 lit;
void main() {
  gl_Position = transform * vec4(p, 1.);
  float light = .54 + .52 * max(0., dot(normal, normalize(vec3(-.42,.83,.32))));
  lit = pow(clamp(color * light, 0., 1.), vec3(.4545));
}`;
const fragment = `#version 300 es
precision mediump float;
in vec3 lit;
uniform float opacity;
out vec4 pixel;
void main() { pixel = vec4(lit * opacity, opacity); }`;

export function readFarmRelief(map: MapLibre, center: Coordinate): FarmRelief | undefined {
  const terrain = map.getTerrain();
  if (!terrain || !map.isSourceLoaded(terrain.source)) return;
  const exaggeration = terrain.exaggeration ?? 1;
  return sampleFarmRelief(center, (point) => {
    const height = map.queryTerrainElevation(point);
    return height === null ? null : height / exaggeration;
  });
}

function makeProgram(gl: WebGL2RenderingContext) {
  const program = gl.createProgram();
  const shaders: WebGLShader[] = [];
  if (!program) throw new Error("No se pudo crear el programa de parcelas.");
  try {
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("No se pudo crear el shader de parcelas.");
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "Shader inválido");
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "Programa inválido");
    return program;
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  } finally {
    for (const shader of shaders) gl.deleteShader(shader);
  }
}

function appendTriangle(data: number[], a: Vertex, b: Vertex, c: Vertex, color: Vertex) {
  const u = b.map((value, i) => value - a[i]), v = c.map((value, i) => value - a[i]);
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const length = Math.hypot(...n) || 1;
  for (const point of [a, b, c]) data.push(...point, ...n.map((value) => value / length), ...color);
}

function appendRail(data: number[], a: Vertex, b: Vertex, breadth: number, height: number) {
  const alongX = Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]);
  const ring = (point: Vertex): Vertex[] => {
    const [x, y, z] = point;
    const dx = alongX ? 0 : breadth / 2, dz = alongX ? breadth / 2 : 0;
    return [[x + dx, y, z + dz], [x - dx, y, z - dz], [x - dx, y + height, z - dz], [x + dx, y + height, z + dz]];
  };
  const near = ring(a), far = ring(b);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    appendTriangle(data, near[i], far[i], far[j], [.32, .17, .076]);
    appendTriangle(data, near[i], far[j], near[j], [.32, .17, .076]);
  }
}

function upload(gl: WebGL2RenderingContext, data: number[]): Geometry {
  const buffer = gl.createBuffer();
  if (!buffer) throw new Error("No se pudo cargar la geometría del terreno.");
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  return { buffer, vertices: data.length / 9 };
}

function parcelGeometry(gl: WebGL2RenderingContext, relief: FarmRelief, exaggeration: number): Parcel {
  const ground: number[] = [], fence: number[] = [];
  const base = reliefHeight(relief, 0, 0);
  const point = (east: number, north: number, lift = 0): Vertex =>
    [east, (reliefHeight(relief, east, north) - base) * exaggeration + lift, -north];
  for (let i = 0; i < reliefOffsets.length - 1; i++) {
    for (let j = 0; j < reliefOffsets.length - 1; j++) {
      const x = reliefOffsets[i], y = reliefOffsets[j], u = reliefOffsets[i + 1], v = reliefOffsets[j + 1];
      const a = point(x, y, .7), b = point(u, y, .7), c = point(u, v, .7), d = point(x, v, .7);
      appendTriangle(ground, a, b, c, [.31, .43, .23]);
      appendTriangle(ground, a, c, d, [.31, .43, .23]);
    }
  }
  for (const side of [-50, 50]) for (let edge = -50; edge < 50; edge += 5) {
    const next = edge + 5;
    for (const level of [.55, 1.25]) {
      appendRail(fence, point(edge, side, level), point(next, side, level), .18, .18);
      appendRail(fence, point(side, edge, level), point(side, next, level), .18, .18);
    }
    for (const [east, north] of [[edge, side], [side, edge]]) {
      appendRail(fence, point(east - .15, north, -.1), point(east + .15, north, -.1), .31, 1.72);
    }
  }
  return { relief, ground: upload(gl, ground), fence: upload(gl, fence) };
}

function localMatrix(source: Matrix, center: Coordinate, height: number) {
  const origin = MercatorCoordinate.fromLngLat(center, height);
  const scale = origin.meterInMercatorCoordinateUnits();
  // Assemble in double precision so a meter-scale building stays stable at high zoom.
  const result = new Float32Array(16);
  for (let axis = 0; axis < 4; axis++) {
    result[axis] = source[axis] * scale;
    result[axis + 4] = source[axis + 8] * scale;
    result[axis + 8] = source[axis + 4] * scale;
    result[axis + 12] = source[axis + 12] + source[axis] * origin.x + source[axis + 4] * origin.y + source[axis + 8] * origin.z;
  }
  return result;
}

export function addFarmScene(map: MapLibre) {
  let farms: Farm[] = [];
  let gl: WebGL2RenderingContext | undefined;
  let program: WebGLProgram | undefined;
  let vao: WebGLVertexArrayObject | null = null;
  let transform: WebGLUniformLocation | null = null;
  let opacity: WebGLUniformLocation | null = null;
  const parcels = new Map<string, Parcel>();
  const buildings = new Map<string, MeshData>();
  const pending = new Set<string>();
  const controller = new AbortController();

  function request(name: string) {
    if (!gl || pending.has(name)) return;
    pending.add(name);
    void loadLandModel(gl, name, controller.signal).then((mesh) => {
      if (controller.signal.aborted) return;
      buildings.set(name, mesh);
      map.triggerRepaint();
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        console.warn(error);
      }
    });
  }

  const layer: CustomLayerInterface = {
    id: layerId,
    type: "custom",
    renderingMode: "3d",
    onAdd(_map, context) {
      if (!(context instanceof WebGL2RenderingContext)) return;
      gl = context;
      program = makeProgram(gl);
      vao = gl.createVertexArray();
      transform = gl.getUniformLocation(program, "transform");
      opacity = gl.getUniformLocation(program, "opacity");
      request("casa-finca");
    },
    render(_context, args) {
      if (!gl || !program || !vao) return;
      const context = gl;
      const terrain = map.getTerrain();
      const exaggeration = terrain?.exaggeration ?? 1;
      const bounds = map.getBounds();
      const matrix = args.defaultProjectionData.mainMatrix;
      context.useProgram(program);
      context.bindVertexArray(vao);
      context.disable(context.CULL_FACE);
      context.enable(context.BLEND);
      context.blendFunc(context.ONE, context.ONE_MINUS_SRC_ALPHA);
      context.enable(context.DEPTH_TEST);
      context.depthFunc(context.LEQUAL);
      function draw(mesh: Geometry, center: Coordinate, elevation: number, alpha = 1) {
        context.uniformMatrix4fv(transform, false, localMatrix(matrix, center, elevation));
        context.uniform1f(opacity, alpha);
        context.depthMask(alpha === 1);
        context.bindBuffer(context.ARRAY_BUFFER, mesh.buffer);
        for (let attribute = 0; attribute < 3; attribute++) {
          context.enableVertexAttribArray(attribute);
          context.vertexAttribPointer(attribute, 3, context.FLOAT, false, 36, attribute * 12);
        }
        context.drawArrays(context.TRIANGLES, 0, mesh.vertices);
      }
      for (const farm of farms) {
        let parcel = parcels.get(farm.id);
        if (!parcel) {
          if (!farm.relief && !bounds.contains(farm.center)) continue;
          const relief = farm.relief ?? readFarmRelief(map, farm.center);
          if (!relief) continue;
          parcel = parcelGeometry(context, relief, exaggeration);
          parcels.set(farm.id, parcel);
        }
        const base = reliefHeight(parcel.relief, 0, 0) * exaggeration;
        draw(parcel.ground, farm.center, base, .24);
        draw(parcel.fence, farm.center, base);
        const house = buildings.get("casa-finca");
        if (house) draw(house, farm.center, base + .15);
        for (const building of farm.structures ?? []) {
          const spec = livestock.find((item) => item.id === building.kind);
          if (!spec) continue;
          const mesh = buildings.get(spec.model);
          const elevation = map.queryTerrainElevation(building.location);
          if (mesh && elevation !== null) draw(mesh, building.location, elevation + .16);
        }
      }
      context.depthMask(true);
      context.bindVertexArray(null);
    },
    onRemove() {
      controller.abort();
      if (!gl) return;
      for (const parcel of parcels.values()) {
        gl.deleteBuffer(parcel.ground.buffer);
        gl.deleteBuffer(parcel.fence.buffer);
      }
      for (const model of buildings.values()) gl.deleteBuffer(model.buffer);
      if (vao) gl.deleteVertexArray(vao);
      if (program) gl.deleteProgram(program);
    },
  };
  map.addLayer(layer);
  return {
    update(next: Farm[]) {
      farms = next;
      for (const farm of farms) for (const building of farm.structures ?? []) {
        const spec = livestock.find((item) => item.id === building.kind);
        if (spec) request(spec.model);
      }
      map.triggerRepaint();
    },
    dispose() {
      if (map.getLayer(layerId)) map.removeLayer(layerId);
    },
  };
}
