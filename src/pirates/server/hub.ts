/**
 * Connects sockets to rooms. One server instance hosts each room, held by a short lease in the database.
 * Players whose socket landed on another instance are relayed to the host over Postgres LISTEN/NOTIFY,
 * so a crew stays together however the hosting platform spreads its connections.
 */
import { createHash, randomBytes } from "node:crypto";
import type { Client } from "pg";
import { type Db, db } from "@/server/db";
import { freshSave, type RoomInfo, type Save, type ToClient, type ToServer } from "../shared/protocol";
import { Room, TICK } from "./room";

/** The little that is needed from either kind of socket: Vercel's, or the `ws` package's. */
export interface Wire {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  on(event: "message", run: (data: unknown) => void): unknown;
  on(event: "close" | "error", run: () => void): unknown;
}
interface Seat {
  wire: Wire;
  id: string;
  name: string;
  room: string;
  /** The instance hosting the room, when it is not this one. */
  via: string | null;
  heard: number;
  budget: number;
  filled: number;
}
type Relay =
  | { k: "join"; room: string; id: string; name: string; from: string }
  | { k: "msg"; room: string; id: string; m: ToServer }
  | { k: "drop"; room: string; id: string }
  | { k: "leave"; room: string; id: string }
  | { k: "moved"; room: string }
  | { k: "out"; room: string; id: string; m: ToClient };

const LEASE = 12;
const instance = randomBytes(5).toString("hex");

export async function loadSave(conn: Db, playerId: string): Promise<Save> {
  const [row] = await conn.query<{ save: Save }>("select save from pirate_saves where player_id = $1", [playerId]);
  // Fields added after a save was made take their starting values. JSON has no NaN, so a missing place stays unknown.
  const save = { ...freshSave(), ...row?.save };
  save.at = { x: row?.save.at?.x ?? NaN, z: row?.save.at?.z ?? NaN, mode: row?.save.at?.mode ?? "foot" };
  return save;
}

class Bus {
  private client: Client | null = null;
  private parts = new Map<string, string[]>();
  private n = 0;
  constructor(private take: (r: Relay) => void) {}
  private opening: Promise<void> | null = null;
  /** Starts listening, once. Called again after a lost connection, it listens afresh. */
  open(): Promise<void> {
    if (this.client) return Promise.resolve();
    return (this.opening ??= this.listen().finally(() => (this.opening = null)));
  }
  private async listen() {
    const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.POSTGRES_URL_NON_POOLING ?? process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
    // The embedded database serves a single process, which needs no relay.
    if (!url) return;
    const { Client } = await import("pg");
    const client = new Client({ connectionString: url });
    client.on("notification", (n) => this.receive(n.payload ?? ""));
    client.on("error", () => (this.client = null));
    client.on("end", () => (this.client = null));
    await client.connect();
    await client.query(`listen pirates_${instance}`);
    this.client = client;
  }
  private receive(payload: string) {
    // "id:part:of:text", because a notification holds at most 8000 bytes.
    const [id, part, of] = payload.split(":", 3);
    const text = payload.slice(id.length + part.length + of.length + 3);
    const list = this.parts.get(id) ?? [];
    list[Number(part)] = text;
    if (list.filter((x) => x !== undefined).length < Number(of)) return void this.parts.set(id, list);
    this.parts.delete(id);
    if (this.parts.size > 200) this.parts.clear();
    this.take(JSON.parse(list.join("")));
  }
  async post(to: string, r: Relay) {
    await this.open();
    const text = JSON.stringify(r);
    const id = `${instance}${this.n++}`;
    // Hindi takes three bytes a letter, so stay well inside the limit.
    const of = Math.ceil(text.length / 2500);
    // Every part is queued at once, so that no later message can overtake a long one.
    await Promise.all(Array.from({ length: of }, (_, i) => this.client?.query("select pg_notify($1, $2)", [`pirates_${to}`, `${id}:${i}:${of}:${text.slice(i * 2500, (i + 1) * 2500)}`])));
  }
}

class Hub {
  private rooms = new Map<string, { room: Room; born: number; ticks: number; renewed: number; away: Map<string, string> }>();
  private seats = new Map<string, Seat>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private bus = new Bus((r) => this.relayed(r));
  private writing = new Map<string, Promise<void>>();
  private opening = new Map<string, Promise<string | null>>();

