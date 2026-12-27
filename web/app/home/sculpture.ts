import { BufferAttribute, BufferGeometry, CanvasTexture, DataTexture, InstancedBufferAttribute, InstancedMesh, LinearFilter, LinearMipmapLinearFilter,
  LinearSRGBColorSpace, Matrix4, Mesh, NoColorSpace, OrthographicCamera, RGBAFormat, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderer, type Texture } from 'three';
import { blocks, cutMany, cutOne } from './lattice';
import { COLUMNS, DEPTH, LOGO, ROWS } from './size';
import { isTall, viewAt, wholeAt } from './timeline';

/** The logo's own shapes, read from its file. The first one is the paper inside the mark. */
export type LogoShape = { colour: string; points: number[] };
/** The part of the logo's own coordinates that the 58 by 58 blocks cover. */
export const LOGO_BOX = [297, 311, 660] as const;

const COUNT = blocks.length / 10;
/** The floor lies this many blocks below the middle of the sculpture. */
const FLOOR = -15;

const blockVertex = /* glsl */ `
  uniform float uClose, uScatter, uClock, uIdle, uWhole;
  uniform vec3 uToward;
  attribute vec3 aFrom, aDrift;
  attribute vec2 aTo;
  attribute vec4 aSeed; // delay, landing, height of the path, tone
  attribute float aFace;
  varying vec2 vAt;
  varying float vTone;
  flat varying int vFace;
  void main() {
    float leave = .3 * aSeed.x;
    float k = smoothstep(leave, leave + .54 + .16 * aSeed.y, uClose);
    // Each block grows to its full size as it lands, so the gaps close one by one and never as a grid of lines.
    float size = mix(.953, 1.003, smoothstep(.72, 1., k));
    // The view keeps turning and arrives from behind, so the blocks turn with it by half a circle on their way.
    vec3 at = mix(aFrom, vec3(aTo.x, 0., aTo.y), k);
    float ca = cos(3.14159265 * k), sa = sin(3.14159265 * k);
    at.xz = vec2(at.x * ca - at.z * sa, at.x * sa + at.z * ca);
    float loose = 4. * k * (1. - k);
    at += aDrift * (uScatter + .8 * loose);
    at.y += loose * (aSeed.z - .4) * 9.;
    // Every block breathes with its own rhythm of 5 to 9 seconds. While a shape is whole, only along the line of sight.
    float pace = 6.2832 / (5. + 4. * aSeed.z), phase = 6.2832 * aSeed.w + 9. * aSeed.x;
    vec3 breath = .25 * vec3(sin(uClock * pace + phase), sin(uClock * pace * .83 + phase * 2.1), cos(uClock * pace * 1.09 + phase * 1.7));
    at += uIdle * mix(breath, uToward * dot(breath, uToward), uWhole);
    vec3 local = position * size;
    int face = int(aFace + .5);
    vec3 piece = aFrom + local;
    vec2 tile = aTo - local.xz;
    vAt = face == 0 || face == 4 ? vec2(piece.x / ${COLUMNS}., piece.y / ${ROWS}.) + .5
      : face == 3 ? vec2(tile.x, -tile.y) / ${LOGO}. + .5
      : vec2(piece.z / ${DEPTH}., piece.y / ${ROWS}.) + .5;
    vFace = face;
    vTone = aSeed.w;
    gl_Position = projectionMatrix * viewMatrix * vec4(at + local, 1.);
  }`;
const blockFragment = /* glsl */ `
  uniform sampler2D uMany, uOne, uLogo;
  uniform vec2 uPicture;
  uniform float uClock, uIdle, uWhole;
  varying vec2 vAt;
  varying float vTone;
  flat varying int vFace;
  void main() {
    vec2 dx = dFdx(vAt), dy = dFdy(vAt);
    vec4 logo = textureGrad(uLogo, vAt, dx, dy);
    bool front = vFace == 0 || vFace == 4;
    float shape = front ? textureGrad(uMany, vAt, dx, dy).r : vFace == 3 ? logo.a : textureGrad(uOne, vAt, dx, dy).r;
    float cover = clamp((shape - .5) / max(fwidth(shape), .02) + .5, 0., 1.);
    if (cover < .05) discard;
    vec3 colour = front ? mix(vec3(.008, .262, .87), vec3(.04, .31, .93), vTone)
      : vFace == 3 ? logo.rgb : mix(vec3(.067, .067, .11), vec3(.115, .113, .172), vTone);
    // A slow wave of light, only over a whole shape.
    vec2 p = gl_FragCoord.xy / uPicture;
    float wave = (p.x + p.y * .35) - (fract(uClock / 7.5) * 2.1 - .4);
    colour = mix(colour, vec3(1., .98, .94), .2 * uIdle * uWhole * exp(-wave * wave * 60.));
    gl_FragColor = vec4(colour, cover);
  }`;

