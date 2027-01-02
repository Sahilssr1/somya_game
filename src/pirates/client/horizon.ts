/** The Black Horizon as people live on her: her colours, what stands on her deck, the gangway and her crew. */
import { BoxGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Group, type Material, Mesh, MeshStandardMaterial, PlaneGeometry, type Scene, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3 } from "three";
import type { Materials } from "@/voyage/materials";
import type { Ocean } from "@/voyage/ocean";
import type { Quality } from "@/voyage/quality";
import { type Livery, Parts, Ship } from "@/voyage/ship";
import type { RaiderState, Save } from "../shared/protocol";
import { type Deck, MOORINGS, SCALE, STATIONS } from "../shared/ship";
import { CREW } from "../shared/story";
import { flat, nearestIsland } from "../shared/world";
import { Figure } from "./figure";
import { setDecks } from "./hero";
import { FOLK } from "./looks";
import type { Timber } from "./structures";
import { Tag } from "./structures";
import type { Surfaces } from "./surfaces";

const copy = (m: MeshStandardMaterial, change: (c: MeshStandardMaterial) => void) => {
  const c = m.clone();
  // A clone forgets what was added to the shader.
  c.onBeforeCompile = m.onBeforeCompile;
  c.customProgramCacheKey = m.customProgramCacheKey;
  change(c);
  return c;
};
function device(draw: (x: CanvasRenderingContext2D) => void, back: string) {
  const c = document.createElement("canvas");
  c.width = 384;
  c.height = 240;
  const x = c.getContext("2d")!;
  x.fillStyle = back;
  x.fillRect(0, 0, 384, 240);
  draw(x);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}
/** Every captain's colours. */
export function liveries(m: Materials, deck: Material) {
  const made: MeshStandardMaterial[] = [];
  const own = (x: MeshStandardMaterial) => (made.push(x), x);
  const flag = (draw: (x: CanvasRenderingContext2D) => void, back: string) => own(new MeshStandardMaterial({ map: device(draw, back), roughness: 0.9, side: DoubleSide }));
  const sail = m.sail as MeshStandardMaterial;
  const hull = m.hullBlack as MeshStandardMaterial;
  const horizon: Livery = {
    deck,
    hull: own(copy(hull, (c) => c.color.set(0x3a3638))),
    // Black canvas, washed thin by a hundred years of weather.
    sail: own(copy(sail, (c) => c.color.set(0x5b5a60))),
    flag: flag((x) => {
      x.strokeStyle = "#d8b25a";
      x.lineWidth = 9;
      x.beginPath();
      x.moveTo(40, 150);
      x.lineTo(344, 150);
      x.stroke();
      x.beginPath();
      x.arc(192, 150, 62, Math.PI, 0);
      x.stroke();
    }, "#0c0c10"),
  };
  const comma: Livery = {
    deck,
    hull: own(copy(m.hull as MeshStandardMaterial, (c) => c.color.multiply(new Color(1, 0.72, 0.66)))),
    sail: own(copy(sail, (c) => c.color.set(0xd8705c))),
    flag: flag((x) => {
      x.fillStyle = "#b3241c";
      x.font = "700 300px Georgia, serif";
      x.textAlign = "center";
      x.fillText(",", 192, 180);
    }, "#efe3c6"),
  };
  const silence: Livery = {
    deck,
    hull: own(copy(hull, (c) => (c.color.set(0x6f8588), c.emissive.set(0x0c2224)))),
    sail: own(copy(sail, (c) => (c.color.set(0xa9c6c4), c.emissive.set(0x17393a)))),
    flag: flag(() => {}, "#8fa6a6"),
  };
  return { horizon, comma, silence, dispose: () => made.forEach((x) => (x.map !== sail.map && x.map?.dispose(), x.dispose())) };
}

