"use client";
import * as m from "motion/react-m";
import atlas from "@/lib/atlas.json";

const place = new Map(atlas.languages.map((l) => [l.id, l]));

/** Guesses land on the map as they are made. The answer appears only once the server reveals it. */
export function WorldMap({ guesses, answerId }: { guesses: string[]; answerId?: string }) {
  const answer = answerId ? place.get(answerId) : undefined;
  const last = guesses.at(-1);
  return (
    <svg className="map" viewBox={`0 0 ${atlas.width} ${atlas.height}`} role="img" aria-label={guesses.length ? "World map with your guesses marked" : "World map"}>
      <path d={atlas.dots} className="map__land" />
      {answer
        ? guesses
            .filter((id) => id !== answerId)
            .map((id) => {
              const g = place.get(id);
              return g ? <line key={`l${id}`} x1={g.x} y1={g.y} x2={answer.x} y2={answer.y} className="map__line" /> : null;
            })
        : null}
      {guesses.map((id, i) => {
        const g = place.get(id);
        if (!g || id === answerId) return null;
        return (
          <m.g key={id} initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 380, damping: 22 }}>
            <circle cx={g.x} cy={g.y} r={id === last ? 9 : 7} className="map__guess" />
            <text x={g.x} y={g.y + 3.5} className="map__number">
              {i + 1}
            </text>
          </m.g>
        );
      })}
      {answer ? (
        <g>
          <circle cx={answer.x} cy={answer.y} r="8" className="map__pulse" />
          <circle cx={answer.x} cy={answer.y} r="8" className="map__answer" />
          <text x={answer.x} y={answer.y - 15} className="map__label" textAnchor={answer.x > 700 ? "end" : answer.x < 100 ? "start" : "middle"}>
            {answer.name}
          </text>
        </g>
      ) : null}
    </svg>
  );
}
