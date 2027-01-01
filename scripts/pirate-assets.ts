/**
 * Builds the scanned surfaces, trees and motion clips of Pirates of the Lost Words into public/pirates/.
 *   npx tsx scripts/pirate-assets.ts <folder>
 * The folder is only a cache: the sources are downloaded from npm into it. See public/pirates/CREDITS.md for what they are.
 * The results are committed, so this runs only when something here changes.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import sharp from "sharp";
import { Matrix4, Quaternion, Vector3 } from "three";

const CACHE = process.argv[2] ?? ".cache/pirates";
const OUT = "public/pirates";
mkdirSync(OUT, { recursive: true });
mkdirSync(CACHE, { recursive: true });
const SOURCES = { scans: "aframe-enviropacks@0.10.0", cloth: "fitout-assets@1.2.0", clips: "@nice2dev/assets-3d-games@1.1.0", leaves: "@dgreenheck/ez-tree@1.1.0" };
const from = Object.fromEntries(
  Object.entries(SOURCES).map(([key, spec]) => {
    const dir = join(CACHE, key);
    if (!existsSync(join(dir, "package"))) {
      mkdirSync(dir, { recursive: true });
      const file = execFileSync("npm", ["pack", spec, "--silent", "--pack-destination", dir]).toString().trim().split("\n").pop()!;
      execFileSync("tar", ["-xzf", join(dir, file), "-C", dir, "--no-same-owner"]);
    }
    return [key, join(dir, "package")];
  }),
) as Record<keyof typeof SOURCES, string>;

// ------------------------------------------------------------------ Surfaces

type Input = string | Buffer;
const raw = async (file: Input, size: number, channels: 1 | 3 = 3) => {
  let s = sharp(file).resize(size, size, { kernel: "lanczos3" }).removeAlpha();
  if (channels === 1) s = s.greyscale();
  const { data, info } = await s.raw().toBuffer({ resolveWithObject: true });
  // Greyscale files come back with one channel, whatever was asked for.
  if (info.channels === channels) return data;
  const out = Buffer.alloc(size * size * channels);
  for (let i = 0; i < size * size; i++) for (let c = 0; c < channels; c++) out[i * channels + c] = data[i * info.channels + Math.min(c, info.channels - 1)];
  return out;
};
interface Layer {
  color: Input;
  normal: Input;
  rough: Input;
  /** Which channel of `rough` holds roughness. */
  channel?: number;
  /** Mean colour to move the scan towards, and how much of its own contrast and hue to keep. */
  tone?: { to: [number, number, number]; contrast: number; hue: number };
  /** A second relief laid over the first. */
  over?: { normal: Input; amount: number };
  /** OpenGL normals point up in green; DirectX ones are flipped. */
  flip?: boolean;
}
async function strips(name: string, size: number, layers: Layer[], quality: number) {
  const n = layers.length;
  const color = Buffer.alloc(size * size * n * 3);
  const relief = Buffer.alloc(size * size * n * 3);
  for (const [k, l] of layers.entries()) {
    const c = await raw(l.color, size);
    const nm = await raw(l.normal, size);
    const r = await raw(l.rough, size);
    const over = l.over ? await raw(l.over.normal, size) : null;
    const mean = [0, 0, 0];
    for (let i = 0; i < c.length; i++) mean[i % 3] += c[i] / (size * size);
    const at = k * size * size * 3;
    for (let i = 0; i < size * size; i++) {
      if (l.tone) {
        const { to, contrast, hue } = l.tone;
        const light = (c[i * 3] * 0.3 + c[i * 3 + 1] * 0.59 + c[i * 3 + 2] * 0.11) / (mean[0] * 0.3 + mean[1] * 0.59 + mean[2] * 0.11);
        for (let j = 0; j < 3; j++) {
          const own = c[i * 3 + j] / mean[j];
          color[at + i * 3 + j] = Math.max(0, Math.min(255, to[j] * (1 + ((own * hue + light * (1 - hue)) - 1) * contrast)));
        }
      } else for (let j = 0; j < 3; j++) color[at + i * 3 + j] = c[i * 3 + j];
      let x = nm[i * 3] - 127.5;
      let y = (nm[i * 3 + 1] - 127.5) * (l.flip ? -1 : 1);
      if (over) {
        x += (over[i * 3] - 127.5) * l.over!.amount;
        y += (over[i * 3 + 1] - 127.5) * l.over!.amount;
      }
      relief[at + i * 3] = Math.max(0, Math.min(255, x + 127.5));
      relief[at + i * 3 + 1] = Math.max(0, Math.min(255, y + 127.5));
      relief[at + i * 3 + 2] = r[i * 3 + (l.channel ?? 0)];
    }
  }
  const raws = { raw: { width: size, height: size * n, channels: 3 as const } };
  await sharp(color, raws).webp({ quality, effort: 6 }).toFile(`${OUT}/${name}-c.webp`);
  await sharp(relief, raws).webp({ quality: quality + 4, effort: 6, smartSubsample: true }).toFile(`${OUT}/${name}-n.webp`);
}
/** Pulls a PBR set out of a module that holds a base64 GLB. */
function packed(name: string) {
  const b = Buffer.from(/"([A-Za-z0-9+/=]{100,})"/.exec(readFileSync(`${from.cloth}/models/${name}.js`, "utf8"))![1], "base64");
  const length = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + length).toString());
  const body = b.subarray(28 + length);
  const image = (i: number) => {
    const v = j.bufferViews[j.images[i].bufferView];
    return Buffer.from(body.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
  };
  return { color: image(0), normal: image(1), rough: image(2), channel: 1 };
}
const A = `${from.scans}/asset`;
const haven = (id: string): Layer => ({ color: `${A}/${id}_2k_jpg/${id}_diff_2k.jpg`, normal: `${A}/${id}_2k_jpg/${id}_nor_2k.jpg`, rough: `${A}/${id}_2k_jpg/${id}_rough_2k.jpg` });
const ambient = (id: string): Layer => ({ color: `${A}/${id}_2K-JPG/${id}_2K_Color.jpg`, normal: `${A}/${id}_2K-JPG/${id}_2K_Normal.jpg`, rough: `${A}/${id}_2K-JPG/${id}_2K_Roughness.jpg` });

