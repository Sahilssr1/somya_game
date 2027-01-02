/**
 * One crew's world. It owns everything that matters: enemies, damage, loot, puzzles, quests and coins.
 * Players report where they are and what they try to do; the room decides what happened.
 * Time and chance are passed in, so that tests can run hours of play in a moment.
 */
import { dailiesFor, levelOf, maxHealth, type Goal, QUEST, QUESTS, TROPHIES, BOTTLES } from "../shared/quests";
import { ITEMS, shipClass, SHIPS, shopStock } from "../shared/items";
import { visited, GRADES, MAX_CREW, type PlayerState, type Reward, type RoomInfo, type Save, type ToClient, type ToServer } from "../shared/protocol";
import { lettersFor, plain, TONGUE_IDS, TONGUES, WORDS } from "../shared/vocabulary";
import { CAMPS, CHESTS, DOCKS, ENEMIES, flat, FLOTSAM, groundHeight, ISLANDS, nearestIsland, NPCS, spawnPoint, SWIM_DEPTH, THINGS, onIsland, FINDS, type Find, towers, TOWER } from "../shared/world";
import { ATTACKS, connects } from "../shared/combat";
import { type Foe, Foes } from "./foes";
import { type Prize, type Raider, Voyage } from "./voyage";
import { footing, keepAboard, type Part, PARTS, shipOf, type StationId, stationAt, STATIONS, fittedLike, MOORINGS, deckHeight, ashore } from "../shared/ship";
import { captainOf, CHOICE, CREW, HAND } from "../shared/story";
import { makeFind, makePuzzle, type Song, type Random, type Riddle } from "./puzzles";

export interface Member {
  id: string;
  state: PlayerState;
  save: Save;
  send: (message: ToClient) => void;
  puzzle: Riddle | null;
  shop: number | null;
  lastMove: number;
  /** When the sword arm is free again. */
  armReady: number;
  rolledAt: number;
  stamina: number;
  blockedAt: number;
  reload: { port: number; starboard: number };
  deadUntil: number;
  hurtUntil: number;
  /** Spare distance a fast frame may use, so that jitter is not taken for cheating. */
  slack: number;
  gone: number;
  dirty: boolean;
  chatAt: number;
  /** Metres sailed that have not been counted yet, and when the hull was last hit. */
  sailed: number;
  hitAt: number;
}
/** The world moves twenty times a second and is described ten times a second. */
export const TICK = 50;
const RUN = 7.4;
const ROLL = 11;
const RESPAWN = 60_000;
const BOSS_RESPAWN = 240_000;

export class Room {
  readonly members = new Map<string, Member>();
  private fight: Foes;
  readonly foes: Foe[];
  readonly voyage: Voyage;
  readonly raiders: Raider[];
  private flotsam = new Map<string, number>();
  private later: { at: number; run: () => void }[] = [];
  private n = 0;
  private ticked = 0;
  private plates = 0;
  private heldSince = 0;
  /** Players away longer than this lose their place. */
  static readonly GRACE = 60_000;

  constructor(
    readonly info: RoomInfo,
    private store: { save: (id: string, save: Save) => void },
    private random: Random = Math.random,
    private day: () => string = () => new Date(Date.now() + 19_800_000).toISOString().slice(0, 10),
  ) {
    this.fight = new Foes({
      random, near: (p, r) => this.near(p, r), member: (id) => this.members.get(id), open: (f, m) => m.save.unlocked >= f.island && !this.locked(f, m),
      harm: (m, amount, by, source, now, blow) => this.harm(m, amount, by, source, now, undefined, blow), fell: (f, now) => this.fell(f, now), later: (at, run) => void this.later.push({ at, run }),
      ground: (p) => this.floor(p.x, p.z),
      stand: (f, p) => {
        const d = f.camp.startsWith("prize") ? this.voyage.decks.find((x) => x.id === f.camp) : null;
        return d ? keepAboard(d, p, 0.4) : null;
      },
    });
    this.foes = this.fight.list;
    for (const camp of CAMPS) for (const kind of camp.enemies) this.foes.push(this.fight.spawn(kind, camp.id, camp.island, camp.at, camp.roam));
    this.voyage = new Voyage({
      random, crew: () => this.crew(), near: (p, r) => this.near(p, r), goal: (m, test) => this.wants(m, test), later: (at, run) => void this.later.push({ at, run }),
      shipHit: (m, amount, by, now) => this.shipHit(m, amount, by, now), taken: (d, now) => this.taken(d, now), lost: (r, now) => this.lost(r, now),
    }, this.fight);
    this.raiders = this.voyage.ships;
  }

  /** The land, a jetty, or the planks of a ship. */
  floor(x: number, z: number) {
    return footing(x, z, this.voyage.all);
  }

  // ------------------------------------------------------------ Coming and going

  join(id: string, name: string, save: Save, send: Member["send"], now: number): Member | null {
    const old = this.members.get(id);
    if (!old && this.crew().length >= MAX_CREW) return null;
    const m: Member = old ?? {
      id, save, send, state: this.place(id, name, save), puzzle: null, shop: null, lastMove: now, armReady: 0, rolledAt: 0, stamina: 100, blockedAt: 0, reload: { port: 0, starboard: 0 }, deadUntil: 0, hurtUntil: 0, slack: 6, gone: 0, dirty: false, chatAt: 0, sailed: 0, hitAt: 0,
    };
    m.send = send;
    m.gone = 0;
    m.lastMove = now;
    m.state.away = false;
    m.state.name = name;
    this.members.set(id, m);
    this.freshenDaily(m);
    send({ t: "welcome", you: id, room: this.info, save: m.save, now, at: { x: m.state.x, y: m.state.y, z: m.state.z } });
    if (!old) this.tell({ t: "chat", from: "", text: `${name} came aboard.`, system: true }, id);
    // The black ship lies in the bay for everybody, old hands included.
    this.begin(m, "b0");
    this.remind(m);
    this.sync(m, now);
    return m;
  }
  private place(id: string, name: string, save: Save): PlayerState {
    const level = levelOf(save.xp);
    const ship = shipOf(save);
    let { x, z, mode } = save.at;
    const usable = Number.isFinite(x) && Number.isFinite(z) && (mode === "foot" ? this.floor(x, z) > -0.5 : groundHeight(x, z) < -3);
    if (!usable) {
      const s = spawnPoint(0);
      [x, z, mode] = [s.x, s.z, "foot"];
    }
    const max = maxHealth(level);
    return { id, name, look: save.look, level, x, y: mode === "foot" ? this.floor(x, z) : 0, z, yaw: 0, stance: mode === "ship" ? "sail" : "idle", mode, hp: Math.min(max, Math.max(30, save.hp)), max, ship: ship.id, hull: ship.hull, speed: 0 };
  }
  /** The line dropped. The place is kept for a while in case it comes back. */
  drop(id: string, now: number) {
    const m = this.members.get(id);
    if (!m) return;
    m.gone = now;
    m.state.away = true;
    m.state.speed = 0;
    this.keep(m);
  }
  leave(id: string) {
    const m = this.members.get(id);
    if (!m) return;
    this.keep(m);
    this.members.delete(id);
    this.tell({ t: "chat", from: "", text: `${m.state.name} left the crew.`, system: true });
  }
  crew() {
    return [...this.members.values()];
  }
  private keep(m: Member) {
    // A deck at sea is gone after a while, so whoever stands on one is put back at the wheel.
    const back = m.state.mode === "foot" ? this.voyage.cast(m) : null;
    m.save.at = back ? { x: back.x, z: back.z, mode: "ship" } : { x: m.state.x, z: m.state.z, mode: m.state.mode };
    m.save.hp = Math.round(m.state.hp);
    m.dirty = false;
    this.store.save(m.id, m.save);
  }
  /** Saves everybody whose progress changed, or who has gone some way since the last save. */
  flush() {
    for (const m of this.members.values()) if (m.dirty || (!m.gone && !(flat(m.save.at, m.state) < 4))) this.keep(m);
  }
  private tell(message: ToClient, except?: string) {
    for (const m of this.members.values()) if (!m.gone && m.id !== except) m.send(message);
  }
  private near(p: { x: number; z: number }, r: number) {
    return this.crew().filter((m) => !m.gone && flat(m.state, p) < r);
  }

