/** Words waiting in the land: carved stones, torn scrolls, echoes, chorus stones and the rare ones up the towers. */
import { AdditiveBlending, BoxGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, OctahedronGeometry, PlaneGeometry, PointLight, type Scene, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, Vector3 } from "three";
import { boulder } from "@/voyage/island";
import type { Materials } from "@/voyage/materials";
import { random } from "@/voyage/noise";
import type { Save } from "../shared/protocol";
import { FINDS, type Find, flat } from "../shared/world";
import { compact } from "./bake";
import { height } from "./field";
import type { Timber } from "./structures";

const SCRIPT = "अआइकखगचजटडतदनपबभमयरलवशसहæøßñçéöüA";
/** Letters cut into stone, as colour to glow with. */
function carving(seed: number): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 320;
  const x = c.getContext("2d")!;
  const r = random(seed);
  x.fillStyle = "#000";
  x.fillRect(0, 0, 256, 320);
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.shadowColor = "#ffb648";
  x.shadowBlur = 12;
  x.fillStyle = "#ffdf9a";
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 3 + (j % 2); i++) {
      x.font = `${46 + r() * 12}px "Noto Serif Devanagari", Georgia, serif`;
      x.fillText(SCRIPT[Math.floor(r() * SCRIPT.length)], 46 + i * 62 + r() * 8, 50 + j * 72 + r() * 8);
    }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}
function mote(letter: string): SpriteMaterial {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.font = '600 40px "IM Fell English", "Noto Serif Devanagari", Georgia, serif';
  x.shadowColor = "#ffad33";
  x.shadowBlur = 12;
  x.fillStyle = "#fff2c9";
  for (let i = 0; i < 2; i++) x.fillText(letter, 32, 34);
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  return new SpriteMaterial({ map, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0 });
}

interface View {
  find: Find;
  group: Group;
  glow: MeshStandardMaterial[];
  motes: Sprite[];
  spin: Group | null;
  beam: Mesh | null;
  state: "hidden" | "waiting" | "taken";
  /** 0 to 1: how awake it is, as you come near. */
  wake: number;
}
export class Finds {
  private views: View[] = [];
  private letters: SpriteMaterial[];
  private light = new PointLight(0xffb45a, 0, 14, 1.8);
  private marks: { chest: string; beam: Mesh }[] = [];

  constructor(
    private scene: Scene,
    m: Materials,
    timber: Timber,
  ) {
    this.letters = [..."Aअñकéßमøग"].map(mote);
    scene.add(this.light);
    FINDS.forEach((f, i) => this.views.push(this.build(f, m, timber, i)));
  }

