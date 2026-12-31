"use client";
import { animate } from "motion/react";
import * as m from "motion/react-m";
import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { api, useApi } from "@/lib/client";
import { MODE_INFO, MODE_LIST } from "@/lib/modes";
import { SOMYA_LINKS } from "@/lib/site";
import type { DetectiveView, PlayerView, SessionView, Solution, TodayView } from "@/lib/types";
import { ArrowRight, Check, Close, Share } from "../icons";
import { usePlayer } from "../player";
import { Countdown } from "../ui";
import { CaseNote } from "./DetectiveGame";

function Score({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const controls = animate(0, value, {
      duration: 0.9,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => ref.current && (ref.current.textContent = Math.round(v).toLocaleString("en-GB")),
    });
    return () => controls.stop();
  }, [value]);
  return <span ref={ref}>{value.toLocaleString("en-GB")}</span>;
}

export function SolutionCard({ solution }: { solution: Solution }) {
  const native = solution.languageNative !== solution.language ? solution.languageNative : null;
  return (
    <article className="solution" aria-label="The answer">
      <div className="solution__word">
        <p className="solution__original" dir="auto" lang={undefined}>
          {solution.original}
        </p>
        {solution.romanization ? <p className="solution__roman">{solution.romanization}</p> : null}
        <p className="solution__say">
          <span className="sr">Pronounced </span>
          {solution.pronunciation}
        </p>
      </div>
      <dl>
        <div>
          <dt>Answer</dt>
          <dd className="solution__answer">{solution.answer}</dd>
        </div>
        <div>
          <dt>Translation</dt>
          <dd>{solution.translation}</dd>
        </div>
        <div>
          <dt>Language</dt>
          <dd>
            {solution.language}
            {native ? <span className="solution__native"> {native}</span> : null}
          </dd>
        </div>
        <div>
          <dt>Origin</dt>
          <dd>{solution.origin}</dd>
        </div>
      </dl>
      <div className="solution__culture">
        <h3>The story behind it</h3>
        <p>{solution.culture}</p>
      </div>
    </article>
  );
}

function ShareButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const share = async () => {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ text });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
      setTimeout(() => setState("idle"), 2500);
    } catch {
      setState("manual");
    }
  };
  return (
    <>
      <button type="button" className="btn btn--gold" onClick={share}>
        {state === "copied" ? <Check /> : <Share />}
        <span aria-live="polite">{state === "copied" ? "Copied" : "Share result"}</span>
      </button>
      {state === "manual" ? <textarea className="share-text" readOnly value={text} rows={8} aria-label="Copy your result" onFocus={(e) => e.target.select()} /> : null}
    </>
  );
}

export function NameForm({ onDone, label = "Join the leaderboard" }: { onDone: (p: PlayerView) => void; label?: string }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onDone((await api<{ player: PlayerView }>("me", { method: "PATCH", body: { name } })).player);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };
  return (
    <form className="name-form" onSubmit={submit}>
      <label htmlFor="player-name">Choose a public name</label>
      <div>
        <input id="player-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} autoComplete="nickname" aria-invalid={Boolean(error)} aria-describedby={error ? "name-error" : undefined} required />
        <button className="btn btn--primary" disabled={busy}>
          {label}
        </button>
      </div>
      {error ? (
        <p id="name-error" className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function Result({ session, onAgain }: { session: SessionView; onAgain: () => void }) {
  const result = session.result!;
  const { player, refresh, set } = usePlayer();
  const { data: today } = useApi<TodayView>("today");
  const won = session.status === "won";
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    void refresh();
  }, [refresh, session.id]);

  const next = today?.modes.find((x) => x.status === "new" || x.status === "active");
  const detective = session.mode === "phrase-detective" ? (session.game as DetectiveView) : null;
  const right = detective?.answers.filter((a) => a.correct).length;
  const seconds = Math.round(result.durationMs / 1000);
  const time = seconds >= 3600 ? null : seconds >= 60 ? `${Math.floor(seconds / 60)} min ${seconds % 60} s` : `${seconds} s`;
  const title = detective ? (won ? `Case closed, ${right} of 5` : `Case still open, ${right} of 5`) : won ? "Solved" : "Not this time";
  return (
    <m.section className="result" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }} aria-labelledby="result-title">
      <div className={`result__banner ${won ? "result__banner--won" : ""}`}>
        <h2 id="result-title" ref={heading} tabIndex={-1}>
          {title}
        </h2>
        <dl className="result__stats">
          <div>
            <dt>Points</dt>
            <dd>
              <Score value={result.score} />
            </dd>
          </div>
          <div>
            <dt>XP</dt>
            <dd>+{result.xp}</dd>
          </div>
          <div>
            <dt>Streak</dt>
            <dd>{result.streak}</dd>
          </div>
          {time ? (
            <div>
              <dt>Time</dt>
              <dd className="result__time">{time}</dd>
            </div>
          ) : null}
        </dl>
        <div className="button-row">
          <ShareButton text={result.share} />
          {session.kind === "practice" ? (
            <button type="button" className="btn btn--on-navy" onClick={onAgain}>
              Next practice puzzle
              <ArrowRight />
            </button>
          ) : next ? (
            <Link className="btn btn--on-navy" href={`/play/${next.mode}`}>
              {next.status === "active" ? "Continue" : "Play"} {MODE_INFO[next.mode].name}
              <ArrowRight />
            </Link>
          ) : (
            <Link className="btn btn--on-navy" href={`/play/${session.mode}/practice`}>
              Keep practising
              <ArrowRight />
            </Link>
          )}
        </div>
      </div>

      {result.unlocked.length ? (
        <ul className="unlocked" aria-label="Achievements unlocked">
          {result.unlocked.map((a, i) => (
            <m.li key={a.key} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.35 + i * 0.12, type: "spring", stiffness: 300, damping: 20 }}>
              <span className="medal">{a.glyph}</span>
              <span>
                <b>{a.name}</b>
                {a.description}
              </span>
            </m.li>
          ))}
        </ul>
      ) : null}

      {result.counted && result.score > 0 && player && !player.name ? (
        <div className="join">
          <p>Your {result.score.toLocaleString("en-GB")} points count towards today's leaderboard. Pick a name to appear on it.</p>
          <NameForm onDone={set} />
        </div>
      ) : null}

      {result.solution ? <SolutionCard solution={result.solution} /> : null}
      {detective ? (
        <ol className="case-review" aria-label="The answers">
          {detective.answers.map((a) => (
            <li key={a.prompt}>
              <h3>{a.prompt}</h3>
              <p className={`verdict ${a.correct ? "verdict--right" : "verdict--wrong"}`}>
                {a.correct ? <Check /> : <Close />}
                <span>
                  <b>{a.answer}</b>
                  {a.correct ? "" : a.choice ? ` (you chose “${a.choice}”)` : " (time ran out)"}
                </span>
              </p>
              <CaseNote answer={a} />
            </li>
          ))}
        </ol>
      ) : null}

      <div className="result__foot">
        {today ? (
          <p>
            Next daily puzzles in <Countdown ms={today.resetsInMs} />
          </p>
        ) : null}
        <p>
          Have something that must not get lost in translation?{" "}
          <a className="text-link" href={SOMYA_LINKS.quote}>
            Ask Somya Translators for a quote
          </a>
        </p>
        <nav aria-label="Other games">
          {MODE_LIST.filter((x) => x.id !== session.mode).map((x) => (
            <Link key={x.id} className="chip" href={`/play/${x.id}`}>
              {x.name}
            </Link>
          ))}
        </nav>
      </div>
    </m.section>
  );
}