/** Everything that stands on her deck, in her own metres. */
function fittings(m: Materials, timber: Timber): { group: Group; gangway: Group; lamp: Mesh; bell: Group } {
  const group = new Group();
  const p = new Parts();
  const D = 2.35;
  const Q = 3.9;
  const at = (id: string) => STATIONS.find((s) => s.id === id)!;
  const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d);
  // The chart table, with a chart, a compass and a pair of dividers.
  {
    const { u, v } = at("hz-chart");
    p.add(timber.board, box(1.5, 0.07, 0.85), u, D + 0.8, v);
    for (const a of [-1, 1]) for (const b of [-1, 1]) p.add(timber.beam, box(0.08, 0.8, 0.08), u + a * 0.66, D + 0.4, v + b * 0.34);
    p.add(timber.beam, box(1.4, 0.06, 0.7), u, D + 0.2, v);
    const chart = new Mesh(new PlaneGeometry(1.15, 0.66), new MeshStandardMaterial({ map: oldChart(), roughness: 0.95 }));
    chart.rotation.x = -Math.PI / 2;
    chart.rotation.z = Math.PI;
    chart.position.set(u, D + 0.842, v);
    group.add(chart);
    p.add(m.gold, new CylinderGeometry(0.1, 0.1, 0.05, 20), u + 0.55, D + 0.865, v + 0.25);
    p.add(m.glass, new CylinderGeometry(0.06, 0.05, 0.16, 8), u - 0.6, D + 0.92, v - 0.28);
  }
  // The log on its stand, up by the stern rail.
  {
    const { u, v } = at("hz-log");
    p.add(timber.beam, new CylinderGeometry(0.06, 0.13, 1, 10), u, Q + 0.5, v);
    p.add(timber.board, box(0.6, 0.05, 0.46).rotateX(0.42), u, Q + 1.05, v);
    p.add(m.coatInk, box(0.5, 0.06, 0.36).rotateX(0.42), u, Q + 1.1, v);
    for (const a of [-1, 1]) p.add(m.linen, box(0.23, 0.04, 0.33).rotateX(0.42), u + a * 0.12, Q + 1.14, v);
  }
  // A lantern with a light nobody lit.
  const lamp = new Mesh(new SphereGeometry(0.1, 14, 10), new MeshStandardMaterial({ color: 0x0c1514, emissive: 0x7fe3d4, emissiveIntensity: 1.5 }));
  {
    const { u, v } = at("hz-lamp");
    p.add(timber.beam, new CylinderGeometry(0.19, 0.22, 0.7, 12), u, Q + 0.35, v);
    for (const y of [0.72, 1.08]) p.add(m.iron, new CylinderGeometry(0.15, 0.17, 0.05, 12), u, Q + y, v);
    for (let i = 0; i < 4; i++) p.add(m.iron, box(0.02, 0.36, 0.02), u + Math.cos(i * 1.57) * 0.13, Q + 0.9, v + Math.sin(i * 1.57) * 0.13);
    p.add(m.iron, new TorusGeometry(0.07, 0.012, 6, 16), u, Q + 1.17, v);
    lamp.position.set(u, Q + 0.9, v);
    group.add(lamp);
  }
  // The carpenter's corner.
  {
    const { u, v } = at("hz-bench");
    p.add(timber.board, box(1.25, 0.1, 0.55), u, D + 0.78, v);
    for (const a of [-1, 1]) p.add(timber.beam, box(0.1, 0.78, 0.45), u + a * 0.5, D + 0.39, v);
    p.add(m.iron, box(0.42, 0.015, 0.1), u - 0.2, D + 0.84, v + 0.05);
    p.add(m.hull, new CylinderGeometry(0.018, 0.02, 0.34, 8).rotateZ(1.4), u + 0.3, D + 0.86, v);
    p.add(m.iron, box(0.07, 0.07, 0.16), u + 0.46, D + 0.87, v);
    for (let i = 0; i < 5; i++) p.add(timber.board, box(0.16, 0.05, 1.7), u - 0.5 + i * 0.05, D + 0.06 + i * 0.055, v + 1.15);
  }
  // Arms, where hands can find them in the dark.
  {
    const { u, v } = at("hz-rack");
    p.add(timber.board, box(0.9, 1.2, 0.07), u, D + 0.72, v);
    for (let i = 0; i < 4; i++) {
      p.add(m.steel, box(0.035, 0.85, 0.012).rotateZ(0.12), u - 0.3 + i * 0.2, D + 0.82, v - 0.07);
      p.add(m.gold, new TorusGeometry(0.05, 0.012, 6, 12), u - 0.25 + i * 0.2, D + 0.4, v - 0.07);
    }
  }
  // The bell.
  const bell = new Group();
  {
    const { u, v } = at("hz-bell");
    for (const a of [-1, 1]) p.add(timber.beam, box(0.08, 1.7, 0.08), u + a * 0.28, D + 0.85, v);
    p.add(timber.beam, box(0.75, 0.09, 0.12), u, D + 1.7, v);
    const cup = new Mesh(new CylinderGeometry(0.07, 0.19, 0.26, 20, 1, true), m.gold);
    cup.position.y = -0.17;
    cup.castShadow = true;
    bell.add(cup);
    bell.position.set(u, D + 1.66, v);
    group.add(bell);
  }
  // The sea chest.
  {
    const { u, v } = at("hz-chest");
    p.add(timber.beam, box(0.95, 0.42, 0.55), u, D + 0.22, v);
    p.add(timber.board, new CylinderGeometry(0.28, 0.28, 0.95, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 0.7, 1), u, D + 0.43, v);
    for (const a of [-0.36, 0, 0.36]) p.add(m.iron, box(0.06, 0.45, 0.58), u + a, D + 0.23, v);
    p.add(m.gold, box(0.12, 0.14, 0.03), u, D + 0.4, v + 0.29);
  }
  // Steps up to the forecastle.
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) p.add(timber.board, box(1.1, 0.06, 0.26), s * 1.3, D + 0.19 + i * 0.22, 6.85 + i * 0.26);
  p.build(group);

  const gangway = new Group();
  const g = new Parts();
  const hull = 3.35;
  const [top, foot] = [3.98, (1.55 + 0.15) / SCALE];
  const a = new Vector3(hull + 0.4, top - 0.05, -0.81);
  const b = new Vector3(hull + 6.9 / SCALE, foot - 0.02, -0.81);
  const run = b.x - a.x;
  const slope = Math.atan2(b.y - a.y, run);
  g.add(timber.board, box(Math.hypot(run, b.y - a.y) + 0.3, 0.07, 1.25).rotateZ(slope), (a.x + b.x) / 2, (a.y + b.y) / 2 - 0.03, -0.81);
  for (let i = 0; i < 11; i++) g.add(timber.beam, box(0.05, 0.05, 1.2), a.x + (run * (i + 0.5)) / 11, a.y + ((b.y - a.y) * (i + 0.5)) / 11 + 0.03, -0.81);
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 3; i++) g.add(timber.beam, new CylinderGeometry(0.03, 0.035, 0.8, 7), a.x + (run * i) / 3, a.y + ((b.y - a.y) * i) / 3 + 0.4, -0.81 + s * 0.6);
    g.rod(m.rope, new Vector3(a.x, a.y + 0.76, -0.81 + s * 0.6), new Vector3(b.x, b.y + 0.76, -0.81 + s * 0.6), 0.022, 0.022, 5);
  }
  // The landing on the rail, and steps down to the deck.
  g.add(timber.board, box(0.95, 0.07, 1.25), hull + 0.05, top - 0.04, -0.81);
  for (let i = 0; i < 6; i++) g.add(timber.board, box(0.3, 0.06, 1.15), hull - 0.5 - i * 0.22, top - 0.26 - i * 0.27, -0.81);
  for (const s of [-1, 1]) g.add(timber.beam, box(1.95, 0.1, 0.06).rotateZ(0.88), hull - 1.02, top - 0.95, -0.81 + s * 0.58);
  g.build(gangway);
  return { group, gangway, lamp, bell };
}
/** A chart with five islands and a hole where they meet. */
function oldChart() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 300;
  const x = c.getContext("2d")!;
  x.fillStyle = "#d9c391";
  x.fillRect(0, 0, 512, 300);
  for (let i = 0; i < 1400; i++) {
    x.fillStyle = `rgba(90,58,20,${Math.random() * 0.08})`;
    x.fillRect(Math.random() * 512, Math.random() * 300, 1 + Math.random() * 12, 1 + Math.random() * 5);
  }
  x.strokeStyle = "#5a3a1a";
  const isles = [[330, 230], [440, 130], [270, 48], [95, 110], [110, 245]];
  x.lineWidth = 1;
  for (const [a, b] of isles) {
    x.beginPath();
    x.moveTo(a, b);
    x.lineTo(252, 150);
    x.stroke();
  }
  x.lineWidth = 3;
  for (const [a, b] of isles) {
    x.beginPath();
    for (let i = 0; i <= 14; i++) x.lineTo(a + Math.cos(i / 2.23) * (22 + Math.sin(i * 2.6) * 6), b + Math.sin(i / 2.23) * (17 + Math.cos(i * 1.9) * 5));
    x.stroke();
  }
  x.fillStyle = "#17100a";
  x.beginPath();
  x.arc(252, 150, 15, 0, 7);
  x.fill();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

