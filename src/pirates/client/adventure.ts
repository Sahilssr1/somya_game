/** The 3D side of the game: your own movement, everyone else's as the server reports it, the camera and the scenery. */
import { ACESFilmicToneMapping, Color, Group, HemisphereLight, type Mesh, MeshStandardMaterial, NoToneMapping, type Object3D, PCFShadowMap, PerspectiveCamera, PointLight, Scene, type Sprite, Vector3, WebGLRenderer, ShaderChunk } from "three";
import { Sound } from "@/voyage/audio";
import { Effects } from "@/voyage/effects";
import { createIsland, type IslandView, shared } from "@/voyage/island";
import { createMaterials } from "@/voyage/materials";
import { clamp, lerp, smooth } from "@/voyage/noise";
import { Ocean } from "@/voyage/ocean";
import { Post } from "@/voyage/post";
import type { Quality } from "@/voyage/quality";
import { Ship } from "@/voyage/ship";
import { Sky, type WeatherName } from "@/voyage/sky";
import { shipClass } from "../shared/items";
import type { EnemyState, PlayerState, RaiderState, Save, ToClient, ToServer } from "../shared/protocol";
import { lettersFor } from "../shared/vocabulary";
import { CHESTS, collide, DOCKS, ENEMIES, FLOTSAM, flat, ISLANDS, keepClear, nearestIsland, NPCS, FINDS, towers, THINGS, timeOfDay } from "../shared/world";
import type { Attack } from "../shared/combat";
import { disposeBodies } from "./body";
import { Capture, NEAR } from "./capture";
import { loadClips } from "./clips";
import { Figure } from "./figure";
import { Finds } from "./finds";
import { deckAt, floor, Hero, type World } from "./hero";
import { Horizon } from "./horizon";
import { type Aim, lasts, scene, type Stage } from "./scenes";
import { ashore, type Deck, drive, shipOf, STATIONS, wind } from "../shared/ship";
import { captainOf, CREW, STILLWATER } from "../shared/story";
import { BEHIND, People, type Person } from "./people";
import { Trail } from "./sword";
import { height, loadSea } from "./field";
import { Flora } from "./flora";
import { asQuality, type Graphics, Governor, LADDER, pixelRatio, type Preset, PRESETS, remember } from "./graphics";
import { Land } from "./land";
import type { Settings } from "./settings";
import { groundMaterial, loadSurfaces, reclad, type Surfaces } from "./surfaces";
import { FOES, FOLK, hero as lookOf } from "./looks";
import { buildVillage, flotsam, letterSprite, Tag, type Village, warning } from "./structures";

export interface Prompt {
  id: string;
  verb: string;
  name: string;
}
export interface Hud {
  started: boolean;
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
  title: { kicker?: string; main: string; line?: string; who?: string; talk?: boolean } | null;
  crew: { id: string; name: string; hp: number; max: number; x: number; z: number; away: boolean; you: boolean; mode: "foot" | "ship" }[];
  foes: { x: number; z: number }[];
  raiders: { x: number; z: number; flag?: RaiderState["flag"]; lame?: boolean }[];
  /** Held in view, and how it is doing. */
  lock: string | null;
  ready: boolean;
  climbing: boolean;
  capturing: boolean;
  /** How near a hidden word is, 0 to 1. */
  whisper: number;
  /** At the foot of a watchtower. */
  tower: boolean;
  /** The wind against the view, how well she takes it, and whether chain shot has torn her sails. */
  wind: { to: number; draw: number; force: number; torn: boolean } | null;
  /** Words called across the water. */
  bark: { who: string; text: string } | null;
  /** An enemy ship worth watching: her captain, and what is left of her. */
  rival: { name: string; hp: number; lame: boolean } | null;
  onDeck: boolean;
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
  start?: () => void;
}
export interface Keys {
  forward: number;
  side: number;
  sprint: boolean;
  block: boolean;
}

