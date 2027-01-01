import {
  type BufferGeometry, BoxGeometry, BufferAttribute, Color, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, LOD, Matrix4, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, PointLight, Quaternion,
  ShaderMaterial, TorusGeometry, Vector3, AdditiveBlending, DoubleSide, SphereGeometry, type Material,
Vector4,
} from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { groundHeight, type Island, shoreline } from "./islands-data";
import type { Materials } from "./materials";
import { fbm, noise, random, ridged } from "./noise";
import type { Quality } from "./quality";

export const shared = {
  /** Centre and size, in pixels, of the part of the picture that must not be hidden, and how far away it is. */
  peek: { value: new Vector4(0, 0, 1, 0) }, time: { value: 0 }, wind: { value: 1 }, wet: { value: 0 } };

/** Sand, grass and rock chosen by height and steepness, with relief from the shared rock texture. */
export function terrainMaterial(m: Materials) {
  const material = new MeshStandardMaterial({ roughness: 1 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { noiseMap: { value: m.noise }, rockMap: { value: m.rockNormal }, time: shared.time, wet: shared.wet });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWorld; varying vec3 vUp;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWorld = (modelMatrix * vec4(position, 1.)).xyz; vUp = normal;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWorld; varying vec3 vUp; uniform sampler2D noiseMap, rockMap; uniform float time, wet; float landRough;")
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        vec3 big = texture2D(noiseMap, vWorld.xz * .009).rgb;
        vec3 mid = texture2D(noiseMap, vWorld.xz * .06).rgb;
        vec3 tiny = texture2D(noiseMap, vWorld.xz * .55).rgb;
        vec3 grit = texture2D(noiseMap, vWorld.xz * 2.7).rgb;
        vec3 side = texture2D(noiseMap, vec2(vWorld.x + vWorld.z, vWorld.y * 1.7) * .05).rgb;
        float steep = 1. - vUp.y;
        float rock = smoothstep(.17, .36, steep + (mid.g - .5) * .2);
        float grass = smoothstep(1.9, 3.6, vWorld.y + (mid.r - .5) * 3.) * (1. - rock);
        vec3 sandC = mix(vec3(.50, .40, .28), vec3(.70, .60, .44), tiny.r * .5 + big.r * .3 + grit.b * .2) * (.84 + grit.b * .3);
        vec3 grassC = mix(vec3(.06, .075, .028), vec3(.19, .19, .075), mid.g * .5 + tiny.g * .3 + grit.g * .2) * (.7 + grit.b * .6);
        grassC = mix(grassC, vec3(.27, .2, .11), smoothstep(.62, .8, big.g) * .7);
        vec3 rockC = mix(vec3(.13, .12, .11), vec3(.40, .36, .30), side.r * .45 + tiny.b * .3 + grit.r * .25);
        rockC = mix(rockC, vec3(.13, .17, .07), smoothstep(.55, .75, mid.b) * .5 * (1. - smoothstep(.5, .8, steep)));
        vec3 land = mix(mix(sandC, grassC, grass), rockC, rock);
        // The tide leaves a dark, shiny band.
        float tide = smoothstep(1.15, .15, vWorld.y + (mid.r - .5) * .7);
        land *= mix(1., .5, max(tide, wet * .55));
        landRough = mix(mix(.96, .9, rock), .32, max(tide * (1. - rock * .4), wet * .6));
        if (vWorld.y < .1) {
          float a = texture2D(noiseMap, vWorld.xz * .07 + time * .013).r, b = texture2D(noiseMap, vWorld.xz * .08 - time * .011).g;
          land *= .75 + pow(clamp(1.3 - abs(a - b) * 5., 0., 1.4), 4.) * .6;
        }
        diffuseColor.rgb = land;`,
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = landRough;")
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `
        vec3 rn = mix(texture2D(rockMap, vWorld.xz * .13).xyz, texture2D(rockMap, vec2(vWorld.x + vWorld.z, vWorld.y) * .1).xyz, rock) * 2. - 1.;
        vec3 fine = texture2D(rockMap, vWorld.xz * .7).xyz * 2. - 1.;
        vec3 bumped = normalize(vUp + vec3(rn.x, 0., rn.y) * mix(.28, .95, rock) + vec3(fine.x, 0., fine.y) * .3 + (texture2D(rockMap, vWorld.xz * 2.9).xzy * 2. - 1.) * vec3(.22, 0., .22));
        normal = normalize((viewMatrix * vec4(bumped, 0.)).xyz);`,
      );
  };
  return material;
}

/** Bends plants in the wind, more at the tips. */
export function sway(material: MeshStandardMaterial, amount: number): MeshStandardMaterial {
  const before = material.onBeforeCompile;
  const m = material.clone();
  m.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, { time: shared.time, wind: shared.wind });
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float time, wind;").replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
       #ifdef USE_INSTANCING
         float phase = instanceMatrix[3].x * .07 + instanceMatrix[3].z * .09;
         float bend = max(position.y, 0.) + length(position.xz) * .35;
         transformed.x += (sin(time * 1.3 + phase) * .6 + sin(time * 3.7 + phase * 3. + position.y) * .22 + .35) * bend * ${amount.toFixed(3)} * wind;
         transformed.z += cos(time * 1.1 + phase * 1.7) * bend * ${(amount * 0.6).toFixed(3)} * wind;
       #endif`,
    );
  };
  return m;
}