async function surfaces() {
  const lawn = `${from.leaves}/src/app/public/grass.jpg`;
  const grass = haven("aerial_grass_rock");
  // Sand, grass, forest floor, cliff, mossed rock. The order is fixed in client/surfaces.ts.
  const land: Layer[] = [
    { ...haven("sandstone_cracks"), tone: { to: [214, 190, 150], contrast: 0.42, hue: 0.3 }, over: { normal: ambient("Snow003").normal, amount: 0.75 } },
    { ...grass, color: lawn, tone: { to: [88, 104, 44], contrast: 0.9, hue: 0.8 } },
    { ...haven("forrest_ground_03"), tone: { to: [110, 88, 62], contrast: 1.15, hue: 0.9 } },
    { ...haven("rock_05"), tone: { to: [138, 126, 112], contrast: 1.15, hue: 0.45 } },
    { ...haven("mossy_rock"), tone: { to: [112, 112, 94], contrast: 1, hue: 0.8 } },
  ];
  const wood: Layer[] = [
    { ...haven("bark_brown_02"), tone: { to: [112, 96, 78], contrast: 1, hue: 0.5 } },
    haven("brown_planks_04"),
    ambient("WoodFloor041"),
    packed("floor.walnut"),
  ];
  // Wool, linen, leather, brushed steel, worn metal: only relief, shine and light-and-dark are used.
  const gear: Layer[] = [packed("fabric.boucle"), packed("fabric.linen"), packed("fabric.leather"), ambient("Metal009"), ambient("Metal035")];
  for (const [size, tag, q] of [[1024, "", 74], [512, "-s", 72]] as const) await strips(`land${tag}`, size, land, q);
  await strips("wood", 512, wood, 74);
  await strips("gear", 512, gear, 74);
  for (const leaf of ["ash", "oak"]) await sharp(`${from.leaves}/src/lib/assets/leaves/${leaf}_color.png`).resize(512, 512).webp({ quality: 82, alphaQuality: 90 }).toFile(`${OUT}/leaf-${leaf}.webp`);
}

// ------------------------------------------------------------------ Motion