  // ---------------------------------------------------------------- Sockets

  async connect(wire: Wire, player: { id: string; name: string }, code: string) {
    const early: string[] = [];
    let seat: Seat | null = null;
    let closed = false;
    // Listen before waiting for anything, or the first messages are lost.
    wire.on("message", (data) => {
      const text = String(data);
      if (text.length > 2000) return;
      if (seat) this.heard(seat, text);
      else if (early.length < 20) early.push(text);
    });
    const end = () => {
      closed = true;
      if (seat && this.seats.get(player.id) === seat) {
        this.seats.delete(player.id);
        void this.away(seat);
      }
    };
    wire.on("close", end);
    wire.on("error", end);
    try {
      const host = await this.host(code);
      if (host === null) return this.refuse(wire, "That room does not exist, or everyone has left it.");
      if (closed) return;
      const old = this.seats.get(player.id);
      if (old) {
        this.refuse(old.wire, "You opened the game in another window.");
        if (old.room !== code) await this.leave(old);
      }
      seat = { wire, id: player.id, name: player.name, room: code, via: host === instance ? null : host, heard: Date.now(), budget: 60, filled: Date.now() };
      this.seats.set(player.id, seat);
      if (seat.via) await this.bus.post(seat.via, { k: "join", room: code, id: seat.id, name: seat.name, from: instance });
      else if (!(await this.board(seat))) return;
      for (const text of early) this.heard(seat, text);
      this.run();
      void this.seen(seat);
    } catch (error) {
      console.error("A pirate could not come aboard", error);
      this.refuse(wire, "The harbour is busy. Try again in a moment.");
    }
  }
  private refuse(wire: Wire, why: string) {
    try {
      wire.send(JSON.stringify({ t: "bye", why } satisfies ToClient));
      wire.close(4000, "bye");
    } catch {
      /* already closed */
    }
  }
  private send(seat: Seat, m: ToClient) {
    try {
      seat.wire.send(JSON.stringify(m));
    } catch {
      /* the close event follows */
    }
  }

  private heard(seat: Seat, text: string) {
    const now = Date.now();
    // Forty messages a second is more than play ever needs.
    seat.budget = Math.min(60, seat.budget + ((now - seat.filled) / 1000) * 40);
    seat.filled = now;
    if (seat.budget < 1) return;
    seat.budget--;
    let m: ToServer | { t: "leave" };
    try {
      m = JSON.parse(text);
    } catch {
      return;
    }
    if (!m || typeof m !== "object") return;
    if (m.t === "leave") {
      this.seats.delete(seat.id);
      void this.leave(seat);
      return this.refuse(seat.wire, "");
    }
    if (seat.via) void this.bus.post(seat.via, { k: "msg", room: seat.room, id: seat.id, m }).catch(() => {});
    else this.rooms.get(seat.room)?.room.receive(seat.id, m, now);
  }
  private async away(seat: Seat) {
    if (seat.via) await this.bus.post(seat.via, { k: "drop", room: seat.room, id: seat.id }).catch(() => {});
    else {
      this.rooms.get(seat.room)?.room.drop(seat.id, Date.now());
      await this.handOver(seat.room);
    }
  }
  /**
   * An instance without a player of its own may be put to sleep by the platform. When the last one goes, the room
   * is given up so that an instance which still has players can take it on at once.
   */
  private async handOver(code: string, always = false) {
    const h = this.rooms.get(code);
    if (!h || (!always && [...this.seats.values()].some((s) => s.room === code && !s.via))) return;
    const others = new Set([...h.away].filter(([id]) => h.room.members.get(id)?.gone === 0).map(([, from]) => from));
    if (!others.size && !always) return;
    this.rooms.delete(code);
    for (const m of h.room.crew()) h.room.drop(m.id, Date.now());
    await Promise.all(this.writing.values());
    await (await db()).query("update pirate_rooms set host = null, lease_until = null where code = $1 and host = $2", [code, instance]).catch(() => {});
    for (const to of others) await this.bus.post(to, { k: "moved", room: code }).catch(() => {});
  }
  private async leave(seat: Seat) {
    if (seat.via) await this.bus.post(seat.via, { k: "leave", room: seat.room, id: seat.id }).catch(() => {});
    else {
      this.rooms.get(seat.room)?.room.leave(seat.id);
      await this.handOver(seat.room);
    }
    await (await db()).query("delete from pirate_presence where room = $1 and player_id = $2", [seat.room, seat.id]).catch(() => {});
  }
  private async seen(seat: Seat) {
    await (await db())
      .query("insert into pirate_presence (room, player_id, instance) values ($1, $2, $3) on conflict (room, player_id) do update set instance = excluded.instance, seen_at = now()", [seat.room, seat.id, instance])
      .catch(() => {});
  }

