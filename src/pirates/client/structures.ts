/** Villages, jetties and everything the hand has made, plus the things worth finding. */
import {
  BoxGeometry, CanvasTexture, CapsuleGeometry, ConeGeometry, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, type Material, Mesh, MeshBasicMaterial, PlaneGeometry, SphereGeometry, Sprite, SpriteMaterial,
  SRGBColorSpace, TorusGeometry, Vector3,
} from "three";
import { Chest } from "@/voyage/chest";
import type { Materials } from "@/voyage/materials";
import { random } from "@/voyage/noise";
import { Parts } from "@/voyage/ship";
import { BUILDINGS, CAMPS, CHESTS, DOCKS, groundHeight, JETTY_HEIGHT, THINGS, type Thing } from "../shared/world";
import { compact } from "./bake";

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

function hut(m: Materials, seed: number, ruined: boolean): Group {
  const g = new Group();
  const p = new Parts();
  const r = random(seed);
  const W = 4.2;
  const D = 3.6;
  const H = 2.5;
  for (const x of [-W / 2, W / 2]) for (const z of [-D / 2, D / 2]) p.rod(m.bark, v(x, -1.4, z), v(x, H + (ruined ? -r() * 1.2 : 0.1), z), 0.13, 0.11, 7);
  p.add(m.deck, new BoxGeometry(W + 0.5, 0.16, D + 0.5), 0, 0.12, 0);
  const wall = (w: number, h: number, x: number, y: number, z: number, turn: number) => p.add(m.hullDark, new BoxGeometry(w, h, 0.11, 4, 2, 1).rotateY(turn), x, y, z);
  const top = ruined ? 1.3 + r() * 0.8 : H;
  wall(W, top, 0, top / 2 + 0.15, -D / 2, 0);
  wall(D, ruined ? top * 0.7 : top, -W / 2, top / 2 + 0.15, 0, Math.PI / 2);
  wall(D, top, W / 2, top / 2 + 0.15, 0, Math.PI / 2);
  // The front, with a doorway and a window.
  wall(1.1, top, -W / 2 + 0.55, top / 2 + 0.15, D / 2, 0);
  wall(1.7, 0.95, W / 2 - 0.85, 0.62, D / 2, 0);
  if (!ruined) {
    wall(1.7, 0.55, W / 2 - 0.85, H - 0.12, D / 2, 0);
    wall(1.4, 0.45, -0.3, H - 0.08, D / 2, 0);
    p.add(m.glass, new BoxGeometry(1.2, 0.78, 0.03), W / 2 - 0.9, 1.6, D / 2 - 0.12);
    for (let i = 0; i < 2; i++) p.rod(m.hullDark, v(W / 2 - 1.25 + i * 0.6, 1.15, D / 2), v(W / 2 - 1.25 + i * 0.6, 2, D / 2), 0.03);
    // Thatch in overlapping courses.
    for (let k = 0; k < 5; k++) {
      const t = k / 5;
      for (const s of [-1, 1]) {
        const strip = new BoxGeometry(W + 1.3 - t * 0.25, 0.13, 0.95, 9, 1, 1);
        const a = strip.attributes.position;
        for (let i = 0; i < a.count; i++) if (a.getZ(i) * s > 0) a.setY(i, a.getY(i) - 0.05 - r() * 0.13);
        strip.computeVertexNormals();
        p.add(m.bark, strip.rotateX(s * 0.72), 0, H + 0.28 + t * 1.85, s * (D / 2 + 0.25 - t * 2.05));
      }
    }
    p.rod(m.bark, v(-W / 2 - 0.6, H + 2.12, 0), v(W / 2 + 0.6, H + 2.12, 0), 0.16);
    for (const x of [-W / 2, W / 2]) p.add(m.hullDark, new ConeGeometry(D / 2 + 0.05, 1.85, 4, 1, true).rotateY(Math.PI / 4).scale(0.05, 1, 1.35), x, H + 1.05, 0);
  }
  p.add(m.deck, new BoxGeometry(1.5, 0.12, 1), -0.3, 0.02, D / 2 + 0.65);
  if (r() > 0.4) {
    p.add(m.hull, new CylinderGeometry(0.34, 0.3, 0.85, 14), W / 2 + 0.55, 0.45, 0.9);
    p.add(m.iron, new TorusGeometry(0.345, 0.02, 5, 16).rotateX(Math.PI / 2), W / 2 + 0.55, 0.62, 0.9);
  }
  p.build(g);
  return g;
}