interface Hand {
  id: string;
  figure: Figure;
  tag: Tag;
  turn: number;
  act: number;
}
export class Horizon {
  readonly ship: Ship;
  readonly colours: ReturnType<typeof liveries>;
  readonly crew = new Map<string, Hand>();
  private parts: ReturnType<typeof fittings>;
  private others = new Map<string, Ship>();
  private ring = 0;
  /** The deck she offers to feet just now. */
  deck: Deck | null = null;

  constructor(
    private scene: Scene,
    private m: Materials,
    private s: Surfaces,
    timber: Timber,
    private q: Quality,
  ) {
    this.colours = liveries(m, timber.board);
    this.ship = new Ship(m, q, false, false, this.colours.horizon);
    this.ship.root.scale.setScalar(SCALE);
    this.parts = fittings(m, timber);
    this.ship.root.children[0].add(this.parts.group, this.parts.gangway);
    for (const o of [this.parts.group, this.parts.gangway]) o.traverse((x) => ((x as Mesh).isMesh && ((x.castShadow = true), (x.receiveShadow = true))));
    scene.add(this.ship.root);
  }
  bell() {
    this.ring = 1;
  }

  /** Where she lies while nobody sails her, and which decks can be walked on. */
  berth(save: Save, me: { x: number; z: number; id: string }, sailing: boolean, decks: Deck[], raiders: RaiderState[], vessels: (id: string) => Ship | undefined) {
    const captain = save.ship === "horizon";
    const mine = decks.find((d) => d.id === `anchor-${me.id}`);
    const prize = decks.find((d) => d.kind === "prize" && flat(d, me) < 23);
    const list: Deck[] = decks.filter((d) => d !== mine);
    if (!(captain && sailing)) {
      if (mine) {
        this.ship.moor(mine.x, mine.z, mine.yaw);
        this.deck = mine;
      } else if (captain && prize) {
        // She waits on the other side of the grapples.
        const p = { x: prize.x - Math.cos(prize.yaw) * 12.5, z: prize.z + Math.sin(prize.yaw) * 12.5 };
        this.ship.moor(p.x, p.z, prize.yaw);
        this.deck = null;
      } else {
        const d = MOORINGS[captain ? nearestIsland(me) : 0];
        this.ship.moor(d.x, d.z, d.yaw);
        this.deck = d;
      }
      if (this.deck) list.unshift(this.deck);
      this.parts.gangway.visible = this.deck?.kind === "moored";
    } else {
      this.deck = null;
      this.parts.gangway.visible = false;
    }
    setDecks(list);
    // Crewmates' ships at anchor, and ships held with grapples.
    for (const d of decks) {
      if (d.kind === "prize") {
        const v = d.prize && vessels(d.prize);
        if (v) v.moor(d.x, d.z, d.yaw);
      } else if (d !== mine && !this.others.has(d.id)) {
        const s = new Ship(this.m, this.q, false, false, this.colours.horizon);
        s.root.scale.setScalar(d.scale);
        s.moor(d.x, d.z, d.yaw);
        this.scene.add(s.root);
        this.others.set(d.id, s);
      }
    }
    for (const [id, s] of this.others)
      if (!decks.some((d) => d.id === id)) {
        s.root.removeFromParent();
        s.dispose();
        this.others.delete(id);
      }
    void raiders;
  }