  // ---------------------------------------------------------------- Hosting

  /** Finds who runs a room, taking it on if nobody does. Null when there is no such room. */
  private host(code: string): Promise<string | null> {
    if (this.rooms.has(code)) return Promise.resolve(instance);
    let opening = this.opening.get(code);
    if (!opening) {
      opening = this.claim(code).finally(() => this.opening.delete(code));
      this.opening.set(code, opening);
    }
    return opening;
  }
  private async claim(code: string, again = true): Promise<string | null> {
    const conn = await db();
    // A host has to be listening before anybody can find it.
    await this.bus.open();
    const [won] = await conn.query<RoomInfo>(
      `update pirate_rooms set host = $2, lease_until = now() + make_interval(secs => ${LEASE}), active_at = now()
       where code = $1 and (host is null or host = $2 or lease_until < now()) returning code, name, open, pvp, solo`,
      [code, instance],
    );
    if (won) {
      const info: RoomInfo = { code: won.code, name: won.name, open: won.open, pvp: won.pvp, solo: won.solo };
      const store = {
        save: (id: string, save: Save) => {
          const text = JSON.stringify(save);
          // Writes for one player follow each other, and a new room waits for them.
          const done = (this.writing.get(id) ?? Promise.resolve())
            .then(() => conn.query("update pirate_saves set save = $2::jsonb, xp = $3, words = $4, updated_at = now() where player_id = $1 and room = $5", [id, text, save.xp, save.words.length, code]))
            .catch((error) => console.error("A save was not written", error))
            .then(() => void (this.writing.get(id) === done && this.writing.delete(id)));
          this.writing.set(id, done);
        },
      };
      this.rooms.set(code, { room: new Room(info, store), born: Date.now(), ticks: 0, renewed: Date.now(), away: new Map() });
      this.run();
      return instance;
    }
    const [row] = await conn.query<{ host: string | null }>("select host from pirate_rooms where code = $1", [code]);
    // Given up between the two questions: it is there for the taking.
    if (row && !row.host && again) return this.claim(code, false);
    return row?.host ?? null;
  }
  /** The save as it stands, which from now on belongs to this room. */
  private async claimSave(id: string, code: string, hosted: Room): Promise<Save> {
    await this.writing.get(id);
    const conn = await db();
    const save = hosted.members.get(id)?.save ?? (await loadSave(conn, id));
    await conn.query("insert into pirate_saves (player_id, save, room) values ($1, $2::jsonb, $3) on conflict (player_id) do update set room = excluded.room", [id, JSON.stringify(save), code]);
    return save;
  }
  private async board(seat: Seat): Promise<boolean> {
    const hosted = this.rooms.get(seat.room);
    if (!hosted) return false;
    const save = await this.claimSave(seat.id, seat.room, hosted.room);
    hosted.away.delete(seat.id);
    const member = hosted.room.join(seat.id, seat.name, save, (m) => {
      const now = this.seats.get(seat.id);
      if (now && !now.via) this.send(now, m);
    }, Date.now());
    if (member) return true;
    this.seats.delete(seat.id);
    this.refuse(seat.wire, "This crew is full.");
    return false;
  }