  // ------------------------------------------------------------ What players do

  receive(id: string, msg: ToServer, now: number) {
    const m = this.members.get(id);
    if (!m || m.gone) return;
    const dead = m.deadUntil > 0;
    switch (msg.t) {
      case "move":
        return dead ? undefined : this.move(m, msg, now);
      case "slash":
        return dead ? undefined : this.slash(m, msg, now);
      case "use":
        return dead ? undefined : this.use(m, msg.id, now);
      case "answer":
        return this.answer(m, msg.id, msg.value, now);
      case "pick":
        return this.pick(m, msg.id, msg.n);
      case "leave-puzzle":
        // A chorus ends for both when one walks away.
        for (const p of m.puzzle?.song?.pair ?? []) {
          const o = this.members.get(p);
          if (o && o !== m && o.puzzle?.puzzle.id === m.puzzle!.puzzle.id) {
            o.puzzle = null;
            o.send({ t: "judged", right: false, done: true });
          }
        }
        m.puzzle = null;
        return;
      case "say-next":
        return this.finishTalk(m, msg.npc);
      case "helm":
        return dead ? undefined : this.helm(m, msg.on);
      case "passage":
        return dead ? undefined : this.passage(m, msg.island);
      case "fire":
        return dead ? undefined : this.broadside(m, msg.side, now);
      case "buy":
        return this.buy(m, msg.item);
      case "equip":
        return this.equip(m, msg.item);
      case "drink":
        return dead ? undefined : this.drink(m, msg.item);
      case "repair":
        return this.repair(m);
      case "prefs": {
        if (msg.tongue && TONGUE_IDS.includes(msg.tongue) && msg.tongue !== m.save.tongue) {
          m.save.tongue = msg.tongue;
          // Letters belong to a word in one language, so unsolved ones are scattered again.
          ISLANDS.forEach((_, i) => {
            if (!m.save.opened.includes(`shrine-${i}`)) delete m.save.letters[i];
          });
          for (const [quest, at] of Object.entries(m.save.quests)) if (at.step >= 0 && QUEST.get(quest)!.steps[at.step].goal.type === "letters") at.n = 0;
          m.puzzle = null;
        }
        if (msg.grade && msg.grade in GRADES) m.save.grade = msg.grade;
        if (Number.isInteger(msg.look) && msg.look! >= 0 && msg.look! < 8) m.save.look = m.state.look = msg.look!;
        return this.changed(m);
      }
      case "chat": {
        const text = String(msg.text).replace(/\s+/g, " ").trim().slice(0, 140);
        if (!text || now - m.chatAt < 700) return;
        m.chatAt = now;
        return this.tell({ t: "chat", from: m.state.name, text });
      }
      case "anchor":
        return dead ? undefined : this.dropAnchor(m);
      case "board": {
        if (dead) return;
        const why = this.voyage.board(m, String(msg.id), now);
        if (why) return m.send({ t: "note", text: why });
        if (why === "") this.landed(m);
        return;
      }
      case "choose":
        return this.choose(m, String(msg.id), String(msg.option));
      case "fit":
        return this.fit(m, msg.part);
      case "rise":
        return m.deadUntil && now >= m.deadUntil ? this.revive(m, now) : undefined;
      case "ping":
        return m.send({ t: "pong", at: msg.at });
    }
  }

  private move(m: Member, msg: Extract<ToServer, { t: "move" }>, now: number) {
    if (![msg.x, msg.y, msg.z, msg.yaw, msg.speed].every(Number.isFinite)) return;
    const s = m.state;
    // News from before a change between deck and wheel, still on its way, is about somewhere else.
    if ((msg.stance === "sail") !== (s.mode === "ship")) return;
    const seconds = Math.min(1.5, Math.max(0, (now - m.lastMove) / 1000));
    m.lastMove = now;
    const top = s.mode === "ship" ? shipOf(m.save).speed * 1.22 : msg.stance === "roll" ? ROLL : RUN;
    m.slack = Math.min(s.mode === "ship" ? 14 : 7, m.slack + top * 1.15 * seconds);
    const went = flat(s, msg);
    const blocked = s.mode === "foot" ? groundHeight(msg.x, msg.z) < Math.min(SWIM_DEPTH, groundHeight(s.x, s.z) - 0.02) && this.floor(msg.x, msg.z) < 1 : groundHeight(msg.x, msg.z) > -1.2;
    // Climbing is limited by what legs can do; falling is not.
    const high = s.mode === "foot" && msg.y > Math.max(-1.1, this.floor(msg.x, msg.z)) + (towers.some((t) => flat(t.at, msg) < 2.4) ? TOWER + 2.2 : 4.5);
    if (went > m.slack || blocked || high) return m.send({ t: "fix", x: s.x, y: s.y, z: s.z });
    m.slack -= went;
    s.x = msg.x;
    s.z = msg.z;
    s.y = Math.max(-1.6, msg.y);
    s.yaw = msg.yaw;
    if (s.mode === "ship") {
      m.sailed += went;
      if (m.sailed > 20) {
        const metres = Math.round(m.sailed);
        m.sailed = 0;
        const hunted = this.raiders.some((r) => r.hunting && flat(r, s) < 420);
        this.progress(m, (g) => (g.type === "sail" || (g.type === "flee" && hunted) ? metres : 0));
      }
    }
    s.speed = s.mode === "ship" ? Math.max(-2, Math.min(top, msg.speed)) : msg.speed;
    if (msg.stance === "block" && s.stance !== "block") m.blockedAt = now;
    if (msg.stance === "roll" && s.stance !== "roll") m.rolledAt = now;
    s.stance = s.mode === "ship" ? "sail" : msg.stance === "dead" ? "idle" : msg.stance;
  }

  /** A swing of the sword. It is judged when the blade arrives, against where the player saw everybody stand. */
  private slash(m: Member, msg: Extract<ToServer, { t: "slash" }>, now: number) {
    const s = m.state;
    const blow = ATTACKS[msg.strike];
    if (!blow || s.mode !== "foot" || !Number.isFinite(msg.yaw) || s.stance === "swim" || m.stamina < blow.stamina * 0.8) return;
    // Messages bunch up on the way, so one may come early, but not one after another.
    if (now < m.armReady - 130) return;
    m.armReady = Math.max(now, m.armReady) + blow.next * 1000;
    m.stamina -= blow.stamina;
    m.slack = Math.min(9, m.slack + blow.step);
    s.yaw = msg.yaw;
    this.tell({ t: "swing", id: m.id, strike: msg.strike }, m.id);
    // The press took a while to get here, so less of the wind-up is left.
    const impact = now + Math.max(40, blow.wind * 1000 - 110);
    const late = Math.max(0, Math.min(400, now - (Number.isFinite(msg.seen) ? msg.seen : now)));
    this.fight.sense(m, blow, msg.yaw, now, impact);
    this.later.push({
      at: impact,
      run: () => {
        if (m.deadUntil || m.gone || s.mode !== "foot") return;
        const base = ITEMS.get(m.save.weapon)?.damage ?? 10;
        const power = base * blow.power * (1 + (s.level - 1) * 0.04) * (0.92 + this.random() * 0.16);
        this.fight.struck(m, blow, msg.yaw, power, impact, impact - late);
        if (!this.info.pvp) return;
        for (const o of this.members.values())
          if (o !== m && !o.gone && !o.deadUntil && o.state.mode === "foot" && connects(s, msg.yaw, blow, o.state, 0.36, 0.25)) this.harm(o, Math.round(power * 0.5), m.state.name, s, impact, m, blow);
      },
    });
  }