function market(m: Materials): Group {
  const g = new Group();
  const p = new Parts();
  for (const x of [-1.5, 1.5]) for (const z of [-0.9, 0.9]) p.rod(m.bark, v(x, -1, z), v(x, z > 0 ? 2.15 : 2.65, z), 0.07, 0.06, 6);
  p.add(m.deck, new BoxGeometry(3.1, 0.1, 0.95), 0, 0.98, 0.55);
  p.add(m.hullDark, new BoxGeometry(3, 0.9, 0.08), 0, 0.5, 0.98);
  const awning = new PlaneGeometry(3.6, 2.5, 12, 5).rotateX(-Math.PI / 2 + 0.26);
  const a = awning.attributes.position;
  for (let i = 0; i < a.count; i++) a.setY(i, a.getY(i) + Math.sin(a.getX(i) * 3.4) * 0.05);
  awning.computeVertexNormals();
  p.add(m.sailDark, awning, 0, 2.45, 0.05);
  const r = random(8);
  for (let i = 0; i < 9; i++) p.add([m.rope, m.gold, m.stone, m.hull, m.coatGreen, m.coatPlum][i % 6], i % 3 ? new SphereGeometry(0.09 + r() * 0.05, 10, 8) : new CylinderGeometry(0.06, 0.08, 0.26, 9), -1.3 + i * 0.32, 1.13, 0.5 + (r() - 0.5) * 0.45);
  p.add(m.hull, new BoxGeometry(0.7, 0.55, 0.55), 1.95, 0.28, 0.2);
  p.build(g);
  return g;
}

function watch(m: Materials): Group {
  const g = new Group();
  const p = new Parts();
  for (const x of [-1, 1]) for (const z of [-1, 1]) p.rod(m.bark, v(x * 1.35, -1.6, z * 1.35), v(x * 0.95, 5.4, z * 0.95), 0.13, 0.1, 7);
  for (const y of [1.2, 3.2]) for (const s of [-1, 1]) {
    const w = 1.3 - y * 0.06;
    p.rod(m.bark, v(-w, y - 0.7, s * w), v(w, y + 0.7, s * w), 0.05);
    p.rod(m.bark, v(s * w, y + 0.7, -w), v(s * w, y - 0.7, w), 0.05);
  }
  p.add(m.deck, new BoxGeometry(2.7, 0.14, 2.7), 0, 5.4, 0);
  for (const s of [-1, 1]) {
    p.rod(m.bark, v(-1.3, 6.35, s * 1.3), v(1.3, 6.35, s * 1.3), 0.045);
    p.rod(m.bark, v(s * 1.3, 6.35, -1.3), v(s * 1.3, 6.35, 1.3), 0.045);
    for (const x of [-1.3, 1.3]) p.rod(m.bark, v(x, 5.4, s * 1.3), v(x, 7.5, s * 1.3), 0.06);
  }
  p.add(m.sailDark, new ConeGeometry(2.15, 1.1, 4).rotateY(Math.PI / 4), 0, 8, 0);
  for (let i = 0; i < 12; i++) p.rod(m.rope, v(-0.3, i * 0.45, 1.36), v(0.3, i * 0.45, 1.36), 0.025, 0.025, 5);
  p.build(g);
  return g;
}

function jetty(m: Materials, length: number): Group {
  const g = new Group();
  const p = new Parts();
  const r = random(3);
  const n = Math.round(length / 0.42);
  for (let i = 0; i < n; i++) p.add(m.deck, new BoxGeometry(2.5 + r() * 0.25, 0.09, 0.36).rotateY((r() - 0.5) * 0.05), (r() - 0.5) * 0.08, 0.02 + r() * 0.02, i * 0.42);
  for (const x of [-0.95, 0.95]) p.rod(m.hullDark, v(x, -0.12, -0.3), v(x, -0.12, length), 0.09);
  for (let z = 1; z <= length; z += 3.4) for (const x of [-1.2, 1.2]) p.rod(m.bark, v(x, -10, z), v(x + (r() - 0.5) * 0.1, 0.55 + r() * 0.35, z), 0.15, 0.13, 8);
  for (const x of [-1.2, 1.2]) {
    p.rod(m.bark, v(x, -10, length - 0.2), v(x, 1.9, length - 0.2), 0.15, 0.12, 8);
    p.add(m.glass, new CylinderGeometry(0.11, 0.09, 0.27, 8), x, 2.08, length - 0.2);
    p.add(m.iron, new CylinderGeometry(0.02, 0.16, 0.13, 8), x, 2.27, length - 0.2);
  }
  for (let i = 0; i < 3; i++) p.add(m.rope, new TorusGeometry(0.28 - i * 0.02, 0.05, 6, 16).rotateX(Math.PI / 2), 0.8, 0.1 + i * 0.08, length - 1.4);
  p.build(g);
  return g;
}

