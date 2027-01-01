/** The 3D side of the game: your own movement, everyone else's as the server reports it, the camera and the scenery. */
import { ACESFilmicToneMapping, Color, Group, HemisphereLight, type Mesh, MeshStandardMaterial, NoToneMapping, type Object3D, PCFShadowMap, PerspectiveCamera, PointLight, Scene, type Sprite, Vector3, WebGLRenderer } from "three";
import { Sound } from "@/voyage/audio";
import { Effects } from "@/voyage/effects";
import { createIsland, type IslandView, shared, terrainMaterial } from "@/voyage/island";
import { createMaterials } from "@/voyage/materials";
import { clamp, lerp, smooth } from "@/voyage/noise";
import { Ocean } from "@/voyage/ocean";
import type { Gait, PoseName } from "@/voyage/pirate";
import { Post } from "@/voyage/post";
import { type Choice, type Quality, qualityFor } from "@/voyage/quality";
import { Ship } from "@/voyage/ship";
import { Sky, type WeatherName } from "@/voyage/sky";
import { shipClass } from "../shared/items";
import type { EnemyState, PlayerState, RaiderState, Save, Stance, ToClient, ToServer } from "../shared/protocol";
import { lettersFor } from "../shared/vocabulary";
import { CHESTS, collide, DOCKS, ENEMIES, FLOTSAM, flat, floor, groundHeight, ISLANDS, keepClear, nearestIsland, NPCS, SWIM_DEPTH, THINGS, timeOfDay } from "../shared/world";
import { disposeBaked, Figure } from "./bake";
import { FOES, FOLK, hero } from "./looks";
import { buildVillage, flotsam, letterSprite, Tag, type Village, warning } from "./structures";

export interface Prompt {
  id: string;
  verb: string;
  name: string;
}
export interface Hud {
  ready: boolean;
  mode: "foot" | "ship";
  hp: number;
  max: number;
  stamina: number;
  hull: number;
  hullMax: number;
  speed: number;
  sail: number;
  reload: { port: number; starboard: number };
  prompt: Prompt | null;
  island: number;
  x: number;
  z: number;
  yaw: number;
  /** Where the camera looks, for the compass and minimap. */
  view: number;
  boss: { name: string; hp: number } | null;
  dead: boolean;
  cinematic: boolean;
  title: { kicker?: string; main: string; line?: string } | null;
  crew: { id: string; name: string; hp: number; max: number; x: number; z: number; away: boolean; you: boolean; mode: "foot" | "ship" }[];
  foes: { x: number; z: number }[];
  raiders: { x: number; z: number }[];
  slow: boolean;
}
interface Actor {
  figure: Figure;
  tag: Tag;
  /** Where the server last put it. */
  to: { x: number; y: number; z: number; yaw: number };
  seen: number;
  act: string;
  kind: string;
  hp: number;
  combo: number;
}
interface Vessel {
  ship: Ship;
  tag: Tag;
  to: { x: number; z: number; yaw: number; speed: number };
  id: string;
  sinking: boolean;
}
interface Shot {
  seconds: number;
  view: (t: number, at: Vector3, look: Vector3) => void;
  fov?: [number, number];
  title?: Hud["title"];
  cut?: boolean;
  blur?: number;
  focus?: () => number;
}
export interface Keys {
  forward: number;
  side: number;
  sprint: boolean;
  block: boolean;
}