  private fell(f: Foe, now: number) {
    const type = ENEMIES[f.kind];
    f.back = now + (f.minion ? 7000 : type.boss ? BOSS_RESPAWN : RESPAWN);
    f.target = null;
    this.near(f, 150).forEach((o) => o.send({ t: "fell", id: f.id, drop: type.coins }));
    // Everyone who fought, and any crew standing close, shares in it.
    const share = this.crew().filter((m) => !m.gone && (f.hurtBy.has(m.id) || flat(m.state, f) < 26) && flat(m.state, f) < 60);
    f.hurtBy.clear();
    for (const m of share) {
      m.save.stats.defeated++;
      const items = this.random() < (type.boss ? 1 : 0.14) ? ["rum"] : [];
      if (f.kind === "vellum" && !m.save.items["vellums-sabre"]) items.push("vellums-sabre");
      this.reward(m, { xp: type.xp, coins: Math.round(type.coins * (0.8 + this.random() * 0.4)), items }, type.name, f);
      this.trophy(m, "first-blood");
      if (type.boss) this.trophy(m, f.kind === "chief" ? "smudge" : f.kind);
      if (f.kind === "thorne" || f.kind === "vane") this.progress(m, (g) => (g.type === "duel" && g.who === f.kind ? 1 : 0));
      this.daily(m, "defeat", 1);
      this.progress(m, (g) => (g.type === "defeat" && g.island === f.island && (!g.kinds || g.kinds.includes(f.kind)) ? 1 : 0));
    }
  }

  /** Something hits a player. Returns true if it was parried. */
  private harm(m: Member, amount: number, by: string, source: { x: number; z: number }, now: number, rival?: Member, blow: { heavy?: boolean; breaks?: boolean; push: number } = { push: 0.5 }): boolean {
    const s = m.state;
    // Only the quick part of a dodge is out of reach.
    if (m.deadUntil || now < m.hurtUntil || (s.stance === "roll" && now - m.rolledAt < 480)) return false;
    const from = { x: r2(source.x), z: r2(source.z) };
    const facing = Math.cos(Math.atan2(source.x - s.x, source.z - s.z) - s.yaw) > 0.1;
    if (s.stance === "block" && facing && m.stamina > 4) {
      const parried = now - m.blockedAt < 380 && !blow.breaks;
      if (parried || !(blow.breaks || blow.heavy)) {
        m.stamina = Math.max(0, m.stamina - (parried ? 3 : 17));
        const through = parried ? 0 : Math.round(amount * 0.15);
        s.hp = Math.max(1, s.hp - through);
        m.slack = Math.min(9, m.slack + blow.push);
        m.send({ t: "hurt", hp: s.hp, by, amount: through, blocked: true, parried, from, push: parried ? 0 : blow.push * 0.5 });
        return parried;
      }
      // A heavy blow or a kick goes through a guard, but the guard still takes the worst of it.
      amount *= 0.55;
      m.stamina = Math.max(0, m.stamina - 40);
      m.blockedAt = 0;
    }
    const armour = ITEMS.get(m.save.coat)?.armour ?? 0;
    const real = Math.max(1, Math.round(amount * (1 - armour)));
    s.hp = Math.max(0, s.hp - real);
    m.hurtUntil = now + 420;
    m.slack = Math.min(10, m.slack + blow.push + 0.5);
    m.send({ t: "hurt", hp: s.hp, by, amount: real, heavy: blow.heavy || blow.breaks, broken: s.stance === "block" && facing, from, push: blow.push });
    if (s.hp <= 0) this.die(m, by, now, rival);
    return false;
  }

  private die(m: Member, by: string, now: number, rival?: Member) {
    m.deadUntil = now + 3500;
    m.state.stance = "dead";
    m.puzzle = null;
    m.save.stats.deaths++;
    const lost = Math.min(m.save.coins, Math.floor(m.save.coins * 0.05));
    m.save.coins -= lost;
    m.send({ t: "dead", by });
    if (rival) {
      rival.save.stats.duels++;
      this.reward(rival, { xp: 15, coins: lost }, `You beat ${m.state.name}`);
    }
    this.tell({ t: "chat", from: "", text: `${m.state.name} was beaten by ${by}.`, system: true });
    this.changed(m);
  }
  private revive(m: Member, now: number) {
    const s = m.state;
    const island = nearestIsland(s);
    const at = spawnPoint(Math.min(island, m.save.unlocked));
    Object.assign(s, { x: at.x, y: at.y, z: at.z, mode: "foot", stance: "idle", hp: s.max, hull: shipOf(m.save).hull, speed: 0 });
    m.deadUntil = 0;
    m.hurtUntil = now + 3000;
    m.stamina = 100;
    m.slack = 7;
    m.send({ t: "alive", x: s.x, y: s.y, z: s.z, hp: s.hp });
    this.changed(m);
  }

  // ------------------------------------------------------------ Talking, finding, opening

  private use(m: Member, id: string, now: number) {
    const s = m.state;
    if (s.mode === "ship") return this.salvage(m, id, now);
    if (id.startsWith("hz-")) return this.station(m, id as StationId, now);
    if (id.startsWith("hand-")) return this.chat(m, id.slice(5));
    if (id === "strongbox") return this.strongbox(m, now);
    const npc = NPCS.find((n) => n.id === id);
    if (npc) return flat(npc.at, s) < 5 && !(npc.recruit && m.save.crew.includes(id)) ? this.talk(m, npc.id, now) : undefined;
    const thing = THINGS.find((t) => t.id === id);
    if (thing && flat(thing.at, s) < 4.2) {
      const { save } = m;
      if (thing.kind === "glyph") {
        const word = lettersFor(thing.island, save.tongue);
        const have = (save.letters[thing.island] ??= []);
        if (thing.n >= word.length || have.includes(thing.n) || thing.island > save.unlocked) return;
        have.push(thing.n);
        m.send({ t: "note", text: `The letter ${word[thing.n]}. ${have.length} of ${word.length}.` });
        this.progress(m, (g) => (g.type === "letters" && g.island === thing.island ? 1 : 0));
        return this.changed(m);
      }
      if (thing.kind === "map") {
        if (save.found.includes(id)) return;
        if (thing.island > save.unlocked || !captainOf(save)) return m.send({ t: "note", text: "A scrap of an old chart, under glass. It means nothing to you yet." });
        save.found.push(id);
        m.send({ t: "scene", id: `scrap-${thing.island}` });
        this.reward(m, { xp: 60 + thing.island * 20, coins: 30 }, "A scrap of the old chart", thing.at);
        this.progress(m, (g) => (g.type === "map" && g.island === thing.island ? 1 : 0));
        return this.changed(m);
      }
      if (thing.kind === "bottle") {
        if (save.found.includes(id)) return;
        save.found.push(id);
        m.send({ t: "letter", text: BOTTLES[thing.island] });
        this.begin(m, "h0");
        this.progress(m, (g) => (g.type === "bottles" ? 1 : 0));
        return this.changed(m);
      }
      if (thing.kind === "cat") {
        if (save.found.includes(id)) return;
        // She comes to those who walk, not to those who run.
        if (s.stance === "run") return m.send({ t: "note", text: "She backs away. Perhaps move more slowly." });
        save.found.push(id);
        this.begin(m, "h1");
        this.progress(m, (g) => (g.type === "find" && g.thing === id ? 1 : 0));
        return this.changed(m);
      }
      if (thing.kind === "shrine") {
        if (save.opened.includes(id)) return m.send({ t: "note", text: "The word is whole. The shrine hums quietly." });
        const need = lettersFor(thing.island, save.tongue).length;
        if ((save.letters[thing.island]?.length ?? 0) < need) return m.send({ t: "note", text: `The shrine waits for ${need} letters. You have ${save.letters[thing.island]?.length ?? 0}.` });
        return this.pose(m, id, "shrine", thing.island, now);
      }
      if (thing.kind === "stone") return save.opened.includes(id) ? m.send({ t: "note", text: "You have already read this stone." }) : this.pose(m, id, "cipher", thing.island, now);
      if (thing.kind === "lantern") return save.opened.includes(id) ? undefined : this.pose(m, id, "lantern", thing.island, now);
      return;
    }
    const find = FINDS.find((f) => f.id === id);
    if (find) return this.seek(m, find, now);
    const chest = CHESTS.find((c) => c.id === id);
    if (!chest || flat(chest.at, s) > 4.2 || m.save.opened.includes(id)) return;
    if (chest.kind === "lock") return this.pose(m, id, "lock", chest.island, now);
    if (chest.kind === "vault") return m.send({ t: "note", text: "Two plates in the floor, one door. It opens while someone stands on each." });
    if (chest.kind === "cache") {
      if (!m.save.opened.includes(`find-${chest.island}-5`)) return;
      m.save.opened.push(id);
      this.near(chest.at, 60).forEach((o) => o.send({ t: "opened", chest: id }));
      this.reward(m, { xp: 90 + chest.island * 45, coins: 140 + chest.island * 70, items: ["elixir"] }, "A secret cache", chest.at);
      this.trophy(m, "cache");
      return this.changed(m);
    }
    const wanted = this.wants(m, (g) => (chest.kind === "dig" ? g.type === "dig" && g.island === chest.island : g.type === "open" && g.chest === id));
    if (!wanted) return m.send({ t: "note", text: chest.kind === "dig" ? "The ground is hard. You see no reason to dig here." : "The lid will not move. Something on this island is still unfinished." });
    m.save.opened.push(id);
    this.near(chest.at, 60).forEach((o) => o.send({ t: "opened", chest: id }));
    this.reward(m, chest.kind === "dig" ? { xp: 60, coins: 70, items: ["rum"] } : { xp: 50 + chest.island * 40, coins: 60 + chest.island * 50, items: ["rum"] }, chest.kind === "dig" ? "Buried treasure" : "The great chest", chest.at);
    this.progress(m, (g) => ((g.type === "dig" && chest.kind === "dig" && g.island === chest.island) || (g.type === "open" && g.chest === id) ? 1 : 0));
    this.changed(m);
  }