  update(delta: number, time: number, ocean: Ocean, night: number, save: Save, you: Vector3, eye: Vector3, sailing: boolean, film: boolean) {
    const away = this.ship.position.distanceTo(eye);
    this.ship.root.visible = away < 900;
    if (this.ship.moored) this.ship.update(delta, time, ocean, night);
    for (const s of this.others.values()) s.update(delta, time, ocean, night);
    (this.parts.lamp.material as MeshStandardMaterial).emissiveIntensity = 1.2 + Math.sin(time * 1.3) * 0.5 + night;
    this.ring *= Math.exp(-delta * 1.1);
    this.parts.bell.rotation.z = Math.sin(time * 9) * 0.5 * this.ring;
    this.parts.group.visible = away < 160;
    for (const h of CREW) {
      let hand = this.crew.get(h.id);
      const here = save.crew.includes(h.id) && away < (film || this.q.level === "high" ? 110 : this.q.level === "medium" ? 70 : 45);
      if (!here) {
        if (hand) hand.figure.root.visible = false;
        continue;
      }
      if (!hand) {
        const figure = new Figure(this.m, this.s, this.q.level === "low" ? { ...FOLK[h.look], detail: 0.45 } : FOLK[h.look]);
        const tag = new Tag("#f3dca6");
        tag.set(h.name, null);
        tag.sprite.position.y = 2.1;
        figure.root.add(tag.sprite);
        figure.ground = null as never;
        this.scene.add(figure.root);
        hand = { id: h.id, figure, tag, turn: 0, act: 3 + Math.random() * 8 };
        this.crew.set(h.id, hand);
      }
      const f = hand.figure;
      f.root.visible = true;
      this.ship.toWorld(at.set(h.u, 2.35, h.v), f.root.position);
      const near = flat(f.root.position, you) < 3.4 && !sailing;
      const face = near ? Math.atan2(you.x - f.root.position.x, you.z - f.root.position.z) : this.ship.heading + h.face;
      hand.turn += Math.atan2(Math.sin(face - hand.turn), Math.cos(face - hand.turn)) * (1 - Math.exp(-delta * 4));
      f.root.rotation.y = hand.turn;
      f.eyes = near ? you : null;
      f.ground = () => f.root.position.y;
      hand.act -= delta;
      if (hand.act < 0) {
        hand.act = 6 + Math.random() * 12;
        // They have work to do, and do it.
        f.play((["interact", "pickUp", "interact", "wave"] as const)[Math.floor(Math.random() * (near ? 4 : 3))], { fade: 0.4, legs: false });
      }
      const d = f.root.position.distanceTo(eye);
      // Nobody stands in front of the lens.
      if (!film && d < 1.5) f.root.visible = false;
      f.update(delta, time, away < 40);
      const k = Math.min(1.5, Math.max(0.24, d / 7.5));
      hand.tag.sprite.scale.set(1.9 * k, 0.475 * k, 1);
      hand.tag.sprite.material.opacity = Math.min(1, Math.max(0, (16 - d) / 5));
      hand.tag.sprite.visible = !film && !sailing;
    }
  }
  /** Where somebody stands on deck. */
  spot(u: number, v: number, y = 2.35, out = new Vector3()) {
    return this.ship.toWorld(at.set(u, y, v), out);
  }
  dispose() {
    for (const h of this.crew.values()) (h.tag.dispose(), h.figure.dispose());
    for (const s of this.others.values()) (s.root.removeFromParent(), s.dispose());
    this.ship.root.removeFromParent();
    this.ship.dispose();
    this.colours.dispose();
  }
}
const at = new Vector3();