function shrine(m: Materials): { group: Group; ring: Group } {
  const g = new Group();
  const p = new Parts();
  for (let i = 0; i < 3; i++) p.add(m.stone, new CylinderGeometry(1.7 - i * 0.4, 1.8 - i * 0.4, 0.3, 26), 0, i * 0.3, 0);
  p.add(m.stone, new CylinderGeometry(0.34, 0.5, 1.1, 12), 0, 1.2, 0);
  p.add(m.stone, new BoxGeometry(1, 0.16, 0.7).rotateX(0.32), 0, 1.8, 0.04);
  p.build(g);
  const ring = new Group();
  const q = new Parts();
  q.add(m.gold, new TorusGeometry(0.62, 0.035, 10, 48));
  for (let i = 0; i < 12; i++) q.add(m.gold, new BoxGeometry(0.05, 0.16, 0.05).translate(0, 0.62, 0).rotateZ((i / 12) * Math.PI * 2));
  q.build(ring);
  ring.position.y = 2.75;
  g.add(ring);
  return { group: g, ring };
}

const canvasSprite = (text: string, color: string, glow: string, font: string) => {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d")!;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.font = `700 88px ${font}`;
  x.shadowColor = glow;
  x.shadowBlur = 22;
  x.fillStyle = color;
  for (let i = 0; i < 3; i++) x.fillText(text, 64, 70);
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  return new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false }));
};
export function letterSprite(text: string): Sprite {
  const s = canvasSprite(text, "#fff4cf", "#ffb63d", '"IM Fell English", Georgia, serif');
  s.scale.setScalar(1.05);
  return s;
}
/** A name, and for foes a bar of health under it. */
export class Tag {
  readonly sprite: Sprite;
  private canvas = document.createElement("canvas");
  private map: CanvasTexture;
  private last = "";
  constructor(private color: string) {
    this.canvas.width = 256;
    this.canvas.height = 64;
    this.map = new CanvasTexture(this.canvas);
    this.map.colorSpace = SRGBColorSpace;
    this.sprite = new Sprite(new SpriteMaterial({ map: this.map, transparent: true, depthWrite: false, fog: false }));
    this.sprite.scale.set(1.9, 0.475, 1);
    this.sprite.renderOrder = 5;
  }
  set(text: string, health: number | null) {
    const key = `${text}|${health === null ? "" : Math.round(health * 60)}`;
    if (key === this.last) return;
    this.last = key;
    const x = this.canvas.getContext("2d")!;
    x.clearRect(0, 0, 256, 64);
    x.font = '600 25px "IM Fell English", Georgia, serif';
    x.textAlign = "center";
    x.lineWidth = 5;
    x.strokeStyle = "rgba(12,9,6,0.85)";
    x.strokeText(text, 128, 28, 250);
    x.fillStyle = this.color;
    x.fillText(text, 128, 28, 250);
    if (health !== null) {
      x.fillStyle = "rgba(12,9,6,0.8)";
      x.fillRect(48, 42, 160, 11);
      x.fillStyle = "#c33a2c";
      x.fillRect(50, 44, 156 * Math.max(0, health), 7);
    }
    this.map.needsUpdate = true;
  }
  dispose() {
    this.sprite.removeFromParent();
    this.map.dispose();
    this.sprite.material.dispose();
  }
}

function cat(m: Materials): Group {
  const g = new Group();
  const p = new Parts();
  const fur = m.coatInk;
  p.add(fur, new CapsuleGeometry(0.1, 0.2, 6, 12).rotateX(Math.PI / 2.6), 0, 0.2, 0);
  p.add(fur, new SphereGeometry(0.085, 14, 12), 0, 0.4, 0.15);
  for (const s of [-1, 1]) {
    p.add(fur, new ConeGeometry(0.03, 0.07, 6), s * 0.05, 0.49, 0.14);
    p.add(fur, new CylinderGeometry(0.022, 0.026, 0.24, 7), s * 0.055, 0.12, 0.13);
    p.add(fur, new SphereGeometry(0.06, 10, 8).scale(0.8, 0.7, 1.4), s * 0.07, 0.06, -0.08);
    p.add(m.glass, new SphereGeometry(0.014, 8, 6), s * 0.034, 0.415, 0.226);
  }
  for (let i = 0; i < 7; i++) p.add(fur, new SphereGeometry(0.026, 8, 6), Math.sin(i * 0.5) * 0.16, 0.05 + i * 0.012, -0.16 - i * 0.035);
  p.build(g);
  return g;
}

