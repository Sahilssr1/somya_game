import Image from "next/image";
import Link from "next/link";
import { MODE_LIST } from "@/lib/modes";
import { SOMYA_LINKS } from "@/lib/site";

export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap footer__grid">
        <div>
          <a href={SOMYA_LINKS.home} className="footer__logo">
            <Image src="/brand/somya-logo-light.webp" alt="Somya Translators" width={560} height={86} sizes="230px" />
          </a>
          <p>LingoQuest is made by Somya Translators, a language services company in New Delhi, Noida and Navi Mumbai.</p>
        </div>
        <nav aria-label="Games">
          <h2>Games</h2>
          <Link href="/pirates">Pirates of the Lost Words</Link>
          <Link href="/voyage">The Lost Lexicon</Link>
          {MODE_LIST.map((m) => (
            <Link key={m.id} href={`/play/${m.id}`}>
              {m.name}
            </Link>
          ))}
        </nav>
        <nav aria-label="LingoQuest">
          <h2>LingoQuest</h2>
          <Link href="/archive">Archive</Link>
          <Link href="/leaderboard">Leaderboard</Link>
          <Link href="/how-to-play">How to play</Link>
          <Link href="/how-to-play#privacy">Your data</Link>
        </nav>
        <nav aria-label="Somya Translators">
          <h2>Somya Translators</h2>
          {SOMYA_LINKS.services.map((s) => (
            <a key={s.name} href={s.href}>
              {s.name}
            </a>
          ))}
          <a href={SOMYA_LINKS.quote}>Get a quote</a>
        </nav>
      </div>
    </footer>
  );
}
