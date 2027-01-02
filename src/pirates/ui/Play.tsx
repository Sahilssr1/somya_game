"use client";
import { type FormEvent, type PointerEvent as Touch, type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { useFullscreen } from "@/components/Fullscreen";
import { Expand, Shrink, SoundOff, SoundOn } from "@/components/icons";
import { Session, useStore } from "../client/session";
import { PRESETS } from "../client/graphics";
import type { Settings } from "../client/settings";
import type { Item } from "../shared/items";
import type { Save } from "../shared/protocol";
import { QUESTS } from "../shared/quests";
import { Book, type Tab } from "./Book";
import { Hud } from "./Hud";
import { Cog, Crew, Cutlass, Dodge, Heavy, Leap, Quill2, Shield, Target } from "./icons";
import { SettingsForm, Slider, Switch } from "./Settings";
import { Sheet } from "./Sheet";
import { CaptureView } from "./Capture";
import { ChoiceSheet, ShipSheet } from "./Ship";
import { LetterSheet, ShopSheet, Slain, SpeechSheet, Victory } from "./Talk";

type Open = null | "pause" | "book" | "settings" | "help" | "crew";
const mainQuest = (save: Save | null) => (save ? (QUESTS.find((q) => q.kind === "story" && save.quests[q.id]?.step >= 0) ?? QUESTS.find((q) => q.kind === "main" && save.quests[q.id]?.step >= 0) ?? QUESTS.find((q) => save.quests[q.id]?.step >= 0))?.id : undefined) ?? "b0";

export function Play({ code, root, settings, onSettings, first, onLeave }: { code: string; root: RefObject<HTMLElement | null>; settings: Settings; onSettings: (s: Settings) => void; first: number | null; onLeave: (why?: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<Session | null>(null);
  const initial = useRef({ settings, first });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const s = new Session(code, host.current!, initial.current.settings, initial.current.first);
    setSession(s);
    return () => {
      // Leaving the page keeps the place in the crew for a minute; the menu's "leave" gives it up.
      s.dispose();
      setSession(null);
    };
  }, [code, attempt]);
  useEffect(() => session?.apply(settings), [session, settings]);
  return (
    <>
      <div ref={host} className="p-view" />
      {session ? (
        <Table
          key={attempt}
          session={session}
          host={host}
          root={root}
          settings={settings}
          onSettings={onSettings}
          onLeave={onLeave}
          onLight={() => {
            const light: Settings = { ...settings, preset: "low", graphics: PRESETS.low };
            initial.current = { settings: light, first: null };
            onSettings(light);
            setAttempt((n) => n + 1);
          }}
        />
      ) : null}
    </>
  );
}

function Table({ session, host, root, settings, onSettings, onLeave, onLight }: { session: Session; host: RefObject<HTMLDivElement | null>; root: RefObject<HTMLElement | null>; settings: Settings; onSettings: (s: Settings) => void; onLeave: (why?: string) => void; onLight: () => void }) {
  const view = useStore(session.view);
  const { now: hud } = useStore(session.hud);
  const { save, stage } = view;
  const [open, setOpen] = useState<Open>(null);
  const [tab, setTab] = useState<Tab>("quests");
  const [picked, setPicked] = useState<string | null>(null);
  const [touch, setTouch] = useState(false);
  const [locked, setLocked] = useState(false);
  const [talking, setTalking] = useState(false);
  const { on: full, toggle } = useFullscreen(root);
  const tracked = picked && save?.quests[picked]?.step !== undefined && save.quests[picked].step >= 0 ? picked : mainQuest(save);
  const paper = Boolean(open || view.puzzle || view.speech || view.shop || view.letter || view.victory || view.station || (view.choice && !hud?.cinematic));
  const film = hud?.cinematic ?? false;
  const mode = hud?.mode ?? "foot";
  const playing = stage === "playing";

  useEffect(() => {
    const m = matchMedia("(pointer: coarse)");
    const see = () => setTouch(m.matches);
    see();
    m.addEventListener("change", see);
    return () => m.removeEventListener("change", see);
  }, []);
  useEffect(() => {
    session.adventure?.hold(paper || talking);
    if (paper && document.pointerLockElement) document.exitPointerLock();
  }, [session, paper, talking, stage]);
  useEffect(() => {
    const change = () => {
      const on = document.pointerLockElement === host.current;
      setLocked(on);
    };
    document.addEventListener("pointerlockchange", change);
    return () => document.removeEventListener("pointerlockchange", change);
  }, [host]);

  const turnTo = useCallback((t: Tab) => {
    setTab(t);
    setOpen("book");
  }, []);
  const potion = useCallback(
    (item: string) => {
      session.send({ t: "drink", item });
      session.adventure?.sound.tap();
    },
    [session],
  );

  // ---- Keyboard ----
  /** Keys that are down. They outlast a change of mode, so that nobody stops dead when they step ashore. */
  const down = useRef(new Set<string>());
  useEffect(() => {
    if (!playing) return;
    const held = down.current;
    const apply = () => {
      const a = session.adventure;
      if (!a) return;
      const on = (...k: string[]) => (k.some((x) => held.has(x)) ? 1 : 0);
      a.keys.forward = on("KeyW") - on("KeyS");
      a.keys.side = on("KeyD") - on("KeyA");
      a.keys.sprint = Boolean(on("ShiftLeft", "ShiftRight"));
      a.keys.block = Boolean(on("KeyV", "Mouse2"));
      turning.current = [on("ArrowRight") - on("ArrowLeft"), on("ArrowDown") - on("ArrowUp")];
    };
    const key = (e: KeyboardEvent) => {
      const a = session.adventure;
      const target = e.target as HTMLElement;
      if (!a || paper || e.ctrlKey || e.metaKey || e.altKey || target.closest("dialog, input")) return;
      const press = e.type === "keydown";
      if (/^(Key[WASDV]|Shift|Arrow)/.test(e.code)) {
        if (e.code.startsWith("Arrow")) e.preventDefault();
        if (press) held.add(e.code);
        else held.delete(e.code);
        return apply();
      }
      const button = target.closest("button");
      if (!press || e.repeat) return;
      if (film) {
        if (e.code === "Space" || e.code === "Enter" || e.code === "Escape") {
          e.preventDefault();
          a.skip();
        }
        return;
      }
      if (button && (e.code === "Space" || e.code === "Enter")) return;
      const run: Record<string, () => void> = {
        Space: () => a.jump(),
        KeyF: () => a.slash(),
        KeyQ: () => (mode === "ship" ? a.fire("port") : a.roll()),
        KeyR: () => (mode === "ship" ? a.fire("starboard") : a.slash(true)),
        KeyT: () => a.toggleLock(),
        KeyE: () => a.interact(),
        KeyM: () => turnTo("chart"),
        KeyJ: () => turnTo("quests"),
        KeyI: () => turnTo("satchel"),
        KeyK: () => turnTo("words"),
        KeyP: () => setOpen("pause"),
        Escape: () => setOpen("pause"),
        Digit1: () => potion("rum"),
        Digit2: () => potion("elixir"),
        Enter: () => setTalking(true),
      };
      const act = run[e.code];
      if (!act) return;
      e.preventDefault();
      act();
    };
    const mouse = (e: MouseEvent) => {
      const a = session.adventure;
      if (!a || document.pointerLockElement !== host.current) return;
      const press = e.type === "mousedown";
      if (e.button === 0 && press) {
        if (mode === "ship") a.fire("port");
        else a.slash(e.shiftKey);
      }
      if (e.button === 1 && press) {
        e.preventDefault();
        a.toggleLock();
      }
      if (e.button === 2) {
        if (mode === "ship") {
          if (press) a.fire("starboard");
        } else {
          if (press) held.add("Mouse2");
          else held.delete("Mouse2");
          apply();
        }
      }
    };
    const move = (e: MouseEvent) => document.pointerLockElement === host.current && session.adventure?.turn(e.movementX, e.movementY);
    const drop = () => {
      held.clear();
      apply();
    };
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    window.addEventListener("mousedown", mouse);
    window.addEventListener("mouseup", mouse);
    window.addEventListener("mousemove", move);
    window.addEventListener("blur", drop);
    if (paper || talking) drop();
    else apply();
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      window.removeEventListener("mousedown", mouse);
      window.removeEventListener("mouseup", mouse);
      window.removeEventListener("mousemove", move);
      window.removeEventListener("blur", drop);
    };
  }, [playing, session, host, film, mode, paper, talking, turnTo, potion]);
  // The arrow keys turn the view, for playing without a mouse.
  const turning = useRef([0, 0]);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      const [x, y] = turning.current;
      if (x || y) session.adventure?.turn(x * 14, y * 8);
    }, 16);
    return () => clearInterval(t);
  }, [playing, session]);

  // ---- Looking about by dragging, with a finger or a mouse that is not captured ----
  const drag = useRef<{ id: number; x: number; y: number; moved: number } | null>(null);
  const grab = (e: Touch) => {
    if (film) return;
    if (e.pointerType === "mouse" && e.button !== 0) {
      // With a free cursor the other buttons do what they do when the mouse is held.
      if (locked) return;
      const a = session.adventure;
      e.currentTarget.setPointerCapture(e.pointerId);
      if (e.button === 1) a?.toggleLock();
      else if (mode === "ship") a?.fire("starboard");
      else if (a) a.keys.block = true;
      return;
    }
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const slide = (e: Touch) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || locked) return;
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
    d.moved += Math.abs(dx) + Math.abs(dy);
    session.adventure?.turn(dx * (e.pointerType === "touch" ? 1.9 : 1.2), dy * (e.pointerType === "touch" ? 1.5 : 1.2));
    d.x = e.clientX;
    d.y = e.clientY;
  };
  const up = (e: Touch) => {
    if (e.pointerType === "mouse" && e.button === 2 && !locked && session.adventure) session.adventure.keys.block = false;
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved >= 6 || e.pointerType !== "mouse" || e.button !== 0 || locked) return;
    // A plain click strikes. Whoever prefers it can have the click take hold of the mouse instead.
    if (settings.capture) return void Promise.resolve(host.current?.requestPointerLock?.()).catch(() => {});
    if (mode === "ship") session.adventure?.fire("port");
    else session.adventure?.slash(e.shiftKey);
  };

  if (stage === "failed")
    return (
      <div className="p-wait">
        <h2>The sea will not draw itself</h2>
        <p>This browser could not show the 3D world. The Light setting asks less of your device, and closing other tabs can help.</p>
        <div className="p-row">
          <button type="button" className="p-btn" onClick={onLight}>
            Try the Light setting
          </button>
          <button type="button" className="p-btn p-btn--plain" onClick={() => onLeave()}>
            Back to the harbour
          </button>
        </div>
      </div>
    );
  if (stage === "closed")
    return (
      <div className="p-wait">
        <h2>Ashore again</h2>
        <p role="alert">{view.why}</p>
        <button type="button" className="p-btn" onClick={() => onLeave()}>
          Back to the harbour
        </button>
      </div>
    );
  if (stage === "loading")
    return (
      <div className="p-wait p-wait--load">
        <img src="/pirates.jpg" alt="" />
        <div role="status">
          <h2>{save && save.xp > 0 ? "Returning to the islands" : "Raising anchor"}</h2>
          <p>{view.load.what}</p>
          <i className="p-rope">
            <b style={{ scale: `${view.load.done} 1` }} />
          </i>
        </div>
      </div>
    );

  return (
    <div className={`p-table ${touch ? "is-touch" : ""} ${film ? "is-film" : ""} ${locked ? "is-locked" : ""} ${hud?.capturing ? "is-capturing-page" : ""}`}>
      <div className="p-look" onPointerDown={grab} onPointerMove={slide} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()} onWheel={(e) => session.adventure?.zoom(e.deltaY * 0.004)} />
      <div className="p-bars" aria-hidden="true" />
      <Hud session={session} view={view} touch={touch} tracked={tracked} onPotion={potion} onShip={(side) => session.adventure?.fire(side)} />
      {film ? (
        <button type="button" className="p-skip" onClick={() => session.adventure?.skip()}>
          {hud?.title?.talk ? "Next" : "Skip"}
        </button>
      ) : (
        <>
          <div className="p-tools">
            <button type="button" className="p-tool p-tool--menu" onClick={() => setOpen("pause")} aria-label="Menu and settings">
              <Cog size={24} />
              <span aria-hidden="true">Menu</span>
            </button>
            <button type="button" className="p-tool" aria-pressed={!settings.mute} onClick={() => onSettings({ ...settings, mute: !settings.mute })} aria-label="Sound">
              {settings.mute ? <SoundOff size={20} /> : <SoundOn size={20} />}
            </button>
            <button type="button" className="p-tool" onClick={toggle} aria-label={full ? "Leave full screen" : "Full screen"}>
              {full ? <Shrink size={20} /> : <Expand size={20} />}
            </button>
            {view.room && !view.room.solo ? (
              <button type="button" className="p-tool" onClick={() => setTalking(true)} aria-label="Speak to the crew">
                <Quill2 />
              </button>
            ) : null}
          </div>
          {touch && !paper && !view.slain ? <TouchControls session={session} ship={mode === "ship"} lock={Boolean(hud?.lock)} lefty={settings.lefty} size={settings.controls} /> : null}
          <Chat view={view} open={talking} onClose={() => setTalking(false)} send={(text) => session.send({ t: "chat", text })} />
          {!touch && !locked && !paper && !view.slain && !hud?.capturing ? <p className="p-hint">{settings.capture ? "Click to look with the mouse" : "Drag to look round"}. WASD to move, {mode === "ship" ? "Q and R to fire" : settings.capture ? "click or F to strike" : "click to strike"}. Press P for the menu.</p> : null}
        </>
      )}
      {view.slain ? <Slain session={session} slain={view.slain} sea={mode === "ship"} /> : null}
      {view.puzzle ? <CaptureView key={view.puzzle.puzzle.id} session={session} state={view.puzzle} /> : null}
      {view.speech ? <SpeechSheet key={view.speech.npc} session={session} speech={view.speech} /> : null}
      {view.shop && save ? <ShopSheet session={session} npc={view.shop} save={save} hull={hud?.hull ?? 100} /> : null}
      {view.choice && !film && !hud?.capturing ? <ChoiceSheet key={view.choice} session={session} id={view.choice} /> : null}
      {view.station && save && hud ? <ShipSheet session={session} save={save} tab={view.station} hull={hud.hull} /> : null}
      {view.letter ? <LetterSheet session={session} text={view.letter} /> : null}
      {view.victory && save ? <Victory session={session} save={save} /> : null}
      {open === "pause" ? (
        <Sheet title={view.room?.solo ? "Menu" : (view.room?.name ?? "Menu")} onClose={() => setOpen(null)} kind="p-pause">
          <p className="p-kind">{view.room?.solo ? "The islands do not stop for you, so rest somewhere quiet." : `Crew code ${view.room?.code}. The game goes on while this is open.`}</p>
          <div className="p-quick">
            <Switch label="Sound" on={!settings.mute} onTurn={(on) => onSettings({ ...settings, mute: !on })} />
            <Slider label="Volume" value={settings.master} onSlide={(master) => onSettings({ ...settings, master, mute: false })} />
            <Switch label="Full screen" on={full} onTurn={() => void toggle()} />
          </div>
          <nav className="p-menu" aria-label="Menu">
            <button type="button" autoFocus onClick={() => setOpen(null)}>
              Carry on
            </button>
            <button type="button" onClick={() => setOpen("book")}>
              Captain’s book
            </button>
            {view.room && !view.room.solo ? (
              <button type="button" onClick={() => setOpen("crew")}>
                Crew
              </button>
            ) : null}
            <button type="button" onClick={() => setOpen("settings")}>
              All settings
            </button>
            <button type="button" onClick={() => setOpen("help")}>
              Controls
            </button>
            <button
              type="button"
              onClick={() => {
                session.leave();
                onLeave();
              }}
            >
              Save and exit the game
            </button>
          </nav>
        </Sheet>
      ) : null}
      {open === "book" && save && hud ? (
        <Sheet title="Captain’s book" hideTitle onClose={() => setOpen(null)} kind="p-sheet--wide">
          <Book
            save={save}
            name={hud.crew.find((c) => c.you)?.name ?? "You"}
            tab={tab}
            onTab={setTab}
            tracked={tracked}
            onTrack={setPicked}
            onIsland={(island) => {
              session.send({ t: "passage", island });
              setOpen(null);
            }}
            live={{ me: hud, crew: hud.crew, raiders: hud.raiders, use: (i: Item) => session.send(i.kind === "potion" ? { t: "drink", item: i.id } : { t: "equip", item: i.id }) }}
          />
        </Sheet>
      ) : null}
      {open === "settings" && save ? (
        <Sheet title="Settings" onClose={() => setOpen(null)}>
          <SettingsForm settings={settings} onChange={onSettings} save={save} onPrefs={(p) => session.send({ t: "prefs", ...p })} chosen={session.adventure?.chosen} />
        </Sheet>
      ) : null}
      {open === "help" ? (
        <Sheet title="Controls" onClose={() => setOpen(null)}>
          <Controls />
        </Sheet>
      ) : null}
      {open === "crew" && view.room ? (
        <Sheet title={view.room.name} onClose={() => setOpen(null)}>
          <Invite code={view.room.code} />
          <h3>On board</h3>
          <ul className="p-list">
            {hud?.crew.map((c) => (
              <li key={c.id}>
                <span>
                  {c.name}
                  {c.you ? " (you)" : ""}
                </span>
                <span>{c.away ? "Reconnecting" : c.mode === "ship" ? "At sea" : "Ashore"}</span>
              </li>
            ))}
          </ul>
          <p className="p-kind">
            {view.room.open ? "Anyone can join from the crew list." : "Only people with the code can join."} {view.room.pvp ? "Duels are on: crewmates can hurt each other." : "Duels are off."} Your line takes {view.delay} ms.
          </p>
        </Sheet>
      ) : null}
    </div>
  );
}