/** Clips drawn for a doll with a big head, turned on to our figure's joints. Written as bytes: see client/clips.ts. */
const WANTED: Record<string, [file: string, clip: string]> = {
  cutRight: ["medium-combat-melee", "Melee_1H_Attack_Slice_Diagonal"],
  cutLeft: ["medium-combat-melee", "Melee_1H_Attack_Slice_Horizontal"],
  thrust: ["medium-combat-melee", "Melee_1H_Attack_Stab"],
  chop: ["medium-combat-melee", "Melee_1H_Attack_Chop"],
  heavy: ["medium-combat-melee", "Melee_2H_Attack_Chop"],
  sweep: ["medium-combat-melee", "Melee_2H_Attack_Slice"],
  spin: ["medium-combat-melee", "Melee_2H_Attack_Spin"],
  leap: ["medium-combat-melee", "Melee_1H_Attack_Jump_Chop"],
  block: ["medium-combat-melee", "Melee_Blocking"],
  blocked: ["medium-combat-melee", "Melee_Block_Hit"],
  bash: ["medium-combat-melee", "Melee_Block_Attack"],
  kick: ["medium-combat-melee", "Melee_Unarmed_Attack_Kick"],
  aim: ["medium-combat-ranged", "Ranged_2H_Aiming"],
  shoot: ["medium-combat-ranged", "Ranged_2H_Shoot"],
  reload: ["medium-combat-ranged", "Ranged_2H_Reload"],
  summon: ["medium-combat-ranged", "Ranged_Magic_Summon"],
  cast: ["medium-combat-ranged", "Ranged_Magic_Spellcasting_Long"],
  raise: ["medium-combat-ranged", "Ranged_Magic_Raise"],
  hitFront: ["medium-general", "Hit_A"],
  hitSide: ["medium-general", "Hit_B"],
  dieBack: ["medium-general", "Death_A"],
  dieKnees: ["medium-general", "Death_B"],
  pickUp: ["medium-general", "PickUp"],
  interact: ["medium-general", "Interact"],
  drink: ["medium-general", "Use_Item"],
  idleA: ["medium-general", "Idle_A"],
  idleB: ["medium-general", "Idle_B"],
  dodgeBack: ["medium-movement-advanced", "Dodge_Backward"],
  dodgeForward: ["medium-movement-advanced", "Dodge_Forward"],
  dodgeLeft: ["medium-movement-advanced", "Dodge_Left"],
  dodgeRight: ["medium-movement-advanced", "Dodge_Right"],
  jumpStart: ["medium-movement-basic", "Jump_Start"],
  jumpIdle: ["medium-movement-basic", "Jump_Idle"],
  jumpLand: ["medium-movement-basic", "Jump_Land"],
  run: ["medium-movement-basic", "Running_A"],
  walk: ["medium-movement-basic", "Walking_A"],
  cheer: ["medium-simulation", "Cheering"],
  wave: ["medium-simulation", "Waving"],
  getUp: ["medium-simulation", "Lie_StandUp"],
  sit: ["medium-simulation", "Sit_Floor_Idle"],
  dig: ["medium-tools", "Digging"],
  unlock: ["medium-tools", "Lockpicking"],
  slam: ["large-combat-melee", "Melee_2H_Slam"],
  bigSwing: ["large-combat-melee", "Melee_2H_Attack"],
  combo: ["large-combat-melee", "Melee_Dualwield_SlashCombo"],
  bigKick: ["large-combat-melee", "Melee_Unarmed_Kick"],
  bigDie: ["large-general", "Death_A"],
  bigHit: ["large-general", "Hit_A"],
};
/** Ours, the doll's bone, and the way our limb hangs when nothing is bent. */
const JOINTS = [
  ["hips", "hips", 0], ["spine", "spine", 0], ["chest", "chest", 0], ["head", "head", 0],
  ["armL", "upperarm.l", 1], ["foreL", "lowerarm.l", 1], ["handL", "wrist.l", 1],
  ["armR", "upperarm.r", -1], ["foreR", "lowerarm.r", -1], ["handR", "wrist.r", -1],
  ["legL", "upperleg.l", 0], ["shinL", "lowerleg.l", 0], ["footL", "foot.l", 0],
  ["legR", "upperleg.r", 0], ["shinR", "lowerleg.r", 0], ["footR", "foot.r", 0],
  ["blade", "handslot.r", 9],
] as const;
const PARENT: Record<string, string | null> = { hips: null, spine: "hips", chest: "spine", head: "chest", armL: "chest", foreL: "armL", handL: "foreL", armR: "chest", foreR: "armR", handR: "foreR", legL: "hips", shinL: "legL", footL: "shinL", legR: "hips", shinR: "legR", footR: "shinR", blade: "handR" };
const FPS = 30;

