import atlas from "@/lib/atlas.json";
import type { Mode } from "@/lib/types";

/** A small still life from each game, using practice puzzles so that nothing daily is given away. */
export function ModeArt({ mode }: { mode: Mode }) {
  if (mode === "lingoword")
    return (
      <div className="art art--word" aria-hidden="true">
        {["M:ink", "A:blue", "N:ink", "G:gold", "A:ink"].map((t, i) => {
          const [letter, tone] = t.split(":");
          return (
            <span key={i} className={`gtile gtile--${tone}`}>
              {letter}
            </span>
          );
        })}
      </div>
    );
  if (mode === "language-explorer")
    return (
      <svg className="art art--map" viewBox="395 60 250 130" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
        <path d={atlas.dots} className="map__land" />
        <path d="M430 100Q520 60 606 128" className="art__route" />
        <circle cx="430" cy="100" r="6" className="map__guess" />
        <circle cx="606" cy="128" r="7" className="map__answer" />
      </svg>
    );
  if (mode === "lost-in-translation")
    return (
      <div className="art art--lost" aria-hidden="true">
        <span>When hens have teeth</span>
      </div>
    );
  return (
    <div className="art art--case" aria-hidden="true">
      <span>
        <i>A</i>truck
      </span>
      <span>
        <i>B</i>train
      </span>
    </div>
  );
}