// Sun shadows cover a square round the player. They thin out towards its edge instead of ending in a line.
{
  let n = 0;
  ShaderChunk.shadowmap_pars_fragment = ShaderChunk.shadowmap_pars_fragment.replace(/return mix\( 1\.0, shadow, shadowIntensity \);/g, (line) =>
    n++ < 3 ? "return mix( 1.0, shadow, shadowIntensity * smoothstep( 0.0, 0.16, min( min( shadowCoord.x, 1.0 - shadowCoord.x ), min( shadowCoord.y, 1.0 - shadowCoord.y ) ) ) );" : line,
  );
}
const v1 = new Vector3();
const v2 = new Vector3();
const eyeAt = new Vector3();
const eyeLook = new Vector3();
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
  private land!: Land;
  private flora!: Flora;
  private surfaces!: Surfaces;
  private timber!: ReturnType<typeof reclad>;
  private graphics: Graphics;
  private governor: Governor;
  private fps = 0;
  private views = new Map<number, IslandView>();
  private villages = new Map<number, Village>();
  private folk: { figure: Figure; id: string; tag: Tag; idle: number }[] = [];
  private people!: People;
  private finds!: Finds;
  private trail!: Trail;
  private foeTrail!: Trail;
  private flames: { at: Vector3; lit: () => boolean }[] = [];
  private pool: { light: PointLight; at: Vector3 | null; want: number }[] = [];
  private newest = 0;
  private sortedFlames = 0;
  private burning: { at: Vector3; d: number }[] = [];
  /** The word being won, if there is one. */
  capture: Capture | null = null;
  private captureAt = new Vector3();
  private captureSide = 1;
  private gazing = 0;
  private whispered = 0;
  private gullAt = 20;
  private lock: string | null = null;
  private readyUntil = 0;
  private vessels = new Map<string, Vessel>();
  private letters = new Map<string, Sprite>();
  private crates = new Map<string, Group>();
  private hero!: Hero;
  private heroLook = -1;
  private ownShip: Ship | null = null;
  private warm = new Group();
  private horizon!: Horizon;
  private decks: Deck[] = [];
  private torn = 0;
  private barkUntil = 0;
  private queue_: string[] = [];
  private actors: { figure: Figure; until: number }[] = [];
  private forced: WeatherName | null = null;
  private shipReach = 30;
  private switchBy = 0;
  private ownShipId = "";
  /** Light from the whole sky, so that shade stays readable on foot. */
  private fill = new HemisphereLight(0xc4d8ee, 0x8a7452, 1);
  private lamp = new PointLight(0xffb066, 0, 13, 1.6);
  private shots: Shot[] = [];
  private shotTime = 0;
  private after: (() => void) | null = null;
  private rings: { mesh: Mesh; until: number; r: number; last: number }[] = [];
  private tags: { sprite: Sprite; until: number }[] = [];
  private queue: { at: number; run: () => void }[] = [];

  private get at() {
    return this.hero.at;
  }
  private hp = 100;
  private dead = false;
  private mode: "foot" | "ship" = "foot";
  private sailing = { throttle: 0, port: 0, starboard: 0 };
  private hull = 100;
  private orbit = { yaw: Math.PI, pitch: 0.28, reach: 4.6 };
  private shake = 0;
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
  private mirrorTurn = 0;
  private others: PlayerState[] = [];
  private enemies: EnemyState[] = [];
  private raiders: RaiderState[] = [];

  constructor(
    private host: HTMLElement,
    settings: Settings,
    private send: (m: ToServer) => void,
    private onHud: (h: Hud) => void,
    onLost: () => void,
  ) {
    this.graphics = settings.graphics;
    this.fps = settings.fps;
    const auto = settings.preset === "auto";
    this.governor = new Governor(LADDER.find((p) => PRESETS[p] === settings.graphics) ?? "medium", auto, settings.fps || 60);
    this.q = asQuality(this.graphics);
    this.renderer = new WebGLRenderer({ antialias: this.graphics.effects === 0 && this.graphics.smoothing > 0, powerPreference: "high-performance", stencil: false });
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
      started: false, mode: "foot", hp: 100, max: 100, stamina: 100, hull: 100, hullMax: 100, speed: 0, sail: 0, reload: { port: 0, starboard: 0 }, prompt: null, island: 0, x: 0, z: 0, yaw: 0, view: 0, boss: null, dead: false, cinematic: false, title: null, crew: [], foes: [], raiders: [], lock: null, ready: false, climbing: false, capturing: false, whisper: 0, tower: false, wind: null, bark: null, rival: null, onDeck: false,
    };
  }

  // ------------------------------------------------------------ Building the world

  /** Builds what is needed near `first`; the other islands follow while you play. */
  async build(first: { x: number; z: number }, progress: (done: number, what: string) => void) {
    const near = nearestIsland(first);
    const fine = this.graphics.textures === "large";
    const grip = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    // Everything that has to be fetched is fetched side by side, while the first materials are mixed.
    const cargo = Promise.all([loadSurfaces(fine, grip), loadSea(), loadClips()]);
    let sea: Awaited<ReturnType<typeof loadSea>>;
    const steps: [string, () => unknown][] = [
      ["Mixing tar and canvas", () => (this.m = createMaterials(this.q))],
      [
        "Unpacking the charts",
        async () => {
          [this.surfaces, sea] = await cargo;
          this.timber = reclad(this.m, this.surfaces);
          this.land = new Land(groundMaterial(this.surfaces, this.m, fine));
          this.scene.add(this.land.group);
          this.people = new People(this.scene, this.m, this.surfaces);
          this.people.shadows = this.graphics.shadows > 0;
          this.trail = new Trail(this.scene);
          this.foeTrail = new Trail(this.scene);
          this.finds = new Finds(this.scene, this.m, this.timber);
          this.scene.add(this.camera);
          // A fixed number of lamps, lent to whichever flames are nearest.
          for (let i = 0; i < 3; i++) {
            const light = new PointLight(0xff9440, 0, 20, 1.7);
            this.scene.add(light);
            this.pool.push({ light, at: null, want: 0 });
          }
        },
      ],
      [
        "Raising the wind",
        () => {
          this.sky = new Sky(this.renderer, this.scene, this.m.noise, this.q);
          this.ocean = new Ocean(this.sky, this.m.ripples, this.m.foam, this.q, sea);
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
      ["Planting the palms", async () => ((this.flora = await Flora.grow(this.m, this.surfaces, this.graphics.view, this.graphics.view)), this.scene.add(this.flora.group))],
      ...[near, ...ISLANDS.map((_, i) => i).filter((i) => i !== near)].map((i): [string, () => unknown] => [
        i === near ? `Charting ${ISLANDS[i].name}` : `Sighting ${ISLANDS[i].name}`,
        async () => {
          await this.land.open(i);
          this.flora.sow(i);
          this.addIsland(i);
          this.addVillage(i);
        },
      ]),
      ["Waking the crew", () => (this.dress(this.save?.look ?? 0), (this.horizon = new Horizon(this.scene, this.m, this.surfaces, this.timber, this.q)), this.save && this.horizon.berth(this.save, { x: first.x, z: first.z, id: "" }, false, [], [], () => undefined))],
    ];
    for (const [n, [what, run]] of steps.entries()) {
      progress(n / (steps.length + 1), what);
      await new Promise((done) => setTimeout(done, 0));
      if (this.closed) return;
      await run();
      if (this.closed) return;
    }
    progress(steps.length / (steps.length + 1), "Waiting for the tide");
    if (this.q.post) this.post = new Post(this.renderer, this.q, this.graphics.smoothing);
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
    this.land.settle(this.camera.position);
    this.flora.update(this.camera.position, 1, true);
    // What is not there yet, such as a raider's ship or the letters of a word, is readied too: a drawing program
    // that is first built in the middle of play stops the picture.
    const ship = new Ship(this.m, this.q, true, false);
    const word = new Capture(this.camera, { id: "", source: "", kind: "lock", tongue: "", title: "", text: "", letters: ["A"], length: 1 }, v1, () => {});
    word.win({ id: "", english: "", text: "A", latin: "A", tongue: "", meaning: "", fresh: false });
    for (const livery of [this.horizon.colours.comma, this.horizon.colours.silence]) {
      const other = new Ship(this.m, this.q, false, false, livery);
      this.warm.add(other.root);
    }
    this.warm.add(ship.root, word.group, warning(), new Tag("#ffffff").sprite);
    this.warm.visible = false;
    this.warm.position.y = -500;
    this.scene.add(this.warm);
    await (this.post ? this.post.prepare(this.scene, this.camera) : this.renderer.compileAsync(this.scene, this.camera));
    if (this.closed) return;
    // One frame drawn out of sight sends every picture and model to the graphics card before play begins.
    this.draw(0.016);
    progress(1, "");
  }
  /** Changes the picture while playing. Textures of another size arrive a moment later. */
  setGraphics(s: Settings) {
    this.fps = s.fps;
    this.governor.aim(s.fps || 60);
    const auto = s.preset === "auto";
    const wanted = auto ? PRESETS[this.governor.preset] : s.graphics;
    if (!auto || !this.auto) this.governor = new Governor(auto ? this.governor.preset : (LADDER.find((p) => PRESETS[p] === s.graphics) ?? "medium"), auto, s.fps || 60);
    this.auto = auto;
    void this.apply(wanted);
  }
  private auto = true;
  /** The preset the governor has settled on. */
  get chosen(): Preset {
    return this.governor.preset;
  }
  private async apply(g: Graphics) {
    const old = this.graphics;
    if (!this.land || JSON.stringify(old) === JSON.stringify(g)) return this.resize();
    this.graphics = g;
    this.q = asQuality(g);
    const shadow = this.sky.light.shadow;
    if (g.shadows !== old.shadows) {
      this.renderer.shadowMap.enabled = g.shadows > 0;
      this.sky.light.castShadow = g.shadows > 0;
      shadow.mapSize.setScalar(g.shadows || 512);
      shadow.map?.dispose();
      shadow.map = null;
    }
    if (g.effects !== old.effects || g.smoothing !== old.smoothing) {
      this.post?.dispose();
      this.post = g.effects ? new Post(this.renderer, this.q, g.smoothing) : null;
      this.renderer.toneMapping = this.post ? NoToneMapping : ACESFilmicToneMapping;
      this.ocean.mirrored(g.effects >= 3);
    }
    this.land.view = g.view;
    this.flora.setView(g.view);
    this.people.shadows = g.shadows > 0;
    for (const a of this.people.all.values()) a.figure.shadow(g.shadows > 0);
    this.scene.traverse((o) => {
      const material = (o as Mesh).material as MeshStandardMaterial | MeshStandardMaterial[] | undefined;
      // Turning shadows or tone on and off changes the shaders themselves.
      if (g.shadows > 0 !== old.shadows > 0 || g.effects > 0 !== old.effects > 0) for (const x of Array.isArray(material) ? material : material ? [material] : []) x.needsUpdate = true;
    });
    this.resize();
    if (g.textures !== old.textures) {
      const next = await loadSurfaces(g.textures === "large", Math.min(8, this.renderer.capabilities.getMaxAnisotropy())).catch(() => null);
      if (!next || this.closed || this.graphics !== g) return next?.dispose();
      for (const key of ["land", "wood", "gear"] as const) for (const part of ["color", "relief"] as const) {
        // The old picture has another size, so its place on the graphics card is given back first.
        const t = this.surfaces[key][part];
        t.dispose();
        t.copy(next[key][part]).needsUpdate = true;
      }
    }
  }
  private addIsland(i: number) {
    if (this.views.has(i)) return;
    const view = createIsland(ISLANDS[i], this.m, this.m.rock, this.q, keepClear, true);
    this.scene.add(view.group);
    this.views.set(i, view);
    for (const at of view.torches) this.flames.push({ at, lit: () => true });
  }
  private addVillage(i: number) {
    if (this.villages.has(i)) return;
    const village = buildVillage(i, this.m, this.timber);
    for (const at of village.fires) this.flames.push({ at, lit: () => true });
    for (const t of village.things.values()) if (t.lit) this.flames.push({ at: t.lit, lit: () => Boolean(t.flame?.visible) });
    this.scene.add(village.group);
    this.villages.set(i, village);
    for (const n of NPCS.filter((n) => n.island === i)) {
      const figure = new Figure(this.m, this.surfaces, FOLK[n.look]);
      figure.root.position.set(n.at.x, height(n.at.x, n.at.z), n.at.z);
      figure.root.rotation.y = n.yaw;
      figure.ground = height;
      const tag = new Tag("#f1dfb4");
      tag.set(n.name, null);
      tag.sprite.position.y = 2.15;
      figure.root.add(tag.sprite);
      village.group.add(figure.root);
      this.folk.push({ figure, id: n.id, tag, idle: 4 + Math.random() * 12 });
    }
    this.refresh();
  }
  private dress(look: number) {
    if (this.heroLook === look && this.hero) return;
    const figure = new Figure(this.m, this.surfaces, lookOf(look));
    figure.ground = (x, z) => floor(x, z);
    figure.shadow(this.graphics.shadows > 0);
    this.heroLook = look;
    if (this.hero) {
      this.hero.figure.dispose();
      this.hero.figure = figure;
    } else this.hero = new Hero(figure);
    this.scene.add(figure.root);
  }

  /** Puts the scenery in step with what this player has opened, found and lit. */
  refresh() {
    const { save } = this;
    if (!save || !this.m) return;
    this.dress(save.look);
    this.finds.refresh(save, new Map(CHESTS.filter((c) => c.kind === "cache").map((c) => [c.id, c.at])));
    for (const [i, village] of this.villages) {
      for (const [id, c] of village.chests) {
        const opened = save.opened.includes(id);
        if (opened && !c.opened) c.opened = true;
        if (id.startsWith("dig")) c.chest.root.visible = opened;
        if (id.startsWith("cache")) c.chest.root.visible = opened || save.opened.includes(`find-${i}-5`);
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
        this.newest = 0;
        this.me = m.you;
        this.save = m.save;
        this.offset = m.now - Date.now();
        this.hp = m.save.hp;
        this.hero.place(m.at.x, m.at.y, m.at.z);
        this.setMode(m.save.at.mode === "ship" ? "ship" : "foot", this.hero.yaw);
        this.refresh();
        break;
      case "save":
        this.save = m.save;
        this.refresh();
        break;
      case "world":
        {
          // The quickest message so far tells best how the two clocks differ.
          // A picture that was overtaken on the way is older than what is shown already.
          if (m.now < this.newest) break;
          this.newest = m.now;
          const gap = m.now - Date.now();
          this.offset = gap > this.offset ? gap : this.offset + (gap - this.offset) * 0.02;
        }
        this.others = m.players;
        this.enemies = m.enemies;
        this.raiders = m.raiders;
        this.decks = m.decks;
        this.gone = new Set(m.gone);
        this.meet(m.now);
        break;
      case "fix":
        this.hero.place(m.x, m.y, m.z);
        if (this.mode === "foot") this.snap = true;
        if (this.ownShip && this.mode === "ship") this.ownShip.place(m.x, m.z, this.ownShip.heading);
        break;
      case "hurt":
        this.hp = m.hp;
        if (this.mode === "ship") {
          if (m.amount) {
            this.shake = Math.min(1, 0.25 + m.amount / 60);
            this.sound.hit();
          }
          break;
        }
        if (this.dead) break;
        this.readyUntil = this.time + 6;
        if (m.blocked) {
          this.sound.clang();
          this.effects.emit("spark", this.front(0.75), m.parried ? 34 : 14, new Vector3(0, 1.4, 0), m.parried ? 6 : 4, 0.5);
          this.hero.knock(m.from, m.push ?? 0, m.amount, m.parried ? "parried" : "blocked");
          if (m.parried) this.float("Parried!", "#ffe08a", this.front(0.9));
        } else if (m.amount) {
          this.sound.thud(Boolean(m.heavy));
          this.sound.grunt(false);
          this.effects.emit("dust", this.front(0.25), 5, new Vector3(0, 0.6, 0), 1, 0.4);
          this.shake = Math.max(this.shake, m.heavy ? 0.5 : 0.2);
          this.hero.knock(m.from, m.push ?? 0.4, m.amount, m.broken ? "broken" : m.heavy ? "heavy" : "hit");
          if (m.broken) this.float("Guard broken", "#ffb39a", this.front(0.6));
        }
        break;
      case "hit": {
        const a = this.people.all.get(m.enemy);
        if (!a?.foe) break;
        const at = a.figure.root.position.clone();
        at.y += 1.35 * a.figure.scale;
        // Your own blows have been seen and heard already, at the moment they landed.
        const mine = m.by === this.me && this.time - (this.met.get(m.enemy) ?? -9) < 0.6;
        const answer = () => {
          if (m.parried) {
            this.float("Open!", "#ffe08a", at);
            a.figure.flinch(0, 1);
            return;
          }
          if (m.blocked) {
            this.sound.clang();
            this.effects.emit("spark", at, 16, new Vector3(0, 1, 0), 4.5, 0.5);
            a.figure.play("blocked", { seconds: 0.4, to: 0.6, fade: 0.04 });
            if (m.by === this.me) this.float("Blocked", "#cfd6dd", at);
            return;
          }
          if (!mine) this.impact(a, m.from ?? this.at, Boolean(m.heavy));
          if (m.by === this.me) this.float(String(m.amount), m.heavy ? "#ffd27a" : "#fff3d6", at);
        };
        answer();
        break;
      }
      case "swing":
        this.people.swing(m.id, m.strike);
        break;
      case "fell": {
        const a = this.people.all.get(m.id);
        if (a) {
          const at = a.figure.root.position.clone();
          this.wait(0.9, () => {
            this.sound.thud(true);
            this.effects.emit("dust", at.setY(at.y + 0.15), 12, new Vector3(0, 0.7, 0), 1.6, 0.6);
          });
          this.wait(1.2, () => this.effects.emit("glint", at.clone().setY(at.y + 0.5), 20, new Vector3(0, 1.4, 0), 1.6));
        }
        if (this.lock === m.id) this.lock = null;
        break;
      }
      case "shot": {
        const from = new Vector3(m.x, floor(m.x, m.z) + 1.45, m.z);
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
        mesh.position.set(m.x, floor(m.x, m.z) + 0.15, m.z);
        this.scene.add(mesh);
        const last = Math.max(0.2, m.ms / 1000 - 0.1);
        this.rings.push({ mesh, until: this.time + last, r: m.r, last });
        this.wait(last, () => {
          this.shake = m.r > 4 ? 0.8 : 0.35;
          this.sound.cannon(10);
          for (let i = 0; i < 18; i++) {
            const a = (i / 18) * Math.PI * 2;
            this.effects.emit("dust", new Vector3(m.x + Math.cos(a) * m.r * 0.8, mesh.position.y, m.z + Math.sin(a) * m.r * 0.8), 1, new Vector3(Math.cos(a) * 3, 1.5, Math.sin(a) * 3), 1, 0.5);
          }
        });
        break;
      }
      case "scene":
        this.scene_(m.id);
        break;
      case "bark":
        this.hud.bark = { who: m.who, text: m.text };
        this.barkUntil = this.time + 3.4 + m.text.length * 0.045;
        this.push();
        break;
      case "torn":
        this.torn = this.time + m.ms / 1000;
        this.shake = 0.5;
        this.sound.creak();
        break;
      case "station":
        if (m.id === "hz-bell") this.horizon.bell(), this.sound.note(4, 0.2), this.sound.note(9, 0.12);
        break;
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
      case "puzzle":
        this.reach(m.puzzle);
        break;
      case "judged":
        if (m.right) {
          this.capture?.win(m.lesson);
          this.hero.figure.play("cheer", { seconds: 1.5, fade: 0.25 });
        } else this.capture?.refuse();
        break;
      case "captured":
        // Everybody near sees the word leave the land.
        if (m.by !== this.me) for (let i = 0; i < 4; i++) this.wait(i * 0.12, () => this.effects.emit("glint", new Vector3(m.x, height(m.x, m.z) + 1 + i * 0.5, m.z), 16, new Vector3(0, 2.2, 0), 1.2));
        break;
      case "dead":
        this.dead = this.hero.dead = true;
        this.release();
        this.hero.figure.play("dieKnees", { seconds: 1.8, hold: true, legs: true });
        this.hp = 0;
        if (this.mode === "ship" && this.ownShip) this.ownShip.sinking = 0.01;
        break;
      case "alive":
        this.dead = this.hero.dead = false;
        this.hp = m.hp;
        this.hero.place(m.x, m.y, m.z);
        this.setMode("foot", 0);
        this.hero.figure.play("getUp", { seconds: 1.2, from: 0.9, fade: 0.01, legs: true });
        break;
    }
  }
  private wait(seconds: number, run: () => void) {
    this.queue.push({ at: this.time + seconds, run });
  }
  private front(d: number) {
    return new Vector3(this.at.x + Math.sin(this.hero.yaw) * d, this.at.y + 1.3, this.at.z + Math.cos(this.hero.yaw) * d);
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
  private meet(now: number) {
    if (!this.m) return;
    for (const p of this.others) {
      if (p.id === this.me) {
        // The server is the judge of health; position stays with the player.
        if (!this.dead) this.hp = p.hp;
        // After a reload or a dropped line, the server still knows how things stood.
        if (p.stance === "dead") this.dead = this.hero.dead = true;
        this.hull = p.hull;
        this.hud.max = p.max;
        continue;
      }
      if (p.mode === "ship") {
        this.vessel(p.id, p.name, p.x, p.z, p.yaw, p.speed, Math.min(1, p.hull / shipClass(p.ship).hull), p.ship === "horizon" ? "horizon" : "plain", shipClass(p.ship).scale);
        this.people.dismiss(p.id);
        continue;
      }
      this.scuttle(p.id);
      this.people.mate(p, now, this.time);
    }
    for (const e of this.enemies) this.people.enemy(e, now, this.time, this.at);
    for (const r of this.raiders) if (r.hp > 0 || this.vessels.has(r.id)) this.vessel(r.id, r.lame ? "Crippled" : { errata: "Errata raider", comma: "The Red Comma", silence: "The Silence", ally: "The Red Comma" }[r.flag], r.x, r.z, r.yaw, r.speed, r.hp / r.max, r.flag, r.flag === "errata" ? 1.05 : 1.25, r.lame);
    if (this.horizon && this.save) this.horizon.berth(this.save, { x: this.at.x, z: this.at.z, id: this.me }, this.mode === "ship", this.decks, this.raiders, (id) => this.vessels.get(id)?.ship);
  }
  /** A body takes a blow: it gives way at once, in the direction of the cut. */
  private impact(p: Person, from: { x: number; z: number }, heavy: boolean) {
    const r = p.figure.root;
    const at = r.position.clone();
    const way = Math.atan2(from.x - at.x, from.z - at.z);
    const k = p.figure.scale;
    at.x += Math.sin(way) * 0.24 * k;
    at.z += Math.cos(way) * 0.24 * k;
    at.y += 1.25 * k;
    p.figure.flinch(way - r.rotation.y, heavy ? 1.6 : 0.95);
    p.stall = heavy ? 0.085 : 0.05;
    this.effects.emit("dust", at, heavy ? 8 : 4, new Vector3(-Math.sin(way), 0.4, -Math.cos(way)), 1.1, 0.42);
    this.effects.emit("spark", at, heavy ? 12 : 6, new Vector3(-Math.sin(way) * 2, 1, -Math.cos(way) * 2), 2.6, 0.4);
    this.sound.thud(heavy);
    if (Math.random() < 0.6) this.sound.grunt(k > 1.15);
  }
  private met = new Map<string, number>();

  // ------------------------------------------------------------ Winning a word

  /** Turns to the word and lets its pieces out. */
  private reach(puzzle: Extract<ToClient, { t: "puzzle" }>["puzzle"]) {
    this.release();
    const spot = [...CHESTS, ...FINDS, ...THINGS, ...NPCS].find((x) => x.id === puzzle.source)?.at ?? this.at;
    this.captureAt.set(spot.x, Math.max(spot.y, height(spot.x, spot.z)) + 1.05, spot.z);
    const to = Math.atan2(spot.x - this.at.x, spot.z - this.at.z);
    if (flat(spot, this.at) > 0.3) this.hero.yaw = to;
    this.hero.figure.play(puzzle.kind === "lock" ? "unlock" : puzzle.kind === "scroll" ? "interact" : "raise", { fade: 0.25, hold: puzzle.kind !== "lock", loop: puzzle.kind === "lock", to: puzzle.kind === "lock" ? undefined : puzzle.kind === "scroll" ? 0.55 : 0.55, legs: true });
    // Look from whichever side has more room.
    const room = (side: number) => {
      const a = to + side * 1.25;
      return this.clear(new Vector3((this.at.x + spot.x) / 2, this.at.y + 1.5, (this.at.z + spot.z) / 2), a, 0.12, 4.4);
    };
    this.captureSide = room(1) >= room(-1) ? 1 : -1;
    this.camera.updateMatrixWorld(true);
    this.capture = new Capture(this.camera, puzzle, this.captureAt, (at, n) => this.effects.emit("glint", at, n, new Vector3(0, 0.3, 0), 0.6));
    this.effects.emit("glint", this.captureAt.clone(), 40, new Vector3(0, 1.5, 0), 1.6);
    this.sound.chime(true);
  }
  /** Lets go of the word, won or not. */
  release() {
    if (!this.capture) return;
    const source = this.captureAt.clone();
    if (this.capture) this.effects.emit("glint", source, 10, new Vector3(0, 0.8, 0), 1);
    this.capture.dispose();
    this.capture = null;
    if (!this.dead) this.hero.figure.stop(0.3);
    const next = this.queue_.shift();
    if (next) this.scene_(next);
  }

  private vessel(id: string, name: string, x: number, z: number, yaw: number, speed: number, health: number, flag: RaiderState["flag"] | "plain" | "horizon", scale: number, lame = false) {
    const enemy = flag === "errata";
    const foe = enemy || flag === "comma" || flag === "silence";
    let v = this.vessels.get(id);
    if (!v) {
      const { colours } = this.horizon;
      const ship = new Ship(this.m, this.q, enemy, false, flag === "comma" || flag === "ally" ? colours.comma : flag === "silence" ? colours.silence : flag === "horizon" ? colours.horizon : undefined);
      ship.root.scale.setScalar(scale);
      ship.place(x, z, yaw);
      const tag = new Tag(foe ? "#ffb39a" : "#bfe3ff");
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
    v.ship.hull = lame ? 20 : health * 100;
    if (v.ship.moored && !this.decks.some((d) => d.prize === id)) v.ship.moored = false;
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
    this.turnedAt = this.time;
    this.orbit.yaw -= dx * k;
    this.orbit.pitch = clamp(this.orbit.pitch + dy * k * (this.look.invert ? -1 : 1), -0.55, 1.25);
  }
  zoom(by: number) {
    if (this.mode === "ship") this.shipReach = clamp(this.shipReach + by * 6, 9, 52);
    else this.orbit.reach = clamp(this.orbit.reach + by, 2.6, 8);
  }
  private busy() {
    return this.held || this.dead || this.shots.length > 0 || this.capture !== null;
  }
  /** Menus and conversations hold the player still. */
  hold(on: boolean) {
    this.held = on;
    if (on && this.better) {
      this.better = false;
      if (this.auto) void this.apply(PRESETS[this.governor.preset]);
    }
    if (on) Object.assign(this.keys, { forward: 0, side: 0, sprint: false, block: false });
  }
  jump() {
    if (!this.busy() && this.mode === "foot") this.hero.jump();
  }
  roll() {
    if (!this.busy() && this.mode === "foot") this.hero.dodge(this.keys, this.world());
  }
  slash(heavy = false) {
    if (this.busy() || this.mode === "ship" || this.hero.swimming() || this.hero.climbing()) return;
    this.readyUntil = this.time + 5;
    this.hero.strike(heavy);
  }
  /** Keeps one enemy in view, or lets it go. */
  toggleLock() {
    if (this.lock) {
      this.lock = null;
      return;
    }
    const view = this.orbit.yaw + Math.PI;
    let best = 99;
    for (const p of this.rivals()) {
      const r = p.figure.root.position;
      const d = flat(r, this.at);
      const off = Math.abs(turnTo(view, Math.atan2(r.x - this.at.x, r.z - this.at.z)));
      if (d < 20 && d + off * 7 < best) [best, this.lock] = [d + off * 7, p.id];
    }
    if (this.lock) this.sound.tap();
  }
  pvp = false;
  /** Everybody a blade may meet. */
  private rivals(): Person[] {
    return [...this.people.all.values()].filter((p) => !p.dead && (p.foe || this.pvp));
  }
  private foes: Person[] = [];
  private world(): World {
    return {
      solids: this.flora.solids[this.hud.island], foes: this.foes, sea: (x, z) => this.ocean.height(x, z), view: this.orbit.yaw + Math.PI, lock: (this.lock && this.people.all.get(this.lock)) || null,
      on: (event, strong = 0) => this.happened(event, strong),
      strike: (strike, yaw) => this.send({ t: "slash", yaw, strike, seen: Date.now() + this.offset - BEHIND }),
      met: (people, blow) => this.struck(people, blow),
    };
  }
  private struck(people: Person[], blow: Attack) {
    this.hero.stall = blow.heavy ? 0.085 : 0.045;
    if (blow.heavy) this.shake = Math.max(this.shake, 0.22);
    for (const p of people) {
      if (p.act === "dodge") continue;
      this.met.set(p.id, this.time);
      // What a guard will stop is left for the server to say.
      if (p.act === "block" && !blow.heavy) this.met.delete(p.id);
      else this.impact(p, this.at, Boolean(blow.heavy));
    }
  }
  private happened(event: string, strong: number) {
    const { sound, effects, at } = this;
    const here = new Vector3(at.x, at.y + 0.05, at.z);
    const land = floor(at.x, at.z);
    const wet = land < 0.35;
    switch (event) {
      case "swing":
        sound.whoosh(strong > 0);
        break;
      case "step":
        sound.step(wet ? (at.y > 1 ? "wood" : "water") : "sand");
        if (wet && at.y < 1) effects.emit("spray", here.setY(0.1), 3, new Vector3(0, 1.2, 0), 0.9, 0.2);
        else if (strong > 4 && !wet) effects.emit("dust", here, 2, new Vector3(0, 0.35, 0), 0.4, 0.3);
        break;
      case "land":
        sound.step(wet && at.y > 1 ? "wood" : "sand");
        effects.emit("dust", here, Math.min(12, Math.round(strong)), new Vector3(0, 0.5, 0), 1.3, 0.45);
        break;
      case "jump":
      case "dodge":
        sound.whoosh(false);
        effects.emit("dust", here, 5, new Vector3(0, 0.4, 0), 0.9, 0.4);
        break;
      case "splash":
        effects.splash(here.setY(0.1), 0.35);
        sound.splash();
        break;
      case "stroke":
        sound.step("water");
        effects.emit("spray", here.setY(0.05), 2, new Vector3(0, 0.8, 0), 0.7, 0.18);
        break;
      case "climb":
        sound.step("wood");
    }
  }
  interact() {
    if (this.busy() || !this.hud.prompt) return;
    const { id } = this.hud.prompt;
    // The server judges by the last news it had. While a switch is awaited there is none, so each press brings its own:
    // without this, somebody pressing again and again would be "too fast" for ever.
    this.sentAt = this.switchBy = 0;
    this.tellServer();
    if (id === "board" || id === "hz-wheel") this.send(id === "board" ? { t: "helm", on: true } : { t: "use", id });
    else if (id === "anchor") this.send({ t: "anchor" });
    else if (id.startsWith("take:")) this.send({ t: "board", id: id.slice(5) });
    else if (id === "land") this.send({ t: "helm", on: false });
    else this.send({ t: "use", id });
    this.sound.tap();
    // The body answers at once, while the server thinks.
    if (id === "hz-bell") (this.horizon.bell(), this.sound.note(4, 0.2), this.sound.note(9, 0.12));
    if (this.mode === "foot" && id !== "board" && id !== "hz-wheel") {
      const f = this.hero.figure;
      if (/^(glyph|bottle|cat)/.test(id)) f.play("pickUp", { seconds: 0.95, legs: true });
      else if (/^dig/.test(id)) f.play("dig", { seconds: 1.4, legs: true });
      else if (/^(grand|cache)/.test(id)) f.play("interact", { seconds: 1, legs: true });
      const sprite = this.letters.get(id);
      if (sprite) {
        // The letter flies to the hand that reaches for it.
        this.flying.push({ sprite, t: 0, from: sprite.position.clone() });
        this.letters.delete(id);
        this.sound.note(5);
      }
    }
    // The server answers a boarding with the new position; get ready to switch.
    if (["board", "land", "anchor", "hz-wheel"].includes(id) || id.startsWith("take:")) {
      this.switching = id === "board" || id === "hz-wheel" ? "ship" : "foot";
      this.switchBy = this.time + 1.6;
    }
  }
  private flying: { sprite: Sprite; t: number; from: Vector3 }[] = [];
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
      if (kind.id === "horizon") {
        if (this.ownShip && this.ownShip !== this.horizon.ship) (this.ownShip.root.removeFromParent(), this.ownShip.dispose());
        this.ownShip = this.horizon.ship;
        this.ownShipId = kind.id;
      } else if (!this.ownShip || this.ownShipId !== kind.id) {
        this.ownShip?.root.removeFromParent();
        if (this.ownShip !== this.horizon?.ship) this.ownShip?.dispose();
        this.ownShip = new Ship(this.m, this.q, false, false);
        this.ownShip.root.scale.setScalar(kind.scale);
        this.ownShipId = kind.id;
      }
      this.ownShip.sinking = 0;
      this.scene.add(this.ownShip.root);
      this.ownShip.place(this.at.x, this.at.z, yaw);
      this.ownShip.throttle = this.sailing.throttle = 0;
      this.hero.figure.stop(0.1);
      this.hero.figure.play("interact", { hold: true, to: 0.5, fade: 0.6 });
      this.hero.figure.ready = 0;
      this.hero.figure.sheathe(true);
      this.orbit.yaw = yaw;
      this.orbit.pitch = 0.32;
    } else {
      if (this.ownShip !== this.horizon?.ship) this.ownShip?.root.removeFromParent();
      else if (this.ownShip) this.ownShip.breeze = null;
      this.hero.figure.stop(0.2);
      this.hero.figure.root.visible = true;
      this.hero.yaw = yaw;
    }
    this.snap = true;
  }
  private snap = true;

  private onFoot(delta: number) {
    const { hero } = this;
    hero.figure.ground = floor;
    this.hud.wind = null;
    this.foes = this.rivals();
    const target = this.lock ? this.people.all.get(this.lock) : undefined;
    if (this.lock && (!target || target.dead || flat(target.figure.root.position, this.at) > 24)) this.lock = null;
    hero.held = this.busy();
    hero.dead = this.dead;
    const calm = this.time > this.readyUntil && !this.lock;
    hero.figure.ready = calm || hero.swimming() ? 0 : 1;
    hero.figure.anger = calm ? 0 : 0.7;
    const near = this.lock ? target : this.foes.find((p) => flat(p.figure.root.position, this.at) < 9);
    hero.figure.eyes = this.capture ? this.captureAt : near ? near.figure.root.position : (NPCS.find((n) => flat(n.at, this.at) < 4)?.at as Vector3 | undefined) ?? null;
    hero.update(delta, this.time, this.keys, this.world());
    // While a lock is held the camera turns to keep both in the picture.
    if (this.lock && target && !this.busy()) {
      const to = Math.atan2(target.figure.root.position.x - this.at.x, target.figure.root.position.z - this.at.z) - Math.PI;
      this.orbit.yaw += turnTo(this.orbit.yaw, to) * (1 - Math.exp(-delta * 5));
      this.orbit.pitch += (0.24 - this.orbit.pitch) * (1 - Math.exp(-delta * 2));
    } else if (this.time > this.turnedAt + 1.6 && hero.speed > 2 && Math.abs(this.keys.side) > 0.2 && !hero.fighting && !this.busy()) {
      // Left alone, it drifts round behind you, slowly enough not to be noticed.
      const off = turnTo(this.orbit.yaw, hero.yaw + Math.PI);
      if (Math.abs(off) < 2.2) this.orbit.yaw += off * (1 - Math.exp(-delta * 0.7));
    }
  }
  private turnedAt = -9;

  private steer(delta: number, night: number) {
    const s = this.ownShip;
    if (!s) return;
    const kind = shipOf(this.save!);
    const free = !this.busy();
    const w = wind(Date.now() + this.offset);
    const torn = this.time < this.torn;
    // A bosun who knows her, and better canvas, find way in any wind.
    const draw = drive(s.heading, w, (this.save!.crew.includes("juno") ? 1 : 0) + (kind.id === "horizon" ? this.save!.horizon.sails : 0)) * (torn ? 0.55 : 1);
    s.breeze = { to: w.to - s.heading, draw };
    this.hud.wind = { to: w.to, draw, force: w.force, torn };
    const want = free ? -this.keys.side : 0;
    s.rudder += (want - s.rudder) * (1 - Math.exp(-delta * 3.2));
    if (free) this.sailing.throttle = clamp(this.sailing.throttle + this.keys.forward * delta * 0.7);
    // The ship model runs at 12.5 metres a second under full sail; classes differ.
    s.throttle = (this.sailing.throttle * kind.speed * draw) / 12.5;
    // Time stands still at sea while a story is told.
    if (this.shots.length && this.told_) s.throttle = s.speed = 0;
    const before = { x: s.position.x, z: s.position.z };
    s.update(delta, this.time, this.ocean, night);
    for (const [ahead, side] of [[13, 0], [6, 4], [6, -4], [-10, 0]]) {
      const x = s.position.x + (Math.sin(s.heading) * ahead + Math.cos(s.heading) * side) * kind.scale;
      const z = s.position.z + (Math.cos(s.heading) * ahead - Math.sin(s.heading) * side) * kind.scale;
      const h = height(x, z);
      if (h < -3.2) continue;
      const gx = height(x + 3, z) - height(x - 3, z);
      const gz = height(x, z + 3) - height(x, z - 3);
      const l = Math.hypot(gx, gz) || 1;
      const push = Math.min(0.5, (h + 3.2) * 0.12);
      s.position.x -= (gx / l) * push;
      s.position.z -= (gz / l) * push;
      s.speed *= 0.96;
    }
    if (height(s.position.x, s.position.z) > -1.6) Object.assign(s.position, before);
    this.at.copy(s.position);
    // You stand at the wheel yourself.
    const f = this.hero.figure;
    s.toWorld(v1.set(0, 3.9, -8.12), f.root.position);
    f.root.rotation.y = s.heading;
    f.ground = () => f.root.position.y;
    f.mode = "ground";
    f.speed = 0;
    f.update(delta, this.time);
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
    shots[0].start?.();
    this.push();
  }
  /** On to the next picture of a story, or out of a film that has no words. */
  skip(all = false) {
    if (!this.shots.length) return;
    if (this.told_ && !all && this.shots.length > 1) return void (this.shotTime = this.shots[0].seconds);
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
  private told_ = false;
  /** Plays a scene of the story, now or after the one that is running. */
  private scene_(id: string) {
    if (!this.horizon || !this.save || this.shots.length || this.capture) return void this.queue_.push(id);
    const takes = scene(id, this.stage());
    if (!takes?.length) return;
    this.told_ = true;
    this.film(
      takes.map((t): Shot => {
        const to = t.to ?? t.from;
        return {
          seconds: lasts(t), cut: t.cut, blur: t.blur, fov: t.fov ?? (t.title ? [42, 36] : [44, 39]), start: t.start,
          focus: t.blur ? () => this.camera.position.distanceTo(t.from[1]) : undefined,
          title: t.title ?? (t.says ? { main: t.says, who: t.who ?? "", talk: true } : undefined),
          view: (k, at, look) => {
            // With a steady camera the picture is held still and only cuts.
            const e = this.look.still ? 0.5 : k * k * (3 - 2 * k) * 0.6 + k * 0.4;
            at.lerpVectors(t.from[0], to[0], e);
            look.lerpVectors(t.from[1], to[1], e);
          },
        };
      }),
      () => this.curtain(),
    );
  }
  private curtain() {
    this.told_ = false;
    this.forced = null;
    for (const a of this.actors) a.figure.dispose();
    this.actors = [];
    const next = this.queue_.shift();
    if (next) this.scene_(next);
  }
  private stage(): Stage {
    const h = this.horizon;
    const off = (root: { position: Vector3; rotation: { y: number } }, right: number, up: number, ahead: number) => {
      const y = root.rotation.y;
      return new Vector3(root.position.x + Math.sin(y) * ahead - Math.cos(y) * right, root.position.y + up, root.position.z + Math.cos(y) * ahead + Math.sin(y) * right);
    };
    const person = (who: string) => {
      const hand = h.crew.get(who)?.figure;
      return hand?.root.visible ? hand : this.folk.find((f) => f.id === who && flat(f.figure.root.position, this.at) < 60)?.figure;
    };
    const prize = this.decks.find((d) => d.kind === "prize");
    const local = (d: Deck, u: number, y: number, v: number) => {
      const p = ashore(d, u, v);
      return new Vector3(p.x, y * d.scale - 0.15, p.z);
    };
    return {
      deck: (u, y, v) => h.spot(u, v, y, new Vector3()),
      me: (right, up, ahead) => off(this.hero.figure.root, right, up, ahead),
      ship: (flag, u, y, v) => {
        const r = this.raiders.find((x) => x.flag === flag);
        const ship = r && this.vessels.get(r.id)?.ship;
        return ship ? ship.toWorld(v1.set(u, y, v), new Vector3()) : null;
      },
      by: (who, right, up, ahead) => {
        const f = person(who);
        return f ? off(f.root, right, up, ahead) : null;
      },
      prize: (u, y, v) => (prize ? local(prize, u, y, v) : null),
      actor: (kind, on, u, v, face, clip) => {
        const at = on === "prize" ? (prize ? local(prize, u, 2.35, v) : null) : h.spot(u, v, v < -6.75 ? 3.9 : 2.35, new Vector3());
        if (!at) return;
        const figure = new Figure(this.m, this.surfaces, FOES[kind === "captain" ? "thorne" : kind], kind === "vane" ? 1.1 : 1);
        figure.root.position.copy(at);
        figure.root.rotation.y = (on === "prize" ? prize!.yaw : h.ship.heading) + face;
        figure.ground = () => at.y;
        figure.ready = 0;
        figure.sheathe(true);
        if (clip) figure.play(clip.name, { hold: clip.hold, to: clip.to, legs: true, fade: 0.02 });
        this.scene.add(figure.root);
        this.actors.push({ figure, until: 0 });
      },
      act: (who, clip) => person(who)?.play(clip, { fade: 0.35 }),
      isle: (n, angle, far, high): Aim => {
        const i = ISLANDS[n];
        const d = DOCKS[n];
        const a = d.yaw + angle;
        const r = i.radius * far;
        return [new Vector3(i.x + Math.sin(a) * r, high, i.z + Math.cos(a) * r), new Vector3(i.x, 13, i.z)];
      },
      bell: () => (h.bell(), this.sound.note(4, 0.2), this.sound.note(9, 0.12)),
      weather: (name) => (this.forced = name),
      sound: (kind) => ({ chime: () => this.sound.chime(true), fanfare: () => this.sound.fanfare(), thunder: () => this.sound.thunder(400), creak: () => this.sound.creak(), whisper: () => this.sound.whisper(0.9) })[kind](),
    };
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
        { seconds: 5.5, cut: true, fov: [40, 30], blur: 0.5, focus: () => this.camera.position.distanceTo(this.at), title: { kicker: "Pirates of the Lost Words", main: "Bring them home." }, view: (t, at, look) => (at.set(this.at.x + Math.sin(this.hero.yaw + 0.5) * (4.2 - t), this.at.y + 1.5, this.at.z + Math.cos(this.hero.yaw + 0.5) * (4.2 - t)), look.copy(this.at).setY(this.at.y + 1.35)) },
      ],
      after,
    );
  }
  private star = "";
  private introduce(id: string, title: string, line: string) {
    this.sound.play("battle");
    const at0 = this.enemies.find((e) => e.id === id);
    if (!at0) return;
    const scale = ENEMIES[at0.kind].scale;
    this.star = id;
    this.film([
      {
        seconds: 4.6, cut: true, fov: [42, 34], blur: 0.6, focus: () => this.camera.position.distanceTo(v2.set(at0.x, floor(at0.x, at0.z) + 1.5, at0.z)), title: { main: title, line },
        view: (t, at, look) => {
          const a = this.people.all.get(id)?.figure.root;
          const y = floor(at0.x, at0.z);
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
    this.hud.started = true;
    this.wake();
  }
  private wake() {
    if (this.raf || this.closed || document.hidden || !this.hud.started) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }
  private frame = (now: number) => {
    this.raf = 0;
    if (this.closed || document.hidden) return;
    const ms = now - this.last;
    this.raf = requestAnimationFrame(this.frame);
    // A screen that refreshes faster than the chosen pace skips the frames in between.
    if (this.fps && ms < 1000 / this.fps - 3) return;
    this.last = now;
    this.adapt(ms);
    const delta = Math.min(0.1, ms / 1000);
    // Long frames are split, so that a slow machine walks just as far as a fast one.
    const parts = Math.ceil(delta / 0.034);
    for (let i = 0; i < parts; i++) this.step(delta / parts);
    this.draw(delta);
  };
  private better = false;
  private adapt(ms: number) {
    this.pace += (Math.min(ms, 400) - this.pace) * 0.05;
    const change = this.governor.frame(ms);
    if (change === "scale") this.resize();
    if (change !== "preset") return;
    remember(this.governor.preset);
    // Changing the picture rebuilds it, which takes a moment. Less detail is needed now; more can wait for a pause.
    const less = LADDER.indexOf(this.governor.preset) < LADDER.findIndex((p) => PRESETS[p] === this.graphics);
    if (less) void this.apply(PRESETS[this.governor.preset]);
    else this.better = true;
  }
  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setPixelRatio(pixelRatio(this.graphics, devicePixelRatio || 1, this.governor.scale));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post?.resize(this.renderer.domElement.width, this.renderer.domElement.height);
  }

  private weatherNow(island: number): WeatherName {
    if (this.forced) return this.forced;
    if (this.raiders.some((x) => x.flag === "silence" && flat(x, this.at) < 420) || (this.save?.quests.b6?.step === 2 && flat(STILLWATER, this.at) < 260)) return this.save?.quests.b6 ? "storm" : "mist";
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
      this.sky.set(weather, this.forced ? 2.5 : this.raiders.some((x) => x.flag === "silence") ? 8 : 24);
    }
    if (this.switching) this.trySwitch();
    if (this.mode === "ship") this.steer(delta, night);
    else this.onFoot(delta);
    if (this.horizon && this.save) {
      const film = this.shots.length > 0;
      this.horizon.update(delta, time, this.ocean, night, this.save, this.at, this.camera.position, this.mode === "ship", film);
      for (const a of this.actors) a.figure.update(delta, time);
      // The Silence brings her own weather.
      for (const x of this.raiders) if (x.flag === "silence" && Math.random() < delta * 9) this.effects.emit("mist", new Vector3(x.x + (Math.random() - 0.5) * 22, 1 + Math.random() * 3, x.z + (Math.random() - 0.5) * 30), 1, new Vector3(0, 0.3, 0), 2, 1.5);
      if (this.hud.bark && time > this.barkUntil) this.hud.bark = null;
      const rival = this.raiders.find((x) => (x.flag === "comma" || x.flag === "silence") && x.hp > 0 && flat(x, this.at) < 340 && !this.decks.some((d) => d.prize === x.id));
      this.hud.rival = rival && this.mode === "ship" ? { name: rival.flag === "comma" ? "The Red Comma" : "The Silence", hp: rival.hp / rival.max, lame: Boolean(rival.lame) } : null;
      if (!film && !this.capture && this.queue_.length) this.scene_(this.queue_.shift()!);
    }
    this.trail.update(this.hero.figure, this.hero.cutting && this.mode === "foot", delta);
    
    this.fill.intensity = lerp(1.35, 0.42, night);
    // A lantern held out in front.
    this.lamp.position.set(this.at.x + Math.sin(this.hero.yaw) * 1.3, this.at.y + 1.7, this.at.z + Math.cos(this.hero.yaw) * 1.3);
    this.lamp.intensity = night * 8;
    if (this.mode === "ship" && this.ownShip) {
      // At sea the same lamp hangs at the stern.
      this.ownShip.toWorld(v1.set(0, 6, -12), this.lamp.position);
      this.lamp.intensity = 6 + night * 46;
    }
    this.lamp.distance = this.mode === "ship" ? 22 : 13;

    this.people.solids = this.flora.solids[island];
    this.people.update(delta, time, Date.now() + this.offset, this.camera.position, this.at, this.shots.length ? this.star : "", this.shots.length > 0 || this.capture !== null);
    // The nearest enemy's blade leaves a trace as well, so that its blows can be read.
    const swinging = this.foes.find((p) => p.act === "slash" || (p.act === "wind" && flat(p.figure.root.position, this.at) < 5));
    if (swinging && !["brute", "golem"].includes(swinging.kind)) this.foeTrail.update(swinging.figure, swinging.act === "slash", delta);
    for (const [id, v] of this.vessels) {
      const { ship: s, to } = v;
      s.speed = to.speed;
      s.throttle = clamp(to.speed / 12.5);
      const w = wind(Date.now() + this.offset);
      s.breeze = { to: w.to - s.heading, draw: 0.9 };
      s.update(delta, time, this.ocean, night);
      if (s.moored) {
        // held for boarding
      } else if (!v.sinking) {
        const k = 1 - Math.exp(-delta * 4);
        s.position.x += (to.x - s.position.x) * k;
        s.position.z += (to.z - s.position.z) * k;
        s.heading += turnTo(s.heading, to.yaw) * k;
        if (s.hull < 45 && Math.random() < delta * 7) this.effects.emit("darkSmoke", s.toWorld(v1.set(0, 4, (Math.random() - 0.5) * 12), new Vector3()), 1, new Vector3(0, 2.5, 0), 1);
      } else if (s.sinking > 13) this.scuttle(id);
      if (!v.sinking && !this.raiders.some((r) => r.id === id) && !this.others.some((p) => p.id === id && p.mode === "ship")) this.scuttle(id);
    }
    for (const f of this.folk) {
      const { figure, id, tag } = f;
      const n = NPCS.find((n) => n.id === id)!;
      const d = flat(n.at, this.at);
      figure.root.visible = d < 90 && !(n.recruit && this.save?.crew.includes(id));
      tag.sprite.visible = !this.shots.length && !this.capture;
      if (!figure.root.visible) continue;
      // They look up when you come near, and turn to you when you stay.
      const met = d < 5 && this.mode === "foot";
      const to = met ? Math.atan2(this.at.x - n.at.x, this.at.z - n.at.z) : n.yaw;
      figure.root.rotation.y += turnTo(figure.root.rotation.y, to) * (1 - Math.exp(-delta * 3));
      figure.eyes = d < 11 && this.mode === "foot" ? this.at : null;
      const talking = this.held && d < 4;
      if (talking && !figure.talking) figure.play("interact", { seconds: 1.6, legs: false });
      figure.talking = talking;
      f.idle -= delta;
      if (f.idle < 0) {
        f.idle = 9 + Math.random() * 14;
        if (!talking && d < 40) figure.play(Math.random() < 0.5 ? "interact" : "wave", { fade: 0.4, legs: false });
      }
      figure.update(delta, time, d < 40);
      this.fit(tag, figure.root.position.distanceTo(this.camera.position));
    }
    this.scenery(delta, night);
    for (const b of this.effects.balls) {
      b.v.y -= 9.81 * delta;
      b.at.addScaledVector(b.v, delta);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      const t = clamp(1 - (r.until - time) / r.last);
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
    const boss = this.enemies.find((e) => ENEMIES[e.kind].boss && e.act !== "dead" && flat(e, this.at) < 34 && e.hp < e.max + 1 && this.people.all.has(e.id) && this.fighting(e));
    this.hud.boss = boss ? { name: ENEMIES[boss.kind].name, hp: boss.hp / boss.max } : null;
    const danger = boss || this.enemies.some((e) => e.act !== "dead" && e.act !== "idle" && flat(e, this.at) < 15) || (this.mode === "ship" && this.raiders.some((r) => r.hp > 0 && flat(r, this.at) < 170));
    if (danger) this.calmAt = time + 7;
    if (time < this.calmAt && this.foes.some((p) => p.act !== "idle" && flat(p.figure.root.position, this.at) < 11)) this.readyUntil = Math.max(this.readyUntil, time + 2.5);
    this.capture?.update(delta, time, this.host.clientWidth, this.host.clientHeight);
    if (this.capture && Math.random() < delta * 14) this.effects.emit("glint", this.captureAt.clone(), 1, new Vector3((this.camera.position.x - this.captureAt.x) * 0.3, 0.7, (this.camera.position.z - this.captureAt.z) * 0.3), 0.5);
    const whisper = this.mode === "foot" && !this.shots.length ? this.finds.update(delta, time, this.at, this.camera.position, (f) => this.foes.some((p) => flat(p.figure.root.position, f.at) < 15), this.capture?.puzzle.source ?? "") : 0;
    this.hud.whisper = Math.round(whisper * 10) / 10;
    if (whisper > 0 && time > this.whispered && !this.capture) {
      this.whispered = time + 3.4 - whisper * 1.6;
      this.sound.whisper(0.25 + whisper * 0.75);
    }
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const l = this.flying[i];
      l.t += delta * 2.4;
      const t = clamp(l.t);
      this.hero.figure.place("handR", v1);
      l.sprite.position.lerpVectors(l.from, v1, t * t).y += Math.sin(t * Math.PI) * 0.5;
      l.sprite.scale.setScalar(0.62 * (1 - t * 0.8));
      if (l.t < 1) continue;
      this.effects.emit("glint", v1.clone(), 18, new Vector3(0, 1.2, 0), 1.3);
      l.sprite.removeFromParent();
      this.flying.splice(i, 1);
    }
    if (time > this.gullAt) {
      this.gullAt = time + 14 + Math.random() * 26;
      if (this.weather !== "moonlit" && this.weather !== "storm" && (this.mode === "ship" || height(this.at.x, this.at.z) < 4)) this.sound.gull();
    }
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
      }
      const mist = view.group.userData.mist as Vector3 | undefined;
      if (mist && Math.random() < delta * 5 && mist.distanceTo(this.camera.position) < 200) this.effects.emit("mist", mist, 1, new Vector3(0, 1.2, 0), 4, 1.3);
    }
    // The three nearest flames give real light; every flame near enough burns and smokes.
    if (time > this.sortedFlames) {
      this.sortedFlames = time + 0.4;
      const near = this.flames.filter((f) => f.lit()).map((f) => ({ at: f.at, d: f.at.distanceTo(this.at) })).filter((f) => f.d < 70).sort((a, b) => a.d - b.d);
      this.burning = near.slice(0, 8);
      const top = near.slice(0, this.pool.length).map((f) => f.at);
      for (const p of this.pool) if (p.at && !top.includes(p.at)) p.want = 0;
      for (const at of top) {
        if (this.pool.some((p) => p.at === at)) continue;
        const spare = this.pool.find((p) => p.light.intensity < 0.3 && (!p.at || !top.includes(p.at)));
        if (!spare) continue;
        spare.at = at;
        spare.light.position.copy(at).setY(at.y + 0.3);
      }
      for (const p of this.pool) if (p.at && top.includes(p.at)) p.want = 12 + night * 26;
    }
    this.pool.forEach((p, i) => {
      p.light.intensity += (p.want - p.light.intensity) * (1 - Math.exp(-delta * 7));
      if (p.want) p.light.intensity *= 1 + (Math.sin(time * 12 + i * 5) * 0.05 + Math.sin(time * 27 + i) * 0.03);
    });
    for (const f of this.burning) {
      if (f.d > 45) continue;
      if (Math.random() < delta * 14) this.effects.emit("fire", f.at.clone(), 1, new Vector3(0, 1.1, 0), 0.16, 0.34);
      if (Math.random() < delta * 5) this.effects.emit("wisp", f.at.clone().setY(f.at.y + 0.6), 1, new Vector3(0.1, 0.8, 0), 0.25);
      if (Math.random() < delta * 1.4) this.effects.emit("spark", f.at, 1, new Vector3(0, 1.6, 0), 0.5, 0.5);
    }
    for (const [id, s] of this.letters) {
      const t = THINGS.find((t) => t.id === id)!;
      s.visible = flat(t.at, this.at) < 75 && !this.capture;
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
    if (now - this.sentAt < (this.hero.fighting || this.hero.figure.guarding ? 66 : 100) || this.dead || (this.switching && this.time < this.switchBy) || !this.me) return;
    this.sentAt = now;
    if (this.mode === "ship" && this.ownShip) {
      this.send({ t: "move", x: this.at.x, y: 0, z: this.at.z, yaw: this.ownShip.heading, stance: "sail", speed: this.ownShip.speed });
      return;
    }
    this.send({ t: "move", x: this.at.x, y: this.at.y, z: this.at.z, yaw: this.hero.yaw, stance: this.hero.stance(), speed: this.hero.speed });
  }

  /** What the player could do here, for the prompt on screen. */
  private lookAround() {
    const { save } = this;
    if (!save || this.dead || this.shots.length || this.capture || this.hero.climbing()) {
      this.hud.prompt = null;
      return;
    }
    this.hud.tower = false;
    let best: (Prompt & { d: number }) | null = null;
    const offer = (id: string, verb: string, name: string, at: { x: number; z: number }, reach: number) => {
      const d = flat(at, this.at);
      if (d < reach && (!best || d < best.d)) best = { id, verb, name, d };
    };
    if (this.mode === "ship") {
      for (const f of FLOTSAM) if (!this.gone.has(f.id)) offer(f.id, "Haul in", "drifting crate", f, 16);
      const near = this.raiders.filter((x) => x.hp > 0 && flat(x, this.at) < 130);
      for (const x of near) if (x.lame && flat(x, this.at) < 58) offer(`take:${x.id}`, "Board", x.flag === "errata" ? "the crippled ship" : x.flag === "comma" ? "the Red Comma" : "The Silence", { x: this.at.x, z: this.at.z }, 1);
      if (save.ship === "horizon" && (this.ownShip?.speed ?? 9) < 3 && !near.some((x) => !x.lame && x.flag !== "ally")) offer("anchor", "Drop anchor", "and walk the deck", { x: this.at.x + 55, z: this.at.z }, 60);
      for (const d of DOCKS) offer("land", d.island > save.unlocked ? "Try to land at" : "Land at", ISLANDS[d.island].name, d.berth, 46);
    } else {
      const deck = deckAt(this.at);
      this.hud.onDeck = Boolean(deck);
      if (deck && this.at.y > 1.9) {
        if (deck.kind === "prize") {
          if (deck.clear) offer("strongbox", "Break open", "the strongbox", ashore(deck, 0, -5), 3.2);
          offer("board", deck.clear ? "Cast off and return to" : "Break away, back to", shipClass(save.ship).name, { x: this.at.x, z: this.at.z + (deck.clear ? 2.9 : 2.95) }, deck.clear || !this.foes.some((f) => flat(f.figure.root.position, this.at) < 5) ? 3.1 : 0);
        } else {
          for (const t of STATIONS) if (captainOf(save) || ["hz-log", "hz-lamp", "hz-bell", "hz-chest", "hz-wheel"].includes(t.id)) offer(t.id, t.verb, t.name, ashore(deck, t.u, t.v), t.id === "hz-wheel" ? 1.9 : 2.6);
          for (const h of CREW) if (save.crew.includes(h.id)) offer(`hand-${h.id}`, "Speak to", h.name, ashore(deck, h.u, h.v), 2.3);
        }
      }
      for (const n of NPCS) if (!(n.recruit && save.crew.includes(n.id))) offer(n.id, "Speak to", n.name, n.at, 3.2);
      for (const t of THINGS) {
        if (t.kind === "plate" || (t.kind === "glyph" && !this.letters.has(t.id)) || save.found.includes(t.id)) continue;
        if (save.opened.includes(t.id) && t.kind !== "shrine") continue;
        offer(t.id, { glyph: "Take", stone: "Read", lantern: "Light", bottle: "Open", shrine: "Use", cat: "Greet", map: "Take" }[t.kind], { glyph: `the letter ${this.letters.get(t.id)?.name}`, stone: "the cipher stone", lantern: "the lantern", bottle: "the bottle", shrine: "the word shrine", cat: "the small black cat", map: "the scrap of chart" }[t.kind], t.at, 2.7);
      }
      for (const f of this.finds.waiting()) {
        if (Math.abs(this.at.y - Math.max(f.at.y, height(f.at.x, f.at.z))) > 2.4) continue;
        offer(f.id, { inscription: "Trace", scroll: "Unroll", echo: "Listen to", chorus: "Sing to", rare: "Reach for" }[f.kind], { inscription: "the carved stone", scroll: "the torn scroll", echo: "the echo", chorus: "the chorus stones", rare: "the rare word" }[f.kind], f.at, f.kind === "rare" ? 2.3 : 3.4);
      }
      for (const t of towers) if (this.at.y < t.at.y + 2 && flat(t.at, this.at) < 4) this.hud.tower = true;
      for (const c of CHESTS) if (!save.opened.includes(c.id) && (c.kind !== "cache" || save.opened.includes(`find-${c.island}-5`))) offer(c.id, c.kind === "dig" ? "Dig" : "Open", { lock: "the word-locked chest", grand: "the great chest", dig: "at the crossed driftwood", vault: "the temple vault", cache: "the hidden cache" }[c.kind], c.at, 3);
      for (const d of DOCKS) offer("board", save.ship === "horizon" ? "Cast off in" : "Board", shipClass(save.ship).name, d.end, save.ship === "horizon" || deck ? 2.2 : 4.5);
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
        this.shots[0]?.start?.();
        if (!this.shots.length) this.cut();
        else this.push();
      }
    } else {
      if (this.post) this.post.fade = Math.max(0, this.post.fade - delta * 3);
      // How far the camera has moved round to look at a word, 0 to 1.
      const gaze = this.capture ? 1 : 0;
      this.gazing += (gaze - this.gazing) * (1 - Math.exp(-delta * (gaze ? 3 : 4.5)));
      if (this.gazing < 0.004) this.gazing = 0;
      const tall = this.camera.aspect < 1;
      const { yaw, pitch } = this.orbit;
      if (this.mode === "ship" && this.ownShip) {
        const k = shipClass(this.save?.ship ?? "sloop").scale;
        // Astern the camera drifts back behind the ship unless it is being moved.
        const a = yaw + Math.PI;
        const reach = this.shipReach * k + this.ownShip.speed * 0.4;
        // Close in, the eye sits behind the one at the wheel.
        const close = clamp((20 - this.shipReach) / 11);
        at.set(this.at.x + Math.sin(a) * Math.cos(pitch) * reach, lerp(6, 9.2, close) + Math.sin(pitch) * reach * lerp(1, 0.35, close), this.at.z + Math.cos(a) * Math.cos(pitch) * reach);
        look.set(this.at.x - Math.sin(a) * 9, lerp(7, 7.6, close) * k, this.at.z - Math.cos(a) * 9);
        // From behind the wheel the mast would be in the way, so the eye stands a step to one side.
        const aside = close * 3.1;
        at.x += Math.cos(a) * aside;
        at.z -= Math.sin(a) * aside;
        this.orbit.yaw += turnTo(this.orbit.yaw, this.ownShip.heading) * (1 - Math.exp(-delta * 0.55)) * Math.min(1, this.ownShip.speed / 5);
        fov = (tall ? 66 : 52) + this.ownShip.speed * 0.4;
        ease = 1 - Math.exp(-delta * 5);
      } else {
        const reach = this.orbit.reach * (tall ? 1.25 : 1);
        const eye = this.hero.swimming() ? 1.5 : 1.52;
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
        fov = (tall ? 68 : 57) + (this.hero.speed > 5.5 ? 4 : 0);
        // Left to right the picture keeps to you exactly; only steps and bumps are smoothed out.
        this.eyeY += (at.y - this.eyeY) * (Math.abs(at.y - this.eyeY) > 3 ? 1 : 1 - Math.exp(-delta * 13));
        this.lookY += (look.y - this.lookY) * (Math.abs(look.y - this.lookY) > 3 ? 1 : 1 - Math.exp(-delta * 13));
        at.y = this.eyeY;
        look.y = this.lookY;
        ease = 1 - Math.exp(-delta * 45);
        if (this.gazing > 0) {
          const c = this.captureAt;
          const a = Math.atan2(c.x - this.at.x, c.z - this.at.z) + this.captureSide * (1.3 + Math.sin(this.time * 0.22) * 0.07);
          const mid = v1.set(lerp(this.at.x, c.x, 0.55), Math.max(this.at.y + 1.25, c.y), lerp(this.at.z, c.z, 0.55));
          const far = Math.min(tall ? 4.6 : 3.9, this.clear(mid, a, 0.14, tall ? 4.6 : 3.9));
          const g = smooth(0, 1, this.gazing);
          at.lerp(v2.set(mid.x + Math.sin(a) * far, mid.y + 0.45, mid.z + Math.cos(a) * far), g);
          look.lerp(mid, g);
          fov = lerp(fov, tall ? 62 : 46, g);
          blur = 0.09 * g;
          if (this.post) this.post.focus = lerp(this.post.focus, 2.9 * NEAR, g);
        }
      }
    }
    at.y = Math.max(at.y, this.ocean.height(at.x, at.z) + 0.3, floor(at.x, at.z) + 0.3);
    if (this.snap && !shot) {
      ease = 1;
      this.snap = false;
    }
    this.camera.position.lerp(at, ease);
    this.target.lerp(look, ease);
    if (this.post) this.post.dim = this.gazing * 0.8;
    this.shake *= Math.exp(-delta * 6);
    if (this.shake > 0.01 && !this.look.still) {
      const k = this.shake * (this.mode === "ship" ? 0.3 : 0.045);
      this.camera.position.add(v1.set(Math.sin(this.time * 61) * k, Math.sin(this.time * 73) * k, Math.sin(this.time * 67) * k));
    }
    this.camera.lookAt(this.target);
    this.camera.fov = shot ? fov : lerp(this.camera.fov, fov, 1 - Math.exp(-delta * 6));
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    if (this.post) this.post.blur += (blur - this.post.blur) * 0.12;
    if (this.hero) this.hero.figure.root.visible = this.mode === "foot" && (Boolean(shot) || this.gazing > 0.3 || this.near > 1.1);
  }
  private lift = 0;
  private eyeY = 0;
  private lookY = 0;
  /** How far back the camera can go before it meets something. */
  private clear(look: Vector3, yaw: number, pitch: number, reach: number) {
    for (let i = 1; i <= 8; i++) {
      const n = (i / 8) * reach;
      const y = look.y + Math.sin(pitch) * n;
      const x = look.x + Math.sin(yaw) * Math.cos(pitch) * n;
      const z = look.z + Math.cos(yaw) * Math.cos(pitch) * n;
      if (height(x, z) + 0.35 > y || this.inside(x, z, y)) return Math.max(0.9, ((i - 1) / 8) * reach);
    }
    return reach;
  }
  private near = 4.6;
  private target = new Vector3();
  private inside(x: number, z: number, y: number, tall = true) {
    const p = { x, z };
    collide(p, 0.15, tall);
    return (p.x !== x || p.z !== z) && y < floor(x, z) + 4.5;
  }

  private push() {
    this.told = performance.now();
    const h = this.hud;
    const kind = shipClass(this.save?.ship ?? "sloop");
    h.mode = this.mode;
    h.hp = Math.round(this.hp);
    h.stamina = this.hero.stamina;
    h.lock = this.lock;
    h.ready = this.time < this.readyUntil;
    h.climbing = this.hero.climbing();
    h.capturing = this.capture !== null;
    h.hull = this.hull;
    h.hullMax = this.save ? shipOf(this.save).hull : kind.hull;
    h.speed = this.mode === "ship" ? (this.ownShip?.speed ?? 0) : this.hero.speed;
    h.sail = this.sailing.throttle;
    h.reload = { port: clamp((this.sailing.port - this.time) / 3), starboard: clamp((this.sailing.starboard - this.time) / 3) };
    h.x = this.at.x;
    h.z = this.at.z;
    h.yaw = this.mode === "ship" ? (this.ownShip?.heading ?? 0) : this.hero.yaw;
    h.view = this.orbit.yaw + (this.mode === "ship" ? 0 : Math.PI);
    h.dead = this.dead;
    h.cinematic = this.shots.length > 0;
    h.crew = this.others.map((p) => ({ id: p.id, name: p.name, hp: p.hp, max: p.max, x: p.x, z: p.z, away: Boolean(p.away), you: p.id === this.me, mode: p.mode }));
    h.foes = this.enemies.filter((e) => e.act !== "dead").map((e) => ({ x: e.x, z: e.z }));
    h.raiders = this.raiders.filter((r) => r.hp > 0).map((r) => ({ x: r.x, z: r.z, flag: r.flag, lame: r.lame }));
    this.onHud({ ...h });
  }

  draw(delta: number) {
    const { renderer, camera, sky, time } = this;
    const ships = [...(this.mode === "ship" && this.ownShip ? [this.ownShip] : []), ...[...this.vessels.values()].map((v) => v.ship).sort((a, b) => flat(a.position, this.at) - flat(b.position, this.at))];
    this.ocean.setTrail("trailA", ships[0]?.trail ?? []);
    this.ocean.setTrail("trailB", ships[1]?.trail ?? []);
    this.land.update(camera.position);
    const way = camera.getWorldDirection(v1);
    const l = Math.hypot(way.x, way.z) || 1;
    this.flora.update(camera.position, delta, false, { x: way.x / l, z: way.z / l, wide: Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + Math.abs(way.y) * 0.8 });
    const { width, height: tall } = renderer.domElement;
    shared.peek.value.set(width / 2, tall * 0.46, tall * 0.34, this.mode === "foot" && !this.shots.length ? camera.position.distanceTo(this.target) - 0.35 : 0);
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
    return { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, x: this.at.x, y: this.at.y, z: this.at.z, mode: this.mode, actors: this.people.all.size, others: this.others.length, pace: Math.round(this.pace), scale: this.governor.scale, preset: this.governor.preset, islands: this.villages.size };
  }
  dispose() {
    this.closed = true;
    cancelAnimationFrame(this.raf);
    this.sound.stop();
    this.cleanup.forEach((off) => off());
    this.capture?.dispose();
    for (const a of this.actors) a.figure.dispose();
    this.horizon?.dispose();
    this.people?.dispose();
    this.finds?.dispose();
    this.trail?.dispose();
    this.foeTrail?.dispose();
    for (const id of [...this.vessels.keys()]) this.scuttle(id);
    this.ownShip?.dispose();
    this.land?.dispose();
    this.flora?.dispose();
    this.surfaces?.dispose();
    this.scene.traverse((o) => (o as { geometry?: { dispose(): void } }).geometry?.dispose());
    disposeBodies();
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