interface Gltf {
  nodes: { name?: string; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }[];
  animations: { name: string; channels: { sampler: number; target: { node: number; path: string } }[]; samplers: { input: number; output: number; interpolation?: string }[] }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean }[];
  bufferViews: { byteOffset?: number; byteLength: number }[];
}
function open(file: string) {
  const b = readFileSync(`${from.clips}/files/kaykit-animations/rig-${file}.glb`);
  const length = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + length).toString()) as Gltf;
  const body = b.subarray(28 + length);
  const read = (i: number) => {
    const a = j.accessors[i];
    const width = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type]!;
    const at = (j.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0);
    return Float32Array.from({ length: a.count * width }, (_, k) => (a.componentType === 5126 ? body.readFloatLE(at + k * 4) : body.readInt16LE(at + k * 2) / 32767));
  };
  return { j, read };
}
function motion() {
  const files = new Map<string, ReturnType<typeof open>>();
  const index: { name: string; frames: number; offset: number }[] = [];
  const chunks: Buffer[] = [];
  let offset = 0;
  for (const [name, [file, clip]] of Object.entries(WANTED)) {
    if (!files.has(file)) files.set(file, open(file));
    const { j, read } = files.get(file)!;
    const nodes = j.nodes;
    const parent = new Map<number, number>();
    nodes.forEach((n, i) => n.children?.forEach((c) => parent.set(c, i)));
    const a = j.animations.find((x) => x.name === clip);
    if (!a) throw new Error(`No clip ${clip} in ${file}`);
    // The rest pose is the file's own T-pose clip where there is one, otherwise the nodes as they stand.
    const tracks = a.channels.map((c) => ({ ...c.target, times: read(a.samplers[c.sampler].input), values: read(a.samplers[c.sampler].output) }));
    const span = Math.max(...tracks.map((t) => t.times[t.times.length - 1]));
    const frames = Math.max(2, Math.round(span * FPS) + 1);
    const local = (i: number, time: number | null) => {
      const n = nodes[i];
      const q = new Quaternion(...((n.rotation ?? [0, 0, 0, 1]) as [number, number, number, number]));
      const p = new Vector3(...((n.translation ?? [0, 0, 0]) as [number, number, number]));
      if (time !== null)
        for (const t of tracks) {
          if (t.node !== i) continue;
          if (t.times.length < 2) {
            if (t.path === "rotation") q.fromArray(t.values, 0);
            if (t.path === "translation") p.fromArray(t.values, 0);
            continue;
          }
          let k = 0;
          while (k < t.times.length - 2 && t.times[k + 1] < time) k++;
          const u = Math.min(1, Math.max(0, (time - t.times[k]) / Math.max(1e-6, t.times[k + 1] - t.times[k])));
          if (t.path === "rotation") q.fromArray(t.values, k * 4).slerp(new Quaternion().fromArray(t.values, (k + 1) * 4), u);
          if (t.path === "translation") p.fromArray(t.values, k * 3).lerp(new Vector3().fromArray(t.values, (k + 1) * 3), u);
        }
      return new Matrix4().compose(p, q.normalize(), new Vector3(1, 1, 1));
    };
    const world = (i: number, time: number | null): Matrix4 => (parent.has(i) ? world(parent.get(i)!, time).multiply(local(i, time)) : local(i, time));
    const turn = (m: Matrix4) => new Quaternion().setFromRotationMatrix(m);
    const find = (bone: string) => nodes.findIndex((n) => n.name === bone);
    const rest = new Map(JOINTS.map(([, bone]) => [bone as string, turn(world(find(bone), null)).invert()]));
    const hipRest = new Vector3().setFromMatrixPosition(world(find("hips"), null));
    const feet = new Vector3().setFromMatrixPosition(world(find("foot.l"), null)).y;
    const data = Buffer.alloc(frames * (JOINTS.length * 4 + 3) * 2);
    let at = 0;
    for (let f = 0; f < frames; f++) {
      const time = Math.min(span, f / FPS);
      const own: Record<string, Quaternion> = {};
      for (const [ours, bone, hang] of JOINTS) {
        const g = turn(world(find(bone), time));
        // Our arms hang; the doll's stand out to the sides.
        own[ours] = hang === 9 ? g : g.multiply(rest.get(bone)!).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), hang * Math.PI * 0.5));
        const up = PARENT[ours];
        const q = up ? own[up].clone().invert().multiply(own[ours]) : own[ours].clone();
        if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        for (const v of [q.x, q.y, q.z, q.w]) at = data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), at);
      }
      // How far the hips move, in leg lengths. The doll hops like a doll; people do not, so on the ground the lowest foot is
      // kept on it, and real leaps are brought down to a height that legs could manage.
      const h = new Vector3().setFromMatrixPosition(world(find("hips"), time)).sub(hipRest).divideScalar(hipRest.y - feet);
      h.x *= 0.7;
      h.z *= 0.7;
      const ankles = ["L", "R"].map((s) => {
        const at = new Vector3(0, -0.04, 0).applyQuaternion(own.hips);
        at.add(new Vector3(0, -0.415, 0).applyQuaternion(own[`leg${s}`]));
        return at.add(new Vector3(0, -0.4, 0).applyQuaternion(own[`shin${s}`])).y;
      });
      const stand = (0.085 - 0.94 - Math.min(...ankles)) / 0.815;
      if (/^(die|bigDie|getUp|sit)/.test(name)) h.y = Math.max(-0.98, h.y * 0.98);
      else if (/^(leap|jump)/.test(name)) h.y = stand + Math.max(0, h.y) * (name === "leap" ? 0.3 : 0.12);
      else h.y = stand;
      for (const v of [h.x, h.y, h.z]) at = data.writeInt16LE(Math.round(Math.max(-4, Math.min(4, v)) * 8191), at);
    }
    chunks.push(data);
    index.push({ name, frames, offset });
    offset += data.length;
  }
  const head = Buffer.from(JSON.stringify({ fps: FPS, joints: JOINTS.map(([ours]) => ours), clips: index }));
  const size = Buffer.alloc(4);
  // Padded so that the numbers start on an even byte.
  const padded = Buffer.concat([head, Buffer.alloc(head.length % 2, 32)]);
  size.writeUInt32LE(padded.length);
  writeFileSync(`${OUT}/clips.bin`, Buffer.concat([size, padded, ...chunks]));
}

