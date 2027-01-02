/** One stay in one room: the socket, the 3D world, and everything the interface needs to show. */
import { useSyncExternalStore } from "react";
import type { Lesson, Puzzle, Reward, RoomInfo, Save, ToClient, ToServer } from "../shared/protocol";
import { ITEMS } from "../shared/items";
import { TROPHIES } from "../shared/quests";
import { word, WORDS } from "../shared/vocabulary";
import { CHESTS, DOCKS, FINDS, NPCS, THINGS, towers } from "../shared/world";
import type { Adventure, Hud } from "./adventure";
import { Link, type LinkState } from "./link";
import type { Settings } from "./settings";

export interface Toast {
  id: number;
  kind: "reward" | "note" | "trophy" | "quest";
  title: string;
  text?: string;
}
export interface Banner {
  id: number;
  state: "new" | "step" | "done";
  title: string;
  text: string;
  reward?: Reward;
}
export interface Line {
  id: number;
  from: string;
  text: string;
  system?: boolean;
}
export interface View {
  stage: "loading" | "playing" | "failed" | "closed";
  load: { done: number; what: string };
  link: LinkState;
  delay: number;
  why: string;
  room: RoomInfo | null;
  save: Save | null;
  puzzle: { puzzle: Puzzle; ends: number; state: "open" | "wrong" | "missed" | "right"; answer?: string; lesson?: Lesson; /** Letters of a chorus that are in place. */ placed: number[]; refused?: { n: number } } | null;
  /** A decision that has to be made before the story goes on. */
  choice: string | null;
  /** What is open aboard the ship. */
  station: "refit" | "crew" | "log" | null;
  speech: { npc: string; lines: string[]; quest: boolean } | null;
  shop: string | null;
  letter: string | null;
  slain: { by: string; at: number } | null;
  victory: boolean;
  toasts: Toast[];
  banner: Banner | null;
  chat: Line[];
}

class Store<T> {
  private listeners = new Set<() => void>();
  constructor(public value: T) {}
  set(patch: Partial<T>) {
    this.value = { ...this.value, ...patch };
    this.listeners.forEach((l) => l());
  }
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
  get = () => this.value;
}
export const useStore = <T,>(s: Store<T>): T => useSyncExternalStore(s.subscribe, s.get, s.get);

const EMPTY: View = {
  stage: "loading", load: { done: 0, what: "Hailing the harbour" }, link: "connecting", delay: 0, why: "", room: null, save: null, puzzle: null, choice: null, station: null, speech: null, shop: null, letter: null, slain: null, victory: false, toasts: [], banner: null, chat: [],
};
/** "Page of the Lexicon, 40 coins" */
export function rewardText(r: Reward): string {
  const parts: string[] = [];
  if (r.xp) parts.push(`${r.xp} XP`);
  if (r.coins) parts.push(`${r.coins} coins`);
  for (const i of r.items ?? []) parts.push(ITEMS.get(i)?.name ?? i);
  if (r.word) parts.push(`the word “${word(r.word)?.english ?? r.word}”`);
  return parts.join(", ");
}

export class Session {
  readonly view = new Store<View>(EMPTY);
  readonly hud = new Store<{ now: Hud | null }>({ now: null });
  adventure: Adventure | null = null;
  private link: Link;
  private n = 0;
  private banners: Banner[] = [];
  private timers = new Set<number>();
  private building = false;
  private waiting: ToClient[] = [];
  private closed = false;

  constructor(
    code: string,
    private host: HTMLElement,
    private settings: Settings,
    /** An island to go ashore on first, chosen from the chart. */
    private first: number | null,
  ) {
    this.link = new Link(code, (m) => this.take(m), (link, why) => this.linked(link, why));
    document.addEventListener("visibilitychange", this.hidden);
  }
  /** A tab forgotten in the background gives its place back after three minutes. */
  private idle = 0;
  private hidden = () => {
    clearTimeout(this.idle);
    if (!document.hidden) return;
    this.idle = window.setTimeout(() => {
      this.link.leave();
      this.linked("closed", "You were away for a while, so your pirate went ashore. Your progress is saved.");
    }, 180_000);
  };
  private linked(link: LinkState, why = "") {
    if (this.closed) return;
    this.view.set({ link });
    if (link === "closed") this.view.set({ stage: "closed", why: why || "You have left the crew." });
  }
  send = (m: ToServer) => this.link.send(m);
  private later(ms: number, run: () => void) {
    const t = window.setTimeout(() => {
      this.timers.delete(t);
      run();
    }, ms);
    this.timers.add(t);
  }