export function palm(seed: number): { trunk: BufferGeometry; crown: BufferGeometry } {
  const r = random(seed);
  const height = 8 + r() * 3;
  const lean = 1.4 + r() * 1.6;
  const trunk = new CylinderGeometry(0.15, 0.3, height, 9, 14, true);
  const p = trunk.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / height + 0.5;
    const ring = 1 + 0.09 * Math.sin(t * 90) + (t < 0.08 ? (0.08 - t) * 7 : 0);
    p.setXYZ(i, p.getX(i) * ring + lean * t * t, t * height, p.getZ(i) * ring);
  }
  trunk.computeVertexNormals();
  trunk.scale(1, 1, 1);
  const uv = trunk.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i) * 5);
  const fronds: BufferGeometry[] = [];
  const count = 17;
  for (let i = 0; i < count; i++) {
    const old = i > 12;
    const length = 3.3 + r() * 1.1;
    const g = new PlaneGeometry(1.7, length, 2, 7);
    const q = g.attributes.position;
    const rise = old ? -0.55 : 0.75 - (i / 13) * 0.75 + r() * 0.15;
    const droop = 0.9 + r() * 0.55;
    for (let k = 0; k < q.count; k++) {
      const x = q.getX(k);
      const t = q.getY(k) / length + 0.5;
      const along = t * length;
      q.setXYZ(k, x, along * rise - droop * t * t * 2.3 - Math.abs(x) * 0.32, along * Math.cos(rise * 0.7) * (1 - t * 0.12));
    }
    g.rotateY(i * 2.399 + r() * 0.3);
    g.translate(lean, height - 0.1, 0);
    g.computeVertexNormals();
    fronds.push(g);
  }
  return { trunk, crown: mergeGeometries(fronds) };
}

/** Leaf cards on a rounded crown. Their normals point outwards, so light wraps it like a solid mass. */
function foliage(seed: number, cards: number, w: number, h: number, base: number, size: number): BufferGeometry {
  const r = random(seed);
  const parts: BufferGeometry[] = [];
  const up = new Vector3(0, 0, 1);
  for (let i = 0; i < cards; i++) {
    const a = r() * Math.PI * 2;
    const y = r() * 1.7 - 0.7;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const n = new Vector3(Math.cos(a) * ring, y, Math.sin(a) * ring);
    const g = new PlaneGeometry(size * (0.8 + r() * 0.5), size * (0.8 + r() * 0.5));
    g.applyQuaternion(new Quaternion().setFromUnitVectors(up, n.clone().add(new Vector3(r() - 0.5, r() - 0.2, r() - 0.5)).normalize()));
    const k = 0.72 + r() * 0.3;
    g.translate(n.x * w * k, base + n.y * h * k, n.z * w * k);
    for (let v = 0; v < 4; v++) {
      const own = g.attributes.normal;
      own.setXYZ(v, n.x * 0.6 + own.getX(v) * 0.5, n.y * 0.6 + 0.3 + own.getY(v) * 0.4, n.z * 0.6 + own.getZ(v) * 0.5);
    }
    parts.push(g);
  }
  return mergeGeometries(parts);
}

