import { SolutionCard } from "@/components/game/Result";
import { HeroScene } from "@/components/site/HeroScene";
import { SomyaBand } from "@/components/site/Somya";
import { PiratesBand } from "@/components/site/PiratesBand";
import { VoyageBand } from "@/components/site/VoyageBand";
import { Featured, HeroActions, TodayBoard, YourRecord } from "@/components/site/Today";
import { SITE_URL, SOMYA_LINKS } from "@/lib/site";
import type { Solution } from "@/lib/types";

/** An example from the practice set, so it spoils no daily puzzle. */
const EXAMPLE: Solution = {
  answer: "Pyjamas",
  original: "पाजामा",
  translation: "Loose clothes worn for sleeping",
  pronunciation: "puh-JAH-muhz",
  language: "Hindi",
  languageNative: "हिन्दी",
  languageId: "hindi",
  origin: "From Hindi and Urdu pājāma, from Persian pāy, “leg”, and jāma, “garment”.",
  culture: "In South Asia the pajama is respectable daywear. Europeans in India borrowed it for sleeping and carried the habit home.",
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "LingoQuest",
  url: SITE_URL,
  applicationCategory: "GameApplication",
  operatingSystem: "Any",
  description: "Four daily language puzzles from Somya Translators.",
  offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
  publisher: { "@type": "Organization", name: "Somya Translators", url: SOMYA_LINKS.home.split("?")[0] },
};

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <section className="hero">
        <div className="wrap hero__inner">
          <div className="hero__text">
            <h1>
              The daily puzzle for people who <em>love languages</em>
            </h1>
            <p className="lead">Four short games a day, drawn from a hundred languages. Every answer comes with the story behind it.</p>
            <HeroActions />
          </div>
          <HeroScene />
        </div>
      </section>
      <TodayBoard />
      <PiratesBand />
      <YourRecord />
      <Featured />
      <VoyageBand />
      <section className="wrap example" aria-labelledby="example-title">
        <div className="section-head section-head--stack">
          <h2 id="example-title">Win or lose, you learn something</h2>
          <p>When a puzzle ends you see the word in its own script, how to say it, where it came from and why it matters.</p>
        </div>
        <SolutionCard solution={EXAMPLE} />
      </section>
      <SomyaBand />
    </>
  );
}