const v1 = new Vector3();
const v2 = new Vector3();
const eyeAt = new Vector3();
const eyeLook = new Vector3();
const WALK = 4.3;
const SPRINT = 7.1;
const SWIM = 2.7;
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export class Adventure {
  readonly sound = new Sound();
  readonly keys: Keys = { forward: 0, side: 0, sprint: false, block: false };
  hud: Hud;
  save: Save | null = null;
  me = "";
  /** The player sets these. */
  look = { sensitivity: 1, invert: false, still: false };

  private q: Quality;
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(55, 1, 0.08, 3200);
  private sky!: Sky;
  private ocean!: Ocean;
  private effects!: Effects;
  private post: Post | null = null;
  private m!: ReturnType<typeof createMaterials>;
  private land!: MeshStandardMaterial;
  private views = new Map<number, IslandView>();
  private villages = new Map<number, Village>();
  private folk: { figure: Figure; id: string; tag: Tag }[] = [];
  private actors = new Map<string, Actor>();
  private vessels = new Map<string, Vessel>();
  private letters = new Map<string, Sprite>();
  private crates = new Map<string, Group>();
  private hero: Figure | null = null;
  private heroLook = -1;
  private ownShip: Ship | null = null;
  private ownShipId = "";
  /** Light from the whole sky, so that shade stays readable on foot. */
  private fill = new HemisphereLight(0xc4d8ee, 0x8a7452, 1);
  private lamp = new PointLight(0xffb066, 0, 13, 1.6);
  private shots: Shot[] = [];
  private shotTime = 0;
  private after: (() => void) | null = null;
  private rings: { mesh: Mesh; until: number; r: number }[] = [];
  private tags: { sprite: Sprite; until: number }[] = [];
  private queue: { at: number; run: () => void }[] = [];

  private at = new Vector3();
  private fall = 0;
  private grounded = true;
  private yaw = 0;
  private speed = 0;
  private rolling = 0;
  private rollYaw = 0;
  private swing = 0;
  private combo = 0;
  private stamina = 100;
  private winded = 0;
  private hp = 100;
  private dead = false;
  private mode: "foot" | "ship" = "foot";
  private sailing = { throttle: 0, port: 0, starboard: 0 };
  private hull = 100;
  private orbit = { yaw: Math.PI, pitch: 0.28, reach: 4.6 };
  private shake = 0;
  private stepAt = 0;
  private gone = new Set<string>();
  private held = false;

  private raf = 0;
  private last = 0;
  private time = 0;
  private offset = 0;
  private sentAt = 0;
  private told = 0;
  private weather: WeatherName | "" = "";
  private closed = false;
  private cleanup: (() => void)[] = [];
  private pace = 16;
  private slowFor = 0;
  private scale = 1;
  private mirrorTurn = 0;
  private others: PlayerState[] = [];
  private enemies: EnemyState[] = [];
  private raiders: RaiderState[] = [];

  constructor(
    private host: HTMLElement,
    choice: Choice,
    private send: (m: ToServer) => void,
    private onHud: (h: Hud) => void,
    onLost: () => void,
  ) {
    this.q = qualityFor(choice);
    this.renderer = new WebGLRenderer({ antialias: !this.q.post, powerPreference: "high-performance" });
    const r = this.renderer;
    r.toneMapping = this.q.post ? NoToneMapping : ACESFilmicToneMapping;
    r.shadowMap.enabled = this.q.shadow > 0;
    r.shadowMap.type = PCFShadowMap;
    r.setClearColor(new Color(0x0a1420), 1);
    r.domElement.setAttribute("aria-hidden", "true");
    r.domElement.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      if (!this.closed) onLost();
    });
    host.append(r.domElement);
    this.hud = {
      ready: false, mode: "foot", hp: 100, max: 100, stamina: 100, hull: 100, hullMax: 100, speed: 0, sail: 0, reload: { port: 0, starboard: 0 }, prompt: null, island: 0, x: 0, z: 0, yaw: 0, view: 0, boss: null, dead: false, cinematic: false, title: null, crew: [], foes: [], raiders: [], slow: false,
    };
  }

  // ------------------------------------------------------------ Building the world

  /** Builds what is needed near `first`; the other islands follow while you play. */
  async build(first: { x: number; z: number }, progress: (done: number, what: string) => void) {
    const near = nearestIsland(first);
    const steps: [string, () => void][] = [
      ["Mixing tar and canvas", () => ((this.m = createMaterials(this.q)), (this.land = terrainMaterial(this.m)))],
      [
        "Raising the wind",
        () => {
          this.sky = new Sky(this.renderer, this.scene, this.m.noise, this.q);
          this.ocean = new Ocean(this.sky, this.m.ripples, this.m.foam, this.q);
          this.effects = new Effects(this.scene, this.m.noise, this.m.iron, this.q);
          this.effects.onThunder = (d) => this.sound.thunder(d);
          this.scene.add(this.ocean.mesh, this.lamp, this.fill);
          for (const f of FLOTSAM) {
            const g = flotsam(this.m);
            g.position.set(f.x, 0, f.z);
            this.scene.add(g);
            this.crates.set(f.id, g);
          }
        },
      ],
      [`Charting ${ISLANDS[near].name}`, () => this.addIsland(near)],
      ["Hanging the lanterns", () => this.addVillage(near)],
      ["Waking the crew", () => this.dress(this.save?.look ?? 0)],
    ];
    for (const [n, [what, run]] of steps.entries()) {
      progress(n / (steps.length + 1), what);
      await new Promise((done) => setTimeout(done, 16));
      if (this.closed) return;
      run();
    }
    progress(steps.length / (steps.length + 1), "Waiting for the tide");
    if (this.q.post) this.post = new Post(this.renderer, this.q);
    this.weather = this.weatherNow(near);
    this.sky.set(this.weather, 0.001);
    this.sky.update(0.1, 0, v1.set(first.x, 0, first.z));
    this.sky.bake();
    this.resize();
    const observer = new ResizeObserver(() => this.resize());
    observer.observe(this.host);
    const wake = () => this.wake();
    document.addEventListener("visibilitychange", wake);
    this.cleanup.push(() => observer.disconnect(), () => document.removeEventListener("visibilitychange", wake));
    this.camera.position.set(first.x + 5, 6, first.z + 5);
    await this.renderer.compileAsync(this.scene, this.camera);
    if (this.closed) return;
    progress(1, "");
    void this.finishWorld(near);
  }
  private async finishWorld(near: number) {
    const rest = ISLANDS.map((_, i) => i).filter((i) => i !== near).sort((a, b) => flat(ISLANDS[a], ISLANDS[near]) - flat(ISLANDS[b], ISLANDS[near]));
    for (const i of rest) {
      for (const run of [() => this.addIsland(i), () => this.addVillage(i)]) {
        await new Promise((done) => ("requestIdleCallback" in window ? requestIdleCallback(done, { timeout: 1500 }) : setTimeout(done, 350)));
        if (this.closed) return;
        run();
      }
    }
  }
  private addIsland(i: number) {
    if (this.views.has(i)) return;
    const view = createIsland(ISLANDS[i], this.m, this.land, this.q, keepClear);
    this.scene.add(view.group);
    this.views.set(i, view);
  }
  private addVillage(i: number) {
    if (this.villages.has(i)) return;
    const village = buildVillage(i, this.m, this.q.level === "low");
    this.scene.add(village.group);
    this.villages.set(i, village);
    for (const n of NPCS.filter((n) => n.island === i)) {
      const figure = new Figure(this.m, FOLK[n.look]);
      figure.root.position.set(n.at.x, n.at.y, n.at.z);
      figure.root.rotation.y = n.yaw;
      figure.pirate.pose("stand", 0.01);
      const tag = new Tag("#f1dfb4");
      tag.set(n.name, null);
      tag.sprite.position.y = 2.15;
      figure.root.add(tag.sprite);
      village.group.add(figure.root);
      this.folk.push({ figure, id: n.id, tag });
    }
    this.refresh();
  }
  private dress(look: number) {
    if (this.heroLook === look && this.hero) return;
    this.hero?.dispose();
    this.heroLook = look;
    this.hero = new Figure(this.m, hero(look));
    this.scene.add(this.hero.root);
  }

  /** Puts the scenery in step with what this player has opened, found and lit. */
  refresh() {
    const { save } = this;
    if (!save || !this.m) return;
    this.dress(save.look);
    for (const [i, village] of this.villages) {
      for (const [id, c] of village.chests) {
        const opened = save.opened.includes(id);
        if (opened && !c.opened) c.opened = true;
        if (id.startsWith("dig")) c.chest.root.visible = opened;
      }
      for (const [id, t] of village.things) {
        if (t.thing.kind === "bottle" || t.thing.kind === "cat") t.group.visible = !save.found.includes(id);
        const lit = save.opened.includes(id);
        if (t.flame) t.flame.visible = lit;
      }
      const word = i <= save.unlocked ? lettersFor(i, save.tongue) : "";
      const have = save.letters[i] ?? [];
      const whole = save.opened.includes(`shrine-${i}`);
      for (const t of THINGS.filter((t) => t.kind === "glyph" && t.island === i)) {
        const wanted = !whole && t.n < word.length && !have.includes(t.n);
        const old = this.letters.get(t.id);
        const text = word[t.n];
        if (old && (!wanted || old.name !== text)) {
          old.removeFromParent();
          old.material.map?.dispose();
          old.material.dispose();
          this.letters.delete(t.id);
        }
        if (wanted && !this.letters.has(t.id)) {
          const s = letterSprite(text);
          s.name = text;
          s.position.set(t.at.x, t.at.y + 1.25, t.at.z);
          this.scene.add(s);
          this.letters.set(t.id, s);
        }
      }
    }
  }

  // ------------------------------------------------------------ Messages

  receive(m: ToClient) {
    switch (m.t) {
      case "welcome":
        this.me = m.you;
        this.save = m.save;
        this.offset = m.now - Date.now();
        this.hp = m.save.hp;
        this.at.set(m.at.x, m.at.y, m.at.z);
        this.setMode(m.save.at.mode === "ship" ? "ship" : "foot", this.yaw);
        this.refresh();
        break;
      case "save":
        this.save = m.save;
        this.refresh();
        break;
      case "world":
        this.offset = m.now - Date.now();
        this.others = m.players;
        this.enemies = m.enemies;
        this.raiders = m.raiders;
        this.gone = new Set(m.gone);
        this.meet();
        break;
      case "fix":
        this.at.set(m.x, m.y, m.z);
        this.fall = 0;
        if (this.mode === "foot") this.snap = true;
        if (this.ownShip && this.mode === "ship") this.ownShip.place(m.x, m.z, this.ownShip.heading);
        break;
      case "hurt":
        this.hp = m.hp;
        if (m.blocked) {
          this.sound.clang();
          this.effects.emit("spark", this.front(1.1), m.amount ? 12 : 26, v1.set(0, 1.4, 0).clone(), 5, 0.5);
        } else if (m.amount) {
          this.shake = Math.min(1, 0.3 + m.amount / 45);
          this.sound.hit();
          if (this.mode === "foot" && !this.dead) this.hero?.pirate.pose("hurt", 0.09);
          this.wait(0.3, () => this.rest());
        }
        break;
      case "hit": {
        const a = this.actors.get(m.enemy);
        if (!a) break;
        const at = a.figure.root.position.clone();
        at.y += 1.35;
        if (m.parried) {
          this.sound.clang();
          this.effects.emit("spark", at, 30, new Vector3(0, 1.5, 0), 6, 0.55);
          this.float("Parried!", "#ffe08a", at);
        } else {
          this.effects.emit("spark", at, 7, new Vector3(0, 1, 0), 4, 0.5);
          if (m.by === this.me) {
            this.sound.hit();
            this.float(String(m.amount), "#fff3d6", at);
            this.shake = Math.max(this.shake, 0.16);
          }
          this.sound.grunt(ENEMIES[a.kind as keyof typeof ENEMIES].scale > 1.15);
        }
        break;
      }
      case "swing": {
        const a = this.actors.get(m.id);
        if (a) this.flourish(a.figure, a.combo++ % 3);
        break;
      }
      case "fell": {
        const a = this.actors.get(m.id);
        if (a) this.effects.emit("glint", v1.copy(a.figure.root.position).setY(a.figure.root.position.y + 0.8).clone(), 26, new Vector3(0, 1.6, 0), 2);
        break;
      }
      case "shot": {
        const from = new Vector3(m.x, groundHeight(m.x, m.z) + 1.45, m.z);
        const way = new Vector3(m.tx - m.x, 0, m.tz - m.z).normalize();
        from.addScaledVector(way, 0.9);
        this.effects.emit("flash", from, 1, way.clone().multiplyScalar(2), 0.4, 0.28);
        this.effects.emit("smoke", from, 5, way.clone().multiplyScalar(4), 1.4, 0.3);
        this.effects.emit("spark", from, 10, way.clone().multiplyScalar(16), 2, 0.5);
        this.sound.shot();
        break;
      }
      case "volley":
        this.volley(m);
        break;
      case "sunk": {
        const v = this.vessels.get(m.id);
        if (v) {
          v.sinking = true;
          v.ship.sinking = 0.01;
          for (let i = 0; i < 6; i++) this.wait(i * 0.35, () => this.effects.impact(v.ship.toWorld(v1.set((Math.random() - 0.5) * 5, 3, (Math.random() - 0.5) * 20), new Vector3())));
        }
        break;
      }
      case "slam": {
        const mesh = warning();
        mesh.position.set(m.x, groundHeight(m.x, m.z) + 0.15, m.z);
        this.scene.add(mesh);
        this.rings.push({ mesh, until: this.time + 1.36, r: m.r });
        this.wait(1.36, () => {
          this.shake = 1;
          this.sound.cannon(10);
          for (let i = 0; i < 18; i++) {
            const a = (i / 18) * Math.PI * 2;
            this.effects.emit("smoke", new Vector3(m.x + Math.cos(a) * m.r * 0.8, mesh.position.y, m.z + Math.sin(a) * m.r * 0.8), 1, new Vector3(Math.cos(a) * 3, 1.5, Math.sin(a) * 3), 1, 0.5);
          }
        });
        break;
      }
      case "boss":
        this.introduce(m.id, m.title, m.line);
        break;
      case "opened":
        this.openChest(m.chest);
        break;
      case "reward":
        if (m.from) this.effects.emit("glint", new Vector3(m.from.x, floor(m.from.x, m.from.z) + 1, m.from.z), 18, new Vector3(0, 1.2, 0), 1.2);
        if (m.reward.coins) this.sound.coins();
        break;
      case "dead":
        this.dead = true;
        this.hp = 0;
        if (this.mode === "ship" && this.ownShip) this.ownShip.sinking = 0.01;
        break;
      case "alive":
        this.dead = false;
        this.hp = m.hp;
        this.at.set(m.x, m.y, m.z);
        this.setMode("foot", 0);
        this.rest();
        break;
    }
  }
  private wait(seconds: number, run: () => void) {
    this.queue.push({ at: this.time + seconds, run });
  }
  private front(d: number) {
    return new Vector3(this.at.x + Math.sin(this.yaw) * d, this.at.y + 1.35, this.at.z + Math.cos(this.yaw) * d);
  }
  private float(text: string, color: string, at: Vector3) {
    if (this.tags.length > 14) return;
    const tag = new Tag(color);
    tag.set(text, null);
    tag.sprite.position.copy(at).add(v1.set((Math.random() - 0.5) * 0.5, 0.35, (Math.random() - 0.5) * 0.5));
    this.scene.add(tag.sprite);
    this.tags.push({ sprite: tag.sprite, until: this.time + 0.9 });
  }

  /** Brings the cast on stage to match the latest picture from the server. */
  private meet() {
    if (!this.m) return;
    const now = this.time;
    for (const p of this.others) {
      if (p.id === this.me) {
        // The server is the judge of health; position stays with the player.
        if (!this.dead) this.hp = p.hp;
        // After a reload or a dropped line, the server still knows how things stood.
        if (p.stance === "dead") this.dead = true;
        this.hull = p.hull;
        this.hud.max = p.max;
        continue;
      }
      if (p.mode === "ship") {
        this.vessel(p.id, p.name, p.x, p.z, p.yaw, p.speed, p.hull / shipClass(p.ship).hull, false, shipClass(p.ship).scale);
        this.dismiss(p.id);
        continue;
      }
      this.scuttle(p.id);
      let a = this.actors.get(p.id);
      const kind = `hero${p.look}`;
      if (a && a.kind !== kind) {
        this.dismiss(p.id);
        a = undefined;
      }
      if (!a) a = this.enter(p.id, kind, new Figure(this.m, hero(p.look)), p, "#bfe3ff");
      a.to = { x: p.x, y: p.y, z: p.z, yaw: p.yaw };
      a.seen = now;
      a.tag.set(p.away ? `${p.name} (reconnecting)` : p.name, p.hp / p.max);
      const gait: Gait = p.stance === "run" ? "run" : p.stance === "walk" ? (p.speed > 2.7 ? "run" : "walk") : p.stance === "swim" || p.stance === "jump" || p.stance === "roll" || p.stance === "dead" ? p.stance : "stand";
      a.figure.pirate.gait = gait;
      a.figure.pirate.sheathe(p.stance === "swim");
      if (p.stance === "block" && a.act !== "block") a.figure.pirate.pose("parry", 0.12);
      if (p.stance !== "block" && a.act === "block") a.figure.pirate.pose("stand", 0.25);
      a.act = p.stance;
    }
    for (const e of this.enemies) {
      const type = ENEMIES[e.kind];
      let a = this.actors.get(e.id);
      if (!a) {
        if (e.act === "dead" && e.hp <= 0) continue;
        a = this.enter(e.id, e.kind, new Figure(this.m, FOES[e.kind], type.scale), { ...e, y: groundHeight(e.x, e.z) }, type.boss ? "#ffb39a" : "#f0c9b6");
        a.figure.pirate.anger = 1;
        a.tag.sprite.position.y = 2.2;
      }
      a.to = { x: e.x, y: groundHeight(e.x, e.z), z: e.z, yaw: e.yaw };
      a.seen = now;
      a.hp = e.hp;
      a.tag.set(type.name, e.hp / e.max);
      a.tag.sprite.visible = e.act !== "dead" && flat(e, this.at) < 24;
      const p = a.figure.pirate;
      if (e.act !== a.act) {
        const poses: Record<string, PoseName> = { idle: "stand", walk: "stand", wind: e.kind === "musketeer" ? "aim" : "wind", slash: e.kind === "musketeer" ? "aim" : "slash", hurt: "hurt", slam: "slam", summon: "cheer", dead: "stand" };
        p.pose(poses[e.act], { wind: 0.3, slash: 0.13, hurt: 0.1, slam: 0.5 }[e.act as string] ?? 0.25);
        if (e.act === "slash" && flat(e, this.at) < 20 && e.kind !== "musketeer") this.sound.swing();
        a.act = e.act;
      }
      p.gait = e.act === "dead" ? "dead" : e.act === "walk" ? (e.kind === "brute" || flat(a.figure.root.position, e) < 0.12 ? "walk" : "run") : "stand";
    }
    for (const r of this.raiders) if (r.hp > 0 || this.vessels.has(r.id)) this.vessel(r.id, "Errata raider", r.x, r.z, r.yaw, r.speed, r.hp / r.max, true, 0.95);
  }
  private enter(id: string, kind: string, figure: Figure, at: { x: number; y: number; z: number; yaw: number }, color: string): Actor {
    figure.root.position.set(at.x, at.y, at.z);
    figure.root.rotation.y = at.yaw;
    figure.shadow(this.q.level !== "low");
    const tag = new Tag(color);
    tag.sprite.position.y = 2.12;
    figure.root.add(tag.sprite);
    this.scene.add(figure.root);
    const actor: Actor = { figure, tag, to: at, seen: this.time, act: "", kind, hp: 0, combo: 0 };
    this.actors.set(id, actor);
    return actor;
  }
  private dismiss(id: string) {
    const a = this.actors.get(id);
    if (!a) return;
    a.tag.dispose();
    a.figure.dispose();
    this.actors.delete(id);
  }
  private vessel(id: string, name: string, x: number, z: number, yaw: number, speed: number, health: number, enemy: boolean, scale: number) {
    let v = this.vessels.get(id);
    if (!v) {
      const ship = new Ship(this.m, this.q, enemy);
      ship.root.scale.setScalar(scale);
      ship.place(x, z, yaw);
      const tag = new Tag(enemy ? "#ffb39a" : "#bfe3ff");
      tag.sprite.scale.set(13, 3.25, 1);
      tag.sprite.position.y = 25;
      ship.root.add(tag.sprite);
      this.scene.add(ship.root);
      v = { ship, tag, to: { x, z, yaw, speed }, id, sinking: false };
      this.vessels.set(id, v);
    }
    if (v.sinking && health > 0.5) {
      v.sinking = false;
      v.ship.sinking = 0;
      v.ship.place(x, z, yaw);
    }
    v.to = { x, z, yaw, speed };
    v.ship.hull = health * 100;
    v.tag.set(name, health);
  }
  private scuttle(id: string) {
    const v = this.vessels.get(id);
    if (!v) return;
    v.tag.dispose();
    v.ship.root.removeFromParent();
    v.ship.dispose();
    this.vessels.delete(id);
  }

  // ------------------------------------------------------------ What the player does

  turn(dx: number, dy: number) {
    const k = 0.0032 * this.look.sensitivity;
    this.orbit.yaw -= dx * k;
    this.orbit.pitch = clamp(this.orbit.pitch + dy * k * (this.look.invert ? -1 : 1), -0.55, 1.25);
  }
  zoom(by: number) {
    this.orbit.reach = clamp(this.orbit.reach + by, 2.6, 8);
  }
  private busy() {
    return this.held || this.dead || this.shots.length > 0;
  }
  /** Menus and conversations hold the player still. */
  hold(on: boolean) {
    this.held = on;
    if (on) Object.assign(this.keys, { forward: 0, side: 0, sprint: false, block: false });
  }
  jump() {
    if (this.busy() || this.mode === "ship" || !this.grounded || this.rolling > 0 || this.stamina < 8) return;
    this.fall = 5.4;
    this.grounded = false;
    this.stamina -= 8;
  }
  roll() {
    if (this.busy() || this.mode === "ship" || !this.grounded || this.rolling > 0 || this.stamina < 22) return;
    this.rolling = 0.52;
    this.stamina -= 22;
    const [x, z] = this.wish();
    this.rollYaw = x || z ? Math.atan2(x, z) : this.yaw;
    this.sound.swing();
  }
  slash() {
    if (this.busy() || this.mode === "ship" || this.rolling > 0 || this.time < this.swing || this.stamina < 9 || this.swimming()) return;
    // Turn to the nearest foe in reach, which spares phones a second stick.
    let best: { d: number; yaw: number } | null = null;
    for (const [id, a] of this.actors) {
      const rival = this.others.some((p) => p.id === id);
      if (a.act === "dead" || (rival && a.kind.startsWith("hero") && !this.pvp)) continue;
      const d = flat(a.figure.root.position, this.at);
      if (d > 4.6 || (best && d > best.d)) continue;
      best = { d, yaw: Math.atan2(a.figure.root.position.x - this.at.x, a.figure.root.position.z - this.at.z) };
    }
    this.yaw = best ? best.yaw : this.orbit.yaw + Math.PI;
    this.combo = this.time - this.swing < 0.75 ? (this.combo + 1) % 3 : 0;
    this.swing = this.time + 0.44;
    this.stamina -= 9;
    if (this.hero) this.flourish(this.hero, this.combo);
    this.sound.swing();
    this.send({ t: "slash", yaw: this.yaw });
  }
  pvp = false;
  private flourish(f: Figure, n: number) {
    const [ready, blow] = ([["wind", "slash"], ["slash", "back"], ["guard", "thrust"]] as [PoseName, PoseName][])[n % 3];
    f.pirate.pose(ready, 0.07);
    this.wait(0.08, () => f.pirate.pose(blow, 0.12));
    if (f === this.hero) this.wait(0.46, () => this.time > this.swing && this.rest());
    else this.wait(0.5, () => f.pirate.pose("stand", 0.25));
  }
  private rest() {
    if (this.hero && !this.dead) this.hero.pirate.pose(this.keys.block ? "parry" : "stand", 0.22);
  }
  interact() {
    if (this.busy() || !this.hud.prompt) return;
    const { id } = this.hud.prompt;
    if (id === "board") this.send({ t: "helm", on: true });
    else if (id === "land") this.send({ t: "helm", on: false });
    else this.send({ t: "use", id });
    this.sound.tap();
    // The server answers a boarding with the new position; get ready to switch.
    if (id === "board" || id === "land") this.switching = id === "board" ? "ship" : "foot";
  }
  private switching: "ship" | "foot" | null = null;
  fire(side: "port" | "starboard") {
    if (this.busy() || this.mode !== "ship" || this.sailing[side] > this.time) return;
    this.sailing[side] = this.time + 3;
    this.send({ t: "fire", side });
  }

  private setMode(mode: "foot" | "ship", yaw: number) {
    this.mode = mode;
    this.switching = null;
    if (mode === "ship") {
      const kind = shipClass(this.save?.ship ?? "sloop");
      if (!this.ownShip || this.ownShipId !== kind.id) {
        this.ownShip?.root.removeFromParent();
        this.ownShip?.dispose();
        this.ownShip = new Ship(this.m, this.q, false);
        this.ownShip.root.scale.setScalar(kind.scale);
        this.ownShipId = kind.id;
      }
      this.ownShip.sinking = 0;
      this.scene.add(this.ownShip.root);
      this.ownShip.place(this.at.x, this.at.z, yaw);
      this.ownShip.throttle = this.sailing.throttle = 0;
      if (this.hero) this.hero.root.visible = false;
      this.orbit.yaw = yaw;
      this.orbit.pitch = 0.32;
    } else {
      this.ownShip?.root.removeFromParent();
      if (this.hero) this.hero.root.visible = true;
      this.yaw = yaw;
      this.fall = 0;
      this.grounded = true;
    }
    this.snap = true;
  }
  private snap = true;

  /** Wanted direction in world space, from the stick and the camera. */
  private wish(): [number, number] {
    const { forward: f, side: s } = this.keys;
    const l = Math.hypot(f, s);
    if (l < 0.08) return [0, 0];
    const a = this.orbit.yaw + Math.PI;
    const k = Math.min(1, l) / l;
    return [(Math.sin(a) * f - Math.cos(a) * s) * k, (Math.cos(a) * f + Math.sin(a) * s) * k];
  }
  private swimming() {
    return floor(this.at.x, this.at.z) < -1.05 && this.at.y < 0.3;
  }

  private walk(delta: number) {
    const swim = this.swimming();
    let [x, z] = this.busy() ? [0, 0] : this.wish();
    let pace = swim ? SWIM : this.keys.block ? 1.7 : this.keys.sprint && this.stamina > 0 && this.winded <= 0 ? SPRINT : WALK;
    if (this.rolling > 0) {
      this.rolling -= delta;
      [x, z] = [Math.sin(this.rollYaw), Math.cos(this.rollYaw)];
      pace = 8.6;
      this.yaw = this.rollYaw;
    }
    // Swinging a sword roots you a little.
    if (this.time < this.swing) pace *= 0.35;
    const strength = Math.hypot(x, z);
    const moving = strength > 0.05;
    const goal = moving ? pace * Math.min(1, strength) : 0;
    this.speed += (goal - this.speed) * (1 - Math.exp(-delta * (this.grounded ? 13 : 3)));
    if (moving) {
      const to = Math.atan2(x, z);
      if (this.time >= this.swing && !this.keys.block) this.yaw += turnTo(this.yaw, to) * (1 - Math.exp(-delta * 13));
      this.drift = to;
    }
    if (this.keys.block && !moving) this.yaw += turnTo(this.yaw, this.orbit.yaw + Math.PI) * (1 - Math.exp(-delta * 12));
    const step = this.speed * delta;
    const next = { x: this.at.x + Math.sin(this.drift) * step, z: this.at.z + Math.cos(this.drift) * step };
    collide(next, 0.35);
    for (const s of this.views.get(this.hud.island)?.solids ?? []) {
      const dx = next.x - s.x;
      const dz = next.z - s.z;
      const min = s.r + 0.35;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min || d2 < 1e-6) continue;
      const d = Math.sqrt(d2);
      next.x = s.x + (dx / d) * min;
      next.z = s.z + (dz / d) * min;
    }
    for (const n of NPCS) {
      const d = flat(n.at, next);
      if (d < 0.75 && d > 0.01) {
        next.x = n.at.x + ((next.x - n.at.x) / d) * 0.75;
        next.z = n.at.z + ((next.z - n.at.z) / d) * 0.75;
      }
    }
    const here = floor(this.at.x, this.at.z);
    const there = floor(next.x, next.z);
    const run = Math.hypot(next.x - this.at.x, next.z - this.at.z);
    // Legs manage a steep path but not a cliff. Jumping clears a kerb such as a jetty's edge.
    const wall = there - Math.max(here, this.at.y) > Math.max(0.42, run * 1.5) && there > this.at.y + 0.42;
    const deep = groundHeight(next.x, next.z) < SWIM_DEPTH + 0.4 && there < 1;
    if (!wall && !deep) {
      this.at.x = next.x;
      this.at.z = next.z;
    } else this.speed *= 0.5;

    const ground = floor(this.at.x, this.at.z);
    if (ground < -1.05 && this.at.y < 0.6) {
      const sea = this.ocean.height(this.at.x, this.at.z) - 1.06;
      if (this.at.y > sea + 0.5) {
        this.fall -= 14 * delta;
        this.at.y += this.fall * delta;
        if (this.at.y <= sea + 0.5) {
          this.effects.splash(new Vector3(this.at.x, 0.1, this.at.z), 0.35);
          this.sound.splash();
        }
      } else this.at.y += (sea - this.at.y) * (1 - Math.exp(-delta * 6));
      this.grounded = true;
    } else if (!this.grounded || this.at.y > ground + 0.35) {
      this.grounded = false;
      this.fall -= 14.5 * delta;
      this.at.y += this.fall * delta;
      if (this.at.y <= ground) {
        if (this.fall < -7) this.shake = Math.max(this.shake, 0.25);
        this.at.y = ground;
        this.fall = 0;
        this.grounded = true;
        this.sound.step("sand");
      }
    } else {
      this.at.y += (ground - this.at.y) * (1 - Math.exp(-delta * 22));
      this.fall = 0;
    }

    const sprinting = pace === SPRINT && moving && this.grounded;
    this.stamina = clamp(this.stamina + (sprinting ? -8 : this.keys.block ? 3 : this.rolling > 0 ? 0 : swim && moving ? -4 : 18) * delta, 0, 100);
    if (this.stamina <= 0) this.winded = 1.6;
    this.winded -= delta;

    const h = this.hero;
    if (!h) return;
    h.root.position.copy(this.at);
    h.root.rotation.y += turnTo(h.root.rotation.y, this.yaw) * (1 - Math.exp(-delta * 18));
    h.pirate.gait = this.dead ? "dead" : this.rolling > 0 ? "roll" : swim ? "swim" : !this.grounded ? "jump" : this.speed > 3 ? "run" : this.speed > 0.35 ? "walk" : "stand";
    h.pirate.sheathe(swim);
    if (this.keys.block !== this.blocking) {
      this.blocking = this.keys.block;
      if (this.time >= this.swing) h.pirate.pose(this.blocking ? "parry" : "stand", 0.12);
    }
    if (this.speed > 0.6 && this.grounded && this.rolling <= 0) {
      this.stepAt -= delta * this.speed;
      if (this.stepAt < 0) {
        this.stepAt = swim ? 2.6 : 1.75;
        const g = groundHeight(this.at.x, this.at.z);
        this.sound.step(swim || g < 0.35 ? (g < 0.35 && this.at.y > 1 ? "wood" : "water") : "sand");
        if (!swim && this.speed > 5 && g > 0.6) this.effects.emit("smoke", v1.copy(this.at).clone(), 1, new Vector3(0, 0.5, 0), 0.4, 0.13);
        if (!swim && g < 0.35 && this.at.y < 1) this.effects.emit("spray", v1.copy(this.at).setY(0.1).clone(), 3, new Vector3(0, 1.2, 0), 0.9, 0.22);
      }
    }
  }
  private drift = 0;
  private blocking = false;

  private steer(delta: number, night: number) {
    const s = this.ownShip;
    if (!s) return;
    const kind = shipClass(this.save?.ship ?? "sloop");
    const free = !this.busy();
    const want = free ? -this.keys.side : 0;
    s.rudder += (want - s.rudder) * (1 - Math.exp(-delta * 3.2));
    if (free) this.sailing.throttle = clamp(this.sailing.throttle + this.keys.forward * delta * 0.7);
    // The ship model runs at 12.5 metres a second under full sail; classes differ.
    s.throttle = (this.sailing.throttle * kind.speed) / 12.5;
    const before = { x: s.position.x, z: s.position.z };
    s.update(delta, this.time, this.ocean, night);
    for (const [ahead, side] of [[13, 0], [6, 4], [6, -4], [-10, 0]]) {
      const x = s.position.x + (Math.sin(s.heading) * ahead + Math.cos(s.heading) * side) * kind.scale;
      const z = s.position.z + (Math.cos(s.heading) * ahead - Math.sin(s.heading) * side) * kind.scale;
      const h = groundHeight(x, z);
      if (h < -3.2) continue;
      const gx = groundHeight(x + 3, z) - groundHeight(x - 3, z);
      const gz = groundHeight(x, z + 3) - groundHeight(x, z - 3);
      const l = Math.hypot(gx, gz) || 1;
      const push = Math.min(0.5, (h + 3.2) * 0.12);
      s.position.x -= (gx / l) * push;
      s.position.z -= (gz / l) * push;
      s.speed *= 0.96;
    }
    if (groundHeight(s.position.x, s.position.z) > -1.6) Object.assign(s.position, before);
    this.at.copy(s.position);
    if (s.speed > 4 && Math.random() < delta * s.speed * 2)
      for (const side of [-1, 1]) this.effects.emit("spray", s.toWorld(v1.set(side * 1.1, 0.4, 12.4), new Vector3()), 2, new Vector3(Math.cos(s.heading) * side * 2.6, 1.8 + s.speed * 0.12, -Math.sin(s.heading) * side * 2.6), 1.8, 0.75);
  }

  private volley(m: Extract<ToClient, { t: "volley" }>) {
    const from = m.from === this.me ? this.ownShip : this.vessels.get(m.from)?.ship;
    const target = m.to ? (m.to === this.me ? this.ownShip : this.vessels.get(m.to)?.ship) : null;
    if (!from) return;
    const out = from.toWorld(v1.set(m.side === "port" ? 1 : -1, 0, 0), new Vector3()).sub(from.toWorld(v1.set(0, 0, 0), new Vector3())).setY(0).normalize();
    from.shove((m.side === "port" ? -1 : 1) * 0.05);
    from.guns[m.side].forEach((gun, i) =>
      this.wait(i * 0.08, () => {
        const muzzle = from.toWorld(gun, new Vector3());
        this.effects.cannon(muzzle, out);
        this.sound.cannon(muzzle.distanceTo(this.camera.position) * 0.5);
        if (from === this.ownShip) this.shake = Math.min(1, this.shake + 0.16);
        // The server has already decided how many strike home; the rest fall short or long.
        const hits = i < m.hits;
        const end = target ? target.position.clone() : muzzle.clone().addScaledVector(out, 95);
        end.x += (Math.random() - 0.5) * (hits ? 6 : 30);
        end.z += (Math.random() - 0.5) * (hits ? 6 : 30);
        end.y = hits ? 2 + Math.random() * 2 : 0;
        const time = Math.max(0.3, m.flight / 1000);
        const v = end.clone().sub(muzzle).divideScalar(time);
        v.y += 0.5 * 9.81 * time;
        const ball = { at: muzzle.clone(), v, from: "player" as const, live: true };
        this.effects.balls.push(ball);
        this.wait(time, () => {
          ball.live = false;
          if (hits) {
            this.effects.impact(end);
            this.sound.hit();
          } else {
            this.effects.splash(end.setY(0), 0.9);
            if (end.distanceTo(this.camera.position) < 90) this.sound.splash();
          }
        });
      }),
    );
  }

  // ------------------------------------------------------------ Short films

  private film(shots: Shot[], after?: () => void) {
    this.shots = shots;
    this.shotTime = 0;
    this.after = after ?? null;
    this.hud.title = shots[0].title ?? null;
    this.push();
  }
  skip() {
    if (!this.shots.length) return;
    this.shots = [];
    this.cut();
  }
  private cut() {
    this.hud.title = null;
    this.snap = true;
    const after = this.after;
    this.after = null;
    after?.();
    this.push();
  }
  /** The opening, played once for a new pirate. */
  prologue(after: () => void) {
    const i = ISLANDS[0];
    const d = DOCKS[0];
    const out = v1.set(d.end.x - i.x, 0, d.end.z - i.z).normalize().clone();
    const side = new Vector3(out.z, 0, -out.x);
    this.film(
      [
        { seconds: 6.5, cut: true, fov: [38, 32], title: { main: "Every word was once kept in a single book." }, view: (t, at, look) => (at.set(i.x, 0, i.z).addScaledVector(out, i.radius * (2.3 - t * 0.35)).addScaledVector(side, 70 - t * 50), (at.y = 3 + t * 9), look.set(i.x, 14, i.z)) },
        { seconds: 6, cut: true, fov: [46, 40], title: { main: "The Red Errata tore it apart, and scattered it across five islands." }, view: (t, at, look) => (at.set(d.end.x, 6 + t * 2, d.end.z).addScaledVector(side, 16 - t * 9).addScaledVector(out, 9), look.set(d.root.x, 3, d.root.z)) },
        { seconds: 5.5, cut: true, fov: [40, 30], blur: 0.5, focus: () => this.camera.position.distanceTo(this.at), title: { kicker: "Pirates of the Lost Words", main: "Bring them home." }, view: (t, at, look) => (at.set(this.at.x + Math.sin(this.yaw + 0.5) * (4.2 - t), this.at.y + 1.5, this.at.z + Math.cos(this.yaw + 0.5) * (4.2 - t)), look.copy(this.at).setY(this.at.y + 1.35)) },
      ],
      after,
    );
  }
  private star = "";
  private starAt = { x: 0, z: 0 };
  private introduce(id: string, title: string, line: string) {
    this.sound.play("battle");
    const at0 = this.enemies.find((e) => e.id === id);
    if (!at0) return;
    const scale = ENEMIES[at0.kind].scale;
    this.star = id;
    this.starAt = { x: at0.x, z: at0.z };
    this.film([
      {
        seconds: 4.6, cut: true, fov: [42, 34], blur: 0.6, focus: () => this.camera.position.distanceTo(v2.set(at0.x, groundHeight(at0.x, at0.z) + 1.5, at0.z)), title: { main: title, line },
        view: (t, at, look) => {
          const a = this.actors.get(id)?.figure.root;
          const y = groundHeight(at0.x, at0.z);
          const face = (a?.rotation.y ?? at0.yaw) + 0.45 - t * 0.35;
          at.set(at0.x + Math.sin(face) * (4.4 - t * 1.3) * scale, y + 0.7 * scale + t * 0.7, at0.z + Math.cos(face) * (4.4 - t * 1.3) * scale);
          look.set(at0.x, y + 1.45 * scale, at0.z);
        },
      },
    ], () => (this.star = ""));
  }
  private openChest(id: string) {
    const c = CHESTS.find((c) => c.id === id);
    const view = c && this.villages.get(c.island)?.chests.get(id);
    if (!c || !view) return;
    view.chest.root.visible = true;
    view.opened = true;
    this.sound.creak();
    this.wait(0.8, () => this.effects.emit("glint", new Vector3(c.at.x, c.at.y + 0.9, c.at.z), 50, new Vector3(0, 1, 0), 1.4));
    if ((c.kind !== "grand" && c.kind !== "vault") || flat(c.at, this.at) > 8) return;
    const f = c.yaw;
    this.sound.fanfare();
    this.film([
      {
        seconds: 4.8, cut: true, fov: [40, 30], blur: 1, focus: () => this.camera.position.distanceTo(v2.set(c.at.x, c.at.y + 0.7, c.at.z)),
        view: (t, at, look) => {
          const e = smooth(0, 1, t);
          at.set(c.at.x + Math.sin(f + 0.5 - e * 0.25) * (3.8 - e * 1.1), c.at.y + 1.7 + e * 0.35, c.at.z + Math.cos(f + 0.5 - e * 0.25) * (3.8 - e * 1.1));
          look.set(c.at.x, c.at.y + 0.75 + e * 0.15, c.at.z);
        },
      },
    ]);
  }
  /** The sun comes up over the whole book. */
  epilogue(after: () => void) {
    const i = ISLANDS[4];
    this.sound.play("wonder");
    this.sound.fanfare();
    this.film(
      [
        { seconds: 9, cut: true, fov: [44, 36], title: { kicker: "The Lost Lexicon", main: "The words are home" }, view: (t, at, look) => {
          const a = 0.6 + t * 0.9;
          at.set(i.x + Math.sin(a) * i.radius * 1.7, 24 + t * 16, i.z + Math.cos(a) * i.radius * 1.7);
          look.set(i.x, 18, i.z);
        } },
      ],
      after,
    );
  }

  // ------------------------------------------------------------ The loop

  start() {
    this.sound.start();
    this.hud.ready = true;
    this.wake();
  }
  private wake() {
    if (this.raf || this.closed || document.hidden || !this.hud.ready) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }
  private frame = (now: number) => {
    this.raf = 0;
    if (this.closed || document.hidden) return;
    const ms = now - this.last;
    this.last = now;
    this.adapt(ms);
    this.step(Math.min(0.05, ms / 1000));
    this.draw(Math.min(0.05, ms / 1000));
    this.raf = requestAnimationFrame(this.frame);
  };
  private adapt(ms: number) {
    if (ms > 3000) return;
    this.pace += (Math.min(ms, 400) - this.pace) * 0.05;
    this.slowFor = this.pace > 23 ? this.slowFor + ms : this.pace < 15.5 ? this.slowFor - ms * 0.35 : 0;
    if (this.slowFor > 900 && this.scale > 0.55) {
      this.scale = Math.max(0.55, this.scale - 0.12);
      this.slowFor = 0;
      this.resize();
    } else if (this.slowFor > 6000 && this.q.level !== "low") {
      this.hud.slow = true;
      this.slowFor = 0;
    } else if (this.slowFor < -6000 && this.scale < 1) {
      this.scale = Math.min(1, this.scale + 0.08);
      this.slowFor = 0;
      this.resize();
    }
  }
  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setPixelRatio(this.q.pixelRatio * this.scale);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post?.resize(this.renderer.domElement.width, this.renderer.domElement.height);
  }

  private weatherNow(island: number): WeatherName {
    if (island === 3) return "moonlit";
    if (island === 4 && !this.save?.won) return "storm";
    const t = timeOfDay(Date.now() + this.offset);
    const day: WeatherName = t < 0.1 ? "dawn" : t < 0.52 ? (island === 1 ? "mist" : "clear") : t < 0.68 ? "golden" : t < 0.95 ? "moonlit" : "dawn";
    return day;
  }

  /** Moves the world on. Apart from drawing, so that tests can run it quickly. */
  step(delta: number) {
    this.time += delta;
    const { time } = this;
    shared.time.value = time;
    for (let i = this.queue.length - 1; i >= 0; i--) if (this.queue[i].at <= time) this.queue.splice(i, 1)[0].run();
    const night = clamp(1.2 - this.sky.now.power * 0.45);
    shared.wind.value = 0.7 + this.sky.now.sea * 0.75;
    shared.wet.value = this.sky.now.rain;
    this.m.glass.emissiveIntensity = 0.35 + night * 2.4 + (1 - clamp(this.sky.now.height / 16)) * 0.5;

    const island = nearestIsland(this.at);
    this.hud.island = island;
    const weather = this.weatherNow(island);
    if (weather !== this.weather) {
      this.weather = weather;
      this.sky.set(weather, 24);
    }
    if (this.switching) this.trySwitch();
    if (this.mode === "ship") this.steer(delta, night);
    else this.walk(delta);
    this.hero?.pirate.update(delta, time);
    this.fill.intensity = lerp(1.35, 0.42, night);
    // A lantern held out in front.
    this.lamp.position.set(this.at.x + Math.sin(this.yaw) * 1.3, this.at.y + 1.7, this.at.z + Math.cos(this.yaw) * 1.3);
    this.lamp.intensity = this.mode === "foot" ? night * 8 : 0;

    for (const [id, a] of this.actors) {
      const r = a.figure.root;
      const k = 1 - Math.exp(-delta * 11);
      const far = flat(r.position, a.to) > 9;
      r.position.x += (a.to.x - r.position.x) * (far ? 1 : k);
      r.position.z += (a.to.z - r.position.z) * (far ? 1 : k);
      const y = a.kind.startsWith("hero") ? a.to.y : groundHeight(r.position.x, r.position.z);
      r.position.y += (y - r.position.y) * (far ? 1 : k);
      r.rotation.y += turnTo(r.rotation.y, a.to.yaw) * k;
      const away = r.position.distanceTo(this.camera.position);
      // A film shows its star alone, without names over heads.
      r.visible = away < 110 && (!this.star || id === this.star || flat(r.position, this.starAt) > 7);
      a.tag.sprite.visible = !this.shots.length && (a.act !== "dead" || a.kind.startsWith("hero"));
      if (r.visible) a.figure.pirate.update(delta, time);
      this.fit(a.tag, away);
      if (time - a.seen > 1.5) this.dismiss(id);
    }
    for (const [id, v] of this.vessels) {
      const { ship: s, to } = v;
      s.speed = to.speed;
      s.throttle = clamp(to.speed / 12.5);
      s.update(delta, time, this.ocean, night);
      if (!v.sinking) {
        const k = 1 - Math.exp(-delta * 4);
        s.position.x += (to.x - s.position.x) * k;
        s.position.z += (to.z - s.position.z) * k;
        s.heading += turnTo(s.heading, to.yaw) * k;
        if (s.hull < 45 && Math.random() < delta * 7) this.effects.emit("darkSmoke", s.toWorld(v1.set(0, 4, (Math.random() - 0.5) * 12), new Vector3()), 1, new Vector3(0, 2.5, 0), 1);
      } else if (s.sinking > 13) this.scuttle(id);
      if (!v.sinking && !this.raiders.some((r) => r.id === id) && !this.others.some((p) => p.id === id && p.mode === "ship")) this.scuttle(id);
    }
    for (const { figure, id, tag } of this.folk) {
      const n = NPCS.find((n) => n.id === id)!;
      const d = flat(n.at, this.at);
      figure.root.visible = d < 90;
      tag.sprite.visible = !this.shots.length;
      if (!figure.root.visible) continue;
      // They look up when you come near.
      const to = d < 6 && this.mode === "foot" ? Math.atan2(this.at.x - n.at.x, this.at.z - n.at.z) : n.yaw;
      figure.root.rotation.y += turnTo(figure.root.rotation.y, to) * (1 - Math.exp(-delta * 4));
      figure.pirate.update(delta, time);
      this.fit(tag, figure.root.position.distanceTo(this.camera.position));
    }
    this.scenery(delta, night);
    for (const b of this.effects.balls) {
      b.v.y -= 9.81 * delta;
      b.at.addScaledVector(b.v, delta);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      const t = clamp(1 - (r.until - time) / 1.36);
      r.mesh.scale.set(r.r * t, 1, r.r * t);
      if (time < r.until) continue;
      r.mesh.removeFromParent();
      r.mesh.geometry.dispose();
      (r.mesh.material as MeshStandardMaterial).dispose();
      this.rings.splice(i, 1);
    }
    for (let i = this.tags.length - 1; i >= 0; i--) {
      const t = this.tags[i];
      t.sprite.position.y += delta * 1.1;
      t.sprite.material.opacity = clamp((t.until - time) * 3);
      if (time < t.until) continue;
      t.sprite.removeFromParent();
      t.sprite.material.map?.dispose();
      t.sprite.material.dispose();
      this.tags.splice(i, 1);
    }
    const boss = this.enemies.find((e) => ENEMIES[e.kind].boss && e.act !== "dead" && flat(e, this.at) < 34 && e.hp < e.max + 1 && this.actors.has(e.id) && this.fighting(e));
    this.hud.boss = boss ? { name: ENEMIES[boss.kind].name, hp: boss.hp / boss.max } : null;
    const danger = boss || this.enemies.some((e) => e.act !== "dead" && e.act !== "idle" && flat(e, this.at) < 15) || (this.mode === "ship" && this.raiders.some((r) => r.hp > 0 && flat(r, this.at) < 170));
    if (danger) this.calmAt = time + 7;
    this.sound.play(time < this.calmAt ? "battle" : this.weather === "moonlit" ? "night" : "calm");
    this.direct(delta);
    this.tellServer();
    this.lookAround();
    if (performance.now() - this.told > 100) this.push();
    this.sound.weather(this.mode === "ship" ? (this.ownShip?.speed ?? 0) : 0, this.sky.now.sea * (this.mode === "ship" ? 1 : 0.55), this.sky.now.rain);
  }
  private calmAt = 0;
  private fighting(e: EnemyState) {
    return e.act !== "idle" || e.hp < e.max;
  }
  /** Names keep a readable size: smaller close by, gone in the distance. */
  private fit(tag: Tag, away: number) {
    const k = clamp(away / 7.5, 0.24, 1.5);
    tag.sprite.scale.set(1.9 * k, 0.475 * k, 1);
    tag.sprite.material.opacity = clamp((34 - away) / 8);
  }
  private trySwitch() {
    const mine = this.others.find((p) => p.id === this.me);
    if (!mine || mine.mode !== this.switching) return;
    this.at.set(mine.x, mine.y, mine.z);
    this.setMode(mine.mode, mine.yaw);
  }

  private scenery(delta: number, night: number) {
    const { time } = this;
    for (const [i, view] of this.views) {
      view.update(time, this.camera.position, night);
      const village = this.villages.get(i);
      const near = Math.hypot(this.camera.position.x - ISLANDS[i].x, this.camera.position.z - ISLANDS[i].z) < ISLANDS[i].radius + 330;
      if (village) village.group.visible = near;
      if (!village || !near) continue;
      for (const c of village.chests.values()) {
        const goal = c.opened ? 1 : 0;
        if (c.open !== goal) c.open = clamp(c.open + delta / 1.9);
        if (c.chest.root.visible && flat(c.chest.root.position, this.at) < 60) c.chest.set(c.open, time);
      }
      for (const t of village.things.values()) {
        if (t.ring) {
          t.ring.rotation.y = time * 0.5;
          t.ring.rotation.z = Math.sin(time * 0.4) * 0.25;
          t.ring.position.y = 2.75 + Math.sin(time) * 0.08;
        }
        if (t.flame?.visible) t.flame.scale.y = 1 + Math.sin(time * 13 + t.thing.n) * 0.2;
        if (t.lit) t.lit.intensity = t.flame?.visible ? 34 * (0.85 + 0.15 * Math.sin(time * 11 + t.thing.n)) : 0;
      }
      const mist = view.group.userData.mist as Vector3 | undefined;
      if (mist && Math.random() < delta * 5 && mist.distanceTo(this.camera.position) < 200) this.effects.emit("mist", mist, 1, new Vector3(0, 1.2, 0), 4, 1.3);
    }
    for (const [id, s] of this.letters) {
      const t = THINGS.find((t) => t.id === id)!;
      s.visible = flat(t.at, this.at) < 75;
      if (!s.visible) continue;
      s.position.y = t.at.y + 1.25 + Math.sin(time * 1.7 + t.n) * 0.12;
      if (Math.random() < delta * 2.5) this.effects.emit("glint", s.position.clone(), 1, new Vector3(0, 0.5, 0), 0.8);
    }
    for (const [id, g] of this.crates) {
      const f = FLOTSAM.find((f) => f.id === id)!;
      g.visible = !this.gone.has(id) && flat(f, this.camera.position) < 420;
      if (!g.visible) continue;
      g.position.y = this.ocean.height(f.x, f.z) + 0.1;
      g.rotation.set(Math.sin(time * 0.8 + f.x) * 0.16, f.x, Math.cos(time * 0.7 + f.z) * 0.16);
    }
  }

  private tellServer() {
    const now = performance.now();
    if (now - this.sentAt < 100 || this.dead || this.switching || !this.me) return;
    this.sentAt = now;
    if (this.mode === "ship" && this.ownShip) {
      this.send({ t: "move", x: this.at.x, y: 0, z: this.at.z, yaw: this.ownShip.heading, stance: "sail", speed: this.ownShip.speed });
      return;
    }
    const swim = this.swimming();
    const stance: Stance = this.rolling > 0 ? "roll" : this.keys.block ? "block" : swim ? "swim" : !this.grounded ? "jump" : this.speed > 5.2 ? "run" : this.speed > 0.3 ? "walk" : "idle";
    this.send({ t: "move", x: this.at.x, y: this.at.y, z: this.at.z, yaw: this.yaw, stance, speed: this.speed });
  }

  /** What the player could do here, for the prompt on screen. */
  private lookAround() {
    const { save } = this;
    if (!save || this.dead || this.shots.length) {
      this.hud.prompt = null;
      return;
    }
    let best: (Prompt & { d: number }) | null = null;
    const offer = (id: string, verb: string, name: string, at: { x: number; z: number }, reach: number) => {
      const d = flat(at, this.at);
      if (d < reach && (!best || d < best.d)) best = { id, verb, name, d };
    };
    if (this.mode === "ship") {
      for (const f of FLOTSAM) if (!this.gone.has(f.id)) offer(f.id, "Haul in", "drifting crate", f, 16);
      for (const d of DOCKS) offer("land", d.island > save.unlocked ? "Try to land at" : "Land at", ISLANDS[d.island].name, d.berth, 46);
    } else {
      for (const n of NPCS) offer(n.id, "Speak to", n.name, n.at, 3.2);
      for (const t of THINGS) {
        if (t.kind === "plate" || (t.kind === "glyph" && !this.letters.has(t.id)) || save.found.includes(t.id)) continue;
        if (save.opened.includes(t.id) && t.kind !== "shrine") continue;
        offer(t.id, { glyph: "Take", stone: "Read", lantern: "Light", bottle: "Open", shrine: "Use", cat: "Greet" }[t.kind], { glyph: `the letter ${this.letters.get(t.id)?.name}`, stone: "the cipher stone", lantern: "the lantern", bottle: "the bottle", shrine: "the word shrine", cat: "the small black cat" }[t.kind], t.at, 2.7);
      }
      for (const c of CHESTS) if (!save.opened.includes(c.id)) offer(c.id, c.kind === "dig" ? "Dig" : "Open", { lock: "the word-locked chest", grand: "the great chest", dig: "at the crossed driftwood", vault: "the temple vault" }[c.kind], c.at, 3);
      for (const d of DOCKS) offer("board", "Board", shipClass(save.ship).name, d.end, 4.5);
    }
    this.hud.prompt = best ? { id: (best as Prompt).id, verb: (best as Prompt).verb, name: (best as Prompt).name } : null;
  }

  private direct(delta: number) {
    const shot = this.shots[0];
    const at = eyeAt;
    const look = eyeLook;
    let fov = 55;
    let blur = 0;
    let ease = 1;
    if (shot) {
      this.shotTime += delta;
      const t = Math.min(1, this.shotTime / shot.seconds);
      shot.view(t, at, look);
      fov = lerp(shot.fov?.[0] ?? 44, shot.fov?.[1] ?? 44, smooth(0, 1, t));
      if (this.camera.aspect < 1) fov = Math.min(76, fov * 1.45);
      blur = shot.blur ?? 0;
      if (this.post) {
        const edge = Math.min(this.shotTime, shot.seconds - this.shotTime + (this.shots.length > 1 ? 0 : 0.25));
        this.post.fade = shot.cut ? 1 - smooth(0, 0.4, edge) : 0;
        if (shot.focus) this.post.focus = shot.focus();
      }
      if (this.shotTime >= shot.seconds) {
        this.shots.shift();
        this.shotTime = 0;
        this.hud.title = this.shots[0]?.title ?? null;
        if (!this.shots.length) this.cut();
        else this.push();
      }
    } else {
      if (this.post) this.post.fade = Math.max(0, this.post.fade - delta * 3);
      const tall = this.camera.aspect < 1;
      const { yaw, pitch } = this.orbit;
      if (this.mode === "ship" && this.ownShip) {
        const k = shipClass(this.save?.ship ?? "sloop").scale;
        // Astern the camera drifts back behind the ship unless it is being moved.
        const a = yaw + Math.PI;
        const reach = 33 * k + this.ownShip.speed * 0.4;
        at.set(this.at.x + Math.sin(a) * Math.cos(pitch) * reach, 4 + Math.sin(pitch) * reach + 2, this.at.z + Math.cos(a) * Math.cos(pitch) * reach);
        look.set(this.at.x - Math.sin(a) * 9, 7 * k, this.at.z - Math.cos(a) * 9);
        this.orbit.yaw += turnTo(this.orbit.yaw, this.ownShip.heading) * (1 - Math.exp(-delta * 0.55)) * Math.min(1, this.ownShip.speed / 5);
        fov = (tall ? 66 : 52) + this.ownShip.speed * 0.4;
        ease = 1 - Math.exp(-delta * 5);
      } else {
        const reach = this.orbit.reach * (tall ? 1.25 : 1);
        const eye = this.swimming() ? 1.5 : 1.55;
        // Over the right shoulder, pulled in when a hillside is in the way.
        const sx = -Math.cos(yaw) * 0.45;
        const sz = Math.sin(yaw) * 0.45;
        look.set(this.at.x + sx, this.at.y + eye, this.at.z + sz);
        // Where a slope or a wall is in the way, look over it first, and only then come closer.
        let d = 0;
        let lift = 0;
        for (let up = 0; up <= 0.75 && d < reach; up += 0.15) {
          const free = this.clear(look, yaw, Math.min(1.35, pitch + up), reach);
          if (free > d + 0.4) [d, lift] = [free, up];
        }
        this.lift += (lift - this.lift) * (1 - Math.exp(-delta * 7));
        const high = Math.min(1.35, pitch + this.lift);
        this.near += (d - this.near) * (1 - Math.exp(-delta * (d < this.near ? 18 : 4)));
        at.set(look.x + Math.sin(yaw) * Math.cos(high) * this.near, look.y + Math.sin(high) * this.near, look.z + Math.cos(yaw) * Math.cos(high) * this.near);
        fov = (tall ? 68 : 57) + (this.speed > 5.5 ? 4 : 0);
        ease = 1 - Math.exp(-delta * 20);
      }
    }
    at.y = Math.max(at.y, this.ocean.height(at.x, at.z) + 0.3, groundHeight(at.x, at.z) + 0.3);
    if (this.snap && !shot) {
      ease = 1;
      this.snap = false;
    }
    this.camera.position.lerp(at, ease);
    this.target.lerp(look, ease);
    this.shake *= Math.exp(-delta * 4.5);
    if (this.shake > 0.01 && !this.look.still) {
      const k = this.shake * (this.mode === "ship" ? 0.3 : 0.07);
      this.camera.position.add(v1.set(Math.sin(this.time * 61) * k, Math.sin(this.time * 73) * k, Math.sin(this.time * 67) * k));
    }
    this.camera.lookAt(this.target);
    this.camera.fov = shot ? fov : lerp(this.camera.fov, fov, 1 - Math.exp(-delta * 6));
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    if (this.post) this.post.blur += (blur - this.post.blur) * 0.12;
    if (this.hero) this.hero.root.visible = this.mode === "foot" && (Boolean(shot) || this.near > 1.1);
  }
  private lift = 0;
  /** How far back the camera can go before it meets something. */
  private clear(look: Vector3, yaw: number, pitch: number, reach: number) {
    for (let i = 1; i <= 8; i++) {
      const n = (i / 8) * reach;
      const y = look.y + Math.sin(pitch) * n;
      const x = look.x + Math.sin(yaw) * Math.cos(pitch) * n;
      const z = look.z + Math.cos(yaw) * Math.cos(pitch) * n;
      if (groundHeight(x, z) + 0.35 > y || this.inside(x, z, y)) return Math.max(0.9, ((i - 1) / 8) * reach);
    }
    return reach;
  }
  private near = 4.6;
  private target = new Vector3();
  private inside(x: number, z: number, y: number) {
    const p = { x, z };
    collide(p, 0.15);
    return (p.x !== x || p.z !== z) && y < floor(x, z) + 4.5;
  }

  private push() {
    this.told = performance.now();
    const h = this.hud;
    const kind = shipClass(this.save?.ship ?? "sloop");
    h.mode = this.mode;
    h.hp = Math.round(this.hp);
    h.stamina = this.stamina;
    h.hull = this.hull;
    h.hullMax = kind.hull;
    h.speed = this.mode === "ship" ? (this.ownShip?.speed ?? 0) : this.speed;
    h.sail = this.sailing.throttle;
    h.reload = { port: clamp((this.sailing.port - this.time) / 3), starboard: clamp((this.sailing.starboard - this.time) / 3) };
    h.x = this.at.x;
    h.z = this.at.z;
    h.yaw = this.mode === "ship" ? (this.ownShip?.heading ?? 0) : this.yaw;
    h.view = this.orbit.yaw + (this.mode === "ship" ? 0 : Math.PI);
    h.dead = this.dead;
    h.cinematic = this.shots.length > 0;
    h.crew = this.others.map((p) => ({ id: p.id, name: p.name, hp: p.hp, max: p.max, x: p.x, z: p.z, away: Boolean(p.away), you: p.id === this.me, mode: p.mode }));
    h.foes = this.enemies.filter((e) => e.act !== "dead").map((e) => ({ x: e.x, z: e.z }));
    h.raiders = this.raiders.filter((r) => r.hp > 0).map((r) => ({ x: r.x, z: r.z }));
    this.onHud({ ...h });
  }

  draw(delta: number) {
    const { renderer, camera, sky, time } = this;
    const ships = [...(this.mode === "ship" && this.ownShip ? [this.ownShip] : []), ...[...this.vessels.values()].map((v) => v.ship).sort((a, b) => flat(a.position, this.at) - flat(b.position, this.at))];
    this.ocean.setTrail("trailA", ships[0]?.trail ?? []);
    this.ocean.setTrail("trailB", ships[1]?.trail ?? []);
    const focus = this.shots.length ? this.target : this.at;
    sky.update(delta, time, v1.set(Math.round(focus.x), focus.y, Math.round(focus.z)));
    this.ocean.update(time, sky, camera.position);
    this.effects.update(delta, time, sky, camera, renderer.domElement.height);
    if (this.q.reflections && this.mirrorTurn++ % 2 === 0) this.ocean.reflect(renderer, this.scene, camera, this.effects.all as Object3D[]);
    const night = clamp(1.2 - sky.now.power * 0.45);
    if (this.post) this.post.render(this.scene, camera, sky, time, delta, night);
    else renderer.render(this.scene, camera);
  }

  debug() {
    return { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, x: this.at.x, y: this.at.y, z: this.at.z, mode: this.mode, actors: [...this.actors.keys()].length, others: this.others.length, pace: Math.round(this.pace), scale: this.scale, islands: this.villages.size };
  }
  dispose() {
    this.closed = true;
    cancelAnimationFrame(this.raf);
    this.sound.stop();
    this.cleanup.forEach((off) => off());
    for (const id of [...this.actors.keys()]) this.dismiss(id);
    for (const id of [...this.vessels.keys()]) this.scuttle(id);
    this.ownShip?.dispose();
    this.scene.traverse((o) => (o as { geometry?: { dispose(): void } }).geometry?.dispose());
    disposeBaked();
    this.sky?.dispose();
    this.ocean?.dispose();
    this.post?.dispose();
    this.effects?.dispose();
    this.m?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