// ------------------------------------------------------------------ Trees

/** Grows trees once, here, and saves them as compressed GLB with a full and a distant version of each. */
async function trees() {
  const blank = () => ({ style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {} });
  Object.assign(globalThis, { document: { createElementNS: blank, createElement: blank }, self: globalThis, FileReader: NodeFileReader });
  const THREE = await import("three");
  // Copied beside our own packages so that it grows its trees with the same three.js.
  copyFileSync(`${from.leaves}/build/ez-tree.es.js`, "node_modules/.pirate-tree.mjs");
  const { Tree } = await import(join(process.cwd(), "node_modules/.pirate-tree.mjs"));
  const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
  const scene = new THREE.Scene();
  const grow = (name: string, preset: string, seed: number, height: number, change: (o: any) => void, far: boolean) => {
    const o = JSON.parse(readFileSync(`${from.leaves}/src/lib/presets/${preset}.json`, "utf8"));
    o.seed = seed;
    o.bark.textured = false;
    change(o);
    o.branch.segments[2] = o.branch.segments[3] = 3;
    o.branch.sections[1] = Math.min(o.branch.sections[1], 5);
    o.branch.sections[2] = 3;
    o.branch.sections[3] = 2;
    if (far) {
      for (const k of Object.keys(o.branch.sections)) o.branch.sections[k] = Math.max(2, Math.round(o.branch.sections[k] * 0.4));
      for (const k of Object.keys(o.branch.segments)) o.branch.segments[k] = 3;
      o.branch.children[1] = Math.max(2, o.branch.children[1] - 1);
      o.branch.children[2] = Math.max(1, (o.branch.children[2] ?? 1) - 1);
      o.branch.sections[0] = 3;
      o.branch.sections[1] = o.branch.sections[2] = o.branch.sections[3] = 1;
      o.leaves.count = Math.max(3, Math.round(o.leaves.count * 0.45));
      o.leaves.size *= 2.1;
      o.leaves.billboard = "single";
    }
    const t = new Tree();
    t.options.copy(o);
    t.generate();
    const box = new THREE.Box3().setFromObject(t.branchesMesh);
    const k = height / box.max.y;
    const leaves = t.leavesMesh.geometry.clone().scale(k, k, k);
    const wood = t.branchesMesh.geometry.clone().scale(k, k, k);
    // Light should wrap the crown as one soft mass, so leaves face away from its middle, not wherever their card points.
    const crown = new THREE.Box3().setFromBufferAttribute(leaves.attributes.position).getCenter(new Vector3());
    const p = leaves.attributes.position;
    const n = leaves.attributes.normal;
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).sub(crown).normalize().multiplyScalar(0.8);
      v.y += 0.35;
      v.x += n.getX(i) * 0.25;
      v.z += n.getZ(i) * 0.25;
      v.normalize();
      n.setXYZ(i, v.x, v.y, v.z);
    }
    for (const g of [leaves, wood]) for (const a of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(a)) g.deleteAttribute(a);
    for (const [part, g] of [["leaves", leaves], ["wood", wood]] as const) {
      const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: part }));
      mesh.name = `${name}${far ? "-far" : ""}-${part}`;
      scene.add(mesh);
      console.log(mesh.name, Math.round((g.index?.count ?? g.attributes.position.count) / 3));
    }
  };
  for (const far of [false, true]) {
    grow("fig", "ash_medium", 411, 9.5, (o) => ((o.leaves.count = 11), (o.leaves.size = 3.9), (o.branch.children[0] = 6), (o.branch.segments[0] = 9), (o.branch.segments[1] = 5)), far);
    grow("almond", "ash_medium", 77, 7.6, (o) => ((o.leaves.count = 12), (o.leaves.size = 4.2), (o.branch.angle[1] = 66), (o.branch.children[0] = 6), (o.branch.segments[0] = 8), (o.branch.segments[1] = 5)), far);
    grow("oak", "oak_medium", 903, 8.8, (o) => ((o.leaves.count = Math.min(o.leaves.count, 11)), (o.leaves.size *= 1.35), (o.branch.segments[0] = 8), (o.branch.segments[1] = 5)), far);
    grow("bush", "bush_1", 55, 1.5, (o) => ((o.leaves.size *= 1.5), (o.leaves.count = Math.round(o.leaves.count * 0.55)), (o.branch.children[0] = Math.min(o.branch.children[0], 7))), far);
  }
  const glb = (await new GLTFExporter().parseAsync(scene, { binary: true })) as ArrayBuffer;
  writeFileSync(join(CACHE, "trees.glb"), Buffer.from(glb));
  execFileSync("npx", ["--yes", "gltfpack@1.3.0", "-i", join(CACHE, "trees.glb"), "-o", join(CACHE, "trees-small.glb"), "-kn", "-km", "-kv", "-vtf", "-vp", "14"], { stdio: "inherit" });
  // Gzip instead of a mesh codec: browsers unpack it themselves, without WebAssembly, which our security policy forbids.
  writeFileSync(`${OUT}/trees.glb.gz`, gzipSync(readFileSync(join(CACHE, "trees-small.glb")), { level: 9 }));
}
class NodeFileReader {
  result: unknown = null;
  onloadend: (() => void) | null = null;
  readAsArrayBuffer(blob: Blob) {
    void blob.arrayBuffer().then((b) => {
      this.result = b;
      this.onloadend?.();
    });
  }
}

const only = process.argv[3];
if (!only || only === "surfaces") await surfaces();
if (!only || only === "motion") motion();
if (!only || only === "trees") await trees();