export interface ThingView {
  thing: Thing;
  group: Group;
  /** Where its flame burns. */
  lit?: Vector3;
  flame?: Mesh;
  ring?: Group;
}
export interface Village {
  group: Group;
  /** Fires that burn by themselves. */
  fires: Vector3[];
  chests: Map<string, { chest: Chest; open: number; opened: boolean }>;
  things: Map<string, ThingView>;
}

export type Timber = { wall: Material; beam: Material; board: Material; moss: Material };
export function buildVillage(island: number, old: Materials, timber: Timber): Village {
  // Houses are built from scanned boards; ships keep their painted ones.
  const m = { ...old, hullDark: timber.wall, hull: timber.beam, deck: timber.board } as Materials;
  const group = new Group();
  const fixed = new Group();
  group.add(fixed);
  BUILDINGS.filter((b) => b.island === island).forEach((b, i) => {
    const g = b.kind === "market" ? market(m) : b.kind === "watch" ? watch(m) : hut(m, island * 11 + i, b.kind === "ruin");
    g.position.set(b.at.x, b.at.y, b.at.z);
    g.rotation.y = b.yaw;
    fixed.add(g);
  });
  const d = DOCKS[island];
  const pier = jetty(m, d.length);
  pier.position.set(d.root.x, JETTY_HEIGHT, d.root.z);
  pier.rotation.y = d.yaw;
  fixed.add(pier);
  // Camps: a fire ring, a crate or two and red bunting on poles.
  const camps = new Parts();
  const fires: Vector3[] = [];
  for (const c of CAMPS.filter((c) => c.island === island)) {
    const at = (x: number, z: number) => v(c.at.x + x, groundHeight(c.at.x + x, c.at.z + z), c.at.z + z);
    const o = at(0, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      camps.add(m.rock, new IcosahedronGeometry(0.17, 1), o.x + Math.cos(a) * 0.55, o.y + 0.06, o.z + Math.sin(a) * 0.55);
    }
    for (let i = 0; i < 4; i++) camps.add(m.bark, new CylinderGeometry(0.05, 0.06, 0.9, 7).rotateX(1.25).rotateY(i * 1.57), o.x, o.y + 0.17, o.z);
    fires.push(o.clone().setY(o.y + 0.35));
    const crate = at(1.9, -1.3);
    camps.add(m.hull, new BoxGeometry(0.75, 0.75, 0.75).rotateY(0.4), crate.x, crate.y + 0.35, crate.z);
    const pole = at(-2.2, -1.5);
    camps.rod(m.bark, pole, pole.clone().setY(pole.y + 3.6), 0.06, 0.045);
    const cloth = new PlaneGeometry(1.25, 0.85, 6, 3);
    const a = cloth.attributes.position;
    for (let i = 0; i < a.count; i++) a.setZ(i, Math.sin(a.getX(i) * 4) * 0.08);
    cloth.computeVertexNormals();
    camps.add(m.sailDark, cloth, pole.x + 0.64, pole.y + 3.1, pole.z);
  }
  camps.build(fixed);

  const things = new Map<string, ThingView>();
  for (const t of THINGS.filter((t) => t.island === island && t.kind !== "glyph")) {
    const holder = new Group();
    holder.position.set(t.at.x, t.at.y, t.at.z);
    const view: ThingView = { thing: t, group: holder };
    const p = new Parts();
    if (t.kind === "shrine") {
      const s = shrine(m);
      holder.add(s.group);
      view.ring = s.ring;
    } else if (t.kind === "stone") {
      p.add(m.stone, new BoxGeometry(1.35, 2.3, 0.42, 3, 5, 1).rotateX(-0.06), 0, 1.05, 0);
      p.add(m.stone, new BoxGeometry(1.8, 0.3, 0.9), 0, 0.08, 0);
      for (let i = 0; i < 4; i++) p.add(m.iron, new BoxGeometry(0.72 - (i % 2) * 0.2, 0.045, 0.03), (i % 2) * -0.08, 1.75 - i * 0.24, 0.17 - i * 0.012);
    } else if (t.kind === "lantern") {
      p.rod(m.bark, v(0, -0.4, 0), v(0, 2.7, 0), 0.1, 0.08, 8);
      p.rod(m.bark, v(0, 2.6, 0), v(0.6, 2.75, 0), 0.05);
      p.add(m.iron, new CylinderGeometry(0.03, 0.24, 0.16, 8), 0.6, 2.62, 0);
      p.add(m.iron, new CylinderGeometry(0.2, 0.2, 0.05, 8), 0.6, 2.13, 0);
      for (let i = 0; i < 4; i++) p.rod(m.iron, v(0.6 + Math.cos(i * 1.57) * 0.17, 2.14, Math.sin(i * 1.57) * 0.17), v(0.6 + Math.cos(i * 1.57) * 0.17, 2.56, Math.sin(i * 1.57) * 0.17), 0.015);
      const flame = new Mesh(new SphereGeometry(0.11, 10, 8).scale(1, 1.6, 1), new MeshBasicMaterial({ color: 0xffb457 }));
      flame.position.set(0.6, 2.35, 0);
      flame.visible = false;
      holder.add(flame);
      view.flame = flame;
      view.lit = new Vector3(t.at.x + 0.6, t.at.y + 2.35, t.at.z);
    } else if (t.kind === "map") {
      // A scrap of chart under glass, on a stump of old column.
      p.add(m.stone, new CylinderGeometry(0.34, 0.42, 0.95, 10), 0, 0.42, 0);
      p.add(m.gold, new CylinderGeometry(0.33, 0.33, 0.04, 20), 0, 0.91, 0);
      p.add(m.linen, new PlaneGeometry(0.34, 0.24).rotateX(-1.2), 0, 1.04, 0);
      const dome = new Mesh(new SphereGeometry(0.26, 20, 12, 0, 6.3, 0, 1.6), new MeshBasicMaterial({ color: 0xbfe9e2, transparent: true, opacity: 0.22, depthWrite: false }));
      dome.position.set(0, 0.93, 0);
      holder.add(dome);
    } else if (t.kind === "bottle") {
      p.add(m.coatGreen, new CapsuleGeometry(0.07, 0.2, 5, 12).rotateZ(1.35), 0, 0.08, 0);
      p.add(m.coatGreen, new CylinderGeometry(0.025, 0.035, 0.13, 8).rotateZ(1.35), 0.2, 0.12, 0);
      p.add(m.linen, new CylinderGeometry(0.028, 0.028, 0.18, 8).rotateZ(1.35), 0, 0.09, 0.0);
    } else if (t.kind === "plate") {
      p.add(m.stone, new CylinderGeometry(1.35, 1.45, 0.16, 28), 0, 0.05, 0);
      p.add(m.gold, new TorusGeometry(0.95, 0.03, 6, 40).rotateX(Math.PI / 2), 0, 0.14, 0);
    } else if (t.kind === "cat") holder.add(cat(m));
    p.build(holder);
    group.add(holder);
    things.set(t.id, view);
  }

  const chests = new Map<string, { chest: Chest; open: number; opened: boolean }>();
  for (const c of CHESTS.filter((c) => c.island === island)) {
    const chest = new Chest(m, false);
    chest.compact((g, keep) => compact(g, keep));
    chest.root.visible = true;
    chest.root.position.set(c.at.x, c.at.y - (c.kind === "dig" ? 0.42 : 0.05), c.at.z);
    chest.root.rotation.y = c.yaw;
    chest.root.scale.setScalar(c.kind === "grand" ? 1.25 : c.kind === "vault" ? 1.4 : 0.85);
    if (c.kind === "dig") {
      // An X of driftwood marks the spot.
      const x = new Parts();
      for (const s of [-1, 1]) x.add(m.bark, new CylinderGeometry(0.06, 0.07, 1.7, 7).rotateZ(Math.PI / 2).rotateY(s * 0.78), c.at.x, c.at.y + 0.1, c.at.z);
      x.build(fixed);
      chest.root.visible = false;
    }
    if (c.kind === "cache") chest.root.visible = false;
    group.add(chest.root);
    chests.set(c.id, { chest, open: 0, opened: false });
  }
  compact(fixed);
  return { group, fires, chests, things };
}

/** A crate adrift, with a scrap of sail. */
export function flotsam(m: Materials): Group {
  const g = new Group();
  const p = new Parts();
  p.add(m.hull, new BoxGeometry(1.15, 0.95, 1.15).rotateY(0.4), 0, 0.12, 0);
  for (const y of [-0.2, 0.42]) p.add(m.iron, new BoxGeometry(1.19, 0.07, 1.19).rotateY(0.4), 0, y, 0);
  p.add(m.hull, new CylinderGeometry(0.33, 0.33, 0.95, 12).rotateZ(1.4), 1.25, -0.02, 0.3);
  p.build(g);
  return g;
}
/** A ring on the ground that warns of a heavy blow. */
export function warning(): Mesh {
  const mesh = new Mesh(new CylinderGeometry(1, 1, 0.5, 48, 1, true), new MeshBasicMaterial({ color: 0xff4a2c, transparent: true, opacity: 0.55, side: DoubleSide, depthWrite: false }));
  mesh.renderOrder = 3;
  return mesh;
}
