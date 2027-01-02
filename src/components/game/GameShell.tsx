"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatDay } from "@/lib/calendar";
import { ApiError, api } from "@/lib/client";
import { DIFFICULTY_INFO, MODE_INFO } from "@/lib/modes";
import { play } from "@/lib/sound";
import { DIFFICULTIES, type DetectiveView, type Difficulty, type ExplorerView, type Kind, type LostView, type Mode, type Move, type SessionView, type WordView } from "@/lib/types";
import { ArrowRight, Help } from "../icons";
import { FullscreenButton } from "../Fullscreen";
import { Level, LoadError } from "../ui";
import { DetectiveGame } from "./DetectiveGame";
import { ExplorerGame } from "./ExplorerGame";
import { GameMenu } from "./GameMenu";
import { LostGame } from "./LostGame";
import { Result } from "./Result";
import { FLIP, WordGame } from "./WordGame";

interface Props {
  mode: Mode;
  kind: Kind;
  day?: string;
  level?: Difficulty;
}

export function GameShell({ mode, kind, day, level }: Props) {
  const info = MODE_INFO[mode];
  const [session, setSession] = useState<SessionView | null>(null);
  const [phase, setPhase] = useState<"loading" | "intro" | "playing">("loading");
  const [error, setError] = useState<{ message: string; fatal: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [spoken, setSpoken] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty>(level ?? "medium");
  /** The result waits until the last tiles have turned over. */
  const [showResult, setShowResult] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const help = useRef<HTMLDialogElement>(null);
  const resultBox = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);

  const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const say = useCallback((text: string) => {
    setMessage("");
    requestAnimationFrame(() => setMessage(text));
  }, []);
  const tell = useCallback((text: string) => {
    setSpoken("");
    requestAnimationFrame(() => setSpoken(text));
  }, []);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(""), 4000);
    return () => clearTimeout(t);
  }, [message]);

  const show = useCallback((s: SessionView) => {
    setSession(s);
    setPhase("playing");
    setShowResult(s.status !== "active");
  }, []);

  const look = useCallback(async () => {
    setError(null);
    setPhase("loading");
    try {
      const query = new URLSearchParams({ mode, kind, ...(day ? { day } : {}) });
      const { session: found } = await api<{ session: SessionView | null }>(`play?${query}`);
      if (found) show(found);
      else setPhase("intro");
    } catch (e) {
      setError({ message: (e as Error).message, fatal: true });
    }
  }, [mode, kind, day, show]);
  useEffect(() => {
    void look();
  }, [look]);

  const begin = async (fresh = false) => {
    setBusy(true);
    setError(null);
    try {
      show(await api<SessionView>("play", { body: { mode, kind, day, fresh, difficulty: kind === "practice" ? (fresh && session ? session.difficulty : difficulty) : undefined } }));
      if (fresh) window.scrollTo({ top: 0 });
    } catch (e) {
      setError({ message: (e as Error).message, fatal: false });
    }
    setBusy(false);
  };

  const move = useCallback(
    async (action: Move): Promise<SessionView | null> => {
      if (!session || inFlight.current) return null;
      inFlight.current = true;
      setBusy(true);
      try {
        const next = await api<SessionView>(`play/${session.id}`, { body: { turn: session.turn, move: action } });
        setSession(next);
        if (next.status !== "active") {
          const wait = mode === "lingoword" ? ((next.game as WordView).length * FLIP + 0.7) * 1000 : mode === "phrase-detective" ? 0 : 900;
          later(() => play(next.status === "won" ? "win" : "lose"), wait);
          // In 3D the winning tiles hop and gold leaf falls before the result slides in.
          const flourish = next.status === "won" && document.querySelector(".scene--live") ? 1300 : 250;
          later(() => {
            setShowResult(true);
            requestAnimationFrame(() => {
              const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
              resultBox.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
              resultBox.current?.querySelector<HTMLElement>("#result-title")?.focus({ preventScroll: true });
            });
          }, wait + flourish);
        }
        return next;
      } catch (e) {
        const err = e as ApiError;
        // Another tab or a reset clock: take the server's version of the game.
        if (err.code === "stale" || err.code === "too_early") {
          const fresh = await api<SessionView>(`play/${session.id}`).catch(() => null);
          if (fresh) show(fresh);
          if (err.code === "stale") say(err.message);
        } else say(err.message);
        return null;
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
    [session, mode, say, show],
  );

  const props = session ? { session, busy, move, say, tell } : null;
  const where = kind === "practice" ? "Practice" : session?.number ? `No. ${session.number}` : kind === "daily" ? "Today's puzzle" : "";
  return (
    <div ref={root} className={`game wrap game--${mode} ${phase === "playing" && session?.status === "active" ? "is-active" : ""}`}>
      <header className="game__head">
        <div>
          <h1>{info.name}</h1>
          <p>
            {where}
            {day || session?.day ? <span>{formatDay((day ?? session?.day)!, "short")}</span> : null}
            {session ? <Level value={session.difficulty} /> : null}
          </p>
        </div>
        <div className="game__tools">
          <GameMenu target={root} onRules={() => help.current?.showModal()} timed={mode === "phrase-detective" && session?.status === "active"} />
          <FullscreenButton target={root} />
          <button type="button" className="icon-btn" onClick={() => help.current?.showModal()} aria-label="Rules">
            <Help size={24} />
          </button>
        </div>
      </header>

      <dialog ref={help} className="sheet" aria-labelledby="rules-title" onClick={(e) => e.target === e.currentTarget && help.current?.close()}>
        <div className="sheet__body">
          <h2 id="rules-title">How to play {info.name}</h2>
          <Rules mode={mode} />
          <p className="fine">{info.scoring}</p>
          <button type="button" className="btn btn--primary" onClick={() => help.current?.close()}>
            Back to the puzzle
          </button>
        </div>
      </dialog>

      {error?.fatal ? <LoadError message={error.message} retry={look} /> : null}
      {/* The rules are in the first HTML, so there is something to read while the puzzle loads. */}
      {phase === "intro" || (phase === "loading" && !error) ? (
        <div className="intro">
          <p className="intro__tagline">{info.tagline}</p>
          <Rules mode={mode} />
          {kind === "practice" ? (
            <fieldset className="segmented">
              <legend>Difficulty</legend>
              {DIFFICULTIES.map((d) => (
                <label key={d}>
                  <input type="radio" name="difficulty" value={d} checked={difficulty === d} onChange={() => setDifficulty(d)} />
                  <span>{DIFFICULTY_INFO[d].label}</span>
                </label>
              ))}
            </fieldset>
          ) : null}
          {error ? (
            <p className="field-error" role="alert">
              {error.message}
            </p>
          ) : null}
          <button type="button" className="btn btn--primary btn--large" onClick={() => begin()} disabled={busy || phase === "loading"}>
            {phase === "loading" ? "Loading" : kind === "practice" ? "Start practising" : "Start the puzzle"}
            <ArrowRight />
          </button>
        </div>
      ) : null}

      {phase === "playing" && props ? (
        <>
          {session!.game.mode === "lingoword" ? <WordGame key={session!.id} {...props} view={session!.game as WordView} /> : null}
          {session!.game.mode === "language-explorer" ? <ExplorerGame key={session!.id} {...props} view={session!.game as ExplorerView} /> : null}
          {session!.game.mode === "lost-in-translation" ? <LostGame key={session!.id} {...props} view={session!.game as LostView} /> : null}
          {session!.game.mode === "phrase-detective" ? <DetectiveGame key={session!.id} {...props} view={session!.game as DetectiveView} /> : null}
          <div ref={resultBox} className="result-anchor">
            {showResult && session!.result ? <Result session={session!} onAgain={() => begin(true)} /> : null}
          </div>
          {kind === "practice" && session!.status === "active" ? (
            <div className="game__skip">
              <button type="button" className="text-link" onClick={() => begin(true)} disabled={busy}>
                Skip this puzzle
              </button>
              <Link href="/practice" className="text-link">
                Change game or level
              </Link>
            </div>
          ) : null}
        </>
      ) : null}

      <div className="sr" role="status" aria-live="polite">
        {spoken}
      </div>
      <div className={`toast ${message ? "is-on" : ""}`} role="status" aria-live="polite">
        {message}
      </div>
    </div>
  );
}

export function Rules({ mode }: { mode: Mode }) {
  return (
    <ol className="rules">
      {MODE_INFO[mode].rules.map((r) => (
        <li key={r}>{r}</li>
      ))}
    </ol>
  );
}
