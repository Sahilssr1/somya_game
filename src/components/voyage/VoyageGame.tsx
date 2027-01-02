"use client";
import { Switch } from "../game/GameMenu";
import Image from "next/image";
import Link from "next/link";
import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "@/lib/client";
import { SOMYA_LINKS } from "@/lib/site";
import { setSound, useSoundSetting } from "@/lib/sound";
import type { Achievement, Solution } from "@/lib/types";
import type { Hud, Voyage } from "@/voyage/game";
import { ISLANDS } from "@/voyage/islands-data";
import { type Choice, savedChoice, saveChoice } from "@/voyage/quality";
import { SolutionCard } from "../game/Result";
import { useFullscreen } from "../Fullscreen";
import { Expand, Gear, Shrink, SoundOff, SoundOn } from "../icons";
import { usePlayer } from "../player";
import { WordPanel } from "./WordPanel";

interface Progress {
  island: number;
  treasures: { island: number; solution: Solution }[];
  unlocked: Achievement[];
}
type Stage = "idle" | "loading" | "ready" | "failed";
const CHOICES: { value: Choice; label: string; text: string }[] = [
  { value: "auto", label: "Automatic", text: "Picks a level for this device" },
  { value: "low", label: "Light", text: "Older phones and laptops" },
  { value: "medium", label: "Standard", text: "Shadows, sunbeams and focus" },
  { value: "high", label: "Cinematic", text: "Reflections and full detail, for strong desktops" },
];

function Compass({ hud }: { hud: Hud }) {
  const at = (deg: number) => `${50 + Math.max(-47, Math.min(47, deg * 0.52))}%`;
  return (
    <div className="v-compass" role="img" aria-label={hud.goal ? `${hud.goal}, ${hud.distance} metres, ${Math.abs(Math.round(hud.bearing))} degrees to ${hud.bearing < 0 ? "port" : "starboard"}` : "Open sea"}>
      <i className="v-compass__bow" />
      {hud.goal ? <i className="v-compass__goal" style={{ left: at(hud.bearing) }} /> : null}
      {hud.foe ? <i className="v-compass__foe" style={{ left: at(hud.foe.bearing) }} /> : null}
      <p>
        {hud.goal ? (
          <>
            {hud.goal} <span>{hud.distance} m</span>
          </>
        ) : (
          "Open sea"
        )}
      </p>
    </div>
  );
}

function Pips({ label, value, of }: { label: string; value: number; of: number }) {
  return (
    <div className="v-pips" role="img" aria-label={`${label}: ${value} of ${of}`}>
      <span>{label}</span>
      {Array.from({ length: of }, (_, i) => (
        <i key={i} className={i < value ? "on" : ""} />
      ))}
    </div>
  );
}