const roomVertex = /* glsl */ `
  void main() { gl_Position = vec4(position.xy, 0., 1.); }`;
const roomFragment = /* glsl */ `
  uniform vec2 uSize;   // the picture in CSS pixels
  uniform vec4 uShadow; // middle x and y, half width and half height
  uniform float uRatio, uEdge, uSlide, uRoom;
  const vec3 paper = vec3(.996, .961, .906), wall = vec3(.988, .949, .886), floorNear = vec3(.986, .943, .874), floorFar = vec3(.945, .886, .796), sun = vec3(1., .984, .953);
  void main() {
    vec2 p = vec2(gl_FragCoord.x, uSize.y * uRatio - gl_FragCoord.y) / uRatio;
    float below = smoothstep(-.6, .6, p.y - uEdge);
    vec3 colour = mix(wall, mix(floorFar, floorNear, clamp((p.y - uEdge) / max(uSize.y - uEdge, 1.), 0., 1.)), below);
    // Light through tall windows: flat bands, all with the same slope.
    float pitch = max(uSize.x * .26, 230.);
    float band = fract((p.x + p.y * .51 + uSlide) / pitch);
    float soft = 1.5 / pitch;
    float light = smoothstep(0., soft, band) * (1. - smoothstep(.62, .62 + soft, band));
    colour = mix(colour, sun, light * mix(.55, .42, below));
    vec2 q = (p - uShadow.xy) / uShadow.zw;
    float shade = 1. - smoothstep(0., 1., length(q));
    colour = mix(colour, vec3(.42, .25, .14), shade * shade * .34);
    colour = mix(paper, colour, uRoom);
    gl_FragColor = vec4(colour, 1.);
  }`;

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) throw new Error('No canvas');
  return pen;
}
function finish<T extends Texture>(texture: T, renderer: WebGLRenderer) {
  texture.colorSpace = NoColorSpace;
  texture.minFilter = LinearMipmapLinearFilter; texture.magFilter = LinearFilter; texture.generateMipmaps = true;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  texture.needsUpdate = true;
  return texture;
}
/** One word, white on black. Whole cells first, then the cells that the outline cuts. */
function wordTexture(cells: Set<number>, cut: Record<number, number[][]>, columns: number, cell: number, renderer: WebGLRenderer) {
  const pen = surface(columns * cell, ROWS * cell);
  pen.fillStyle = '#000'; pen.fillRect(0, 0, columns * cell, ROWS * cell);
  pen.fillStyle = '#fff';
  for (const key of cells) {
    const x = key % 100, y = Math.floor(key / 100), pieces = cut[key];
    if (!pieces) { pen.fillRect(x * cell, y * cell, cell, cell); continue; }
    for (const piece of pieces) {
      if (!piece.length) { pen.fillRect(x * cell, y * cell, cell, cell); continue; }
      pen.beginPath();
      for (let i = 0; i < piece.length; i += 2) pen.lineTo((x + .5 + piece[i] / 200) * cell, (y + .5 + piece[i + 1] / 200) * cell);
      pen.closePath(); pen.fill();
    }
  }
  return finish(new CanvasTexture(pen.canvas), renderer);
}
/** The logo's colours, with its outline in the alpha channel. The colours run past the outline, so no edge turns dark. */
function logoTexture(shapes: LogoShape[], cell: number, renderer: WebGLRenderer) {
  const size = LOGO * cell, ratio = size / LOGO_BOX[2], colours = surface(size, size), outline = surface(size, size), [paper, ...parts] = shapes;
  for (const pen of [colours, outline]) { pen.scale(ratio, ratio); pen.translate(-LOGO_BOX[0], -LOGO_BOX[1]); pen.lineJoin = 'round'; }
  const draw = (pen: CanvasRenderingContext2D, list: LogoShape[], line: number, only?: string) => {
    for (const { colour, points } of list) {
      pen.beginPath();
      for (let i = 0; i < points.length; i += 2) pen.lineTo(points[i], points[i + 1]);
      pen.closePath(); pen.fillStyle = pen.strokeStyle = only ?? colour; pen.lineWidth = line; pen.fill(); pen.stroke();
    }
  };
  draw(colours, parts, 26); draw(colours, [paper, ...parts], .6); draw(outline, parts, .6, '#fff');
  const picture = colours.getImageData(0, 0, size, size), mask = outline.getImageData(0, 0, size, size).data;
  // The first row of a data texture is at the bottom.
  const flipped = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const from = (y * size + x) * 4, to = ((size - 1 - y) * size + x) * 4;
    flipped[to] = picture.data[from]; flipped[to + 1] = picture.data[from + 1]; flipped[to + 2] = picture.data[from + 2]; flipped[to + 3] = mask[from + 3];
  }
  return finish(new DataTexture(flipped, size, size, RGBAFormat), renderer);
}

