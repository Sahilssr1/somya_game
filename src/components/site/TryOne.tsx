"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowRight } from "../icons";

/** Practice words, so that no daily puzzle is given away. The first name in `from` is the right one; they are shown in `order`. */
const ROUNDS = [
  { word: "pyjamas", from: ["Hindi", "French", "Dutch", "Turkish"], order: [1, 0, 3, 2], native: "पाजामा", say: "puh-JAH-muhz", meaning: "Loose clothes worn for sleeping", story: "From pāy, “leg”, and jāma, “garment”. In South Asia it is respectable daywear. Europeans in India borrowed it for sleeping and carried the habit home." },
  { word: "koala", from: ["Dharug", "Māori", "Malay", "Hawaiian"], order: [2, 3, 1, 0], native: "gula", say: "koh-AH-luh", meaning: "A tree-living marsupial that eats eucalyptus", story: "Dharug is a language of the Sydney area. It also gave English dingo, wallaby and boomerang, and its speakers’ descendants are teaching it again." },
  { word: "chilli", from: ["Nahuatl", "Tamil", "Thai", "Spanish"], order: [3, 1, 0, 2], native: "chīlli", say: "CHIL-ee", meaning: "A hot-tasting pepper pod", story: "People in Mexico were eating chillies more than six thousand years ago. India met them only after 1500." },
  { word: "shawl", from: ["Persian", "Scots", "Norse", "Swahili"], order: [1, 2, 0, 3], native: "شال", say: "SHAWL", meaning: "A piece of fabric worn over the shoulders", story: "It reached English through Urdu. A fine Kashmiri pashmina can take months to weave, and traditional ones pass through a finger ring." },
  { word: "ukulele", from: ["Hawaiian", "Portuguese", "Yoruba", "Japanese"], order: [1, 3, 2, 0], native: "ʻukulele", say: "yoo-kuh-LAY-lee", meaning: "A small four-stringed guitar", story: "From ʻuku, “flea”, and lele, “jump”. Portuguese immigrants brought its ancestor to Hawaii in 1879." },
];

export function TryOne() {
  const [n, setN] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const answer = useRef<HTMLDivElement>(null);
  const over = n >= ROUNDS.length;
  const r = ROUNDS[Math.min(n, ROUNDS.length - 1)];
  const pick = (name: string) => {
    setPicked(name);
    if (name === r.from[0]) setScore(score + 1);
    requestAnimationFrame(() => answer.current?.focus({ preventScroll: true }));
  };
  return (
    <section className="try" aria-labelledby="try-title">
      <div className="wrap try__grid">
        <div className="try__intro">
          <h2 id="try-title">Try one now</h2>
          <p>English borrows from everybody. Which language did it take this word from?</p>
          <ol className="try__steps" aria-label={`Word ${Math.min(n + 1, ROUNDS.length)} of ${ROUNDS.length}`}>
            {ROUNDS.map((x, i) => (
              <li key={x.word} className={i < n || (i === n && picked) ? "is-done" : i === n ? "is-now" : ""} />
            ))}
          </ol>
        </div>
        <div className="try__play">
          {over ? (
            <div className="try__end" tabIndex={-1} ref={answer}>
              <p className="try__word">
                {score} of {ROUNDS.length}
              </p>
              <p>{score === ROUNDS.length ? "A clean sweep. Today’s word is harder." : score > 2 ? "A good ear. Today’s word is waiting." : "Each of them has a story now. Today’s word is waiting."}</p>
              <div className="button-row">
                <Link className="btn btn--primary" href="/play/lingoword">
                  Play today’s word <ArrowRight />
                </Link>
                <button type="button" className="btn btn--line" onClick={() => (setN(0), setPicked(null), setScore(0))}>
                  Start again
                </button>
              </div>
            </div>
          ) : (
            <>
              <p className="try__word" key={r.word}>
                {r.word}
              </p>
              <div className="try__options" role="group" aria-label={`Where does “${r.word}” come from?`}>
                {r.order.map((i) => {
                  const name = r.from[i];
                  const state = !picked ? "" : i === 0 ? "is-right" : name === picked ? "is-wrong" : "is-off";
                  return (
                    <button key={name} type="button" className={state} disabled={picked !== null} onClick={() => pick(name)}>
                      {name}
                    </button>
                  );
                })}
              </div>
              {picked ? (
                <div className="try__answer" tabIndex={-1} ref={answer}>
                  <p className="try__native">
                    <span dir="auto">{r.native}</span> <small>{r.say}</small>
                  </p>
                  <p>
                    <b>{picked === r.from[0] ? `Yes, ${r.from[0]}.` : `It is ${r.from[0]}.`}</b> {r.meaning}. {r.story}
                  </p>
                  <button type="button" className="btn btn--primary" onClick={() => (setN(n + 1), setPicked(null))}>
                    {n + 1 < ROUNDS.length ? "Next word" : "See how you did"} <ArrowRight />
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
