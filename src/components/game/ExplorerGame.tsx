"use client";
import * as m from "motion/react-m";
import { play } from "@/lib/sound";
import type { ExplorerGuess, ExplorerHint, ExplorerView } from "@/lib/types";
import { ArrowRight, Check, Close } from "../icons";
import { LanguagePicker } from "../LanguagePicker";
import { Scene } from "../Scene";
import { WorldMap } from "../WorldMap";
import { Hints } from "./Hints";
import type { GameProps } from "./types";

const loadGlobe = () => import("@/three/globe");
const LABELS: Record<ExplorerHint, string> = { note: "About the language", region: "Region", sound: "Sound", meaning: "Meaning" };
const WAYS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
const way = (deg: number) => WAYS[Math.round(deg / 45) % 8];
const km = (n: number) => `${n.toLocaleString("en-GB")} km`;

function Trait({ label, value, match }: { label: string; value: string; match: boolean }) {
  return (
    <li className={match ? "trait trait--match" : "trait"}>
      <small>{label}</small>
      <span>{value}</span>
      {match ? <Check size={15} /> : <Close size={15} />}
      <span className="sr">{match ? "matches" : "does not match"}</span>
    </li>
  );
}

function Guess({ guess, index }: { guess: ExplorerGuess; index: number }) {
  return (
    <m.li className={`guess ${guess.correct ? "guess--correct" : ""}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
      <div className="guess__head">
        <span className="guess__n">{index + 1}</span>
        <strong>{guess.name}</strong>
        {guess.correct ? (
          <span className="guess__km">Found it</span>
        ) : (
          <span className="guess__km">
            {km(guess.distanceKm)}
            <span className="guess__arrow" style={{ rotate: `${guess.bearing - 90}deg` }}>
              <ArrowRight size={18} />
            </span>
            <span className="sr">to the {way(guess.bearing)}</span>
          </span>
        )}
      </div>
      <div className="guess__bar" aria-hidden="true">
        <m.i initial={{ scaleX: 0 }} animate={{ scaleX: guess.proximity / 100 }} transition={{ duration: 0.7, delay: 0.15, ease: [0.16, 1, 0.3, 1] }} />
      </div>
      <ul className="traits">
        <Trait label="Family" {...guess.family} />
        <Trait label="Branch" {...guess.branch} />
        <Trait label="Script" {...guess.script} />
        <Trait label="Word order" {...guess.order} />
      </ul>
    </m.li>
  );
}

export function ExplorerGame({ session, view, busy, move, say }: GameProps<ExplorerView>) {
  const over = session.status !== "active";
  const ids = view.guesses.map((g) => g.id);
  return (
    <div className="explorer">
      <div className="explorer__stage">
        <p className="phrase" dir="auto">
          {view.phrase}
        </p>
        <Scene load={loadGlobe} className="scene--globe" props={{ guesses: ids, answerId: view.answerId }}>
          <WorldMap guesses={ids} answerId={view.answerId} />
        </Scene>
      </div>
      <div className="explorer__play">
        {over ? null : (
          <>
            <Hints
              shown={(["note", "region", "sound", "meaning"] as const).map((h) => (view.hints[h] ? { label: LABELS[h], text: view.hints[h]! } : null))}
              available={(["region", "sound", "note", "meaning"] as const).filter((h) => !view.hints[h]).map((h) => ({ key: h, label: LABELS[h], cost: 80 }))}
              busy={busy}
              onAsk={(h) => move({ type: "hint", value: h })}
            />
            <LanguagePicker
              used={ids}
              disabled={busy}
              onPick={async (id) => {
                const next = await move({ type: "guess", value: id });
                const g = next && (next.game as ExplorerView).guesses.at(-1);
                if (!g || g.correct) return;
                play("wrong");
                say(`${g.name} is ${km(g.distanceKm)} away. Look ${way(g.bearing)}.`);
              }}
            />
            <p className="tries">
              {view.maxGuesses - view.guesses.length} {view.maxGuesses - view.guesses.length === 1 ? "guess" : "guesses"} left
            </p>
          </>
        )}
        {view.guesses.length ? (
          <ol className="guesses" aria-label="Your guesses, newest first">
            {view.guesses.map((g, i) => <Guess key={g.id} guess={g} index={i} />).reverse()}
          </ol>
        ) : null}
      </div>
    </div>
  );
}
