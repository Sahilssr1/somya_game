/** The Lost Lexicon: runs the world, the story beats and the camera, and tells the page what to show. */
import { ACESFilmicToneMapping, Color, Matrix4, NoToneMapping, PCFShadowMap, PerspectiveCamera, PointLight, Scene, Vector3, WebGLRenderer, type Object3D } from "three";
import { Chest } from "./chest";
import { Effects } from "./effects";
import { createIsland, type IslandView, shared, terrainMaterial } from "./island";
import { departure, groundHeight, ISLANDS, START } from "./islands-data";
import { createMaterials } from "./materials";
import { clamp, lerp, smooth } from "./noise";
import { Ocean } from "./ocean";
import { Pirate } from "./pirate";
import { Post } from "./post";
import { qualityFor, type Choice, type Level } from "./quality";
import { DECK, HELM, Ship } from "./ship";
import { Sky } from "./sky";
import { Sound } from "./audio";

export type Phase = "title" | "story" | "sail" | "battle" | "duel" | "arrive" | "puzzle" | "reward" | "finale";
export interface Hud {
  phase: Phase;
  island: number;
  /** Large words over a cinematic shot. */
  title: { kicker?: string; main: string; line?: string } | null;
  caption: string | null;
  cinematic: boolean;
  goal: string | null;
  distance: number;
  /** Degrees from the bow to the goal: negative is to port. */
  bearing: number;
  hull: number;
  foe: { name: string; hull: number; bearing: number; distance: number } | null;
  reload: { port: number; starboard: number };
  duel: { you: number; foe: number; cue: "wait" | "parry" | "strike" } | null;
  throttle: number;
  level: Level;
  resting: boolean;
  /** The device cannot keep up, even at reduced resolution. */
  slow: boolean;
}

interface Shot {
  seconds: number;
  view: (t: number, at: Vector3, look: Vector3) => void;
  fov?: [number, number];
  focus?: () => number;
  blur?: number;
  start?: () => void;
  caption?: string;
  title?: Hud["title"];
  /** Start this shot from black. */
  cut?: boolean;
}

const v1 = new Vector3();
const v2 = new Vector3();
const v3 = new Vector3();
const v4 = new Vector3();
const v5 = new Vector3();
const v0 = new Matrix4();
const UP = new Vector3(0, 1, 0);
const GUN_SPEED = 62;

export class Voyage {
  readonly sound = new Sound();
  readonly keys = { left: false, right: false, up: false, down: false };
  hud: Hud;
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(48, 1, 0.08, 3200);
  private sky!: Sky;
  private ocean!: Ocean;
  private effects!: Effects;
  private post: Post | null = null;
  private materials!: ReturnType<typeof createMaterials>;
  private islands: IslandView[] = [];
  private ship!: Ship;
  private enemy!: Ship;
  private captain!: Pirate;
  private rival!: Pirate;
  private crew: Pirate[] = [];
  private chest!: Chest;
  private duelLight = new PointLight(0xffa860, 0, 14, 1.6);
  private q;
  private raf = 0;
  private last = 0;
  private time = 0;
  private dead = false;
  private paused = false;
  private look = new Vector3();
  private shake = 0;
  private cutTo = false;
  /** Share of the picture hidden by a panel, from the right and from the bottom: wanted, and eased. */
  private cover = { x: 0, y: 0, atX: 0, atY: 0 };
  private legStart = new Vector3();
  private orbit = { yaw: 0, pitch: 0, idle: 9 };
  private shots: Shot[] = [];
  private shotTime = 0;
  private afterShots: (() => void) | null = null;
  private seen = new Set<number>();
  private queue: { at: number; run: () => void }[] = [];
  private foeActive = false;
  private foeDone = -1;
  private duel = { you: 4, foe: 3, state: "guard" as "guard" | "wind" | "slash" | "open" | "rest", left: 0, busy: 0, parried: false };
  private dock: { from: Vector3; heading: number; t: number; view: IslandView } | null = null;
  private pace = 16;
  private slowFor = 0;
  private scale = 1;
  private sent = 0;
  private mirrorTurn = 0;

