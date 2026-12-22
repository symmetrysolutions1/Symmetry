// Renders the uncompressed GLB assets bundled with Explore. The assets use identity node transforms.
const catalog = {
  "noaa-20": {
    "view": [
      0.49,
      0.95,
      0.57
    ],
    "bounds": {
      "min": [
        -0.943396338523077,
        -1.085,
        -1.1798853637641273
      ],
      "max": [
        6.2475000000000005,
        1.5,
        1.6156690048148798
      ]
    }
  },
  "sentinel-2": {
    "view": [
      0.39,
      0.97,
      0.62
    ],
    "bounds": {
      "min": [
        -1.0433855479320844,
        -1.2397428810162934,
        -1.4733356963135276
      ],
      "max": [
        5.9593143534702016,
        1.5234565320427398,
        2.006343312199407
      ]
    }
  },
  "sentinel-1": {
    "view": [
      0.35,
      1,
      0.45
    ],
    "bounds": {
      "min": [
        -6.1225000000000005,
        -0.9006196892639264,
        -0.5878829096934605
      ],
      "max": [
        6.1225000000000005,
        1.4522594135212443,
        1.002860128508375
      ]
    }
  },
  "noaa-21": {
    "view": [
      0.4,
      1,
      -0.51
    ],
    "bounds": {
      "min": [
        -1.126361389069093,
        -1.413128554370492,
        -1.7956662372493581
      ],
      "max": [
        6.631915212602591,
        1.5360172753221892,
        1.8513155704022082
      ]
    }
  },
  "aqua": {
    "view": [
      0.46,
      0.94,
      0.57
    ],
    "bounds": {
      "min": [
        -0.9739057893015386,
        -1.155,
        -1.2579928479885378
      ],
      "max": [
        6.4775,
        1.6800000000000002,
        1.7006690048148798
      ]
    }
  },
  "suomi-npp": {
    "view": [
      0.51,
      1,
      -0.49
    ],
    "bounds": {
      "min": [
        -5.157500000000001,
        -1.422403473458921,
        -1.935
      ],
      "max": [
        1.1365,
        1.1194903075422513,
        1.756387
      ]
    }
  },
  "goes-19": {
    "view": [
      0.29,
      1,
      0.25
    ],
    "bounds": {
      "min": [
        -6.437308027507408,
        -3.076561420101342,
        -0.8325943991923427
      ],
      "max": [
        1.8409152732660536,
        2.7940545956900387,
        0.9709993290046253
      ]
    }
  },
  "gpm-core": {
    "view": [
      0.31,
      0.97,
      0.57
    ],
    "bounds": {
      "min": [
        -5.2125,
        -1.780434735713081,
        -1.3992523561024153
      ],
      "max": [
        3.423289393040529,
        2.778097388068409,
        1.2020537731749423
      ]
    }
  },
  "terra": {
    "view": [
      0.42,
      1,
      0.24
    ],
    "bounds": {
      "min": [
        -0.9715014777351095,
        -1.89,
        -0.9710000000000001
      ],
      "max": [
        5.539731126629816,
        1.9,
        1.0361852365316013
      ]
    }
  },

};

const $=id=>document.getElementById(id);
const canvas=$('scene');
const gl=canvas.getContext('webgl2',{alpha:true,antialias:true});
const norm=a=>{const n=Math.hypot(...a);return a.map(x=>x/n)};
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
let model, program, buffers=[], meshes=[], zoom=1, yaw=0, pitch=0, center, radius, frame=0;
const pointers=new Map();

