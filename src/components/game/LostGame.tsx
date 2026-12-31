"use client";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { play } from "@/lib/sound";
import type { LostView } from "@/lib/types";
import { Bulb, Check, Close, Heart } from "../icons";
import { Scene } from "../Scene";
import type { GameProps } from "./types";

const loadLetter = () => import("@/three/letter");
type State = "open" | "wrong" | "right";

function Option({ text, state, locked, onClick }: { text: string; state: State; locked: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`option option--${state}`} disabled={locked || state !== "open"} onClick={onClick}>
      <span>{text}</span>
      {state === "right" ? <Check /> : state === "wrong" ? <Close /> : null}
      {state === "open" ? null : <span className="sr">{state === "right" ? "correct" : "wrong"}</span>}
    </button>
  );
}

export function LostGame({ session, view, busy, move, say }: GameProps<LostView>) {
  const over = session.status !== "active";
  const guess = async (value: string) => {
    const next = await move({ type: "guess", value });
    if (!next || next.status !== "active") return;
    const game = next.game as LostView;
    if (game.lives < view.lives) {
      play("wrong");
      say(`Not that one. ${game.lives} ${game.lives === 1 ? "life" : "lives"} left. A new clue is showing.`);
    } else {
      play("right");
      say("That is the meaning. Now, which language is it from?");
    }
  };
  return (
    <div className="lost">
      <div className="lost__quote">
        <p className="lost__label">Translated word for word</p>
        <Scene load={loadLetter} className="scene--letter" props={{ text: view.literal, lives: view.lives, maxLives: view.maxLives, won: session.status === "won" }}>
        <blockquote>{view.literal}</blockquote>
        <div className="lost__lives" role="img" aria-label={`${view.lives} of ${view.maxLives} lives left`}>
          {Array.from({ length: view.maxLives }, (_, i) => (
            <Heart key={i} size={22} filled={i < view.lives} />
          ))}
        </div>
        </Scene>
        {view.clues.length ? (
          <ul className="clues" aria-label="Clues">
            <AnimatePresence initial={false}>
              {view.clues.map((c) => (
                <m.li key={c.label} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className={c.original ? "clue clue--original" : "clue"}>
                  <small>{c.label}</small>
                  <span dir="auto">{c.text}</span>
                </m.li>
              ))}
            </AnimatePresence>
          </ul>
        ) : null}
        {view.canBuyClue ? (
          <button type="button" className="chip" disabled={busy} onClick={async () => (await move({ type: "hint" })) && play("hint")}>
            <Bulb size={17} />
            Show a clue
            <small>
              <span aria-hidden="true">−</span>
              <span className="sr">costs </span>75
            </small>
          </button>
        ) : null}
      </div>
      <div className="lost__steps">
        <fieldset disabled={busy}>
          <legend>
            <span className="step-n">1</span>What does it really mean?
          </legend>
          <div className="options">
            {view.meaningOptions
              .filter((o) => view.step === "meaning" || o.state === "right")
              .map((o) => (
                <Option key={o.text} {...o} locked={over || view.step === "language"} onClick={() => guess(o.text)} />
              ))}
          </div>
        </fieldset>
        <fieldset disabled={busy || view.step === "meaning"}>
          <legend className={view.step === "meaning" ? "is-waiting" : ""}>
            <span className="step-n">2</span>Which language is it from?
          </legend>
          {view.step === "language" ? (
            <m.div className="options options--grid" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
              {view.languageOptions.map((o) => (
                <Option key={o.id} text={o.name} state={o.state} locked={over} onClick={() => guess(o.id)} />
              ))}
            </m.div>
          ) : null}
        </fieldset>
      </div>
    </div>
  );
}