  /** Somebody reaches for a word that is hidden in the land. */
  private seek(m: Member, find: Find, now: number) {
    const s = m.state;
    if (m.save.opened.includes(find.id)) return;
    if (flat(find.at, s) > (find.kind === "rare" ? 2.6 : 4) || Math.abs(s.y - find.at.y) > 2.6) return;
    if (find.island > m.save.unlocked) return m.send({ t: "note", text: "The marks mean nothing to you yet." });
    if (find.kind === "echo" && this.foes.some((f) => f.hp > 0 && flat(f, find.at) < 15)) return m.send({ t: "note", text: "The echo hides while the Errata are near. Drive them off first." });
    if (m.puzzle?.puzzle.source === find.id && (!m.puzzle.until || m.puzzle.until > now)) return m.send({ t: "puzzle", puzzle: m.puzzle.puzzle });
    const r = makeFind(`p${this.n++}`, find, m.save.tongue, m.save.grade, this.random, now);
    if (find.kind === "chorus") {
      const other = this.near(find.at, 7).filter((o) => o !== m && !o.deadUntil && o.state.mode === "foot" && !o.puzzle).sort((a, b) => flat(a.state, s) - flat(b.state, s))[0];
      if (!other) return m.send({ t: "note", text: "The stone hums two notes at once. It needs a second voice beside yours." });
      // Each of the two holds every other letter, so neither can sing it alone.
      const order = r.puzzle.letters!.map((_, i) => i);
      const mine = order.filter((i) => i % 2 === 0);
      const song: Song = { pair: [m.id, other.id], placed: [] };
      for (const [who, letters, partner] of [[m, mine, other], [other, order.filter((i) => i % 2), m]] as const) {
        who.puzzle = { ...r, puzzle: { ...r.puzzle, mine: [...letters], partner: partner.state.name, placed: [] }, song };
        who.send({ t: "puzzle", puzzle: who.puzzle.puzzle });
      }
      return;
    }
    m.puzzle = r;
    m.send({ t: "puzzle", puzzle: r.puzzle });
  }
  /** One letter of a chorus. Both voices hear whether it was right. */
  private pick(m: Member, id: string, n: number) {
    const r = m.puzzle;
    if (!r?.song || r.puzzle.id !== id || !r.puzzle.mine?.includes(n) || r.song.placed.includes(n)) return;
    const pair = r.song.pair.map((p) => this.members.get(p)).filter((p): p is Member => p?.puzzle?.puzzle.id === id);
    const right = plain(r.puzzle.letters![n]) === r.answers[0][r.song.placed.length];
    if (right) r.song.placed.push(n);
    for (const p of pair) {
      p.puzzle!.puzzle.placed = [...r.song.placed];
      p.send({ t: "picked", id, n, right, by: m.state.name });
    }
    if (r.song.placed.length < r.answers[0].length) return;
    for (const p of pair) {
      this.win(p, r);
      this.trophy(p, "duet");
    }
  }
  /** Says so, and pays out. */
  private win(m: Member, r: Riddle) {
    m.puzzle = null;
    const w = r.word;
    const form = w?.forms[m.save.tongue];
    const fresh = Boolean(w && !m.save.words.includes(w.id));
    m.send({ t: "judged", right: true, done: true, lesson: w && form ? { id: w.id, english: w.english, text: form.text, latin: form.latin, tongue: TONGUES[m.save.tongue].name, meaning: w.meaning, rare: w.hidden === 5, fresh } : undefined });
    this.solved(m, r, true, spotOf(r.puzzle.source));
  }

  private crewVault(id: string) {
    const chest = CHESTS.find((c) => c.id === id)!;
    for (const m of this.near(chest.at, 22)) {
      if (m.save.opened.includes(id)) continue;
      m.save.opened.push(id);
      m.send({ t: "opened", chest: id });
      this.begin(m, "k0");
      this.reward(m, { xp: 100, coins: 160 }, "The temple vault", chest.at);
      this.trophy(m, "crew");
      this.progress(m, (g) => (g.type === "open" && g.chest === id ? 1 : 0));
      this.changed(m);
    }
  }

  private talk(m: Member, id: string, now: number) {
    const npc = NPCS.find((n) => n.id === id)!;
    this.offer(m, npc.island);
    for (const [quest, at] of Object.entries(m.save.quests)) {
      const goal = QUEST.get(quest)?.steps[at.step]?.goal;
      if (goal?.type === "talk" && goal.npc === id) return void m.send({ t: "speech", npc: id, lines: goal.say, quest: true });
    }
    m.shop = npc.shop ? npc.island : null;
    if (npc.riddles && !npc.shop) return this.pose(m, id, "riddle", npc.island, now);
    m.send({ t: "speech", npc: id, lines: [npc.idle], quest: false });
  }
  private finishTalk(m: Member, id: string) {
    const npc = NPCS.find((n) => n.id === id);
    if (npc && flat(npc.at, m.state) < 8) this.progress(m, (g) => (g.type === "talk" && g.npc === id ? 1 : 0));
  }
  /** Side quests open up as soon as their island and earlier quest are done. */
  private offer(m: Member, island: number) {
    for (const q of QUESTS) if ((q.kind === "side" || q.kind === "crew") && q.island === island && (!q.after || m.save.quests[q.after]?.step === -1)) this.begin(m, q.id);
  }

  private pose(m: Member, source: string, kind: Riddle["puzzle"]["kind"], island: number, now: number) {
    if (island > m.save.unlocked) return m.send({ t: "note", text: "The words here mean nothing to you yet." });
    if (m.puzzle?.puzzle.source === source && (!m.puzzle.until || m.puzzle.until > now)) return m.send({ t: "puzzle", puzzle: m.puzzle.puzzle });
    const known = kind === "riddle" ? m.save.found : m.save.words;
    m.puzzle = makePuzzle(`p${this.n++}`, source, kind, island, m.save.tongue, m.save.grade, known, this.random, now);
    m.send({ t: "puzzle", puzzle: m.puzzle.puzzle });
  }

  private answer(m: Member, id: string, value: string, now: number) {
    const r = m.puzzle;
    if (!r || r.puzzle.id !== id || r.song) return;
    // A little grace covers the time an answer spends on the wire.
    const late = r.until > 0 && now > r.until + 1500;
    const right = !late && r.answers.includes(plain(String(value).slice(0, 60)));
    if (!right) {
      r.tries++;
      const over = late || Boolean(r.puzzle.options) || r.tries >= 3;
      if (over) m.puzzle = null;
      // The shrine and typed puzzles can be tried again at once. A missed choice brings a new word next time.
      return m.send({ t: "judged", right: false, done: over, answer: over && r.puzzle.kind !== "shrine" ? r.shown : undefined });
    }
    const { source, kind } = r.puzzle;
    const spot = spotOf(source);
    this.win(m, r);
    const helpers = spot && kind !== "riddle" ? this.near(spot, kind === "rare" ? 12 : 24).filter((o) => o !== m && !o.save.opened.includes(source) && ISLANDS[o.save.unlocked] && onIsland(spot, nearestIsland(spot)) && nearestIsland(spot) <= o.save.unlocked) : [];
    // A lock opens for the whole crew beside it; the shrine needs each player's own letters.
    if (kind !== "shrine") for (const o of helpers) this.solved(o, r, false, spot);
    if (helpers.length) for (const o of [m, ...helpers]) this.trophy(o, "crew");
  }