function makeProgram(){
  const vertex=`#version 300 es
  in vec3 p;
  in vec3 n;
  in vec4 color;
  uniform vec3 right, up, back, center;
  uniform vec3 scale;
  out vec3 normal;
  out vec3 shade;
  void main(){
    vec3 point=p-center;
    gl_Position=vec4(dot(point,right)*scale.x,dot(point,up)*scale.y,-dot(point,back)*scale.z,1.0);
    normal=vec3(dot(n,right),dot(n,up),dot(n,back));
    shade=color.rgb;
  }`;
  const fragment=`#version 300 es
  precision highp float;
  in vec3 normal;
  in vec3 shade;
  uniform vec3 base;
  uniform float metal, rough;
  out vec4 paint;
  void main(){
    vec3 n=normalize(normal);
    vec3 key=normalize(vec3(-.49,.70,.58));
    vec3 fill=normalize(vec3(.66,.18,.53));
    vec3 rim=normalize(vec3(.63,.47,-.52));
    float k=max(dot(n,key),0.);
    float f=max(dot(n,fill),0.);
    float r=max(dot(n,rim),0.);
    float sky=.27+max(n.y,0.)*.18+max(n.z,0.)*.075;
    vec3 surface=base*shade;
    vec3 c=surface*(vec3(sky*.89,sky,sky*1.15)+vec3(.92,.86,.77)*k+vec3(.17,.23,.31)*f+vec3(.26,.34,.47)*r);
    float shine=pow(max(dot(n,normalize(key+vec3(0.,0.,1.))),0.),mix(48.,8.,rough));
    c+=mix(vec3(.30),surface,metal*.65)*shine*(.37+metal*.53);
    paint=vec4(pow(clamp(c,0.,1.),vec3(.4545)),1.);
  }`;
  function compile(kind,src){
    const shader=gl.createShader(kind);gl.shaderSource(shader,src);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const pr=gl.createProgram();
  gl.attachShader(pr,compile(gl.VERTEX_SHADER,vertex));gl.attachShader(pr,compile(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(pr);
  if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(pr));
  gl.useProgram(pr);
  const attrib=Object.fromEntries(['p','n','color'].map(n=>[n,gl.getAttribLocation(pr,n)]));
  const uniform=Object.fromEntries(['right','up','back','center','scale','base','metal','rough'].map(n=>[n,gl.getUniformLocation(pr,n)]));
  gl.enable(gl.DEPTH_TEST);
  return {attrib,uniform};
}
function parse(bytes){
  const dv=new DataView(bytes.buffer);
  const length=dv.getUint32(12,true);
  const json=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+length)));
  return {json,bin:bytes.subarray(28+length)};
}
function upload(bytes){
  const {json,bin}=parse(bytes);
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(const mesh of meshes)gl.deleteVertexArray(mesh.vao);
  for(const b of buffers)gl.deleteBuffer(b);
  buffers=[];
  meshes=json.meshes.flatMap(mesh=>mesh.primitives.map(p=>{
    const position=json.accessors[p.attributes.POSITION];
    if(position.min&&position.max)for(let axis=0;axis<3;axis++){
      min[axis]=Math.min(min[axis],position.min[axis]);
      max[axis]=Math.max(max[axis],position.max[axis]);
    }
    const vao=gl.createVertexArray();gl.bindVertexArray(vao);
    function uploadAccessor(i,target){
      const a=json.accessors[i],v=json.bufferViews[a.bufferView],b=gl.createBuffer();
      gl.bindBuffer(target,b);
      gl.bufferData(target,bin.subarray(v.byteOffset,v.byteOffset+v.byteLength),gl.STATIC_DRAW);
      buffers.push(b);
      return a;
    }
    for(const [attr,name,size] of [['POSITION','p',3],['NORMAL','n',3],['COLOR_0','color',4]]){
      const a=uploadAccessor(p.attributes[attr],gl.ARRAY_BUFFER);
      const idx=program.attrib[name];
      gl.enableVertexAttribArray(idx);gl.vertexAttribPointer(idx,size,a.componentType,Boolean(a.normalized),0,0);
    }
    const index=uploadAccessor(p.indices,gl.ELEMENT_ARRAY_BUFFER);
    return {vao,index,mat:json.materials[p.material].pbrMetallicRoughness};
  }));
  gl.bindVertexArray(null);
  return {min,max};
}
function reset(){
  const [x,y,z]=norm(model.view);
  yaw=Math.atan2(x,y);pitch=Math.asin(z);zoom=1;
  renderSoon();
}
function render(){
  frame=0;
  if(!program||!model)return;
  const pixel=Math.min(devicePixelRatio,2);
  const w=Math.round(canvas.clientWidth*pixel),h=Math.round(canvas.clientHeight*pixel);
  if(!w||!h)return;
  if(w!==canvas.width||h!==canvas.height){canvas.width=w;canvas.height=h;}
  gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  const back=[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)];
  const right=[Math.cos(yaw),0,-Math.sin(yaw)], up=cross(back,right);
  const scale=.94*zoom/radius*Math.min(w/h,2.05);
  const u=program.uniform;
  gl.uniform3fv(u.right,right);gl.uniform3fv(u.up,up);gl.uniform3fv(u.back,back);gl.uniform3fv(u.center,center);
  gl.uniform3f(u.scale,scale*h/w,scale,.93/radius);
  for(const {vao,index,vertices,mat} of meshes){
    gl.bindVertexArray(vao);gl.uniform3fv(u.base,mat.baseColorFactor.slice(0,3));
    gl.uniform1f(u.metal,mat.metallicFactor);gl.uniform1f(u.rough,mat.roughnessFactor);
    if(index)gl.drawElements(gl.TRIANGLES,index.count,index.componentType,0);
    else gl.drawArrays(gl.TRIANGLES,0,vertices);
  }
}
function renderSoon(){if(!frame)frame=requestAnimationFrame(render);}
function turn(x,y){
  yaw=(yaw-x*.009)%(2*Math.PI);
  pitch=(pitch+y*.009)%(2*Math.PI);
  renderSoon();
}
function magnify(f){zoom=clamp(zoom*f,.46,3.8);renderSoon();}
function gap(){
  const [a,b]=pointers.values();
  return Math.hypot(a[0]-b[0],a[1]-b[1]);
}
function listeners(){
  canvas.addEventListener('pointerdown',e=>{
    pointers.set(e.pointerId,[e.clientX,e.clientY]);canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove',e=>{
    const prev=pointers.get(e.pointerId);
    if(!prev)return;
    const old=pointers.size===2?gap():0;
    pointers.set(e.pointerId,[e.clientX,e.clientY]);
    if(old>1)magnify(gap()/old);
    else if(pointers.size===1)turn(e.clientX-prev[0],e.clientY-prev[1]);
  });
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,e=>pointers.delete(e.pointerId));
  canvas.addEventListener('wheel',e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*(e.deltaMode===1?.035:.0015)));},{passive:false});
  canvas.addEventListener('keydown',e=>{
    const actions={ArrowLeft:()=>turn(-12,0),ArrowRight:()=>turn(12,0),ArrowUp:()=>turn(0,-12),ArrowDown:()=>turn(0,12),'+':()=>magnify(1.13),'=':()=>magnify(1.13),'-':()=>magnify(.885),Home:reset};
    if(actions[e.key]){e.preventDefault();actions[e.key]();}
  });
  new ResizeObserver(renderSoon).observe(canvas);
}