  private async raise(at: { x: number; y: number; z: number }) {
    this.building = true;
    try {
      const { Adventure } = await import("./adventure");
      if (this.closed) return;
      const a = new Adventure(this.host, this.settings, this.send, (now) => this.hud.set({ now }), () => this.view.set({ stage: "failed" }));
      this.adventure = a;
      a.save = this.view.value.save;
      a.pvp = this.view.value.room?.pvp ?? false;
      this.apply(this.settings);
      await a.build(at, (done, what) => this.view.set({ load: { done, what } }));
      if (this.closed) return;
      const { save, room } = this.view.value;
      a.receive({ t: "welcome", you: this.you, room: room!, save: save!, now: Date.now(), at });
      this.building = false;
      a.start();
      this.view.set({ stage: "playing" });
      if (new URLSearchParams(location.search).has("test")) (window as unknown as { pirates: Session }).pirates = this;
      if (this.first !== null) this.send({ t: "passage", island: this.first });
      const fresh = save!.xp === 0 && save!.quests.m0?.step === 0;
      if (fresh && !this.settings.still) a.prologue(() => {});
      for (const m of this.waiting.splice(0)) a.receive(m);
    } catch (error) {
      console.warn("The world could not be drawn.", error);
      if (!this.closed) this.view.set({ stage: "failed" });
    }
  }
  private you = "";
  apply(s: Settings) {
    this.settings = s;
    const a = this.adventure;
    if (!a) return;
    a.look = { sensitivity: s.sensitivity, invert: s.invert, still: s.still };
    a.sound.volume(s.master, s.music, s.effects);
    a.sound.set(!s.mute);
    a.setGraphics(s);
  }

  // ------------------------------------------------------------ From the server

  private take(m: ToClient) {
    if (this.closed) return;
    const { view } = this;
    const sound = this.adventure?.sound;
    switch (m.t) {
      case "welcome":
        this.you = m.you;
        view.set({ room: m.room, save: m.save });
        if (!this.adventure && !this.building) return void this.raise(m.at);
        // The line came back. Whatever was open belongs to the old connection.
        view.set({ puzzle: null, shop: null });
        this.adventure?.release();
        break;
      case "save":
        view.set({ save: m.save });
        break;
      case "world":
        if (this.link.delay !== view.value.delay) view.set({ delay: this.link.delay });
        if (view.value.slain && m.players.some((p) => p.id === this.you && p.stance !== "dead")) view.set({ slain: null });
        if (!view.value.slain && m.players.some((p) => p.id === this.you && p.stance === "dead")) view.set({ slain: { by: "", at: Date.now() } });
        break;
      case "puzzle":
        view.set({ puzzle: { puzzle: m.puzzle, ends: m.puzzle.limit ? Date.now() + m.puzzle.limit : 0, state: "open", placed: m.puzzle.placed ?? [] }, speech: null, shop: null });
        break;
      case "judged": {
        const p = view.value.puzzle;
        if (!p) break;
        sound?.chime(m.right);
        if (m.lesson?.rare) sound?.fanfare();
        view.set({ puzzle: { ...p, state: m.right ? "right" : m.done ? "missed" : "wrong", answer: m.answer, lesson: m.lesson } });
        break;
      }
      case "picked": {
        const p = view.value.puzzle;
        if (!p || p.puzzle.id !== m.id) break;
        if (m.right) {
          sound?.note(p.placed.length);
          view.set({ puzzle: { ...p, placed: [...p.placed, m.n] } });
        } else {
          sound?.chime(false);
          view.set({ puzzle: { ...p, refused: { n: m.n } } });
        }
        break;
      }
      case "choice":
        view.set({ choice: m.id });
        break;
      case "station":
        view.set({ station: m.id === "hz-bench" ? "refit" : m.id === "hz-log" || m.id === "hz-chart" ? "log" : "crew" });
        break;
      case "speech":
        view.set({ speech: { npc: m.npc, lines: m.lines, quest: m.quest } });
        break;
      case "letter":
        view.set({ letter: m.text });
        break;
      case "reward":
        this.toast("reward", rewardText(m.reward), m.why);
        break;
      case "note":
        this.toast("note", m.text);
        break;
      case "trophy": {
        const t = TROPHIES.find((t) => t.id === m.id);
        if (t) this.toast("trophy", t.name, t.text);
        sound?.fanfare();
        break;
      }
      case "quest":
        this.banners.push({ id: ++this.n, state: m.state, title: m.state === "new" ? "New quest" : m.state === "done" ? "Quest complete" : "Next", text: m.text, reward: m.reward });
        if (m.state === "done") sound?.fanfare();
        if (!view.value.banner) this.flag();
        break;
      case "dead":
        view.set({ slain: { by: m.by, at: Date.now() }, puzzle: null, speech: null, shop: null, letter: null });
        break;
      case "alive":
        view.set({ slain: null });
        break;
      case "victory":
        // Let the chest open first.
        this.later(5200, () => this.adventure?.epilogue(() => view.set({ victory: true })));
        break;
      case "chat":
        view.set({ chat: [...view.value.chat.slice(-39), { id: ++this.n, from: m.from, text: m.text, system: m.system }] });
        break;
    }
    // What the story has to show waits until there is a world to show it in.
    if (this.building && m.t === "scene") this.waiting.push(m);
    if (!this.building) this.adventure?.receive(m);
  }
  toast(kind: Toast["kind"], title: string, text?: string) {
    const t = { id: ++this.n, kind, title, text };
    this.view.set({ toasts: [...this.view.value.toasts.slice(-3), t] });
    this.later(kind === "note" ? 4200 : 5200, () => this.view.set({ toasts: this.view.value.toasts.filter((x) => x.id !== t.id) }));
  }
  private flag() {
    const next = this.banners.shift() ?? null;
    this.view.set({ banner: next });
    if (next) this.later(next.state === "done" ? 4200 : 3200, () => this.flag());
  }

