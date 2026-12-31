"use client";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState } from "react";
import { play } from "@/lib/sound";
import type { DetectiveAnswer, DetectiveView } from "@/lib/types";
import { ArrowRight, Check, Close } from "../icons";
import { Scene } from "../Scene";
import type { GameProps } from "./types";

const loadCase = () => import("@/three/case");

function Timer({ remaining, limit, onZero }: { remaining: number; limit: number; onZero: () => void }) {
  const [left, setLeft] = useState(remaining);
  const zero = useRef(onZero);
  zero.current = onZero;
  useEffect(() => {
    const end = performance.now() + remaining;
    let last = Math.ceil(remaining / 1000);
    const timer = setInterval(() => {
      const now = Math.max(0, end - performance.now());
      setLeft(now);
      const seconds = Math.ceil(now / 1000);
      if (seconds !== last && seconds <= 5 && seconds > 0) play("tick");
      last = seconds;
      if (now === 0) {
        clearInterval(timer);
        zero.current();
      }
    }, 100);
    return () => clearInterval(timer);
  }, [remaining]);
  const seconds = Math.ceil(left / 1000);
  return (
    <div className={`timer ${seconds <= 5 ? "timer--low" : ""}`} role="timer" aria-label={`${seconds} seconds left`}>
      <svg viewBox="0 0 44 44" aria-hidden="true">
        <circle cx="22" cy="22" r="19" />
        <circle cx="22" cy="22" r="19" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - left / limit} />
      </svg>
      <span aria-hidden="true">{seconds}</span>
    </div>
  );
}

export function CaseNote({ answer }: { answer: DetectiveAnswer }) {
  return (
    <div className="case-note">
      <p className="case-note__phrase" dir="auto">
        {answer.phrase}
      </p>
      <p className="case-note__meta">
        {answer.language} <i>{answer.pronunciation}</i> “{answer.translation}”
      </p>
      <p>{answer.explanation}</p>
    </div>
  );
}

/** The card mounts after the last one has faded, so focus has to wait for the button itself. */
const focusOnMount = (button: HTMLButtonElement | null) => button?.focus({ preventScroll: true });

export function DetectiveGame({ session, view, busy, move, say }: GameProps<DetectiveView>) {
  const over = session.status !== "active";
  const last = view.answers.at(-1);

  const answer = async (move_: Parameters<typeof move>[0]) => {
    const result = await move(move_);
    const a = result && (result.game as DetectiveView).answers.at(-1);
    if (!a) return;
    if (result.status === "active") play(a.correct ? "right" : "wrong");
    say(a.correct ? "Correct." : `${a.choice ? "Not quite" : "Time is up"}. The answer is ${a.answer}.`);
  };

  if (over) return null;
  return (
    <div className="detective">
      <div className="detective__top">
        <h2>{view.title}</h2>
        <Scene
          load={loadCase}
          className="scene--case"
          props={{
            total: view.total,
            index: view.index,
            answers: view.answers.map((a) => a.correct),
            asking: view.phase === "question",
            remainingMs: view.remainingMs,
            limitMs: view.limitMs,
          }}
        >
        <ol className="progress" aria-label={`Question ${view.index + 1} of ${view.total}`}>
          {Array.from({ length: view.total }, (_, i) => {
            const a = view.answers[i];
            return <li key={i} className={a ? (a.correct ? "is-right" : "is-wrong") : i === view.index && view.phase !== "ready" ? "is-now" : ""} />;
          })}
        </ol>
        </Scene>
      </div>
      {view.phase === "ready" ? (
        <div className="detective__ready">
          <p>Five questions. Three correct answers close the case.</p>
          <div className="button-row">
            <button type="button" className="btn btn--primary" disabled={busy} onClick={() => move({ type: "start", timed: true })}>
              Play with the timer
            </button>
            <button type="button" className="btn btn--line" disabled={busy} onClick={() => move({ type: "start", timed: false })}>
              Play without it
            </button>
          </div>
          <p className="fine">
            With the timer you have {view.limitMs / 1000} seconds a question, and quick answers earn up to 40 extra points.
          </p>
        </div>
      ) : null}
      <AnimatePresence mode="wait" initial={false}>
        {view.phase === "question" && view.question ? (
          <m.div key={`q${view.index}`} className="detective__card" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
            <div className="detective__ask">
              <h3>{view.question.prompt}</h3>
              {view.remainingMs === null ? null : <Timer key={view.index} remaining={view.remainingMs} limit={view.limitMs} onZero={() => answer({ type: "timeout" })} />}
            </div>
            <div className="options options--grid">
              {view.question.options.map((o) => (
                <button key={o.text} type="button" className={`option ${o.eliminated ? "option--gone" : ""}`} disabled={busy || o.eliminated} onClick={() => answer({ type: "guess", value: o.text })}>
                  <span>{o.text}</span>
                </button>
              ))}
            </div>
            {view.fiftyAvailable ? (
              <button type="button" className="chip" disabled={busy} onClick={async () => (await move({ type: "hint" })) && play("hint")}>
                Remove two options
                <small>
                  <span aria-hidden="true">−</span>
                  <span className="sr">costs </span>60
                </small>
              </button>
            ) : null}
          </m.div>
        ) : null}
        {view.phase === "feedback" && last ? (
          <m.div key={`f${view.index}`} className="detective__card" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            <h3>{last.prompt}</h3>
            <p className={`verdict ${last.correct ? "verdict--right" : "verdict--wrong"}`}>
              {last.correct ? <Check /> : <Close />}
              <span>
                <b>{last.answer}</b>
                {last.correct ? ` is right. +${last.points}` : last.choice ? ` was the answer. You chose “${last.choice}”.` : " was the answer. Time ran out."}
              </span>
            </p>
            <CaseNote answer={last} />
            <button ref={focusOnMount} type="button" className="btn btn--primary" disabled={busy} onClick={() => move({ type: "next" })}>
              Next question
              <ArrowRight />
            </button>
          </m.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