export function boulder(seed: number): BufferGeometry {
  let g: BufferGeometry = new IcosahedronGeometry(1, 7);
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  g = mergeVertices(g, 1e-4);
  const p = g.attributes.position;
  const v = new Vector3();
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm(v.x * 1.4 + seed * 7 + v.z, v.y * 1.4 + seed * 3 - v.z * 0.6, 4);
    // Flattened facets read as broken stone, not as a potato.
    const cut = Math.min(1, 1.12 - Math.max(0, v.x * 0.6 + v.y * 0.5 + 0.2) * 0.4);
    const crack = ridged(v.x * 2.1 + seed * 5, v.y * 2.1 + v.z * 1.7, 3);
    v.multiplyScalar((0.62 + n * 0.7 + crack * 0.13) * cut);
    p.setXYZ(i, v.x, v.y * 0.78, v.z);
    uv[i * 2] = (v.x + v.z * 0.7) * 0.6;
    uv[i * 2 + 1] = (v.y + v.z * 0.3) * 0.6;
  }
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function column(height: number, broken: number, seed: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const shaft = new CylinderGeometry(0.62, 0.74, height, 20, 10);
  const p = shaft.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const flute = 1 - 0.07 * Math.abs(Math.sin(a * 5));
    const y = p.getY(i);
    const chip = y > height / 2 - 0.2 ? (noise(p.getX(i) * 3 + seed, p.getZ(i) * 3) - 0.5) * broken * 2.4 : 0;
    const rough = 1 + (noise(a * 3 + seed, y * 1.5) - 0.5) * 0.1;
    p.setXYZ(i, p.getX(i) * flute * rough, y + chip, p.getZ(i) * flute * rough);
  }
  shaft.translate(0, height / 2, 0);
  shaft.computeVertexNormals();
  parts.push(shaft, new BoxGeometry(1.9, 0.45, 1.9, 2, 1, 2).translate(0, 0.1, 0));
  if (broken < 0.2) parts.push(new BoxGeometry(1.8, 0.5, 1.8, 2, 1, 2).translate(0, height + 0.2, 0));
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
}

export interface IslandView {
  group: Group;
  island: Island;
  /** Where ships anchor, and which way they face. */
  anchor: Vector3;
  heading: number;
  /** Where the chest lies, and the way it opens. */
  chest: Vector3;
  chestTurn: number;
  /** Something worth looking at while the island is introduced. */
  subject: Vector3;
  /** Flames, for whoever lights them. */
  torches: Vector3[];
  /** Trunks and large rocks, for walkers to bump into. */
  solids: { x: number; z: number; r: number }[];
  update(time: number, eye: Vector3, night: number): void;
}