export function VoyageGame() {
  const root = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const voyage = useRef<Voyage | null>(null);
  const settings = useRef<HTMLDialogElement>(null);
  const [stage, setStage] = useState<Stage>("idle");
  const [load, setLoad] = useState({ done: 0, what: "" });
  const [hud, setHud] = useState<Hud | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [treasure, setTreasure] = useState<{ solution: Solution; unlocked: Achievement[] } | null>(null);
  const [error, setError] = useState("");
  const [choice, setChoice] = useState<Choice>("auto");
  const [playing, setPlaying] = useState(false);
  /** Which lessons are still to be shown. Each appears once, when it is first needed. */
  const [lessons, setLessons] = useState({ sail: true, battle: true, duel: true });
  const [calm, setCalm] = useState(false);
  const { on: full, toggle } = useFullscreen(root);
  const sound = useSoundSetting();
  const { refresh } = usePlayer();

  useEffect(() => {
    setChoice(savedChoice());
    api<Progress>("voyage")
      .then(setProgress)
      .catch(() => setProgress({ island: 0, treasures: [], unlocked: [] }));
  }, []);
  useEffect(() => voyage.current?.sound.set(sound), [sound, stage]);

  const open = useCallback(async (quality: Choice, island: number) => {
    voyage.current?.dispose();
    voyage.current = null;
    setHud(null);
    setTreasure(null);
    setStage("loading");
    setLoad({ done: 0, what: "Opening the chart" });
    try {
      const { Voyage: Game } = await import("@/voyage/game");
      const game = new Game(view.current!, quality, island, setHud, () => setStage("failed"));
      voyage.current = game;
      if (new URLSearchParams(location.search).has("test")) (window as unknown as { voyage: Voyage }).voyage = game;
      await game.build((done, what) => setLoad({ done, what }));
      setStage("ready");
    } catch (e) {
      console.warn("The voyage could not start.", e);
      voyage.current?.dispose();
      voyage.current = null;
      setStage("failed");
    }
  }, []);
  // Build the world as soon as the saved progress is known, so that it is ready behind the title.
  const started = useRef(false);
  useEffect(() => {
    if (!progress || started.current) return;
    started.current = true;
    void open(savedChoice(), progress.island);
  }, [progress, open]);
  useEffect(
    () => () => {
      voyage.current?.dispose();
      voyage.current = null;
      started.current = false;
      document.documentElement.classList.remove("has-voyage");
    },
    [],
  );
  useEffect(() => {
    document.documentElement.classList.toggle("has-voyage", playing);
  }, [playing]);

  const begin = () => {
    voyage.current?.sound.set(sound);
    voyage.current?.begin();
    setPlaying(true);
    setLessons((l) => ({ ...l, sail: progress?.island === 0 }));
  };

  // ---- Keyboard ----
  const phase = hud?.phase;
  const cinematic = hud?.cinematic ?? false;
  useEffect(() => {
    if (!playing) return;
    const names: Record<string, keyof Voyage["keys"]> = { a: "left", arrowleft: "left", d: "right", arrowright: "right", w: "up", arrowup: "up", s: "down", arrowdown: "down" };
    const key = (e: KeyboardEvent) => {
      const game = voyage.current;
      const k = e.key.toLowerCase();
      const down = e.type === "keydown";
      if (!game || e.ctrlKey || e.metaKey || (e.target as HTMLElement).closest("dialog, input, select, .v-word")) return;
      if (names[k]) {
        if (phase === "duel") {
          if (down && !e.repeat && names[k] === "down") game.act("parry");
        } else game.keys[names[k]] = down;
        if (k.startsWith("arrow") && phase !== "puzzle") e.preventDefault();
        return;
      }
      if (!down || e.repeat) return;
      if (k === "f") void toggle();
      else if (cinematic && (k === " " || k === "enter") && !(e.target as HTMLElement).closest("button")) {
        e.preventDefault();
        game.skip();
      } else if (phase === "battle" && (k === "q" || k === "e")) game.fire(k === "q" ? "port" : "starboard");
      else if (phase === "duel" && (k === " " || k === "q")) {
        e.preventDefault();
        game.act(k === " " ? "strike" : "parry");
      }
    };
    const release = () => voyage.current && Object.assign(voyage.current.keys, { left: false, right: false, up: false, down: false });
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      window.removeEventListener("blur", release);
      release();
    };
  }, [playing, phase, cinematic, toggle]);

  // Panels cover part of the scene: let the camera frame the rest.
  const panel = phase === "puzzle" || Boolean(treasure) || (phase === "finale" && hud?.resting);
  useEffect(() => {
    const element = panel ? root.current?.querySelector<HTMLElement>(".v-word, .v-treasure") : null;
    if (!element) return voyage.current?.setCover(0, 0);
    const measure = () => {
      const full = root.current!;
      const wide = element.offsetWidth > full.clientWidth * 0.9;
      const x = wide ? 0 : element.offsetWidth / full.clientWidth;
      voyage.current?.setCover(x, wide ? Math.min(0.85, element.offsetHeight / full.clientHeight) : 0);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, [panel, phase, hud?.resting]);

  // The duel's advice goes once the first blow has landed.
  const landed = hud?.duel ? hud.duel.foe < 3 : false;
  useEffect(() => {
    if (landed) setLessons((l) => ({ ...l, duel: false }));
  }, [landed]);

  const hold = (name: keyof Voyage["keys"]) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      if (voyage.current) voyage.current.keys[name] = true;
    },
    onPointerUp: () => voyage.current && (voyage.current.keys[name] = false),
    onPointerCancel: () => voyage.current && (voyage.current.keys[name] = false),
    onContextMenu: (e: { preventDefault(): void }) => e.preventDefault(),
  });
  const drag = useRef<{ x: number; y: number } | null>(null);

  const solved = useCallback(
    async (session: { id: string; result?: { solution: Solution | null } }) => {
      const game = voyage.current;
      if (!game) return;
      const island = game.hud.island;
      const solution = session.result!.solution!;
      game.solved();
      const claim = async (tries: number): Promise<void> => {
        try {
          const after = await api<Progress>("voyage", { body: { island, sessionId: session.id } });
          setProgress(after);
          setTreasure({ solution, unlocked: after.unlocked });
          setError("");
        } catch (e) {
          if ((e as ApiError).status === 0 && tries > 0) {
            await new Promise((r) => setTimeout(r, 2000));
            return claim(tries - 1);
          }
          setTreasure({ solution, unlocked: [] });
          setError(`${(e as Error).message} Your place may not be saved.`);
        }
      };
      await claim(3);
      void refresh();
    },
    [refresh],
  );
  const onward = () => {
    setTreasure(null);
    voyage.current?.onward();
    view.current?.closest<HTMLElement>(".voyage")?.focus({ preventScroll: true });
  };
  const restart = async () => {
    if (progress?.island && !confirm("Start the voyage again from the first island? Your achievements stay.")) return;
    settings.current?.close();
    const after = progress?.island ? await api<Progress>("voyage", { method: "DELETE" }).catch(() => null) : progress;
    if (!after) return setError("We could not reach the game. Try again in a moment.");
    setProgress(after);
    setPlaying(false);
    void open(choice, 0);
  };
  const pick = (value: Choice) => {
    setChoice(value);
    saveChoice(value);
  };
  const apply = () => {
    settings.current?.close();
    setPlaying(false);
    void open(choice, progress?.island ?? 0);
  };

  const island = hud ? ISLANDS[Math.min(hud.island, ISLANDS.length - 1)] : ISLANDS[0];
  const sailing = playing && !cinematic && (phase === "sail" || phase === "battle");
  const title = stage !== "failed" && !playing;
  const count = progress?.island ?? 0;
  return (
    <div
      ref={root}
      tabIndex={-1}
      className={`voyage ${playing ? "is-playing" : ""} ${cinematic && playing ? "is-cinematic" : ""} ${phase === "puzzle" ? "is-puzzle" : ""}`}
    >
      <div
        ref={view}
        className="voyage__view"
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          voyage.current?.pan(e.clientX - drag.current.x, e.clientY - drag.current.y);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      />
      <div className="v-bars" aria-hidden="true" />

      <div className="v-tools">
        <button type="button" className="v-tool" onClick={() => setSound(!sound)} aria-pressed={sound} aria-label="Sound">
          {sound ? <SoundOn /> : <SoundOff />}
        </button>
        <button
          type="button"
          className="v-tool v-tool--menu"
          aria-label="Menu and settings"
          onClick={() => {
            voyage.current?.setPaused(true);
            settings.current?.showModal();
          }}
        >
          <Gear />
          <span aria-hidden="true">Menu</span>
        </button>
        <button type="button" className="v-tool" onClick={toggle} aria-label={full ? "Leave full screen" : "Full screen"}>
          {full ? <Shrink /> : <Expand />}
        </button>
      </div>

      {title ? (
        <div className="v-title">
          <div>
            <h1>The Lost Lexicon</h1>
            <p>Five islands each hold a word that was torn from a great book. Sail to them, fight off the Red Errata, and bring the words home.</p>
            {stage === "ready" ? (
              <div className="button-row">
                <button type="button" className="btn btn--gold btn--large" onClick={begin}>
                  {count === 0 ? "Set sail" : count < ISLANDS.length ? `Sail on to ${ISLANDS[count].name}` : "Sail the free seas"}
                </button>
                {count > 0 ? (
                  <button type="button" className="btn btn--on-navy btn--large" onClick={restart}>
                    Start again
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="v-load" role="progressbar" aria-label="Building the world" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(load.done * 100)}>
                <span>{load.what || "Opening the chart"}</span>
                <i style={{ scale: `${load.done} 1` }} />
              </div>
            )}
            {progress?.treasures.length ? (
              <p className="v-found">
                Words found: {progress.treasures.map((t) => t.solution.answer).join(", ")}
              </p>
            ) : null}
          </div>
          <a href={SOMYA_LINKS.home} className="v-credit">
            <Image src="/brand/somya-logo-light.webp" alt="Somya Translators" width={560} height={86} sizes="150px" />
          </a>
        </div>
      ) : null}

      {stage === "failed" ? (
        <div className="v-title v-title--plain">
          <div>
            <h1>The Lost Lexicon</h1>
            <p role="alert">This device could not draw the world. Try the light setting, or play the daily puzzles, which run anywhere.</p>
            <div className="button-row">
              <button
                type="button"
                className="btn btn--gold"
                onClick={() => {
                  pick("low");
                  void open("low", count);
                }}
              >
                Try the light setting
              </button>
              <Link className="btn btn--on-navy" href="/">
                Daily puzzles
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      {playing && hud ? (
        <>
          {hud.title ? (
            <div className="v-card" key={hud.title.main} role="status">
              {hud.title.kicker ? <p>{hud.title.kicker}</p> : null}
              <h2>{hud.title.main}</h2>
              {hud.title.line ? <p>{hud.title.line}</p> : null}
            </div>
          ) : null}
          {hud.caption ? (
            <p className="v-caption" key={hud.caption} role="status">
              {hud.caption}
            </p>
          ) : null}
          {cinematic ? (
            <button type="button" className="v-skip" onClick={() => voyage.current?.skip()}>
              Skip
            </button>
          ) : null}

          {sailing ? (
            <>
              <Compass hud={hud} />
              <div className="v-status">
                <div className="v-meter" role="meter" aria-label="Hull" aria-valuemin={0} aria-valuemax={100} aria-valuenow={hud.hull}>
                  <span>Hull</span>
                  <i>
                    <b style={{ scale: `${hud.hull / 100} 1` }} />
                  </i>
                </div>
                {hud.foe ? (
                  <div className="v-meter v-meter--foe" role="meter" aria-label={hud.foe.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={hud.foe.hull}>
                    <span>{hud.foe.name}</span>
                    <i>
                      <b style={{ scale: `${hud.foe.hull / 100} 1` }} />
                    </i>
                  </div>
                ) : null}
              </div>
              {hud.slow && !calm && !lessons.sail && phase === "sail" ? (
                <div className="v-help">
                  <p>This device is struggling with the graphics.</p>
                  <button
                    type="button"
                    className="v-skip v-skip--inline"
                    onClick={() => {
                      pick("low");
                      setPlaying(false);
                      void open("low", progress?.island ?? 0);
                    }}
                  >
                    Use light graphics
                  </button>
                  <button type="button" className="v-skip v-skip--inline" onClick={() => setCalm(true)}>
                    Keep these
                  </button>
                </div>
              ) : null}
              {phase === "battle" && lessons.battle ? (
                <div className="v-help">
                  <p>Bring the red sails abeam, on your left or right, and fire that side. Close range hits hardest.</p>
                  <button type="button" className="v-skip v-skip--inline" onClick={() => setLessons((l) => ({ ...l, battle: false }))}>
                    Got it
                  </button>
                </div>
              ) : null}
              {phase === "sail" && lessons.sail ? (
                <div className="v-help">
                  <p className="v-help__keys">
                    <kbd>W</kbd> <kbd>S</kbd> set and trim sail, <kbd>A</kbd> <kbd>D</kbd> steer, drag to look around. Follow the gold mark.
                  </p>
                  <p className="v-help__touch">Hold the wheel buttons to steer and the sail buttons for speed. Follow the gold mark.</p>
                  <button type="button" className="v-skip v-skip--inline" onClick={() => setLessons((l) => ({ ...l, sail: false }))}>
                    Got it
                  </button>
                </div>
              ) : null}
              <div className="v-helm">
                <button type="button" className="v-pad" aria-label="Steer to port" {...hold("left")}>
                  ◀
                </button>
                <button type="button" className="v-pad" aria-label="Steer to starboard" {...hold("right")}>
                  ▶
                </button>
              </div>
              <div className="v-sails">
                <button type="button" className="v-pad" aria-label="More sail" {...hold("up")}>
                  ▲
                </button>
                <span className="v-sails__gauge" aria-hidden="true">
                  <i style={{ scale: `1 ${hud.throttle}` }} />
                </span>
                <button type="button" className="v-pad" aria-label="Less sail" {...hold("down")}>
                  ▼
                </button>
              </div>
              {phase === "battle" ? (
                <div className="v-guns">
                  {(["port", "starboard"] as const).map((side) => (
                    <button key={side} type="button" className="v-gun" disabled={hud.reload[side] > 0} onClick={() => voyage.current?.fire(side)}>
                      <i style={{ scale: `${1 - hud.reload[side]} 1` }} />
                      <span>
                        Fire {side} <kbd>{side === "port" ? "Q" : "E"}</kbd>
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}

          {phase === "duel" && hud.duel && !cinematic ? (
            <div className="v-duel">
              <div className="v-duel__top">
                <Pips label="You" value={hud.duel.you} of={4} />
                <Pips label="Vellum" value={hud.duel.foe} of={3} />
              </div>
              <p className={`v-cue v-cue--${hud.duel.cue}`} role="status">
                {hud.duel.cue === "parry" ? "Parry!" : hud.duel.cue === "strike" ? "Strike!" : lessons.duel ? "Parry when he swings, then strike" : "Watch the blade"}
              </p>
              <div className="v-duel__acts">
                <button type="button" className="v-gun" onPointerDown={() => voyage.current?.act("parry")} onClick={(e) => e.detail === 0 && voyage.current?.act("parry")}>
                  <span>
                    Parry <kbd>Q</kbd>
                  </span>
                </button>
                <button type="button" className="v-gun" onPointerDown={() => voyage.current?.act("strike")} onClick={(e) => e.detail === 0 && voyage.current?.act("strike")}>
                  <span>
                    Strike <kbd>Space</kbd>
                  </span>
                </button>
              </div>
            </div>
          ) : null}

          {phase === "puzzle" ? <WordPanel key={island.id} island={island.name} difficulty={island.difficulty} onSolved={solved} /> : null}

          {phase === "reward" && hud.resting && treasure ? (
            <section className="v-treasure" aria-label={island.treasure}>
              <h2>{island.treasure}</h2>
              <SolutionCard solution={treasure.solution} />
              {treasure.unlocked.map((a) => (
                <p key={a.key} className="v-medal">
                  <span className="medal">{a.glyph}</span>
                  <span>
                    <b>{a.name}</b> {a.description}
                  </span>
                </p>
              ))}
              {error ? (
                <p className="field-error" role="alert">
                  {error}
                </p>
              ) : null}
              <button type="button" className="btn btn--gold btn--large" onClick={onward}>
                {hud.island < ISLANDS.length - 1 ? `Sail on to ${ISLANDS[hud.island + 1].name}` : "Bring the book home"}
              </button>
            </section>
          ) : null}

          {phase === "finale" && hud.resting ? (
            <section className="v-treasure" aria-label="The end">
              <h2>Five words, home again</h2>
              <ul className="v-words">
                {progress?.treasures.map((t) => (
                  <li key={t.island}>
                    <b>{t.solution.answer}</b>
                    <span>{t.solution.original}</span>
                    <small>{t.solution.language}</small>
                  </li>
                ))}
              </ul>
              <p>
                Words cross oceans every day. At{" "}
                <a className="text-link" href={SOMYA_LINKS.home}>
                  Somya Translators
                </a>
                , people make sure they arrive whole.
              </p>
              <div className="button-row">
                <Link className="btn btn--gold" href="/">
                  Today's puzzles
                </Link>
                <button type="button" className="btn btn--on-navy" onClick={restart}>
                  Sail again
                </button>
              </div>
            </section>
          ) : null}
        </>
      ) : null}

      <dialog
        ref={settings}
        className="sheet"
        aria-labelledby="v-settings"
        onClose={() => voyage.current?.setPaused(false)}
        onClick={(e) => e.target === e.currentTarget && settings.current?.close()}
      >
        <div className="sheet__body">
          <h2 id="v-settings">Menu</h2>
          <div className="switches">
            <Switch label="Sound" on={sound} onTurn={setSound} />
            <Switch label="Full screen" on={full} onTurn={() => void toggle()} />
          </div>
          <div className="button-row">
            <button type="button" className="btn btn--primary" onClick={() => settings.current?.close()}>
              Back to the game
            </button>
            <Link className="btn btn--line" href="/">
              Save and exit
            </Link>
          </div>
          <fieldset className="v-quality">
            <legend>Graphics</legend>
            {CHOICES.map((c) => (
              <label key={c.value}>
                <input type="radio" name="quality" checked={choice === c.value} onChange={() => pick(c.value)} />
                <span>
                  <b>{c.label}</b>
                  {c.text}
                  {c.value === "auto" && choice === "auto" && hud ? `, now ${CHOICES.find((x) => x.value === hud.level)!.label.toLowerCase()}` : ""}
                </span>
              </label>
            ))}
          </fieldset>
          <p className="fine">Changing the graphics rebuilds the world and returns to your last island.</p>
          <div className="button-row">
            <button type="button" className="btn btn--line" onClick={apply}>
              Apply graphics
            </button>
          </div>
          <div className="button-row">
            {count > 0 ? (
              <button type="button" className="text-link" onClick={restart}>
                Restart the voyage
              </button>
            ) : null}
          </div>
        </div>
      </dialog>
    </div>
  );
}