  // ------------------------------------------------------------ From the interface

  /** For tests: where something stands, and the option that fits the word on show. The word list ships with the game, so this gives nothing away. */
  where(id: string) {
    return [...NPCS, ...CHESTS, ...THINGS, ...FINDS].find((x) => x.id === id)?.at;
  }
  towers() {
    return towers;
  }
  docks() {
    return DOCKS;
  }
  guess(): string | undefined {
    const p = this.view.value.puzzle!.puzzle;
    const t = this.view.value.save!.tongue;
    const w = WORDS.find((w) => w.meaning === p.clue) ?? WORDS.find((w) => w.english === p.show || w.forms[t].text === p.show);
    if (!w) return undefined;
    const fits = [w.forms[t].text, w.forms[t].latin, w.english, w.meaning];
    return p.options ? p.options.find((o) => fits.includes(o) || o.startsWith(`${w.forms[t].text} (`)) : w.forms[t].latin.normalize("NFD").replace(/[^a-zA-Z]/g, "");
  }

  answer(value: string) {
    const p = this.view.value.puzzle;
    if (p) this.send({ t: "answer", id: p.puzzle.id, value });
  }
  closePuzzle() {
    this.send({ t: "leave-puzzle" });
    this.view.set({ puzzle: null });
    this.adventure?.release();
  }
  closeSpeech() {
    const s = this.view.value.speech;
    if (s?.quest) this.send({ t: "say-next", npc: s.npc });
    this.view.set({ speech: null });
  }
  choose(option: string) {
    const id = this.view.value.choice;
    if (!id) return;
    this.view.set({ choice: null });
    this.send({ t: "choose", id, option });
  }
  openShop(npc: string) {
    this.view.set({ speech: null, shop: npc });
  }
  close(what: "shop" | "letter" | "victory" | "station") {
    this.view.set({ [what]: what === "victory" ? false : null });
  }
  leave() {
    this.link.leave();
    this.dispose();
  }
  dispose() {
    this.closed = true;
    const w = window as unknown as { pirates?: Session };
    if (w.pirates === this) delete w.pirates;
    this.link.close();
    this.timers.forEach(clearTimeout);
    clearTimeout(this.idle);
    document.removeEventListener("visibilitychange", this.hidden);
    this.adventure?.dispose();
    this.adventure = null;
  }
}