  private solved(m: Member, r: Riddle, own: boolean, spot?: { x: number; z: number }) {
    // Nothing pays twice, however often it is answered.
    if (r.puzzle.kind !== "riddle" && r.puzzle.kind !== "strongbox" && m.save.opened.includes(r.puzzle.source)) return;
    const { source, kind } = r.puzzle;
    const island = spot ? nearestIsland(spot) : kind === "strongbox" ? m.save.unlocked : 0;
    const factor = own ? GRADES[r.grade].factor : 0.6;
    if (kind === "riddle") {
      const mark = `riddle:${r.word!.id}`;
      if (!m.save.found.includes(mark)) m.save.found.push(mark);
      this.progress(m, (g) => (g.type === "riddles" ? 1 : 0));
    } else if (kind !== "strongbox") {
      m.save.opened.push(source);
      if (source === "hz-chest") this.searched(m, "hz-chest");
      if (kind === "lock" && spot) this.near(spot, 60).forEach((o) => o.send({ t: "opened", chest: source }));
    }
    const fresh = r.word && !m.save.words.includes(r.word.id);
    if (fresh) {
      m.save.words.push(r.word!.id);
      m.save.lore[r.word!.id] = { t: m.save.tongue, i: island, d: this.day(), k: kind };
    }
    m.save.stats.solved++;
    const base = { lock: [30, 26], cipher: [36, 18], riddle: [18, 10], shrine: [55, 20], lantern: [34, 16], inscription: [44, 24], scroll: [38, 22], echo: [56, 34], chorus: [80, 60], rare: [130, 90], strongbox: [52, 46] }[kind];
    this.reward(m, { xp: Math.round((base[0] + island * 8) * factor), coins: Math.round((base[1] + island * 6) * factor), word: fresh ? r.word!.id : undefined }, own ? (source.startsWith("find") ? "Word captured" : "Well read") : "Crew puzzle", spot);
    this.trophy(m, "first-word");
    if (own && r.grade === "expert") this.trophy(m, "expert");
    if (m.save.words.length >= 10) this.trophy(m, "ten-words");
    if (m.save.words.length >= WORDS.length) this.trophy(m, "all-words");
    if (source.startsWith("find") && spot) {
      this.near(spot, 60).forEach((o) => o.send({ t: "captured", by: m.id, x: spot.x, z: spot.z }));
      this.begin(m, "s6");
      if (kind === "rare") m.send({ t: "note", text: "The word remembers where something was buried. A new mark glows on your map." });
      if (m.save.opened.filter((x) => x.startsWith("find")).length >= 10) this.trophy(m, "hunter");
    }
    this.daily(m, "solve", 1);
    this.progress(m, (g) => (g.type === "solve" ? 1 : 0));
    if (fresh) this.progress(m, (g) => (g.type === "words" ? 1 : 0));
    this.progress(m, (g) => ((kind === "lock" && g.type === "locks" && g.island === island) || (kind === "cipher" && g.type === "stones") || (kind === "lantern" && g.type === "lanterns") || (kind === "shrine" && g.type === "shrine" && g.island === island) || (source.startsWith("find") && g.type === "finds" && (g.island ?? island) === island && (!g.rare || kind === "rare")) ? 1 : 0));
    this.changed(m);
  }

  // ------------------------------------------------------------ Quests and rewards

  private wants(m: Member, test: (g: Goal) => boolean): boolean {
    return Object.entries(m.save.quests).some(([id, at]) => at.step >= 0 && test(QUEST.get(id)!.steps[at.step].goal));
  }
  private need(g: Goal, save: Save): number {
    return "count" in g ? g.count : "metres" in g ? g.metres : g.type === "search" ? g.things.length : g.type === "letters" ? lettersFor(g.island, save.tongue).length : 1;
  }
  private begin(m: Member, id: string) {
    if (m.save.quests[id]) return;
    m.save.quests[id] = { step: 0, n: 0 };
    const q = QUEST.get(id)!;
    m.send({ t: "quest", id, state: "new", text: q.name });
    this.stage(m, id);
    this.recount(m, id);
    m.dirty = true;
  }
  /** A step begins: its scene plays, and its choice is put. */
  private stage(m: Member, id: string) {
    const step = QUEST.get(id)!.steps[m.save.quests[id].step];
    if (step?.scene) m.send({ t: "scene", id: step.scene });
    if (step?.goal.type === "choose") m.send({ t: "choice", id: step.goal.choice });
    // From here on she answers to the player's wheel.
    if (step?.goal.type === "sail" && id === "b0" && m.save.ship !== "horizon") {
      m.save.horizon = fittedLike(m.save.ship);
      m.save.ship = m.state.ship = "horizon";
      m.state.hull = shipOf(m.save).hull;
    }
  }
  /** After a reload, a choice that is still open is put again. */
  private remind(m: Member) {
    for (const [id, at] of Object.entries(m.save.quests)) {
      const goal = QUEST.get(id)?.steps[at.step]?.goal;
      if (goal?.type === "choose") m.send({ t: "choice", id: goal.choice });
    }
  }
  /** Things done before a quest began still count towards it. */
  private recount(m: Member, id: string) {
    const at = m.save.quests[id];
    const g = QUEST.get(id)!.steps[at.step]?.goal;
    if (!g) return;
    const { save } = m;
    const has = (list: string[]) => list.filter((x) => save.opened.includes(x)).length;
    const done =
      g.type === "letters" ? (save.letters[g.island]?.length ?? 0)
      : g.type === "locks" ? has(CHESTS.filter((c) => c.kind === "lock" && c.island === g.island).map((c) => c.id))
      : g.type === "stones" ? has(THINGS.filter((t) => t.kind === "stone").map((t) => t.id))
      : g.type === "lanterns" ? has(THINGS.filter((t) => t.kind === "lantern").map((t) => t.id))
      : g.type === "shrine" ? has([`shrine-${g.island}`])
      : g.type === "words" ? save.words.length
      : g.type === "finds" ? save.opened.filter((x) => x.startsWith(`find-${g.island ?? ""}`) && (!g.rare || x.endsWith("-5"))).length
      : g.type === "bottles" ? save.found.filter((f) => f.startsWith("bottle")).length - 1
      : g.type === "riddles" ? save.found.filter((f) => f.startsWith("riddle:")).length
      : g.type === "visit" ? Number(m.state.mode === "foot" && onIsland(m.state, g.island))
      : g.type === "map" ? Number(save.found.includes(`map-${g.island}`))
      : g.type === "fit" ? save.horizon.hull + save.horizon.sails + save.horizon.guns
      : g.type === "won" ? Number(save.won)
      : g.type === "choose" ? Number(Boolean(save.choices[g.choice]))
      : g.type === "open" ? 0
      : at.n;
    at.n = Math.max(0, done);
    if (at.n >= this.need(g, save)) this.advance(m, id);
  }
  private progress(m: Member, count: (g: Goal) => number) {
    for (const [id, at] of Object.entries(m.save.quests)) {
      if (at.step < 0) continue;
      const goal = QUEST.get(id)!.steps[at.step].goal;
      const n = count(goal);
      if (!n) continue;
      at.n += n;
      if (goal.type === "letters") at.n = m.save.letters[goal.island]?.length ?? 0;
      if (goal.type === "words") at.n = m.save.words.length;
      if (at.n >= this.need(goal, m.save)) this.advance(m, id);
      this.changed(m);
    }
  }
  private advance(m: Member, id: string) {
    const at = m.save.quests[id];
    const q = QUEST.get(id)!;
    const joins = q.steps[at.step].joins;
    if (joins && !m.save.crew.includes(joins)) {
      m.save.crew.push(joins);
      m.send({ t: "note", text: `${HAND.get(joins)!.name} has signed on. ${HAND.get(joins)!.gift}.` });
      if (m.save.crew.length >= CREW.length) this.trophy(m, "hands");
    }
    at.step++;
    at.n = 0;
    if (at.step < q.steps.length) {
      m.send({ t: "quest", id, state: "step", text: q.steps[at.step].text });
      this.stage(m, id);
      return this.recount(m, id);
    }
    at.step = -1;
    const items = q.reward.item ? [q.reward.item] : [];
    if (q.reward.unlock !== undefined) m.save.unlocked = Math.max(m.save.unlocked, q.reward.unlock);
    m.send({ t: "quest", id, state: "done", text: q.name, reward: { xp: q.reward.xp, coins: q.reward.coins, items }, unlock: q.reward.unlock });
    this.reward(m, { xp: q.reward.xp, coins: q.reward.coins, items }, q.name);
    for (const next of QUESTS) if (next.after === id && (next.kind === "main" || next.kind === "story")) this.begin(m, next.id);
    if (id === "m4") {
      m.save.won = true;
      m.send({ t: "victory" });
      this.progress(m, (g) => (g.type === "won" ? 1 : 0));
    }
    if (id === "b0") this.trophy(m, "horizon");
    if (id === "b6") m.send({ t: "scene", id: m.save.choices.name === "sign" ? "signed" : "freed" });
    this.changed(m);
  }
  private reward(m: Member, r: Reward, why: string, spot?: { x: number; z: number }) {
    const { save, state } = m;
    const coins = Math.round((r.coins ?? 0) * (save.items["lucky-coin"] ? 1.1 : 1));
    save.coins += coins;
    save.xp += r.xp ?? 0;
    for (const i of r.items ?? []) save.items[i] = (save.items[i] ?? 0) + 1;
    const level = levelOf(save.xp);
    if (level > state.level) {
      state.level = level;
      state.max = maxHealth(level);
      state.hp = state.max;
      m.send({ t: "note", text: `Level ${level}. You feel stronger.` });
    }
    if (coins) this.daily(m, "coins", coins);
    if (save.coins >= 1000) this.trophy(m, "rich");
    m.send({ t: "reward", reward: { ...r, coins }, why, from: spot && { x: spot.x, z: spot.z } });
    this.changed(m);
  }
  private trophy(m: Member, id: string) {
    if (m.save.trophies.includes(id) || !TROPHIES.some((t) => t.id === id)) return;
    m.save.trophies.push(id);
    m.send({ t: "trophy", id });
    m.dirty = true;
  }
  private freshenDaily(m: Member) {
    const day = this.day();
    if (m.save.daily.day !== day) m.save.daily = { day, n: {}, done: [] };
  }
  private daily(m: Member, event: string, n: number) {
    this.freshenDaily(m);
    const d = m.save.daily;
    const task = dailiesFor(d.day).find((t) => t.event === event);
    if (!task || d.done.includes(task.id)) return;
    d.n[task.id] = (d.n[task.id] ?? 0) + n;
    if (d.n[task.id] < task.count) return;
    d.done.push(task.id);
    this.reward(m, task.reward, "Daily task done");
  }
  private changed(m: Member) {
    m.dirty = true;
    m.send({ t: "save", save: m.save });
  }