  constructor(
    private host: HTMLElement,
    choice: Choice,
    private island: number,
    private onHud: (hud: Hud) => void,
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
      if (!this.dead) onLost();
    });
    host.append(r.domElement);
    this.hud = { phase: "title", island, title: null, caption: null, cinematic: false, goal: null, distance: 0, bearing: 0, hull: 100, foe: null, reload: { port: 0, starboard: 0 }, duel: null, throttle: 0, level: this.q.level, resting: false, slow: false };
  }

  /** Builds the world in steps, so that the page can show progress and stay responsive. */
  async build(progress: (done: number, what: string) => void) {
    const steps: [string, () => void][] = [
      ["Mixing tar and canvas", () => (this.materials = createMaterials(this.q))],
      [
        "Raising the wind",
        () => {
          this.sky = new Sky(this.renderer, this.scene, this.materials.noise, this.q);
          this.ocean = new Ocean(this.sky, this.materials.ripples, this.materials.foam, this.q);
          this.scene.add(this.ocean.mesh);
          this.effects = new Effects(this.scene, this.materials.noise, this.materials.iron, this.q);
          this.effects.onThunder = (d) => this.sound.thunder(d);
        },
      ],
      ["Launching the Marginalia", () => this.scene.add((this.ship = new Ship(this.materials, this.q, false)).root)],
      [
        "Rousing the crew",
        () => {
          const m = this.materials;
          this.enemy = new Ship(m, this.q, true);
          this.enemy.root.visible = false;
          this.scene.add(this.enemy.root);
          this.captain = new Pirate(m, { coat: "coat", hat: "tricorn", beard: 0.55, seed: 4 });
          this.rival = new Pirate(m, { coat: "coatRed", hat: "tricorn", beard: 1, seed: 9, grey: true, pale: true });
          this.rival.root.visible = false;
          this.ship.body.add(this.captain.root, this.rival.root, this.duelLight);
          this.toHelm();
          for (const [x, z, turn, seed] of [[-1.7, 3.6, 0.6, 12], [2.2, -2.4, -1.9, 17]]) {
            const hand = new Pirate(m, { coat: seed === 12 ? "coatRed" : "coat", hat: "scarf", beard: seed === 12 ? 0.8 : 0, seed });
            hand.root.position.set(x, DECK + 0.05, z);
            hand.root.rotation.y = turn;
            this.ship.body.add(hand.root);
            this.crew.push(hand);
          }
          this.chest = new Chest(m);
          this.scene.add(this.chest.root);
        },
      ],
    ];
    const land = () => terrainMaterial(this.materials);
    let ground: ReturnType<typeof land>;
    for (const i of ISLANDS)
      steps.push([
        `Charting ${i.name}`,
        () => {
          ground ??= land();
          const view = createIsland(i, this.materials, ground, this.q);
          this.scene.add(view.group);
          this.islands.push(view);
        },
      ]);
    for (const [n, [what, run]] of steps.entries()) {
      progress(n / (steps.length + 1), what);
      await new Promise((done) => setTimeout(done, 16));
      if (this.dead) return;
      run();
    }
    progress(steps.length / (steps.length + 1), "Waiting for the tide");
    if (this.q.post) this.post = new Post(this.renderer, this.q);
    this.start();
    this.sky.set(this.weather(), 0.001);
    this.sky.update(0.1, 0, this.ship.position);
    this.sky.bake();
    this.resize();
    const observer = new ResizeObserver(() => this.resize());
    observer.observe(this.host);
    this.cleanup.push(() => observer.disconnect());
    const visible = () => this.wake();
    document.addEventListener("visibilitychange", visible);
    this.cleanup.push(() => document.removeEventListener("visibilitychange", visible));
    this.titleShot();
    await this.renderer.compileAsync(this.scene, this.camera);
    if (this.dead) return;
    this.wake();
    progress(1, "");
  }
  private cleanup: (() => void)[] = [];

  private get target() {
    return this.islands[Math.min(this.island, ISLANDS.length - 1)];
  }
  private weather() {
    return this.island >= ISLANDS.length ? "dawn" : this.island === 0 ? "golden" : ISLANDS[this.island - 1].weather;
  }
  private toHelm() {
    this.ship.body.add(this.captain.root);
    this.captain.root.position.set(0, DECK + 1.6, HELM);
    this.captain.root.rotation.set(0, 0, 0);
    this.captain.blade.visible = false;
    this.captain.anger = 0;
    this.captain.pose("helm", 0.6);
  }
  /** Puts the ship at the last island reached, or at sea before the first one. */
  private start() {
    const n = Math.min(this.island, ISLANDS.length);
    if (n === 0) this.ship.place(START.x, START.z, Math.PI - 0.08);
    else {
      const from = departure(ISLANDS[n - 1], ISLANDS[n] ?? ISLANDS[0]);
      this.ship.place(from.x, from.z, from.heading);
    }
    for (let i = 0; i < n; i++) this.seen.add(i);
  }

  // ------------------------------------------------------------------ Story

  private titleShot() {
    const s = this.ship;
    this.shots = [
      {
        seconds: 100000,
        fov: [38, 38],
        view: (_, at, look) => {
          const a = s.heading + 2.42 + Math.sin(this.time * 0.05) * 0.22;
          at.set(s.position.x + Math.sin(a) * 33, 3.6 + Math.sin(this.time * 0.13) * 0.8, s.position.z + Math.cos(a) * 33);
          look.set(s.position.x, 8.2, s.position.z);
        },
      },
    ];
    this.shotTime = 0;
    this.afterShots = null;
  }

  begin() {
    this.sound.start();
    if (this.island >= ISLANDS.length) return this.free();
    if (this.island > 0) return this.depart();
    const s = this.ship;
    this.hud.phase = "story";
    this.run(
      [
        {
          seconds: 6.5, cut: true, fov: [30, 34], caption: "Every language keeps a word that no other can hold.",
          view: (t, at, look) => {
            at.set(s.position.x - 46 + t * 16, 1.5 + t * 1.2, s.position.z - 62 + t * 8);
            look.set(s.position.x, 7, s.position.z);
          },
        },
        {
          seconds: 6, cut: true, fov: [44, 40], caption: "They were gathered once, in a single book, and the book was broken up at sea.",
          view: (t, at, look) => {
            s.toWorld(v1.set(5.4 - t * 1.5, 13.5 - t * 6.5, 9 - t * 7), at);
            s.toWorld(v1.set(-0.6, 11 - t * 6.4, -3 - t * 4), look);
          },
        },
        {
          seconds: 6.5, cut: true, fov: [30, 25], blur: 0.7, focus: () => this.camera.position.distanceTo(this.headOf(this.captain, v3)), caption: "Five islands. Five words. Bring them home, Captain.",
          view: (t, at, look) => {
            s.toWorld(v1.set(2.7 - t * 1.1, DECK + 2.95 + t * 0.15, HELM + 2.6 + t * 0.25), at);
            this.headOf(this.captain, look).y -= 0.26;
          },
        },
      ],
      () => this.depart(),
    );
  }

  /** Leaves an anchorage: a rising shot that turns to face the next island, then the helm is yours. */
  private depart() {
    const s = this.ship;
    const next = this.target;
    this.toHelm();
    this.chest.root.visible = false;
    this.hud.phase = "story";
    this.sky.set(this.island === 0 ? "golden" : ISLANDS[this.island].weather, 26);
    this.sound.play(ISLANDS[this.island].weather === "moonlit" ? "night" : "calm");
    s.throttle = 0.45;
    this.run(
      [
        {
          seconds: 6.5, cut: true, fov: [42, 50], title: { kicker: `Island ${this.island + 1} of ${ISLANDS.length}`, main: next.island.name, line: "Take the wheel and find it." },
          view: (t, at, look) => {
            const e = smooth(0, 1, t);
            const f = s.forward(v1);
            at.copy(s.position).addScaledVector(f, -20 - e * 14).setY(5 + e * 15);
            v2.set(next.island.x, 14, next.island.z).sub(s.position).setLength(60);
            look.copy(s.position).addScaledVector(f, 18 * (1 - e)).addScaledVector(v2, e).setY(7);
          },
        },
      ],
      () => this.free(),
    );
  }
  private free() {
    if (this.hud.phase === "story") this.legStart.copy(this.ship.position);
    this.hud.phase = "sail";
    if (this.island >= ISLANDS.length) this.sky.set("dawn", 10);
    this.orbit.idle = 9;
  }

  private discover(n: number) {
    this.seen.add(n);
    const { island, subject } = this.islands[n];
    const s = this.ship;
    const to = v1.set(island.x - s.position.x, 0, island.z - s.position.z).normalize().clone();
    const side = new Vector3(to.z, 0, -to.x);
    this.run([
      {
        seconds: 7, cut: true, fov: [40, 32], title: { main: island.name, line: island.line },
        view: (t, at, look) => {
          const e = smooth(0, 1, t);
          at.set(island.x, 0, island.z).addScaledVector(to, -island.radius * (1.95 - e * 0.3)).addScaledVector(side, (e - 0.5) * 70);
          at.y = 15 + e * 9;
          look.copy(subject).setY(subject.y * 0.8);
        },
      },
    ]);
  }

  private arrive() {
    const view = this.target;
    const s = this.ship;
    this.hud.phase = "arrive";
    this.dock = { from: s.position.clone(), heading: s.heading, t: 0, view };
    this.chest.root.visible = true;
    this.chest.root.position.copy(view.chest).y -= 0.1;
    this.chest.root.rotation.set(0.05, view.chestTurn - 0.35, 0.07);
    this.chest.set(0, 0);
    s.throttle = 0;
    const { x, z } = view.anchor;
    this.run(
      [
        {
          seconds: 7.5, cut: true, fov: [46, 38], title: { kicker: "Landfall", main: view.island.name },
          view: (t, at, look) => {
            const e = smooth(0, 1, t);
            v1.set(view.chest.x - x, 0, view.chest.z - z).normalize();
            at.set(view.chest.x + v1.z * (13 - e * 5), view.chest.y + 2.1 + e * 1.4, view.chest.z - v1.x * (13 - e * 5));
            look.copy(s.position).setY(6.5).lerp(v2.set(x, 6.5, z), e);
          },
        },
      ],
      () => {
        this.hud.phase = "puzzle";
        this.shots = [this.islandOrbit(view)];
        this.shotTime = 0;
      },
    );
  }
  private islandOrbit(view: IslandView): Shot {
    return {
      seconds: 100000, fov: [40, 40],
      view: (_, at, look) => {
        const tall = this.camera.aspect < 1;
        const a = view.chestTurn + 0.5 + Math.sin(this.time * 0.045) * (tall ? 0.3 : 0.55);
        const away = tall ? 21 : 26;
        at.set(view.chest.x + Math.sin(a) * away, view.chest.y + 7, view.chest.z + Math.cos(a) * away);
        // Upright phones show a narrow strip, so the chest is what matters there.
        look.copy(view.subject).lerp(view.chest, tall ? 0.97 : 0.35);
      },
    };
  }

  /** The mystery word is solved: the island gives up what it kept. */
  solved() {
    const view = this.target;
    const c = view.chest;
    this.hud.phase = "reward";
    this.sound.play("wonder");
    this.sound.fanfare();
    this.scene.add(this.captain.root);
    const face = view.chestTurn - 0.35;
    const local = (x: number, y: number, z: number, out: Vector3) => out.set(c.x + Math.cos(face) * x + Math.sin(face) * z, c.y + y, c.z - Math.sin(face) * x + Math.cos(face) * z);
    local(-1.05, 0, -0.12, this.captain.root.position);
    this.captain.root.position.y = groundHeight(this.captain.root.position.x, this.captain.root.position.z) - 0.04;
    this.captain.root.rotation.y = face + 1.35;
    this.captain.pose("kneel", 0.01);
    this.run(
      [
        {
          seconds: 4.2, cut: true, fov: [44, 40],
          view: (t, at, look) => {
            const e = smooth(0, 1, t);
            local(9 - e * 5, 5.5 - e * 3.4, 13 - e * 7.6, at);
            look.copy(c).setY(c.y + 0.7);
          },
        },
        {
          seconds: 6.2, cut: true, fov: [34, 26], blur: 1.25, focus: () => this.camera.position.distanceTo(v3.copy(c).setY(c.y + 0.6)),
          start: () => {
            this.sound.creak();
            this.later(1.5, () => {
              this.sound.coins();
              this.effects.emit("glint", v3.copy(c).setY(c.y + 0.75), 70, new Vector3(0, 0.9, 0), 1.3);
            });
          },
          view: (t, at, look) => {
            const e = smooth(0, 1, t);
            local(1.7 - e * 0.75, 1.15 + e * 0.22, 2.35 - e * 0.35, at);
            local(-0.12, 0.58 + e * 0.2, 0, look);
            this.chest.set(clamp((t * 6.2 - 0.7) / 2.3), this.time);
          },
        },
      ],
      () => {
        this.hud.resting = true;
        this.shots = [
          {
            seconds: 100000, fov: [26, 26], blur: 1.25, focus: () => this.camera.position.distanceTo(v3.copy(c).setY(c.y + 0.6)),
            view: (_, at, look) => {
              const a = Math.sin(this.time * 0.16) * 0.12;
              local(0.95 + a, 1.37, 2 - a * 0.4, at);
              local(-0.12, 0.78, 0, look);
              this.chest.set(1, this.time);
              if (Math.random() < 0.08) this.effects.emit("glint", v3.copy(c).setY(c.y + 0.6), 1, new Vector3(0, 0.35, 0), 0.7);
            },
          },
        ];
        this.shotTime = 0;
      },
    );
  }

  /** Called once the player has read the treasure's story. */
  onward() {
    this.hud.resting = false;
    this.island++;
    this.hud.island = this.island;
    this.ship.hull = 100;
    if (this.island < ISLANDS.length) {
      // The cut to black hides the sail round to the clear side of the island.
      const from = departure(ISLANDS[this.island - 1], ISLANDS[this.island]);
      this.ship.place(from.x, from.z, from.heading);
      this.depart();
      return;
    }
    this.hud.phase = "finale";
    this.toHelm();
    this.captain.pose("cheer", 0.8);
    this.chest.root.visible = false;
    this.sky.set("dawn", 7);
    const s = this.ship;
    s.throttle = 0.5;
    this.run(
      [
        {
          seconds: 8, cut: true, fov: [34, 40], title: { kicker: "The Lost Lexicon", main: "The book is whole again" },
          view: (t, at, look) => {
            const f = s.forward(v1);
            at.copy(s.position).addScaledVector(f, 34 - t * 6).setY(4 + t * 9);
            at.x += f.z * 18;
            at.z -= f.x * 18;
            look.copy(s.position).setY(8);
          },
        },
      ],
      () => {
        this.hud.resting = true;
        this.titleShot();
      },
    );
  }

  private run(shots: Shot[], done?: () => void) {
    this.shots = shots;
    this.shotTime = 0;
    this.afterShots = done ?? null;
    shots[0].start?.();
    this.hud.title = shots[0].title ?? null;
    this.hud.caption = shots[0].caption ?? null;
    this.push();
  }
  /** Jumps to the end of the current scene. */
  skip() {
    if (this.hud.cinematic && this.shots.length && this.shots[0].seconds < 1000) {
      if (this.hud.phase === "reward") this.chest.set(1, this.time);
      this.shots = [];
      this.endShots();
    }
  }
  private endShots() {
    // The picture was cut, so the helm camera starts in place and does not drift in.
    this.cutTo = true;
    this.hud.title = this.hud.caption = null;
    const done = this.afterShots;
    this.afterShots = null;
    done?.();
    this.push();
  }
  private later(seconds: number, run: () => void) {
    this.queue.push({ at: this.time + seconds, run });
  }
  private headOf(p: Pirate, out: Vector3) {
    p.root.updateWorldMatrix(true, false);
    return out.set(0, 1.71, 0).applyMatrix4(p.root.matrixWorld);
  }

  // ------------------------------------------------------------------ Battle

  private ambush() {
    const s = this.ship;
    const e = this.enemy;
    const f = s.forward(v1).clone();
    // Look for open water on either side.
    let spot = new Vector3();
    for (const [ahead, side] of [[140, 60], [140, -60], [60, 130], [60, -130], [180, 0], [-40, 150], [-40, -150]]) {
      spot = s.position.clone().addScaledVector(f, ahead).add(new Vector3(f.z * side, 0, -f.x * side));
      if (groundHeight(spot.x, spot.z) < -12) break;
    }
    e.place(spot.x, spot.z, Math.atan2(s.position.x - spot.x, s.position.z - spot.z) + 0.5);
    e.hull = 70;
    e.sinking = 0;
    e.root.visible = true;
    e.position.y = 0;
    this.foeActive = true;
    this.hud.phase = "battle";
    this.sound.play("battle");
    this.sound.cannon(120);
    this.run([
      {
        seconds: 5, cut: true, fov: [30, 36], title: { kicker: "Sails ahead", main: "The Red Errata", line: "They want the pages too." },
        view: (t, at, look) => {
          const g = e.forward(v2);
          at.copy(e.position).addScaledVector(g, 34 - t * 10).setY(2.4 + t * 2.4);
          at.x += g.z * 15;
          at.z -= g.x * 15;
          look.copy(e.position).setY(7.5);
        },
      },
    ]);
  }

  fire(side: "port" | "starboard") {
    if (this.hud.phase !== "battle" || this.hud.cinematic) return;
    this.broadside(this.ship, side, this.enemy, 1);
  }
  private broadside(from: Ship, side: "port" | "starboard", at: Ship, skill: number) {
    if (from.reload[side] > 0 || from.sinking) return;
    from.reload[side] = from === this.ship ? 3.2 : 6.5;
    const out = from.toWorld(v1.set(side === "port" ? 1 : -1, 0, 0), new Vector3()).sub(from.toWorld(v1.set(0, 0, 0), v2)).setY(0).normalize();
    const to = at.position.clone().sub(from.position).setY(0);
    const range = to.length();
    const lined = to.normalize().dot(out);
    const aimed = lined > 0.72 && range < 165;
    from.shove((side === "port" ? -1 : 1) * 0.05);
    from.guns[side].forEach((gun, i) =>
      this.later(i * 0.09 + Math.random() * 0.06, () => {
        const muzzle = from.toWorld(gun, new Vector3());
        const way = out.clone();
        let rise = 0.09;
        if (aimed) {
          // Lead the target by the time the shot takes to get there.
          const flight = muzzle.distanceTo(at.position) / GUN_SPEED;
          const mark = at.position.clone().addScaledVector(at.forward(v2), at.speed * flight + (Math.random() - 0.5) * (skill === 1 ? 17 : 62)).setY(at.position.y + 2.2);
          way.copy(mark).sub(muzzle).setY(0);
          const d = way.length();
          way.normalize();
          rise = (9.81 * d) / (2 * GUN_SPEED * GUN_SPEED) + (mark.y - muzzle.y) / d;
        }
        const miss = (1 - skill) * 0.1 + 0.012;
        const speed = way.multiplyScalar(GUN_SPEED).add(new Vector3((Math.random() - 0.5) * miss * 60, GUN_SPEED * (rise + (Math.random() - 0.5) * miss), (Math.random() - 0.5) * miss * 60));
        this.effects.balls.push({ at: muzzle, v: speed, from: from === this.ship ? "player" : "enemy", live: true });
        this.effects.cannon(muzzle, out);
        this.sound.cannon(muzzle.distanceTo(this.camera.position) * 0.6);
        if (from === this.ship) this.shake = Math.min(1, this.shake + 0.2);
      }),
    );
  }

  private fly(delta: number) {
    for (const b of this.effects.balls) {
      b.v.y -= 9.81 * delta;
      b.at.addScaledVector(b.v, delta);
      const hit = b.from === "player" ? this.enemy : this.ship;
      if (hit.root.visible && !hit.sinking) {
        const local = v1.copy(b.at).applyMatrix4(v0.copy(hit.body.matrixWorld).invert());
        if (Math.abs(local.x) < 3.7 && Math.abs(local.z) < 14.2 && local.y > -1.5 && local.y < 5.4) {
          b.live = false;
          this.effects.impact(b.at);
          this.sound.hit();
          hit.hull = Math.max(0, hit.hull - (hit === this.ship ? 3.2 + Math.random() * 1.8 : 7 + Math.random() * 3));
          hit.shove(b.from === "player" ? 0.035 : -0.035);
          if (hit === this.ship) this.shake = 1;
          this.checkHulls();
          continue;
        }
      }
      if (b.at.y < this.ocean.height(b.at.x, b.at.z)) {
        b.live = false;
        this.effects.splash(b.at, 0.9);
        if (b.at.distanceTo(this.ship.position) < 60) this.sound.splash();
      } else if (groundHeight(b.at.x, b.at.z) > b.at.y) {
        b.live = false;
        this.effects.emit("smoke", b.at, 6, new Vector3(0, 3, 0), 3, 0.6);
      }
    }
  }

  private checkHulls() {
    if (this.hud.phase !== "battle") return;
    if (this.enemy.hull <= 0) {
      this.foeActive = false;
      this.foeDone = this.island;
      const e = this.enemy;
      if (ISLANDS[this.island].threat === "duel") return void this.board();
      e.sinking = 0.01;
      e.throttle = 0;
      for (let i = 0; i < 7; i++)
        this.later(i * 0.42, () => {
          e.toWorld(v1.set((Math.random() - 0.5) * 5, 3 + Math.random() * 3, (Math.random() - 0.5) * 20), v2);
          this.effects.impact(v2);
          this.sound.cannon(30);
        });
      this.sound.play("calm");
      this.run(
        [
          {
            seconds: 7, cut: true, fov: [38, 30], title: { main: "She's going down" },
            view: (t, at, look) => {
              const a = e.heading + 1.15 + t * 0.3;
              at.set(e.position.x + Math.sin(a) * 42, 5 + t * 3, e.position.z + Math.cos(a) * 42);
              look.set(e.position.x, 5 - t * 3, e.position.z);
            },
          },
        ],
        () => this.free(),
      );
    } else if (this.ship.hull <= 0) {
      this.foeActive = false;
      this.enemy.root.visible = false;
      this.ship.hull = 100;
      this.effects.balls.length = 0;
      this.run(
        [
          {
            seconds: 5, cut: true, fov: [40, 44], title: { main: "Hull breached", line: "The crew patches the holes. Try them again, broadside on." },
            view: (t, at, look) => {
              const a = this.ship.heading + 2.5 + t * 0.4;
              at.set(this.ship.position.x + Math.sin(a) * 30, 5, this.ship.position.z + Math.cos(a) * 30);
              look.copy(this.ship.position).setY(6);
            },
          },
        ],
        () => this.ambush(),
      );
    }
  }

  private think() {
    const e = this.enemy;
    const to = v1.copy(this.ship.position).sub(e.position).setY(0);
    const range = to.length();
    const bearing = Math.atan2(to.x, to.z);
    // Close in, then turn to bring the guns to bear.
    const turnSide = Math.sin(e.heading - bearing) >= 0 ? 1 : -1;
    let want = range > 95 ? bearing : range < 42 ? bearing + turnSide * 2.1 : bearing + turnSide * (Math.PI / 2);
    for (const look of [26, 45]) if (groundHeight(e.position.x + Math.sin(e.heading) * look, e.position.z + Math.cos(e.heading) * look) > -7) want = e.heading + 1.4;
    const off = Math.atan2(Math.sin(want - e.heading), Math.cos(want - e.heading));
    e.rudder = clamp(off * 1.6, -1, 1);
    e.throttle = range > 120 ? 0.95 : 0.68;
    const abeam = Math.sin(bearing - e.heading);
    if (range < 135 && Math.abs(abeam) > 0.88 && !this.hud.cinematic) this.broadside(e, abeam > 0 ? "port" : "starboard", this.ship, 0.35);
  }

  // ------------------------------------------------------------------ Duel

  private board() {
    const s = this.ship;
    this.effects.balls.length = 0;
    this.hud.phase = "duel";
    this.duel = { you: 4, foe: 3, state: "guard", left: 2.2, busy: 0, parried: false };
    s.throttle = 0;
    this.enemy.place(s.position.x + Math.cos(s.heading) * 11.5, s.position.z - Math.sin(s.heading) * 11.5, s.heading);
    this.enemy.throttle = 0;
    for (const c of this.crew) c.root.visible = false;
    const c = this.captain;
    c.root.position.set(0.1, DECK + 0.05, 3.25);
    c.root.rotation.y = 0;
    c.blade.visible = true;
    c.anger = 0.5;
    c.pose("guard", 0.4);
    const r = this.rival;
    r.root.visible = true;
    r.root.position.set(0, DECK + 0.05, 5.2);
    r.root.rotation.y = Math.PI;
    r.blade.visible = true;
    r.anger = 1;
    r.pose("guard", 0.4);
    this.duelLight.position.set(2.1, DECK + 2.9, 3.4);
    this.duelLight.intensity = 34;
    this.run(
      [
        {
          seconds: 3.8, cut: true, fov: [36, 30], blur: 0.7, focus: () => this.camera.position.distanceTo(this.headOf(r, v3)), title: { kicker: "Boarded", main: "Captain Vellum" },
          view: (t, at, look) => {
            s.toWorld(v1.set(-0.95 + t * 0.3, DECK + 1.66, 3.75 + t * 0.15), at);
            this.headOf(r, look).y -= 0.06;
          },
        },
      ],
      () => {
        this.shots = [this.duelShot()];
        this.shotTime = 0;
        this.duel.left = 1.4;
      },
    );
  }
  private duelShot(): Shot {
    return {
      seconds: 100000, fov: [44, 44], blur: 0,
      view: (_, at, look) => {
        const drift = Math.sin(this.time * 0.22);
        // Upright phones need more distance, so the camera moves out over the rail.
        const tall = this.camera.aspect < 1;
        this.ship.toWorld(v1.set(tall ? 4.9 : 2.55, DECK + (tall ? 2.35 : 1.5) + drift * 0.12, 4.25 + drift * 0.75), at);
        this.ship.toWorld(v1.set(0, DECK + 1.12, 4.25), look);
      },
    };
  }

  /** Parry answers a swing; strike lands only while the rival is off balance. */
  act(move: "parry" | "strike") {
    const d = this.duel;
    if (this.hud.phase !== "duel" || this.hud.cinematic || d.busy > 0) return;
    const meet = () => this.ship.toWorld(v1.set(0.05, DECK + 1.42, 4.2), new Vector3());
    if (move === "parry") {
      this.captain.pose("parry", 0.11);
      this.sound.swing();
      d.busy = 0.45;
      if (d.state === "wind" ? d.left < 0.34 : d.state === "slash" && d.left > 0.1) d.parried = true;
      this.later(0.42, () => this.hud.phase === "duel" && this.captain.pose("guard", 0.25));
      return;
    }
    this.captain.pose("slash", 0.15);
    this.sound.swing();
    d.busy = 0.62;
    this.later(0.13, () => {
      if (this.hud.phase !== "duel") return;
      if (d.state === "open") {
        d.foe--;
        this.sound.hit();
        this.shake = 0.6;
        this.effects.emit("spark", meet(), 12, new Vector3(0, 1, 0), 4, 0.5);
        this.rival.pose("hurt", 0.12);
        d.state = "rest";
        d.left = 0.9;
        if (d.foe <= 0) this.endDuel();
      } else {
        this.sound.clang();
        this.effects.emit("spark", meet(), 22, new Vector3(0, 1.4, 0), 5, 0.55);
        this.rival.pose("parry", 0.08);
        if (d.state === "guard") d.left = Math.min(d.left, 0.35);
      }
    });
    this.later(0.45, () => this.hud.phase === "duel" && this.captain.pose("guard", 0.25));
  }
  private fight(delta: number) {
    const d = this.duel;
    d.busy = Math.max(0, d.busy - delta);
    d.left -= delta;
    if (d.left > 0) return;
    const quick = (3 - d.foe) * 0.09;
    switch (d.state) {
      case "guard":
        d.state = "wind";
        d.left = 0.78 - quick;
        d.parried = false;
        this.rival.pose("wind", 0.34);
        break;
      case "wind":
        d.state = "slash";
        d.left = 0.2;
        this.rival.pose("slash", 0.17);
        this.sound.swing();
        break;
      case "slash": {
        const at = this.ship.toWorld(v1.set(0.05, DECK + 1.45, 4.1), new Vector3());
        if (d.parried) {
          this.sound.clang();
          this.effects.emit("spark", at, 40, new Vector3(0, 1.6, 0), 6, 0.55);
          this.effects.emit("flash", at, 1, new Vector3(), 0, 0.12);
          this.shake = 0.45;
          this.rival.pose("hurt", 0.2);
          d.state = "open";
          d.left = 1.25 - quick;
        } else {
          d.you--;
          this.sound.hit();
          this.shake = 1;
          this.captain.pose("hurt", 0.1);
          this.later(0.5, () => this.hud.phase === "duel" && this.captain.pose("guard", 0.3));
          d.state = "rest";
          d.left = 0.8;
          if (d.you <= 0) {
            this.captain.pose("yield", 0.6);
            this.run([{ seconds: 3.4, title: { main: "Disarmed", line: "Wait for the swing, parry, then strike." }, view: this.duelShot().view, fov: [44, 34] }], () => this.board());
          }
        }
        break;
      }
      default:
        d.state = "guard";
        d.left = 0.7 + Math.random() * 1.1;
        this.rival.pose("guard", 0.3);
    }
  }
  private endDuel() {
    this.rival.pose("yield", 0.7);
    this.captain.pose("guard", 0.4);
    this.sound.play("night");
    this.run(
      [
        { seconds: 4.6, fov: [44, 32], title: { main: "Vellum yields" }, view: this.duelShot().view, blur: 0.4, focus: () => 2.7 },
      ],
      () => {
        this.rival.root.visible = false;
        this.duelLight.intensity = 0;
        for (const c of this.crew) c.root.visible = true;
        this.enemy.sinking = 0.01;
        this.toHelm();
        this.free();
      },
    );
  }

  // ------------------------------------------------------------------ Loop

  pan(dx: number, dy: number) {
    this.orbit.yaw = clamp(this.orbit.yaw - dx * 0.005, -2.6, 2.6);
    this.orbit.pitch = clamp(this.orbit.pitch + dy * 0.003, -0.25, 0.7);
    this.orbit.idle = 0;
  }
  /** Tells the camera how much of the view a panel hides, so that it frames what is left. */
  setCover(x: number, y: number) {
    this.cover.x = x;
    this.cover.y = y;
  }
  setPaused(paused: boolean) {
    this.paused = paused;
    this.wake();
  }
  private wake() {
    if (!this.raf && !this.dead && !document.hidden && this.ocean) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }
  }
  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setPixelRatio(this.q.pixelRatio * this.scale);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const canvas = this.renderer.domElement;
    this.post?.resize(canvas.width, canvas.height);
  }

  private frame = (now: number) => {
    this.raf = 0;
    if (this.dead || document.hidden) return;
    const ms = now - this.last;
    this.last = now;
    this.adapt(ms);
    const delta = Math.min(0.05, ms / 1000);
    if (!this.paused) this.step(delta);
    this.draw(this.paused ? 0 : delta);
    this.raf = requestAnimationFrame(this.frame);
  };

  /** Trades resolution for speed, a little at a time, to stay above about 45 frames a second. */
  private adapt(ms: number) {
    if (ms > 3000) return;
    ms = Math.min(ms, 400);
    this.pace += (ms - this.pace) * 0.05;
    this.slowFor = this.pace > 23 ? this.slowFor + ms : this.pace < 15.5 ? this.slowFor - ms * 0.35 : 0;
    if (this.slowFor > 900 && this.scale > 0.55) {
      this.scale = Math.max(0.55, this.scale - 0.12);
      this.slowFor = 0;
      this.resize();
    } else if (this.slowFor > 5000 && this.q.level !== "low") {
      // Resolution is as low as it should go. Let the player choose a simpler world.
      this.hud.slow = true;
      this.slowFor = 0;
    } else if (this.slowFor < -6000 && this.scale < 1) {
      this.scale = Math.min(1, this.scale + 0.08);
      this.slowFor = 0;
      this.resize();
    }
  }

  /** Moves the whole world forward. Kept apart from drawing so that tests can run it quickly. */
  step(delta: number) {
    this.time += delta;
    const { time } = this;
    shared.time.value = time;
    for (let i = this.queue.length - 1; i >= 0; i--) if (this.queue[i].at <= time) this.queue.splice(i, 1)[0].run();
    const { ship: s, enemy: e, hud } = this;
    hud.cinematic = this.shots.length > 0 && this.shots[0].seconds < 1000;
    const steering = (hud.phase === "sail" || hud.phase === "battle") && !hud.cinematic;
    if (steering) {
      // Forward is +z and up is +y, so port is the positive side.
      const want = (this.keys.left ? 1 : 0) - (this.keys.right ? 1 : 0);
      s.rudder += (want - s.rudder) * (1 - Math.exp(-delta * 3.2));
      s.throttle = clamp(s.throttle + ((this.keys.up ? 1 : 0) - (this.keys.down ? 1 : 0)) * delta * 0.7);
    } else s.rudder *= Math.exp(-delta * 2);

    const night = clamp(1.2 - this.sky.now.power * 0.45);
    shared.wind.value = 0.7 + this.sky.now.sea * 0.75;
    shared.wet.value = this.sky.now.rain;
    this.materials.glass.emissiveIntensity = 0.35 + night * 2.4 + (1 - clamp(this.sky.now.height / 16)) * 0.5;
    if (this.dock) this.berth(delta);
    s.update(delta, time, this.ocean, night);
    this.shoals(s);
    if (e.root.visible) {
      if (this.foeActive) this.think();
      else e.rudder *= 0.95;
      e.update(delta, time, this.ocean, night);
      this.shoals(e);
      if (e.sinking > 13) e.root.visible = false;
      if (e.hull < 35 && Math.random() < delta * 9) this.effects.emit("darkSmoke", e.toWorld(v1.set(0, 4, (Math.random() - 0.5) * 12), v2), 1, new Vector3(0, 2.5, 0), 1);
      if (e.sinking > 1 && Math.random() < delta * 14) this.effects.emit("spray", v2.copy(e.position).add(new Vector3((Math.random() - 0.5) * 9, 0, (Math.random() - 0.5) * 22)).setY(0.3), 2, new Vector3(0, 2, 0), 2);
      if (this.foeActive && s.position.distanceTo(e.position) < 15) {
        // Hulls that touch push each other apart.
        v1.copy(s.position).sub(e.position).setY(0).normalize();
        s.position.addScaledVector(v1, delta * 9);
        e.position.addScaledVector(v1, -delta * 9);
      }
    }
    this.fly(delta);
    if (hud.phase === "duel" && !hud.cinematic) this.fight(delta);

    // Spray thrown from the bow.
    if (s.speed > 4 && Math.random() < delta * s.speed * 2.6)
      for (const side of [-1, 1]) this.effects.emit("spray", s.toWorld(v1.set(side * 1.1, 0.4, 12.4), v2), 2, v3.set(Math.cos(s.heading) * side * 2.6, 1.6 + s.speed * 0.13, -Math.sin(s.heading) * side * 2.6).clone(), 1.8, 0.8);
    for (const view of this.islands) {
      view.update(time, this.camera.position, night);
      const mist = view.group.userData.mist as Vector3 | undefined;
      if (mist && Math.random() < delta * 5 && mist.distanceTo(this.camera.position) < 260) this.effects.emit("mist", mist, 1, new Vector3(0, 1.2, 0), 4, 1.3);
    }
    this.captain.update(delta, time, s.body.rotation.z);
    if (this.rival.root.visible) this.rival.update(delta, time, s.body.rotation.z);
    for (const c of this.crew) c.update(delta, time, s.body.rotation.z);

    if (hud.phase === "sail" && !hud.cinematic && this.island < ISLANDS.length) this.watch();
    this.direct(delta);
    this.report(performance.now());
    this.sound.weather(s.speed, this.sky.now.sea, this.sky.now.rain);
  }

  private berth(delta: number) {
    const d = this.dock!;
    d.t = Math.min(1, d.t + delta / 8);
    const t = smooth(0, 1, d.t);
    const s = this.ship;
    s.position.x = lerp(d.from.x, d.view.anchor.x, t);
    s.position.z = lerp(d.from.z, d.view.anchor.z, t);
    s.speed = (1 - t) * 3;
    s.heading = d.heading + Math.atan2(Math.sin(d.view.heading - d.heading), Math.cos(d.view.heading - d.heading)) * t;
    if (d.t === 1) this.dock = null;
  }

  /** Keeps keels off the sand. */
  private shoals(s: Ship) {
    for (const [ahead, side] of [[13, 0], [6, 4], [6, -4], [-10, 0]]) {
      const x = s.position.x + Math.sin(s.heading) * ahead + Math.cos(s.heading) * side;
      const z = s.position.z + Math.cos(s.heading) * ahead - Math.sin(s.heading) * side;
      const h = groundHeight(x, z);
      if (h < -3.4) continue;
      const gx = groundHeight(x + 3, z) - groundHeight(x - 3, z);
      const gz = groundHeight(x, z + 3) - groundHeight(x, z - 3);
      const l = Math.hypot(gx, gz) || 1;
      const push = Math.min(0.5, (h + 3.4) * 0.12);
      s.position.x -= (gx / l) * push;
      s.position.z -= (gz / l) * push;
      s.speed *= 0.965;
    }
  }

  private watch() {
    const s = this.ship.position;
    const { anchor, island } = this.target;
    const away = Math.hypot(anchor.x - s.x, anchor.z - s.z);
    const centre = Math.hypot(island.x - s.x, island.z - s.z);
    if (island.threat !== "none" && this.foeDone !== this.island) {
      if (Math.hypot(this.legStart.x - s.x, this.legStart.z - s.z) > 60) return this.ambush();
    }
    if (!this.seen.has(this.island) && centre < island.radius * 2.6) return this.discover(this.island);
    if (away < 48) this.arrive();
  }

  private direct(delta: number) {
    const shot = this.shots[0];
    const at = v4;
    const look = v5;
    let fov = 48;
    let blur = 0;
    let snap = false;
    if (shot) {
      this.shotTime += delta;
      const t = Math.min(1, this.shotTime / shot.seconds);
      snap = this.shotTime <= delta * 1.5;
      shot.view(t, at, look);
      fov = lerp(shot.fov?.[0] ?? 44, shot.fov?.[1] ?? 44, smooth(0, 1, t));
      // Portrait screens see less to each side, so open the lens.
      if (this.camera.aspect < 1) fov = Math.min(74, fov * 1.45);
      blur = shot.blur ?? 0;
      if (this.post) {
        const edge = shot.seconds > 1000 ? 9 : Math.min(this.shotTime, this.shots.length > 1 && this.shots[1].cut ? shot.seconds - this.shotTime : 9);
        this.post.fade = shot.cut || this.shots[1]?.cut ? 1 - smooth(0, 0.45, edge) : 0;
        if (shot.focus) this.post.focus = shot.focus();
      }
      if (this.shotTime >= shot.seconds) {
        this.shots.shift();
        this.shotTime = 0;
        const next = this.shots[0];
        if (next) {
          next.start?.();
          this.hud.title = next.title ?? null;
          this.hud.caption = next.caption ?? null;
          this.push();
        } else this.endShots();
      }
    } else {
      const s = this.ship;
      if (this.post) this.post.fade = Math.max(0, this.post.fade - delta * 3);
      this.orbit.idle += delta;
      if (this.orbit.idle > 2.5 && Math.abs(s.throttle) > 0.05) {
        this.orbit.yaw *= Math.exp(-delta * 1.1);
        this.orbit.pitch *= Math.exp(-delta * 1.1);
      }
      const fight = this.hud.phase === "battle" ? 1 : 0;
      const a = s.heading + Math.PI + this.orbit.yaw;
      const reach = 29 + fight * 9 + s.speed * 0.35;
      const lift = 10.5 + fight * 3 + this.orbit.pitch * 26;
      at.set(s.position.x + Math.sin(a) * reach, lift, s.position.z + Math.cos(a) * reach);
      look.copy(s.position).setY(7.2);
      look.x -= Math.sin(a) * 15;
      look.z -= Math.cos(a) * 15;
      if (fight && this.foeActive) look.lerp(v1.copy(this.enemy.position).setY(6), 0.2);
      fov = (this.camera.aspect < 1 ? 66 : 48) + s.speed * 0.45;
      snap = this.cutTo;
      this.cutTo = false;
    }
    at.y = Math.max(at.y, this.ocean.height(at.x, at.z) + 0.55, groundHeight(at.x, at.z) + 0.95);
    const ease = snap ? 1 : shot ? 1 : 1 - Math.exp(-delta * 2.7);
    this.camera.position.lerp(at, ease);
    this.look.lerp(look, ease);
    this.shake *= Math.exp(-delta * 3.6);
    if (this.shake > 0.01) {
      const k = this.shake * (this.hud.phase === "duel" ? 0.03 : 0.34);
      this.camera.position.add(v1.set(Math.sin(this.time * 61) * k, Math.sin(this.time * 73) * k, Math.sin(this.time * 67) * k));
    }
    this.camera.up.copy(UP);
    this.camera.lookAt(this.look);
    this.camera.fov = shot || snap ? fov : lerp(this.camera.fov, fov, ease);
    const c = this.cover;
    const settle = snap || this.hud.cinematic ? 1 : 1 - Math.exp(-delta * 4);
    c.atX += ((this.hud.cinematic ? 0 : c.x) - c.atX) * settle;
    c.atY += ((this.hud.cinematic ? 0 : c.y) - c.atY) * settle;
    const { clientWidth: w, clientHeight: h } = this.host;
    if (c.atX > 0.002 || c.atY > 0.002) this.camera.setViewOffset(w, h, (c.atX * w) / 2, (c.atY * h) / 2, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    if (this.post) this.post.blur += (blur - this.post.blur) * (snap ? 1 : 0.1);
  }

  private report(now: number) {
    if (now - this.sent < 100) return;
    this.sent = now;
    this.push();
  }
  private push() {
    const { hud, ship: s, enemy: e } = this;
    const bearing = (x: number, z: number) => {
      const a = Math.atan2(x - s.position.x, z - s.position.z) - s.heading;
      return (-Math.atan2(Math.sin(a), Math.cos(a)) * 180) / Math.PI;
    };
    hud.cinematic = this.shots.length > 0 && this.shots[0].seconds < 1000;
    const goal = this.island < ISLANDS.length ? this.target : null;
    hud.goal = goal ? goal.island.name : null;
    hud.distance = goal ? Math.round(Math.hypot(goal.anchor.x - s.position.x, goal.anchor.z - s.position.z)) : 0;
    hud.bearing = goal ? bearing(goal.anchor.x, goal.anchor.z) : 0;
    hud.hull = Math.round(s.hull);
    hud.throttle = s.throttle;
    hud.reload = { port: s.reload.port / 3.2, starboard: s.reload.starboard / 3.2 };
    hud.foe = this.foeActive ? { name: "The Red Errata", hull: Math.round((e.hull / 70) * 100), bearing: bearing(e.position.x, e.position.z), distance: Math.round(s.position.distanceTo(e.position)) } : null;
    const d = this.duel;
    hud.duel = hud.phase === "duel" ? { you: d.you, foe: d.foe, cue: d.state === "open" ? "strike" : (d.state === "wind" && d.left < 0.34) || d.state === "slash" ? "parry" : "wait" } : null;
    this.onHud({ ...hud });
  }

  private draw(delta: number) {
    const { renderer, camera, sky, time } = this;
    this.ocean.setTrail("trailA", this.ship.trail);
    this.ocean.setTrail("trailB", this.enemy.root.visible ? this.enemy.trail : []);
    sky.update(delta, time, this.hud.phase === "reward" ? this.chest.root.position : this.ship.position);
    this.ocean.update(time, sky, camera.position);
    this.effects.update(delta, time, sky, camera, renderer.domElement.height);
    // Reflections refresh every other frame, which nobody can see on moving water.
    if (this.q.reflections && this.mirrorTurn++ % 2 === 0) this.ocean.reflect(renderer, this.scene, camera, this.effects.all as Object3D[]);
    const night = clamp(1.2 - sky.now.power * 0.45);
    if (this.post) this.post.render(this.scene, camera, sky, time, delta, night);
    else renderer.render(this.scene, camera);
  }

  /** Numbers for the browser tests. */
  debug() {
    return { phase: this.hud.phase, island: this.island, calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, pace: Math.round(this.pace), scale: this.scale, x: this.ship.position.x, z: this.ship.position.z };
  }
  /** Moves the ship close to its goal. Used by the browser tests. */
  hasten() {
    const { anchor } = this.target;
    const s = this.ship;
    const l = Math.hypot(s.position.x - anchor.x, s.position.z - anchor.z) || 1;
    s.place(anchor.x + ((s.position.x - anchor.x) / l) * 40, anchor.z + ((s.position.z - anchor.z) / l) * 40, s.heading);
    this.foeDone = this.island;
    this.seen.add(this.island);
  }
  weaken() {
    this.enemy.hull = 1;
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.sound.stop();
    this.cleanup.forEach((off) => off());
    this.scene.traverse((o) => {
      const mesh = o as { geometry?: { dispose(): void } };
      mesh.geometry?.dispose();
    });
    this.sky?.dispose();
    this.ocean?.dispose();
    this.post?.dispose();
    this.materials?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
