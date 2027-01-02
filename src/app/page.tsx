import { Adventures } from "@/components/site/Adventures";
import { SomyaBand } from "@/components/site/Somya";
import { DailyGames, Featured, HeroActions, YourRecord } from "@/components/site/Today";
import { TryOne } from "@/components/site/TryOne";
import { TextLink } from "@/components/ui";
import { FAQ } from "@/lib/faq";
import { SITE_URL, SOMYA_LINKS } from "@/lib/site";
import languages from "../../content/languages.json";
import "@/styles/home.css";

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "LingoQuest",
  url: SITE_URL,
  applicationCategory: "GameApplication",
  operatingSystem: "Any",
  description: "Four daily language puzzles and two 3D word adventures from Somya Translators.",
  offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
  publisher: { "@type": "Organization", name: "Somya Translators", url: SOMYA_LINKS.home.split("?")[0] },
};

/** A few of the languages in Language Explorer, by their own names. */
const SHOWN = ["Hindi", "Greek", "Swahili", "Arabic", "Icelandic", "Tamil", "Welsh", "Russian", "Hawaiian", "Turkish", "Yoruba", "Vietnamese", "Finnish", "Quechua", "Basque"];
const names = SHOWN.map((n) => languages.find((l) => l.name === n)).filter((l) => l !== undefined);

const STEPS = [
  ["Pick a game", "A two-minute puzzle or an evening at sea. Nothing to install and nobody to sign up with."],
  ["Work it out", "Guess, get a clue, guess again. You need curiosity, not a second language."],
  ["Keep the story", "Win or lose, you see the word in its own script, how to say it and where it came from."],
];

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <section className="front">
        <picture>
          <source media="(max-aspect-ratio: 1/1)" srcSet="/home/hero-tall.webp" />
          <img src="/home/hero-1400.webp" srcSet="/home/hero-1400.webp 1400w, /home/hero-2200.webp 2200w" sizes="100vw" alt="A pirate on a jetty at sunset watches glowing letters from many alphabets drift towards a ship" fetchPriority="high" />
        </picture>
        <div className="wrap front__text">
          <h1>
            Words are the <em>real treasure</em>
          </h1>
          <p>Quick language puzzles every day, and a pirate adventure where the right word opens every lock.</p>
          <HeroActions />
          <p className="front__note">Free. No sign-up. Six games.</p>
        </div>
      </section>

      <section className="games wrap" aria-labelledby="games-title">
        <h2 id="games-title">The games</h2>
        <DailyGames />
      </section>
      <Adventures />
      <TryOne />

      <section className="wrap how" aria-labelledby="how-title">
        <h2 id="how-title">How it works</h2>
        <ol>
          {STEPS.map(([title, text]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </section>
      <YourRecord />

      <section className="tongues" aria-labelledby="tongues-title">
        <div className="wrap">
          <div className="tongues__text">
            <h2 id="tongues-title">{languages.length} languages, by their own names</h2>
            <p>Language Explorer shows you a phrase in its own script. Every guess tells you how far away you are.</p>
            <TextLink href="/play/language-explorer">Play Language Explorer</TextLink>
          </div>
          <ul>
            {names.map((l) => (
              <li key={l.name}>
                <span dir="auto">{l.native}</span>
                <small>{l.name}</small>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <Featured />

      <section className="wrap questions" aria-labelledby="questions-title">
        <div>
          <h2 id="questions-title">Good to know</h2>
          <TextLink href="/how-to-play">All the rules and scoring</TextLink>
        </div>
        <div>
          {FAQ.slice(0, 6).map(([q, a], i) => (
            <details key={q} open={i === 0}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      <SomyaBand />
    </>
  );
}