async function loadModel() {
  const slug = new URLSearchParams(location.search).get('modelo');
  if (!slug) {
    $('message').textContent = 'Selecciona un modelo en Explore.';
    return;
  }
  if (Object.hasOwn(catalog, slug)) {
    model = catalog[slug];
  } else {
    let landModels;
    try {
      const response = await fetch('/land/models/catalog.json');
      if (response.ok) landModels = await response.json();
    } catch {
      // The catalog is unavailable while this request is offline.
    }
    if (!Array.isArray(landModels) || !landModels.includes(slug)) {
      $('message').textContent = 'Modelo no disponible. Abre una maqueta desde Explore.';
      return;
    }
    model = { view: [0.66, 1, 0.59], directory: '/land/models/' };
  }
  const assetPath = (model.directory ?? './') + slug;
  $('poster').src = assetPath + '.png';
  $('poster').hidden = false;
  try {
    if (!gl) throw new Error('WebGL 2 no disponible');
    program = makeProgram();
    const response = await fetch(assetPath + '.glb');
    if (!response.ok) throw new Error('No se pudo cargar el modelo');
    const geometryBounds = upload(new Uint8Array(await response.arrayBuffer()));
    const bounds = model.bounds ?? geometryBounds;
    center = bounds.min.map((v,k) => (v + bounds.max[k]) / 2);
    radius = Math.hypot(...bounds.max.map((v,k) => (v - bounds.min[k]) / 2));
    canvas.hidden = false;
    listeners();
    reset();
    $('poster').hidden = true;
    $('message').hidden = true;
  } catch {
    showPoster();
  }
}

function showPoster() {
  canvas.hidden = true;
  $('poster').hidden = false;
  $('message').hidden = false;
  $('message').textContent = 'Vista previa · 3D no disponible';
}

canvas.addEventListener('webglcontextlost', showPoster);
loadModel();