  // ------------------------------------------------------------ Trade

  private buy(m: Member, id: string) {
    const npc = NPCS.find((n) => n.shop && flat(n.at, m.state) < 7);
    if (!npc) return m.send({ t: "note", text: "There is no trader close by." });
    const ship = SHIPS.find((s) => s.id === id);
    if (ship) {
      if (ship.tier > npc.island || m.save.ship === "horizon" || m.save.ship === id || SHIPS.indexOf(ship) < SHIPS.findIndex((s) => s.id === m.save.ship)) return;
      if (m.save.coins < ship.price) return m.send({ t: "note", text: "You cannot afford her yet." });
      m.save.coins -= ship.price;
      m.save.ship = m.state.ship = id;
      m.state.hull = ship.hull;
      if (id === "galleon") this.trophy(m, "captain");
      m.send({ t: "note", text: `${ship.name} is yours. She is waiting at the jetty.` });
      return this.changed(m);
    }
    const item = shopStock(npc.island).find((i) => i.id === id);
    if (!item) return;
    if (item.kind !== "potion" && m.save.items[id]) return;
    if (m.save.coins < item.price!) return m.send({ t: "note", text: "You do not have enough coins." });
    m.save.coins -= item.price!;
    m.save.items[id] = (m.save.items[id] ?? 0) + 1;
    if (item.kind === "weapon" && (item.damage ?? 0) > (ITEMS.get(m.save.weapon)?.damage ?? 0)) m.save.weapon = id;
    if (item.kind === "coat" && (item.armour ?? 0) > (ITEMS.get(m.save.coat)?.armour ?? 0)) m.save.coat = id;
    m.send({ t: "note", text: `${item.name} is yours.` });
    this.changed(m);
  }
  private equip(m: Member, id: string) {
    const item = ITEMS.get(id);
    if (!item || !m.save.items[id]) return;
    if (item.kind === "weapon") m.save.weapon = id;
    else if (item.kind === "coat") m.save.coat = id;
    else return;
    this.changed(m);
  }
  private drink(m: Member, id: string) {
    const item = ITEMS.get(id);
    if (item?.kind !== "potion" || !m.save.items[id] || m.state.hp >= m.state.max) return;
    m.save.items[id]--;
    m.state.hp = Math.min(m.state.max, m.state.hp + item.heal!);
    m.send({ t: "hurt", hp: m.state.hp, by: "", amount: 0 });
    this.changed(m);
  }
  private repair(m: Member) {
    const ship = shipOf(m.save);
    const missing = ship.hull - m.state.hull;
    const docked = DOCKS.some((d) => flat(d.end, m.state) < 60);
    // Mara's word is good at every jetty, for those who were honest with her.
    const price = docked && m.save.choices.secret === "tell" ? 0 : Math.ceil(missing * 0.4);
    if (missing <= 0 || (!docked && !this.at(m, "hz-bench"))) return;
    if (m.save.coins < price) return m.send({ t: "note", text: "The shipwright wants more coins than you have." });
    m.save.coins -= price;
    m.state.hull = ship.hull;
    this.changed(m);
  }

  // ------------------------------------------------------------ At sea

  private helm(m: Member, on: boolean) {
    const s = m.state;
    if (on && s.mode === "foot") {
      const own = this.voyage.cast(m);
      const moor = m.save.ship === "horizon" && MOORINGS.findIndex((d) => flat(stationAt(d, "hz-wheel"), s) < 3.4);
      const dock = typeof moor === "number" && moor >= 0 ? DOCKS[moor] : DOCKS.find((d) => flat(d.end, s) < 6);
      if (own) Object.assign(s, { mode: "ship", stance: "sail", x: own.x, y: 0, z: own.z, yaw: own.yaw, speed: 0, hull: Math.max(s.hull, 25) });
      else if (!dock) return;
      else Object.assign(s, { mode: "ship", stance: "sail", x: dock.berth.x, y: 0, z: dock.berth.z, yaw: dock.yaw, speed: 0, hull: Math.max(s.hull, 25) });
    } else if (!on && s.mode === "ship") {
      const dock = DOCKS.find((d) => flat(d.berth, s) < 48);
      if (!dock) return m.save.ship === "horizon" ? this.dropAnchor(m) : m.send({ t: "note", text: "Bring her closer to a jetty first." });
      if (dock.island > m.save.unlocked) return m.send({ t: "note", text: "Rocks and red sails bar the way. You need another page of the Lexicon first." });
      if (Math.abs(s.speed) > 6) return m.send({ t: "note", text: "Too fast. Take in some sail." });
      Object.assign(s, { mode: "foot", stance: "idle", x: dock.end.x, z: dock.end.z, y: this.floor(dock.end.x, dock.end.z), yaw: dock.yaw + Math.PI, speed: 0 });
      this.progress(m, (g) => (g.type === "visit" && g.island === dock.island ? 1 : 0));
      this.offer(m, dock.island);
      // The first sight of an island is worth a look.
      if (dock.island && !m.save.found.includes(`seen-${dock.island}`)) {
        m.save.found.push(`seen-${dock.island}`);
        m.send({ t: "scene", id: `land-${dock.island}` });
      }
    } else return;
    m.slack = 7;
    m.send({ t: "fix", x: s.x, y: s.y, z: s.z });
    this.changed(m);
  }