/** All faces of one block except the bottom, which nobody sees. */
function blockGeometry() {
  const h = .5, faces = [
    [[-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h]],
    [[-h, -h, -h], [-h, -h, h], [-h, h, h], [-h, h, -h]],
    [[h, -h, h], [h, -h, -h], [h, h, -h], [h, h, h]],
    [[-h, h, h], [h, h, h], [h, h, -h], [-h, h, -h]],
    [[h, -h, -h], [-h, -h, -h], [-h, h, -h], [h, h, -h]],
  ];
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(faces.flat(2)), 3));
  geometry.setAttribute('aFace', new BufferAttribute(new Float32Array(faces.flatMap((_, i) => [i, i, i, i])), 1));
  geometry.setIndex(faces.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map(n => n + i * 4)));
  return geometry;
}
/** The same numbers on every visit, so the cloud is always the same cloud. */
function dice(seed: number) {
  return () => { seed = seed + 0x6d2b79f5 | 0; let n = Math.imul(seed ^ seed >>> 15, 1 | seed); n = n + Math.imul(n ^ n >>> 7, 61 | n) ^ n; return ((n ^ n >>> 14) >>> 0) / 4294967296; };
}

export type Sculpture = {
  resize: (width: number, height: number, ratio: number) => void;
  /** `idle` is how strong the small movements are, from 0 to 1. */
  draw: (scrolled: number, opening: number, clock?: number, idle?: number, mouse?: { x: number; y: number }) => void;
  dispose: () => void;
};
/** Draws the whole scene in two calls: the room, then all blocks. Throws when the browser has no WebGL 2. */
export async function createSculpture(canvas: HTMLCanvasElement, shapes: LogoShape[], sharpness: number): Promise<Sculpture> {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' });
  // Every colour below is already the final screen colour.
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.autoClear = false;
  const many = new Set<number>(), one = new Set<number>();
  const from = new Float32Array(COUNT * 3), to = new Float32Array(COUNT * 2), drift = new Float32Array(COUNT * 3), seed = new Float32Array(COUNT * 4), roll = dice(1953);
  for (let i = 0; i < COUNT; i++) {
    const [x, y, z, u, v] = [0, 2, 4, 6, 8].map(n => Number(blocks.slice(i * 10 + n, i * 10 + n + 2)));
    many.add(x + 100 * y); one.add(z + 100 * y);
    from.set([x - COLUMNS / 2 + .5, ROWS / 2 - y - .5, z - DEPTH / 2 + .5], i * 3);
    to.set([u - LOGO / 2 + .5, v - LOGO / 2 + .5], i * 2);
    // Most blocks move a little and a few move far, so the edge of the cloud is loose.
    const angle = roll() * Math.PI * 2, rise = roll() * 2 - 1, flat = Math.sqrt(1 - rise * rise), far = 1.1 + 5.5 * roll() ** 4;
    drift.set([Math.cos(angle) * flat * far, rise * far, Math.sin(angle) * flat * far], i * 3);
    const middle = Math.hypot(u - LOGO / 2, v - LOGO / 2) / 42;
    seed.set([.45 * middle + .55 * roll(), roll(), roll(), roll()], i * 4);
  }
  const textures = [wordTexture(many, cutMany, COLUMNS, sharpness, renderer), wordTexture(one, cutOne, DEPTH, sharpness, renderer), logoTexture(shapes, Math.min(sharpness, 32), renderer)];
  const geometry = blockGeometry();
  geometry.setAttribute('aFrom', new InstancedBufferAttribute(from, 3));
  geometry.setAttribute('aTo', new InstancedBufferAttribute(to, 2));
  geometry.setAttribute('aDrift', new InstancedBufferAttribute(drift, 3));
  geometry.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4));
  const material = new ShaderMaterial({ vertexShader: blockVertex, fragmentShader: blockFragment, alphaToCoverage: true,
    uniforms: { uClose: { value: 0 }, uScatter: { value: 0 }, uClock: { value: 0 }, uIdle: { value: 0 }, uWhole: { value: 0 }, uToward: { value: new Vector3() }, uPicture: { value: new Vector2(1, 1) }, uMany: { value: textures[0] }, uOne: { value: textures[1] }, uLogo: { value: textures[2] } } });
  const mesh = new InstancedMesh(geometry, material, COUNT);
  mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 1;

  const sheet = new BufferGeometry();
  sheet.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const room = new ShaderMaterial({ vertexShader: roomVertex, fragmentShader: roomFragment, depthTest: false, depthWrite: false,
    uniforms: { uSize: { value: new Vector2() }, uShadow: { value: new Vector4() }, uRatio: { value: 1 }, uEdge: { value: 0 }, uSlide: { value: 0 }, uRoom: { value: 1 } } });
  const backdrop = new Mesh(sheet, room);
  backdrop.frustumCulled = false; backdrop.matrixAutoUpdate = false;

  const scene = new Scene(), camera = new OrthographicCamera(-1, 1, 1, -1, 1, 600);
  scene.add(backdrop, mesh);
  camera.matrixAutoUpdate = false;
  const right = new Vector3(), up = new Vector3(), toward = new Vector3(), basis = new Matrix4();
  let width = 1, height = 1;

  function place(scrolled: number, opening: number, clock: number, idle: number, mouse: { x: number; y: number }) {
    // The whole cloud sways by about one degree. A whole word almost stands still.
    const whole = wholeAt(scrolled), free = idle * (1 - .8 * whole);
    const { turn, tilt, scale, x, y, scatter, close, room: visible } = viewAt(scrolled, width, height, opening,
      free * (1.1 * Math.sin(clock * .57) + 2 * mouse.x), free * (.5 * Math.sin(clock * .41 + 1) + 1.2 * mouse.y));
    const ca = Math.cos(turn), sa = Math.sin(turn), ce = Math.cos(tilt), se = Math.sin(tilt);
    // The axes of the view, written out. Looking straight down has no sideways jump this way.
    right.set(ca, 0, sa); up.set(sa * se, ce, -ca * se); toward.set(-sa * ce, se, ca * ce);
    camera.matrix.copy(basis.makeBasis(right, up, toward).setPosition(toward.x * 300, toward.y * 300, toward.z * 300));
    camera.matrixWorldNeedsUpdate = true;
    camera.left = -x / scale; camera.right = (width - x) / scale; camera.top = y / scale; camera.bottom = (y - height) / scale;
    camera.updateProjectionMatrix();
    const u = material.uniforms;
    u.uClose.value = close; u.uScatter.value = scatter; u.uClock.value = clock; u.uIdle.value = idle; u.uWhole.value = whole; u.uToward.value.copy(toward);
    const ground = y - ce * scale * FLOOR, { uniforms } = room;
    uniforms.uEdge.value = ground - 55 * se * scale;
    uniforms.uSlide.value = turn * scale * 9;
    uniforms.uRoom.value = visible;
    const reach = (Math.abs(ca) * COLUMNS + Math.abs(sa) * DEPTH) * .56 * scale;
    uniforms.uShadow.value.set(x, ground + se * scale * 2, reach, Math.max(reach * (.055 + .62 * se), 1));
  }
  const draw: Sculpture['draw'] = (scrolled, opening, clock = 0, idle = 0, mouse = { x: 0, y: 0 }) => { place(scrolled, opening, clock, idle, mouse); renderer.clear(); renderer.render(scene, camera); };
  const dispose = () => {
    for (const item of [...textures, geometry, sheet, material, room, mesh]) item.dispose();
    renderer.dispose(); renderer.forceContextLoss();
  };
  try { await renderer.compileAsync(scene, camera); } catch (error) { dispose(); throw error; }
  return { draw, dispose, resize(w, h, ratio) {
    width = w; height = h;
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    material.uniforms.uPicture.value.set(canvas.width, canvas.height); room.uniforms.uSize.value.set(w, h); room.uniforms.uRatio.value = canvas.height / h;
  } };
}
/** How many pixels of the word textures belong to one block, so a word is as sharp as the screen. */
export const sharpnessFor = (width: number, height: number, ratio: number) => {
  const { scale } = viewAt(.2, width, height);
  return Math.max(16, Math.min(isTall(width, height) ? 32 : 48, Math.ceil(scale * ratio / 8) * 8));
};