export function Invite({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}/pirates?crew=${code}`;
  return (
    <div className="p-invite">
      <p>Crew code</p>
      <p className="p-code">{code}</p>
      <button
        type="button"
        className="p-btn p-btn--small"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link);
            setCopied(true);
          } catch {
            prompt("Copy this link", link);
          }
        }}
      >
        <Crew size={18} /> {copied ? "Link copied" : "Copy the invitation link"}
      </button>
    </div>
  );
}

export function Controls() {
  const rows: [string, string, string][] = [
    ["Move", "W A S D", "Left thumb"],
    ["Look around", "Drag with the mouse, or arrow keys", "Drag the picture"],
    ["Run", "Hold Shift", "Push the stick to its edge"],
    ["Jump", "Space", "Jump"],
    ["Quick strike. Lean left, right or forwards for a different cut", "Left click, or F", "Sword"],
    ["Heavy strike, which breaks a guard", "R, or Shift and left click", "Large sword"],
    ["Keep an enemy in view", "T, or middle click", "Target"],
    ["Climb a ladder", "Walk into it", "Push towards it"],
    ["Block, or parry just before a blow lands", "Hold right click, or V", "Hold the shield"],
    ["Dodge", "Q", "Dodge"],
    ["Speak, open, pick up, board", "E", "Tap the label"],
    ["Drink a tonic or an elixir", "1 and 2", "Tap the flask"],
    ["At sea: board a crippled ship, drop anchor, land", "E", "Tap the label"],
    ["At sea: look from the wheel or from afar", "Mouse wheel", "Pinch is not needed; the view follows"],
    ["At sea: sails and rudder", "W S, A D", "Left thumb"],
    ["At sea: fire port or starboard", "Q and R, or the mouse buttons", "Tap a cannon"],
    ["Chart, quests, satchel, words", "M, J, I, K", "Pause, then Captain’s book"],
    ["Speak to the crew", "Enter", "Speech button"],
    ["Menu, sound, settings and exit", "P, Esc, or the Menu button", "Menu button"],
  ];
  return (
    <table className="p-table-plain">
      <thead>
        <tr>
          <th scope="col">To</th>
          <th scope="col">Keyboard and mouse</th>
          <th scope="col">Touch</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r[0]}>
            <th scope="row">{r[0]}</th>
            <td>{r[1]}</td>
            <td>{r[2]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Chat({ view, open, onClose, send }: { view: import("../client/session").View; open: boolean; onClose: () => void; send: (text: string) => void }) {
  const [text, setText] = useState("");
  const [fresh, setFresh] = useState(true);
  const last = view.chat.at(-1)?.id;
  useEffect(() => {
    setFresh(true);
    const t = setTimeout(() => setFresh(false), 9000);
    return () => clearTimeout(t);
  }, [last]);
  if (view.room?.solo && !open) return null;
  const say = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) send(text);
    setText("");
    onClose();
  };
  return (
    <div className={`p-chat ${open ? "is-open" : ""}`}>
      {open || fresh ? (
        <ul aria-live="polite" aria-label="Messages">
          {view.chat.slice(open ? -9 : -4).map((l) => (
            <li key={l.id} className={l.system ? "is-system" : ""}>
              {l.system ? null : <b>{l.from}: </b>}
              {l.text}
            </li>
          ))}
        </ul>
      ) : null}
      {open ? (
        <form onSubmit={say}>
          <label>
            <span className="p-hidden">Say something to the crew</span>
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={140} autoFocus placeholder="Say something" autoComplete="off" onKeyDown={(e) => e.key === "Escape" && onClose()} onBlur={() => !text && onClose()} />
          </label>
          <button type="submit" className="p-btn p-btn--small">
            Say it
          </button>
        </form>
      ) : null}
    </div>
  );
}

function TouchControls({ session, ship, lock, lefty, size }: { session: Session; ship: boolean; lock: boolean; lefty: boolean; size: number }) {
  const base = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState<[number, number]>([0, 0]);
  const finger = useRef<number | null>(null);
  const move = (e: Touch) => {
    if (finger.current !== e.pointerId) return;
    const r = base.current!.getBoundingClientRect();
    let x = (e.clientX - r.left - r.width / 2) / (r.width * 0.36);
    let y = (e.clientY - r.top - r.height / 2) / (r.height * 0.36);
    const l = Math.hypot(x, y);
    if (l > 1) [x, y] = [x / l, y / l];
    setKnob([x, y]);
    const a = session.adventure;
    if (a) Object.assign(a.keys, { forward: -y, side: x, sprint: l > 1.12 });
  };
  const end = () => {
    finger.current = null;
    setKnob([0, 0]);
    if (session.adventure) Object.assign(session.adventure.keys, { forward: 0, side: 0, sprint: false });
  };
  useEffect(
    () => () => {
      if (session.adventure) Object.assign(session.adventure.keys, { forward: 0, side: 0, sprint: false, block: false });
    },
    [session],
  );
  const act = (run: () => void) => ({
    onPointerDown: (e: Touch) => {
      e.preventDefault();
      run();
    },
  });
  const block = (on: boolean) => () => session.adventure && (session.adventure.keys.block = on);
  return (
    <div className={`p-touch ${lefty ? "is-lefty" : ""}`} style={{ "--size": size } as React.CSSProperties}>
      <div
        ref={base}
        className="p-stick"
        aria-hidden="true"
        onPointerDown={(e) => {
          finger.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <i style={{ translate: `${knob[0] * 2.4}rem ${knob[1] * 2.4}rem` }} />
      </div>
      {ship ? null : (
        <div className="p-pad">
          <button type="button" className="p-key p-key--strike" aria-label="Strike" {...act(() => session.adventure?.slash())}>
            <Cutlass size={34} />
          </button>
          <button type="button" className="p-key p-key--heavy" aria-label="Heavy strike" {...act(() => session.adventure?.slash(true))}>
            <Heavy size={28} />
          </button>
          <button type="button" className="p-key p-key--lock" aria-label="Keep an enemy in view" aria-pressed={lock} {...act(() => session.adventure?.toggleLock())}>
            <Target size={22} />
          </button>
          <button type="button" className="p-key p-key--block" aria-label="Block" onPointerDown={block(true)} onPointerUp={block(false)} onPointerCancel={block(false)} onPointerLeave={block(false)}>
            <Shield size={26} />
          </button>
          <button type="button" className="p-key p-key--dodge" aria-label="Dodge" {...act(() => session.adventure?.roll())}>
            <Dodge size={26} />
          </button>
          <button type="button" className="p-key p-key--jump" aria-label="Jump" {...act(() => session.adventure?.jump())}>
            <Leap size={26} />
          </button>
        </div>
      )}
    </div>
  );
}