  /** Passage between islands already reached by sea. */
  private passage(m: Member, island: number) {
    const s = m.state;
    if (!DOCKS[island] || !visited(m.save, island)) return m.send({ t: "note", text: "You must find the way there by sea first." });
    if (s.mode === "ship") return m.send({ t: "note", text: "Bring your ship to a jetty first." });
    if (this.foes.some((f) => f.target === m.id && f.hp > 0)) return m.send({ t: "note", text: "Not while someone is chasing you." });
    if (nearestIsland(s) === island) return;
    const { end, yaw } = DOCKS[island];
    Object.assign(s, { stance: "idle", x: end.x, z: end.z, y: this.floor(end.x, end.z), yaw: yaw + Math.PI, speed: 0 });
    m.puzzle = null;
    m.slack = 7;
    m.send({ t: "fix", x: s.x, y: s.y, z: s.z });
    this.offer(m, island);
    this.changed(m);
  }

  private salvage(m: Member, id: string, now: number) {
    const f = FLOTSAM.find((x) => x.id === id);
    if (!f || (this.flotsam.get(id) ?? 0) > now || flat(f, m.state) > 17) return;
    this.flotsam.set(id, now + 150_000);
    this.reward(m, { xp: 12, coins: 10 + Math.floor(this.random() * 18), items: this.random() < 0.25 ? ["rum"] : [] }, "Salvage", f);
    this.daily(m, "salvage", 1);
    this.progress(m, (g) => (g.type === "salvage" ? 1 : 0));
    // Some crates hold a word from the Horizon's old cargo.
    if (!m.puzzle && this.random() < 0.35) this.pose(m, `crate-${id}`, "strongbox", m.save.unlocked, now);
  }

  // ------------------------------------------------------------ Life aboard

  /** Whether somebody stands at a station of The Black Horizon, at a jetty or at anchor. */
  private at(m: Member, id: StationId): boolean {
    return this.voyage.all.some((d) => d.kind !== "prize" && flat(stationAt(d, id), m.state) < 3.4 && m.state.y > 1.8);
  }
  private searched(m: Member, id: string) {
    for (const [quest, at] of Object.entries(m.save.quests)) {
      const goal = QUEST.get(quest)?.steps[at.step]?.goal;
      const mark = `${quest}.${at.step}:${id}`;
      if (goal?.type !== "search" || !goal.things.includes(id) || m.save.found.includes(mark)) continue;
      m.save.found.push(mark);
      at.n++;
      if (at.n >= goal.things.length) this.advance(m, quest);
      this.changed(m);
      return true;
    }
    return false;
  }
  private station(m: Member, id: StationId, now: number) {
    if (!STATIONS.some((s) => s.id === id) || !this.at(m, id)) return;
    if (id === "hz-wheel") return m.save.ship === "horizon" ? this.helm(m, true) : m.send({ t: "note", text: "The wheel turns a little by itself, as if somebody had only just let go." });
    const wanted = this.wants(m, (g) => g.type === "search" && g.things.includes(id));
    if (id === "hz-chest" && wanted) return this.pose(m, id, "lock", 0, now);
    const first = !captainOf(m.save);
    if (wanted && this.searched(m, id)) {
      if (first) m.send({ t: "scene", id: `found-${id.slice(3)}` });
      return;
    }
    if (first) return m.send({ t: "note", text: "Nobody has touched this for a long time. Or else it was a minute ago." });
    if (id === "hz-lamp") return m.send({ t: "note", text: "It burns without oil. You have stopped asking." });
    m.send({ t: "station", id });
  }
  private chat(m: Member, id: string) {
    const hand = HAND.get(id);
    if (!hand || !m.save.crew.includes(id)) return;
    const begun = hand.says.filter((x) => m.save.quests[x.from]);
    const pick = this.random() < 0.6 ? begun[begun.length - 1] : begun[Math.floor(this.random() * begun.length)];
    if (pick) m.send({ t: "speech", npc: id, lines: pick.lines, quest: false });
  }
  private choose(m: Member, id: string, option: string) {
    const choice = CHOICE.get(id);
    const { save } = m;
    if (!choice?.options.some((o) => o.id === option) || save.choices[id] || !this.wants(m, (g) => g.type === "choose" && g.choice === id)) return;
    save.choices[id] = option;
    const key = `${id}.${option}`;
    const gift: Record<string, Reward> = { "secret.keep": { coins: 150 }, "mercy.plunder": { coins: 300 }, "sisters.hide": { coins: 250 }, "name.free": { coins: 1000, xp: 400 } };
    if (gift[key]) this.reward(m, gift[key], choice.options.find((o) => o.id === option)!.label);
    if (key === "mercy.plunder") save.horizon.guns = Math.min(3, save.horizon.guns + 1);
    if (key === "name.sign") save.horizon = { hull: 3, sails: 3, guns: 3 };
    m.send({ t: "scene", id: `after-${id}-${option}` });
    this.progress(m, (g) => (g.type === "choose" && g.choice === id ? 1 : 0));
    this.changed(m);
  }
  private fit(m: Member, part: Part) {
    const kind = PARTS[part];
    const level = m.save.horizon[part];
    if (!kind || m.save.ship !== "horizon" || !this.at(m, "hz-bench")) return;
    const next = kind.levels[level];
    if (!next) return;
    if (m.save.coins < next[1]) return m.send({ t: "note", text: "Teo sucks her teeth. “Not for that money.”" });
    m.save.coins -= next[1];
    m.save.horizon[part]++;
    m.state.hull = shipOf(m.save).hull;
    m.send({ t: "note", text: `${next[0]}: fitted.` });
    this.progress(m, (g) => (g.type === "fit" ? 1 : 0));
    this.changed(m);
  }
  private dropAnchor(m: Member) {
    const s = m.state;
    if (s.mode !== "ship" || m.save.ship !== "horizon") return;
    if (Math.abs(s.speed) > 4) return m.send({ t: "note", text: "Too fast. Take in some sail first." });
    if (this.raiders.some((r) => r.hp > 0 && !r.lame && r.flag !== "ally" && flat(r, s) < 130)) return m.send({ t: "note", text: "Not with an enemy this close." });
    this.voyage.anchor(m);
    this.landed(m);
  }
  /** Feet on planks: the player is told where. */
  private landed(m: Member) {
    const s = m.state;
    s.y = this.floor(s.x, s.z);
    m.slack = 7;
    m.hurtUntil = this.ticked + 1800;
    m.send({ t: "fix", x: s.x, y: s.y, z: s.z });
    this.changed(m);
  }
  private aboardOf(d: Prize) {
    return this.crew().filter((m) => !m.gone && m.state.mode === "foot" && this.voyage.deckOf(m.state) === d);
  }
  private taken(d: Prize, _now: number) {
    for (const m of this.aboardOf(d)) {
      this.trophy(m, "boarder");
      if (d.raider.flag === "errata") this.progress(m, (g) => (g.type === "board" ? 1 : 0));
      m.send({ t: "note", text: "The deck is yours. There is a strongbox by the steps." });
    }
  }
  private strongbox(m: Member, now: number) {
    const d = this.voyage.prizeOf(m.state);
    if (!d?.clear || d.looted.has(m.id) || flat(ashore(d, 0, -5), m.state) > 3.6) return;
    d.looted.add(m.id);
    const tier = d.raider.tier;
    this.reward(m, { xp: 40 + tier * 25, coins: 60 + tier * 45 + Math.floor(this.random() * 30), items: this.random() < 0.4 ? ["rum"] : [] }, "A captured strongbox", d);
    this.pose(m, `box-${d.id}`, "strongbox", m.save.unlocked, now);
  }