  private relayed(r: Relay) {
    if (r.k === "out") {
      const seat = this.seats.get(r.id);
      if (!seat || seat.room !== r.room) return;
      seat.heard = Date.now();
      this.send(seat, r.m);
      if (r.m.t === "bye") seat.wire.close(4000, "bye");
      return;
    }
    if (r.k === "moved") {
      for (const seat of this.seats.values()) if (seat.room === r.room && seat.via) void this.move(seat);
      return;
    }
    const hosted = this.rooms.get(r.room);
    if (!hosted) return;
    if (r.k === "msg") hosted.room.receive(r.id, r.m, Date.now());
    else if (r.k === "drop") hosted.room.drop(r.id, Date.now());
    else if (r.k === "leave") hosted.room.leave(r.id);
    else
      void (async () => {
        const save = await this.claimSave(r.id, r.room, hosted.room);
        hosted.away.set(r.id, r.from);
        const out = (m: ToClient) => void this.bus.post(hosted.away.get(r.id) ?? r.from, { k: "out", room: r.room, id: r.id, m }).catch(() => {});
        // Relayed players get every second picture of the world, to spare the database.
        let skip = false;
        const send = (m: ToClient) => {
          if (m.t === "world" && (skip = !skip)) return;
          out(m);
        };
        if (!hosted.room.join(r.id, r.name, save, send, Date.now())) out({ t: "bye", why: "This crew is full." });
      })().catch((error) => console.error("A relayed pirate could not join", error));
  }

  // ---------------------------------------------------------------- Clock

  private run() {
    this.timer ??= setInterval(() => this.beat(), TICK);
  }
  private beat() {
    const now = Date.now();
    for (const [code, h] of this.rooms) {
      h.room.tick(now);
      if (++h.ticks % 2 === 0) h.room.broadcast(now);
      if (h.ticks % 100 === 0) h.room.flush();
      if (now - h.renewed > (LEASE * 1000) / 3) {
        h.renewed = now;
        void this.renew(code);
      }
      // A new room is empty until its first player has been read from the database. Closing it then would let another
      // server open a second one under the same code.
      if (!h.room.members.size && now - h.born > 10_000) {
        this.rooms.delete(code);
        void db().then((conn) => conn.query("update pirate_rooms set host = null, lease_until = null, active_at = now() where code = $1 and host = $2", [code, instance])).catch(() => {});
      }
    }
    for (const seat of this.seats.values()) {
      // A host that has gone quiet has probably been shut down: find a new one.
      if (seat.via && now - seat.heard > 6000) {
        seat.heard = now;
        void this.move(seat);
      }
    }
    if (!this.rooms.size && !this.seats.size && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
  private async renew(code: string) {
    const conn = await db();
    void this.bus.open().catch(() => {});
    const rows = await conn
      .query("update pirate_rooms set lease_until = now() + make_interval(secs => $3), active_at = now() where code = $1 and host = $2 returning code", [code, instance, LEASE])
      .catch(() => [{}]);
    const h = this.rooms.get(code);
    if (!h) return;
    if (!rows.length) {
      // Another instance took over while this one was asleep. Let its players find the new host.
      this.rooms.delete(code);
      for (const seat of this.seats.values()) if (seat.room === code) seat.wire.close(4001, "moved");
      return;
    }
    for (const seat of this.seats.values()) if (seat.room === code) void this.seen(seat);
  }
  private async move(seat: Seat) {
    const host = await this.host(seat.room).catch(() => undefined);
    if (host === undefined) return;
    if (host === null) return this.refuse(seat.wire, "The room has closed.");
    seat.via = host === instance ? null : host;
    if (seat.via) await this.bus.post(seat.via, { k: "join", room: seat.room, id: seat.id, name: seat.name, from: instance }).catch(() => {});
    else await this.board(seat);
  }
  /** Writes everything down before the process ends. */
  async close() {
    for (const code of [...this.rooms.keys()]) await this.handOver(code, true);
    await Promise.all(this.writing.values());
  }
}

const store = globalThis as { __pirateHub?: Hub };
export const hub = () => (store.__pirateHub ??= new Hub());

/** Reads the same sign-in cookie as the rest of the site. */
export async function sailorFrom(cookieHeader: string | null | undefined): Promise<{ id: string; name: string } | null> {
  const token = /(?:^|;\s*)lq_player=([^;]+)/.exec(cookieHeader ?? "")?.[1];
  if (!token) return null;
  const [row] = await (await db()).query<{ id: string; name: string | null }>("select p.id, p.name from player_tokens t join players p on p.id = t.player_id where t.token_hash = $1", [
    createHash("sha256").update(decodeURIComponent(token)).digest("hex"),
  ]);
  return row ? { id: row.id, name: row.name ?? sailorName(row.id) } : null;
}
/** What a guest without a public name is called in a crew. */
export const sailorName = (id: string) => `Sailor ${(parseInt(id.slice(0, 6), 16) % 9000) + 1000}`;
export const cleanCode = (code: string | null) => (code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