  private build(f: Find, m: Materials, timber: Timber, i: number): View {
    const group = new Group();
    group.position.set(f.at.x, f.kind === "rare" ? f.at.y : height(f.at.x, f.at.z), f.at.z);
    const r = random(900 + i * 7);
    const turn = r() * 6.28;
    const fixed = new Group();
    const glow: MeshStandardMaterial[] = [];
    let spin: Group | null = null;
    let beam: Mesh | null = null;
    const put = (g: Mesh["geometry"], material: Mesh["material"], x = 0, y = 0, z = 0, parent: Group = fixed) => {
      const mesh = new Mesh(g, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const lit = (w: number, h: number, x: number, y: number, z: number, tilt: number, seed: number) => {
      const material = new MeshStandardMaterial({ color: 0x1c1712, emissive: 0xffffff, emissiveMap: carving(seed), emissiveIntensity: 0, roughness: 0.9, transparent: true, blending: AdditiveBlending, depthWrite: false });
      const face = new Mesh(new PlaneGeometry(w, h), material);
      face.position.set(x, y, z);
      face.rotation.x = tilt;
      group.add(face);
      glow.push(material);
      return face;
    };
    if (f.kind === "inscription") {
      // A slab that leans among boulders, so that you have to walk round to read it.
      const slab = put(new BoxGeometry(1.15, 1.75, 0.3, 4, 6, 1), timber.moss, 0, 0.72, 0);
      slab.rotation.x = -0.17;
      const p = slab.geometry.attributes.position;
      for (let k = 0; k < p.count; k++) p.setXYZ(k, p.getX(k) * (1 - Math.max(0, p.getY(k)) * 0.16) + (r() - 0.5) * 0.03, p.getY(k) + (r() - 0.5) * 0.04, p.getZ(k));
      slab.geometry.computeVertexNormals();
      lit(0.85, 1.15, 0, 0.82, 0.185, -0.17, 40 + i);
      for (const [x, z, s] of [[-1.25, -0.5, 0.95], [1.15, -0.65, 0.8], [0.1, -1.1, 1.15], [-0.95, 0.75, 0.3], [0.85, 0.8, 0.22]]) {
        const b = put(boulder(300 + i * 3 + x * 10), m.rock, x, s * 0.25, z);
        b.scale.setScalar(s);
        b.rotation.y = r() * 6;
      }
    } else if (f.kind === "scroll") {
      // Somebody's camp, long left: a chest lid, a candle stub and a scroll held open by a dagger.
      put(new BoxGeometry(0.95, 0.5, 0.65), timber.beam, 0, 0.24, 0).rotation.y = 0.2;
      put(new BoxGeometry(0.99, 0.06, 0.69), m.iron, 0, 0.5, 0).rotation.y = 0.2;
      const paper = new PlaneGeometry(0.62, 0.42, 10, 4);
      const p = paper.attributes.position;
      for (let k = 0; k < p.count; k++) p.setZ(k, Math.max(0, Math.abs(p.getX(k)) - 0.2) ** 1.6 * 1.9);
      paper.computeVertexNormals();
      const sheet = put(paper, new MeshStandardMaterial({ color: 0xe2cf9e, roughness: 0.9, side: DoubleSide }), 0, 0.56, 0);
      sheet.rotation.set(-Math.PI / 2, 0, 0.3);
      const face = lit(0.34, 0.34, 0, 0.575, 0, -Math.PI / 2, 70 + i);
      face.rotation.z = 0.3;
      put(new CylinderGeometry(0.035, 0.04, 0.12, 8), new MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.6 }), 0.36, 0.59, -0.16);
      put(new ConeGeometry(0.03, 0.2, 6).rotateX(Math.PI), m.steel, -0.2, 0.66, 0.1).rotation.z = 0.3;
    } else if (f.kind === "echo") {
      spin = new Group();
      spin.position.y = 1.35;
      for (let k = 0; k < 3; k++) {
        const ring = new Mesh(new TorusGeometry(0.34 + k * 0.12, 0.009, 6, 48), new MeshStandardMaterial({ color: 0x1a1206, emissive: 0xffc766, emissiveIntensity: 0 }));
        ring.rotation.set(k * 1.1, k * 0.8, 0);
        glow.push(ring.material);
        spin.add(ring);
      }
      group.add(spin);
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * 6.28;
        const s = put(boulder(500 + k), m.rock, Math.cos(a) * 1.25, 0.05, Math.sin(a) * 1.25);
        s.scale.setScalar(0.2 + r() * 0.14);
      }
    } else if (f.kind === "chorus") {
      for (const side of [-1, 1]) {
        const s = put(new CylinderGeometry(0.26, 0.42, 2.7, 7, 5), timber.moss, side * 1.25, 1.2, 0);
        const p = s.geometry.attributes.position;
        for (let k = 0; k < p.count; k++) p.setX(k, p.getX(k) - side * Math.max(0, p.getY(k)) ** 1.6 * 0.2);
        s.geometry.computeVertexNormals();
        lit(0.42, 1.3, side * 1.2, 1.25, 0.4, 0, 90 + i + side).rotation.z = side * 0.06;
      }
      spin = new Group();
      spin.position.y = 2.15;
      const ring = new Mesh(new TorusGeometry(0.42, 0.03, 8, 48), new MeshStandardMaterial({ color: 0x1a1206, emissive: 0xffc766, emissiveIntensity: 0, metalness: 0.6, roughness: 0.3 }));
      glow.push(ring.material);
      spin.add(ring);
      group.add(spin);
      for (const side of [-1, 1]) put(new CylinderGeometry(0.62, 0.7, 0.1, 20), timber.moss, side * 1.25, 0.02, 1.35);
    } else {
      // The rare word turns in the middle of the lookout, and shows from the far side of the island.
      spin = new Group();
      spin.position.y = 1.25;
      const gem = new Mesh(new OctahedronGeometry(0.2, 0).scale(1, 1.5, 1), new MeshStandardMaterial({ color: 0x2a1c05, emissive: 0xffc766, emissiveIntensity: 0, roughness: 0.15, metalness: 0.3 }));
      glow.push(gem.material);
      spin.add(gem);
      for (let k = 0; k < 2; k++) {
        const ring = new Mesh(new TorusGeometry(0.36 + k * 0.1, 0.012, 6, 48), m.gold);
        ring.rotation.set(1.2 + k, k * 1.3, 0);
        spin.add(ring);
      }
      group.add(spin);
      beam = new Mesh(new CylinderGeometry(0.16, 0.42, 26, 16, 1, true).translate(0, 13.6, 0), beamMaterial(0xffc46b));
      group.add(beam);
    }
    fixed.rotation.y = 0;
    compact(fixed);
    group.add(fixed);
    if (f.kind !== "rare") group.rotation.y = turn;
    const motes = Array.from({ length: f.kind === "rare" ? 8 : 6 }, (_, k) => {
      const s = new Sprite(this.letters[(i + k) % this.letters.length].clone());
      s.scale.setScalar(0.22);
      group.add(s);
      return s;
    });
    group.visible = false;
    this.scene.add(group);
    return { find: f, group, glow, motes, spin, beam, state: "hidden", wake: 0 };
  }

  /** Follows what this player has found. */
  refresh(save: Save, caches: Map<string, { x: number; y: number; z: number }>) {
    for (const v of this.views) v.state = v.find.island > save.unlocked ? "hidden" : save.opened.includes(v.find.id) ? "taken" : "waiting";
    for (const [id, at] of caches) {
      const shown = save.opened.includes(`find-${id.slice(6)}-5`) && !save.opened.includes(id);
      const mark = this.marks.find((m) => m.chest === id);
      if (shown && !mark) {
        const beam = new Mesh(new CylinderGeometry(0.3, 0.8, 30, 16, 1, true).translate(0, 15, 0), beamMaterial(0x8fd8ff));
        beam.position.set(at.x, at.y, at.z);
        this.scene.add(beam);
        this.marks.push({ chest: id, beam });
      } else if (!shown && mark) {
        mark.beam.removeFromParent();
        mark.beam.geometry.dispose();
        (mark.beam.material as MeshBasicMaterial).dispose();
        this.marks.splice(this.marks.indexOf(mark), 1);
      }
    }
  }
  /** Words this player could still take here. */
  waiting(): Find[] {
    return this.views.filter((v) => v.state === "waiting").map((v) => v.find);
  }

  /** Returns how strongly the nearest word is whispering, 0 to 1. */
  update(delta: number, time: number, you: Vector3, eye: Vector3, guarded: (f: Find) => boolean, busy: string): number {
    let whisper = 0;
    let best: View | null = null;
    for (const v of this.views) {
      const away = v.group.position.distanceTo(eye);
      const reach = v.find.kind === "rare" ? 420 : 120;
      // Taken words leave their stones behind, dark and quiet.
      v.group.visible = away < reach && v.state !== "hidden" && !(v.state === "taken" && (v.find.kind === "rare" || v.find.kind === "echo"));
      if (!v.group.visible) continue;
      const near = flat(v.find.at, you);
      const quiet = v.state === "taken" || (v.find.kind === "echo" && guarded(v.find));
      const goal = quiet ? 0 : v.find.id === busy ? 1.4 : 0.16 + 0.84 * Math.max(0, Math.min(1, (11 - near) / 8));
      v.wake += (goal - v.wake) * (1 - Math.exp(-delta * 2.6));
      const pulse = 0.82 + 0.18 * Math.sin(time * 2.1 + v.find.n * 2);
      for (const g of v.glow) g.emissiveIntensity = v.wake * pulse * 2.2;
      if (v.spin) {
        v.spin.rotation.y = time * (0.5 + v.wake);
        v.spin.position.y += ((v.find.kind === "chorus" ? 2.15 : v.find.kind === "echo" ? 1.35 : 1.25) + Math.sin(time * 1.3) * 0.07 - v.spin.position.y) * 0.1;
        v.spin.scale.setScalar(v.find.kind === "echo" ? 0.55 + v.wake * 0.45 : 1);
      }
      if (v.beam) (v.beam.material as MeshBasicMaterial).opacity = v.state === "waiting" ? 0.3 * (0.8 + 0.2 * Math.sin(time * 1.7)) : 0;
      const shown = away < 30;
      v.motes.forEach((s, k) => {
        const t = (time * 0.16 + k / v.motes.length) % 1;
        const a = k * 2.4 + time * 0.35;
        const wide = 0.5 + t * 0.55;
        s.visible = shown && v.wake > 0.05;
        s.position.set(Math.cos(a) * wide, 0.5 + t * 2.1, Math.sin(a) * wide);
        s.material.opacity = Math.sin(t * Math.PI) * Math.min(1, v.wake) * 0.85;
        s.scale.setScalar(0.16 + t * 0.1);
      });
      if (v.state === "waiting" && !quiet && near < 13) {
        const w = 1 - near / 13;
        if (w > whisper) [whisper, best] = [w, v];
      }
    }
    for (const m of this.marks) (m.beam.material as MeshBasicMaterial).opacity = 0.28 * (0.75 + 0.25 * Math.sin(time * 2));
    // One light serves whichever word is nearest.
    if (best) this.light.position.copy(best.group.position).setY(best.group.position.y + 1.2);
    this.light.intensity += ((best ? best.wake * 9 : 0) - this.light.intensity) * (1 - Math.exp(-delta * 4));
    return whisper;
  }
  dispose() {
    for (const v of this.views) {
      v.group.traverse((o) => {
        const mesh = o as Mesh;
        mesh.geometry?.dispose();
      });
      v.glow.forEach((g) => (g.emissiveMap?.dispose(), g.dispose()));
      v.motes.forEach((s) => s.material.dispose());
      v.group.removeFromParent();
    }
    this.letters.forEach((l) => (l.map?.dispose(), l.dispose()));
    this.marks.forEach((m) => m.beam.removeFromParent());
  }
}
/** A column of light that fades towards the sky. */
function beamMaterial(color: number): MeshBasicMaterial {
  const c = document.createElement("canvas");
  c.width = 1;
  c.height = 128;
  const x = c.getContext("2d")!;
  const g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#000");
  g.addColorStop(0.85, "#fff");
  g.addColorStop(1, "#555");
  x.fillStyle = g;
  x.fillRect(0, 0, 1, 128);
  const m = new MeshBasicMaterial({ color: new Color(color), alphaMap: new CanvasTexture(c), transparent: true, opacity: 0.3, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false });
  m.onBeforeCompile = (s) => {
    // Thickest in the middle and nothing at the rim, as light in hazy air is.
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSide; varying vec3 vEye;").replace("#include <project_vertex>", "#include <project_vertex>\nvSide = normalize(normalMatrix * normal); vEye = -mvPosition.xyz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vSide; varying vec3 vEye;").replace("#include <alphamap_fragment>", "#include <alphamap_fragment>\ndiffuseColor.a *= pow(abs(dot(normalize(vSide.xz), normalize(vEye.xz))), 2.6);");
  };
  return m;
}
