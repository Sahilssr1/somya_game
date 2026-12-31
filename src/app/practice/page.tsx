import type { Metadata } from "next";
import Link from "next/link";
import { ModeArt } from "@/components/site/ModeArt";
import { PageHead } from "@/components/ui";
import { DIFFICULTY_INFO, MODE_LIST } from "@/lib/modes";
import { DIFFICULTIES } from "@/lib/types";

export const metadata: Metadata = {
  title: "Unlimited practice",
  description: "Play as many LingoQuest language puzzles as you like, at easy, medium or hard.",
  alternates: { canonical: "/practice" },
};

export default function PracticePage() {
  return (
    <div className="wrap page">
      <PageHead
        title="Practice"
        lead="Play as many as you like. Practice earns a quarter of the usual XP and never touches your streak or the leaderboard."
      />
      <ul className="practice">
        {MODE_LIST.map((mode) => (
          <li key={mode.id}>
            <ModeArt mode={mode.id} />
            <div>
              <h2>{mode.name}</h2>
              <p>{mode.tagline}</p>
            </div>
            <div className="practice__levels" role="group" aria-label={`${mode.name} levels`}>
              {DIFFICULTIES.map((d) => (
                <Link key={d} className="btn btn--line" href={`/play/${mode.id}/practice?level=${d}`}>
                  {DIFFICULTY_INFO[d].label}
                </Link>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