export function createIsland(island: Island, m: Materials, land: Material, q: Quality, avoid: (x: number, z: number) => boolean = () => false, bare = false): IslandView {
  const solids: { x: number; z: number; r: number }[] = [];
  const group = new Group();
  const r = random(island.seed * 101);
  const reach = island.radius * 1.62;

  const patch = (cells: number) => {
    const g = new PlaneGeometry(reach * 2, reach * 2, cells, cells).rotateX(-Math.PI / 2);
    const p = g.attributes.position as BufferAttribute;
    const normal = g.attributes.normal as BufferAttribute;
    const step = 1.1;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + island.x;
      const z = p.getZ(i) + island.z;
      p.setY(i, groundHeight(x, z));
      const nx = groundHeight(x - step, z) - groundHeight(x + step, z);
      const nz = groundHeight(x, z - step) - groundHeight(x, z + step);
      const l = Math.hypot(nx, 2 * step, nz);
      normal.setXYZ(i, nx / l, (2 * step) / l, nz / l);
    }
    g.computeBoundingSphere();
    const mesh = new Mesh(g, land);
    mesh.receiveShadow = true;
    mesh.castShadow = cells > 80;
    return mesh;
  };
  // Another module may bring its own ground and plants, and want only the landmarks.
  if (!bare) {
    const ground = new LOD();
    ground.addLevel(patch(q.terrain), 0);
    ground.addLevel(patch(Math.round(q.terrain / 2.6)), island.radius * 3.6);
    ground.position.set(island.x, 0, island.z);
    group.add(ground);
  }

  const shore = shoreline(island);
  const out = new Vector3(shore.out.x, 0, shore.out.z);
  const across = new Vector3(out.z, 0, -out.x);
  const chest = new Vector3(shore.x - out.x * 9, 0, shore.z - out.z * 9);
  chest.y = groundHeight(chest.x, chest.z);
  const anchor = new Vector3(shore.x + out.x * 40, 0, shore.z + out.z * 40);
  let subject = new Vector3(island.x, island.peak * 0.4, island.z);

  // ---- Plants and stones, scattered where they would grow ----
  const place = new Vector3();
  const turn = new Quaternion();
  const tip = new Quaternion();
  const scale = new Vector3();
  const upright = new Vector3(0, 1, 0);
  const scatter = (wanted: number, test: (h: number, steep: number, fromChest: number, x: number, z: number) => boolean, size: () => number, sink: number, tilt = 0.12) => {
    const found: Matrix4[] = [];
    for (let tries = 0; found.length < wanted && tries < wanted * 14; tries++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * island.radius * 1.12;
      const x = island.x + Math.cos(a) * d;
      const z = island.z + Math.sin(a) * d;
      const h = groundHeight(x, z);
      const steep = Math.hypot(groundHeight(x + 1, z) - h, groundHeight(x, z + 1) - h);
      const near = Math.hypot(x - chest.x, z - chest.z);
      if (!test(h, steep, near, x, z) || avoid(x, z)) continue;
      const s = size();
      turn.setFromAxisAngle(upright, r() * Math.PI * 2);
      tip.setFromAxisAngle(place.set(r() - 0.5, 0, r() - 0.5).normalize(), r() * tilt);
      found.push(new Matrix4().compose(place.set(x, h - sink * s, z), turn.premultiply(tip), scale.setScalar(s)));
    }
    return found;
  };
  const plant = (geometry: BufferGeometry, material: Material, spots: Matrix4[], shadow: boolean) => {
    if (!spots.length) return;
    const mesh = new InstancedMesh(geometry, material, spots.length);
    const tint = new Color();
    spots.forEach((s, i) => {
      mesh.setMatrixAt(i, s);
      const v = 0.78 + r() * 0.4;
      mesh.setColorAt(i, tint.setRGB(v * (0.95 + r() * 0.15), v, v * (0.85 + r() * 0.15)));
    });
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  };
  if (!bare) {
  const frond = sway(m.frond, 0.022);
  const leaf = sway(m.leaves, 0.02);
  const bark = sway(m.bark, 0.022);
  for (let k = 0; k < 2; k++) {
    const shape = palm(island.seed + k * 13);
    const beach = scatter(Math.round(34 * q.plants), (h, s, c) => h > 1.5 && h < 6.5 && s < 0.45 && c > 9, () => 0.8 + r() * 0.5, 0.05, 0.2);
    solids.push(...beach.map((b) => ({ x: b.elements[12], z: b.elements[14], r: 0.4 })));
    plant(shape.trunk, bark, beach, true);
    plant(shape.crown, frond, beach, true);
  }
  const treeSpots = scatter(Math.round(190 * q.plants), (h, s, c) => h > 3.6 && s < 0.85 && c > 22, () => 0.75 + r() * 0.85, 0.02);
  solids.push(...treeSpots.map((b) => ({ x: b.elements[12], z: b.elements[14], r: 0.45 })));
  plant(mergeGeometries([new CylinderGeometry(0.12, 0.3, 4.6, 7).translate(0, 2.2, 0), new CylinderGeometry(0.05, 0.12, 2.4, 5).rotateZ(0.7).translate(-0.8, 4.4, 0.1)]), bark, treeSpots, false);
  // Crowns are several uneven masses of leaf, not one ball.
  const crown = (seed: number) => {
    const n = q.level === "low" ? 13 : 30;
    return mergeGeometries([
      foliage(seed, n, 1.7, 1.05, 5.9, 1.75),
      foliage(seed + 1, n, 1.35, 0.85, 4.9, 1.6).translate(1.7, 0, 0.5),
      foliage(seed + 2, n, 1.3, 0.8, 5.3, 1.6).translate(-1.5, 0, -0.7),
      foliage(seed + 3, Math.round(n * 0.7), 0.95, 0.7, 6.9, 1.5).translate(0.3, 0, -0.4),
    ]);
  };
  const split = Math.ceil(treeSpots.length / 2);
  plant(crown(island.seed), leaf, treeSpots.slice(0, split), true);
  plant(crown(island.seed + 31), leaf, treeSpots.slice(split), true);
  plant(foliage(island.seed + 5, 13, 0.85, 0.6, 0.45, 1.3), leaf, scatter(Math.round(330 * q.plants), (h, s, c, x, z) => h > 2.3 && s < 0.9 && c > 5.5 && noise(x * 0.08, z * 0.08) > 0.38, () => 0.6 + r() * 1.1, 0.05), false);
  for (let k = 0; k < 2; k++) {
    const rocks = scatter(Math.round(46 * q.plants) + 10, (h, s, c) => h > -2.5 && c > 7 && (h < 1.3 || s > 0.5), () => 0.5 + r() * r() * 4.2, 0.25, 0.6);
    solids.push(...rocks.map((b) => ({ x: b.elements[12], z: b.elements[14], r: Math.hypot(b.elements[0], b.elements[1], b.elements[2]) * 0.85 })).filter((s) => s.r > 0.6));
    plant(boulder(island.seed + k), m.rock, rocks, true);
  }

  // The bay is seen from close by, so it gets grass, pebbles and driftwood of its own.
  const nearBay = (wanted: number, spread: number, test: (h: number) => boolean, size: () => number, sink: number, tilt: number) => {
    const found: Matrix4[] = [];
    for (let tries = 0; found.length < wanted && tries < wanted * 9; tries++) {
      const a = r() * Math.PI * 2;
      const d = 1.9 + Math.sqrt(r()) * spread;
      const x = chest.x + Math.cos(a) * d;
      const z = chest.z + Math.sin(a) * d;
      const h = groundHeight(x, z);
      if (!test(h) || noise(x * 0.35, z * 0.35) < 0.36 || avoid(x, z)) continue;
      const s = size();
      turn.setFromAxisAngle(upright, r() * Math.PI * 2);
      tip.setFromAxisAngle(place.set(r() - 0.5, 0, r() - 0.5).normalize(), r() * tilt);
      found.push(new Matrix4().compose(place.set(x, h - sink * s, z), turn.premultiply(tip), scale.setScalar(s)));
    }
    return found;
  };
  const tuft = mergeGeometries([0, 1.05, 2.1].map((a) => new PlaneGeometry(1, 0.8, 1, 2).translate(0, 0.38, 0).rotateY(a)));
  plant(tuft, sway(m.grass, 0.07), nearBay(Math.round(620 * q.plants), 32, (h) => h > 1.35, () => 0.45 + r() * 0.75, 0.05, 0.25), false);
  plant(boulder(island.seed + 7), m.rock, nearBay(Math.round(150 * q.plants), 24, (h) => h > -0.3, () => 0.04 + r() * r() * 0.32, 0.3, 1), false);

  }

  // ---- What makes each island itself ----
  const lights: PointLight[] = [];
  const torches: Vector3[] = [];
  const animated: ((time: number, night: number) => void)[] = [];
  const add = (geometry: BufferGeometry, material: Material, at: Vector3, yaw = 0, parent: Object3D = group) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.copy(at);
    mesh.rotation.y = yaw;
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const yaw = Math.atan2(out.x, out.z);
  const spot = (inland: number, sideways: number, lift = 0) => {
    const v = new Vector3(shore.x - out.x * inland + across.x * sideways, 0, shore.z - out.z * inland + across.z * sideways);
    v.y = groundHeight(v.x, v.z) + lift;
    return v;
  };
  /** Blocks keep their stones the same size whatever their shape. */
  const block = (w: number, h: number, d: number) => {
    const g = new BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    const sizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let i = 0; i < uv.count; i++) {
      const [su, sv] = sizes[Math.floor(i / 4)];
      uv.setXY(i, uv.getX(i) * su * 0.17, uv.getY(i) * sv * 0.34);
    }
    return g;
  };
  const torch = (at: Vector3) => {
    add(new CylinderGeometry(0.05, 0.07, 2.2, 8), m.bark, at.clone().setY(at.y + 1));
    add(new CylinderGeometry(0.17, 0.08, 0.26, 10), m.iron, at.clone().setY(at.y + 2.15));
    const flame = new Mesh(new SphereGeometry(0.16, 10, 8), new MeshStandardMaterial({ color: 0x000000, emissive: 0xff8a2c, emissiveIntensity: 5 }));
    flame.position.copy(at).setY(at.y + 2.42);
    flame.scale.y = 1.8;
    group.add(flame);
    torches.push(flame.position.clone());
    if (!bare && lights.length < (q.level === "low" ? 1 : 3)) {
      const light = new PointLight(0xff8b3a, 0, 26, 1.7);
      light.position.copy(flame.position);
      group.add(light);
      lights.push(light);
    }
    const seed = r() * 9;
    animated.push((t) => flame.scale.set(1 + Math.sin(t * 13 + seed) * 0.14, 1.8 + Math.sin(t * 17 + seed * 2) * 0.35, 1));
  };

  if (island.feature === "cove" || island.feature === "lexicon") {
    // Ribs of an old wreck, half sunk in the sand.
    const wreck = new Group();
    for (let i = 0; i < 9; i++)
      for (const s of [-1, 1]) {
        if (r() < 0.22) continue;
        const rib = add(new TorusGeometry(2.4 - Math.abs(i - 4) * 0.22, 0.13, 6, 12, Math.PI * (0.32 + r() * 0.2)), m.hullDark, new Vector3(s * 0.15, 0.2, i * 1.5 - 6), 0, wreck);
        rib.rotation.set(0, s > 0 ? 0 : Math.PI, -0.5);
      }
    add(new BoxGeometry(0.4, 0.4, 14), m.hullDark, new Vector3(0, -0.1, 0), 0, wreck);
    const at = spot(5, 24, -0.2);
    wreck.position.copy(at);
    wreck.rotation.set(0.05, yaw + 1.1, 0.24);
    group.add(wreck);
  }
  if (island.feature === "falls" || island.feature === "lexicon") {
    const base = spot(46, -16);
    const height = 31;
    const cliff = new Group();
    for (let i = 0; i < 15; i++) {
      const rock = add(boulder(60 + i), m.rock, new Vector3((i % 5) * 5.4 - 10.8 + r() * 2, Math.floor(i / 5) * 8.4 + 1, -4 - Math.floor(i / 5) * 1.8 - r() * 2), r() * 6, cliff);
      rock.scale.set(5.6, 6.6, 4.6);
    }
    const water = new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide,
      uniforms: { time: shared.time, noiseMap: { value: m.noise }, light: { value: 1 } },
      vertexShader: "varying vec2 v; varying float vz; void main(){ v = uv; vec3 p = position; vec4 e = modelViewMatrix * vec4(p, 1.); vz = -e.z; gl_Position = projectionMatrix * e; }",
      fragmentShader: `varying vec2 v; varying float vz; uniform float time, light; uniform sampler2D noiseMap;
        void main(){ float fall = 1. - v.y; float speed = time * .42;
          float a = texture2D(noiseMap, vec2(v.x * 1.1, v.y * .32 + speed * (.8 + fall * .3))).r;
          float b = texture2D(noiseMap, vec2(v.x * 2.9 + .3, v.y * .6 + speed * 1.5)).g;
          float strands = smoothstep(.3, .78, a * .6 + b * .5);
          float edge = smoothstep(0., .16 + b * .12, v.x) * smoothstep(1., .84 - a * .12, v.x);
          gl_FragColor = vec4(mix(vec3(.38, .52, .54), vec3(.93, .97, .98), strands) * light, edge * (.45 + strands * .5) * smoothstep(1.02, .93, v.y) * (1. - smoothstep(170., 480., vz) * .93));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const ribbon = new PlaneGeometry(6.4, height, 6, 24);
    const p = ribbon.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) / height + 0.5;
      p.setZ(i, (1 - t) ** 0.6 * 4.2 + Math.cos(p.getX(i) * 0.35) * 0.7);
    }
    const fall = new Mesh(ribbon, water);
    fall.position.set(0, height / 2 - 8, 0.6);
    cliff.add(fall);
    animated.push((_, night) => (water.uniforms.light.value = 1 - night * 0.72));
    cliff.position.copy(base).y -= 1;
    cliff.rotation.y = yaw;
    group.add(cliff);
    if (island.feature === "falls") subject = base.clone().setY(base.y + 13);
    cliff.userData.mist = base;
    group.userData.mist = base.clone().addScaledVector(out, 5).setY(base.y + 1);
  }
  if (island.feature === "temple" || island.feature === "lexicon") {
    const centre = spot(island.feature === "temple" ? 34 : 30, island.feature === "temple" ? 0 : 20);
    const temple = new Group();
    temple.position.copy(centre).y -= 0.6;
    temple.rotation.y = yaw;
    for (let i = 0; i < 4; i++) add(block(19 - i * 1.5, 0.75, 15 - i * 1.5), m.stone, new Vector3(0, i * 0.7, 0), 0, temple);
    for (let i = 0; i < 5; i++)
      for (const z of [-4.4, 4.4]) {
        const broken = r();
        const tall = broken > 0.55 ? 6.6 : 1.6 + r() * 3.6;
        add(column(tall, broken > 0.55 ? 0.1 : 0.9, i + z), m.stone, new Vector3(i * 3.3 - 6.6, 2.5, z), r(), temple);
        if (tall === 6.6 && i < 4 && r() > 0.35) add(block(3.5, 0.75, 1.5), m.stone, new Vector3(i * 3.3 - 4.9, 9.9, z), 0, temple).rotation.z = (r() - 0.5) * 0.05;
      }
    const altar = add(block(2.4, 3.6, 0.7), m.stone, new Vector3(0, 4.4, -1), 0, temple);
    altar.rotation.x = -0.09;
    for (let i = 0; i < 9; i++) {
      const a = r() * Math.PI * 2;
      const at = new Vector3(centre.x + Math.cos(a) * (11 + r() * 6), 0, centre.z + Math.sin(a) * (10 + r() * 6));
      at.y = groundHeight(at.x, at.z) + 0.1;
      add(block(0.9 + r() * 1.3, 0.6 + r() * 0.8, 0.9 + r()), m.stone, at, r() * 3).rotation.z = r() * 0.5;
    }
    group.add(temple);
    subject = centre.clone().setY(centre.y + 6);
    torch(spot(23, -5));
    torch(spot(23, 5));
  }
  if (island.feature === "cavern") {
    const mouth = spot(33, 4);
    const cave = new Group();
    for (let i = 0; i < 13; i++) {
      const a = (i / 12) * Math.PI;
      const rock = add(boulder(80 + i), m.rock, new Vector3(Math.cos(a) * 9.6, Math.sin(a) * 9.4 - 0.5, -r() * 1.5), r() * 6, cave);
      rock.scale.set(3.6 + r(), 3.4 + r(), 5);
    }
    for (let i = 0; i < 9; i++) add(boulder(99 + i), m.rock, new Vector3(r() * 30 - 15, 10 + r() * 5, -7 - r() * 5), r() * 6, cave).scale.set(7, 6, 6);
    const depth = new Mesh(new PlaneGeometry(17, 12), new MeshStandardMaterial({ color: 0x020202, roughness: 1 }));
    depth.position.set(0, 4, -4.6);
    cave.add(depth);
    const glow = new Mesh(
      new PlaneGeometry(17, 12),
      new ShaderMaterial({
        transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { time: shared.time },
        vertexShader: "varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
        fragmentShader: "varying vec2 v; uniform float time; void main(){ float d=length((v-vec2(.5,.22))*vec2(1.1,1.)); float f=.88+.12*sin(time*7.)*sin(time*3.1); gl_FragColor=vec4(vec3(1.,.34,.07)*pow(max(0.,1.-d*1.6),2.4)*.75*f,1.); }",
      }),
    );
    glow.position.set(0, 4, -4.4);
    cave.add(glow);
    cave.position.copy(mouth).y -= 0.8;
    cave.rotation.y = yaw;
    group.add(cave);
    subject = mouth.clone().setY(mouth.y + 5);
    torch(spot(23, -3));
    torch(spot(23, 10));
    torch(spot(12, 7));
  }

  return {
    group,
    island,
    solids,
    anchor,
    heading: Math.atan2(across.x, across.z),
    chest,
    chestTurn: yaw,
    subject,
    torches,
    update(time, eye, night) {
      const far = Math.hypot(eye.x - island.x, eye.z - island.z);
      group.visible = far < 1500;
      if (far > 420) return;
      animated.forEach((step) => step(time, night));
      lights.forEach((l, i) => (l.intensity = (18 + night * 60) * (0.85 + 0.15 * Math.sin(time * 11 + i * 4))));
    },
  };
}