  /** Which way a side's guns point, and how well a target sits in front of them. */
  private aim(ship: { x: number; z: number; yaw: number }, side: "port" | "starboard", target: { x: number; z: number }) {
    const out = ship.yaw + (side === "port" ? Math.PI / 2 : -Math.PI / 2);
    return { on: Math.cos(Math.atan2(target.x - ship.x, target.z - ship.z) - out), range: flat(ship, target) };
  }

  private broadside(m: Member, side: "port" | "starboard", now: number) {
    const s = m.state;
    if (s.mode !== "ship" || (side !== "port" && side !== "starboard") || m.reload[side] > now) return;
    m.reload[side] = now + (m.save.crew.includes("bastian") ? 2100 : 3000);
    const targets: { id: string; x: number; z: number; hit: (n: number) => void }[] = this.raiders.filter((r) => r.hp > 0 && !r.held && r.flag !== "ally").map((r) => ({ id: r.id, x: r.x, z: r.z, hit: (n) => this.voyage.holed(r, m, n, now) }));
    if (this.info.pvp) for (const o of this.members.values()) if (o !== m && !o.gone && o.state.mode === "ship") targets.push({ id: o.id, x: o.state.x, z: o.state.z, hit: (n) => this.shipHit(o, n, m.state.name, now, m) });
    const best = targets.map((t) => ({ t, ...this.aim(s, side, t) })).filter((a) => a.on > 0.72 && a.range < 140).sort((a, b) => a.range - b.range)[0];
    let hits = 0;
    if (best) for (let i = 0; i < 5; i++) if (this.random() < Math.min(0.95, 1.25 - best.range / 125) * best.on) hits++;
    const flight = best ? Math.round((best.range / 62) * 1000) : 1400;
    this.near(s, 420).forEach((o) => o.send({ t: "volley", from: m.id, side, to: best?.t.id, hits, flight }));
    if (hits) this.later.push({ at: now + flight, run: () => best.t.hit(hits * shipOf(m.save).guns * 0.42) });
  }
  private lost(r: Raider, now: number) {
    r.back = now + 100_000;
    r.speed = 0;
    this.near(r, 600).forEach((o) => o.send({ t: "sunk", id: r.id }));
    for (const o of this.crew()) {
      if (o.gone || (!r.hurtBy.has(o.id) && flat(o.state, r) > 160)) continue;
      o.save.stats.sunk++;
      this.reward(o, { xp: 60 + r.tier * 30, coins: 50 + r.tier * 30 }, "Errata raider sunk", r);
      this.trophy(o, "sinker");
      this.daily(o, "sink", 1);
      this.progress(o, (g) => (g.type === "sink" ? 1 : 0));
    }
    r.hurtBy.clear();
  }
  private shipHit(m: Member, amount: number, by: string, now: number, rival?: Member) {
    const s = m.state;
    if (s.mode !== "ship" || m.deadUntil) return;
    m.hitAt = now;
    s.hull = Math.max(0, s.hull - Math.round(amount));
    m.send({ t: "hurt", hp: s.hp, by, amount: Math.round(amount) });
    if (s.hull <= 0) {
      this.near(s, 600).forEach((o) => o.send({ t: "sunk", id: m.id }));
      s.hp = 0;
      this.die(m, by, now, rival);
    }
  }

  // ------------------------------------------------------------ The clock

  tick(now: number) {
    const delta = this.ticked ? Math.min(0.25, Math.max(0, now - this.ticked) / 1000) : TICK / 1000;
    this.ticked = now;
    for (let i = this.later.length - 1; i >= 0; i--) if (this.later[i].at <= now) this.later.splice(i, 1)[0].run();
    for (const m of [...this.members.values()]) {
      if (m.gone && now - m.gone > Room.GRACE) {
        this.leave(m.id);
        continue;
      }
      const s = m.state;
      const strain = s.stance === "run" ? -7 : s.stance === "roll" ? -26 : s.stance === "block" ? 3 : s.stance === "swim" ? -4 : 19;
      m.stamina = Math.min(100, Math.max(0, m.stamina + strain * delta));
      // The carpenter and the surgeon earn their keep.
      if (m.save.crew.includes("teo") && s.mode === "ship" && now > m.hitAt + 5000) s.hull = Math.min(shipOf(m.save).hull, s.hull + 1.4 * delta);
      if (m.save.crew.includes("amara") && !m.deadUntil && s.hp < s.max) s.hp = Math.min(s.max, s.hp + 0.9 * delta);
      if (!m.gone) this.stand(m);
      const safe = !this.foes.some((f) => f.target === m.id && f.hp > 0);
      if (!m.deadUntil && safe && s.hp < s.max && now > m.hurtUntil + 6000) s.hp = Math.min(s.max, s.hp + 2.2 * delta);
    }
    const plates = THINGS.filter((t) => t.kind === "plate" && this.crew().some((m) => !m.gone && m.state.mode === "foot" && flat(m.state, t.at) < 1.7)).length;
    this.plates = plates;
    if (plates < 2) this.heldSince = 0;
    else if (!this.heldSince) this.heldSince = now;
    else if (now - this.heldSince > 1500) this.crewVault("vault-2");
    this.fight.tick(now, delta);
    this.voyage.tick(now, delta);
  }
  /** Some steps are done by being somewhere. */
  private stand(m: Member) {
    const s = m.state;
    this.progress(m, (g) =>
      (g.type === "aboard" && s.mode === "foot" && s.y > 1.9 && MOORINGS.some((d) => flat(d, s) < 20 && (deckHeight(d, s) ?? 9) < 4))
      || (g.type === "climb" && towers.some((t) => t.island === g.island && flat(t.at, s) < 1.9 && s.y > t.at.y + TOWER - 0.9))
      || (g.type === "reach" && s.mode === "ship" && flat(g, s) < g.r) ? 1 : 0);
  }

  /** Bosses keep to themselves until the story reaches them. */
  private locked(f: Foe, m: Member): boolean {
    if (!ENEMIES[f.kind].boss || f.camp.startsWith("prize")) return false;
    const quest = `m${f.island}`;
    const at = m.save.quests[quest];
    if (!at) return true;
    if (at.step === -1) return false;
    const step = QUEST.get(quest)!.steps.findIndex((s) => s.goal.type === "defeat" && s.goal.kinds?.includes(f.kind));
    return at.step < step;
  }
  // ------------------------------------------------------------ What each player sees

  private sync(m: Member, now: number) {
    const s = m.state;
    const reach = s.mode === "ship" ? 160 : 95;
    m.send({
      t: "world",
      now,
      players: this.crew().map((o) => ({ ...o.state, x: r2(o.state.x), y: r2(o.state.y), z: r2(o.state.z), yaw: r2(o.state.yaw), hp: Math.round(o.state.hp), speed: r2(o.state.speed) })),
      enemies: this.foes.filter((f) => flat(f, s) < reach && !(f.act === "dead" && now > f.until + 8000)).map((f) => ({ id: f.id, kind: f.kind, x: r2(f.x), z: r2(f.z), yaw: r2(f.yaw), hp: Math.round(f.hp), max: f.max, act: f.act, how: f.how, seq: f.seq, ms: f.act === "wind" ? Math.round(f.until - f.since) : undefined })),
      raiders: this.raiders.filter((r) => flat(r, s) < 720).map((r) => ({ id: r.id, x: r2(r.x), z: r2(r.z), yaw: r2(r.yaw), speed: r2(r.speed), hp: Math.round(r.hp), max: r.max, flag: r.flag, lame: r.lame || undefined })),
      gone: FLOTSAM.filter((f) => (this.flotsam.get(f.id) ?? 0) > now).map((f) => f.id),
      plates: this.plates,
      decks: this.voyage.decks.filter((d) => flat(d, s) < 720).map((d) => ({ id: d.id, x: r2(d.x), z: r2(d.z), yaw: r2(d.yaw), scale: d.scale, kind: d.kind, prize: d.prize, clear: d.clear })),
    });
  }
  broadcast(now: number) {
    for (const m of this.members.values()) if (!m.gone) this.sync(m, now);
  }
}
const spotOf = (source: string) => (CHESTS.find((c) => c.id === source) ?? FINDS.find((f) => f.id === source) ?? THINGS.find((t) => t.id === source) ?? NPCS.find((n) => n.id === source))?.at;
const r2 = (n: number) => Math.round(n * 100) / 100;
