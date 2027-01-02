import type { Metadata } from "next";
import { Rules } from "@/components/game/GameShell";
import { ModeArt } from "@/components/site/ModeArt";
import { PageHead, TextLink } from "@/components/ui";
import { FAQ } from "@/lib/faq";
import { MODE_LIST } from "@/lib/modes";

export const metadata: Metadata = {
  title: "How to play",
  description: "Rules, scoring, streaks and privacy for LingoQuest, the daily language puzzles from Somya Translators.",
  alternates: { canonical: "/how-to-play" },
};

export default function HowToPlay() {
  return (
    <div className="wrap page">
      <PageHead title="How to play" lead="Four games, one new puzzle in each of them every day. A full set takes about twelve minutes." />
      <ul className="howto">
        {MODE_LIST.map((mode) => (
          <li key={mode.id} id={mode.id}>
            <ModeArt mode={mode.id} />
            <div>
              <h2>{mode.name}</h2>
              <Rules mode={mode.id} />
              <p className="fine">{mode.scoring}</p>
              <TextLink href={`/play/${mode.id}`}>Play {mode.name}</TextLink>
            </div>
          </li>
        ))}
      </ul>
      <section className="faq" aria-labelledby="faq-title">
        <h2 id="faq-title">Good to know</h2>
        <dl>
          {FAQ.map(([q, a]) => (
            <div key={q}>
              <dt>{q}</dt>
              <dd>{a}</dd>
            </div>
          ))}
          <div id="privacy">
            <dt>What do you store about me?</dt>
            <dd>
              Your games, points and achievements, plus a public name if you choose one. One cookie keeps you signed in to your profile. In Pirates of the Lost Words we also keep your pirate’s progress. Messages to a crew are passed on and not stored. There is no
              email address, no advertising and no tracking. You can delete everything from <TextLink href="/profile">your profile</TextLink>.
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
