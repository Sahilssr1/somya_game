import type { ToClient, ToServer } from "../shared/protocol";

export type LinkState = "connecting" | "open" | "lost" | "closed";
/** The socket to the room, which finds its own way back after a drop. */
export class Link {
  state: LinkState = "connecting";
  /** Round trip in milliseconds. */
  delay = 0;
  private socket: WebSocket | null = null;
  private tries = 0;
  private timer = 0;
  private pinger = 0;
  private heard = 0;

  constructor(
    private code: string,
    private take: (m: ToClient) => void,
    private onState: (s: LinkState, why?: string) => void,
  ) {
    this.open();
    this.pinger = window.setInterval(() => {
      if (this.state !== "open") return;
      this.send({ t: "ping", at: performance.now() });
      // The world arrives ten times a second, so silence means the line is dead.
      if (performance.now() - this.heard > 7000) this.socket?.close();
    }, 2000);
  }
  private set(s: LinkState, why?: string) {
    this.state = s;
    this.onState(s, why);
  }
  private open() {
    const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/pirates/ws?room=${encodeURIComponent(this.code)}`);
    this.socket = socket;
    socket.onmessage = (e) => {
      this.heard = performance.now();
      let m: ToClient;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (m.t === "pong") {
        this.delay = Math.round(performance.now() - m.at);
        return;
      }
      if (m.t === "bye") {
        this.close();
        return this.set("closed", m.why);
      }
      if (m.t === "welcome") {
        this.tries = 0;
        this.set("open");
      }
      this.take(m);
    };
    socket.onclose = () => {
      if (this.socket !== socket || this.state === "closed") return;
      this.set("lost");
      if (this.tries >= 9) return this.set("closed", "We could not reach the room. Check your connection and try again.");
      this.timer = window.setTimeout(() => this.open(), Math.min(8000, 400 * 1.7 ** this.tries++));
    };
  }
  send(m: ToServer | { t: "leave" }) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(m));
  }
  /** Leaves for good, giving up the place in the crew. */
  leave() {
    this.send({ t: "leave" });
    this.close();
  }
  close() {
    this.state = "closed";
    clearTimeout(this.timer);
    clearInterval(this.pinger);
    const s = this.socket;
    this.socket = null;
    if (s) setTimeout(() => s.close(), 60);
  }
}
