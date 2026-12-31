import type { Metadata } from "next";
import { Rules } from "@/components/game/GameShell";
import { ModeArt } from "@/components/site/ModeArt";
import { PageHead, TextLink } from "@/components/ui";
import { PUZZLE_TIMEZONE_LABEL } from "@/lib/calendar";
import { MODE_LIST } from "@/lib/modes";

export const metadata: Metadata = {
  title: "How to play",
  description: "Rules, scoring, streaks and privacy for LingoQuest, the daily language puzzles from Somya Translators.",
  alternates: { canonical: "/how-to-play" },
};

const FAQ = [
  ["When do new puzzles arrive?", `Every day at ${PUZZLE_TIMEZONE_LABEL}, for everyone in the world at the same moment.`],
  ["How do the levels work?", "Daily puzzles are gentle on Monday and Tuesday, medium from Wednesday to Friday and hard at the weekend. Harder puzzles earn more XP."],
  ["What keeps a streak alive?", "Winning at least one daily puzzle on its own day. Archive and practice games do not count towards a streak."],
  ["How does the leaderboard work?", "It adds up your points from daily puzzles finished on their day. Scores are worked out on our server. You appear only if you choose a public name."],
  ["How do I play Pirates of the Lost Words with friends?", "Open Pirates, choose “Sail with a crew” and start one. Send your friends the invitation link or the five-letter code. Up to six of you share the same world, and each keeps their own progress."],
  ["Can I play on two devices?", "Yes. Create a sync key in your profile and enter it on the other device."],
];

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
