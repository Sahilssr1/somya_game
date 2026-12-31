import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "../icons";

/** The way into the adventure. The picture is a frame from the game itself. */
export function VoyageBand() {
  return (
    <section className="voyage-band" aria-labelledby="voyage-title">
      <Image src="/voyage.jpg" alt="A pirate ship under full sail at sunset, mirrored in a calm sea" fill sizes="100vw" />
      <div className="wrap">
        <h2 id="voyage-title">The Lost Lexicon</h2>
        <p>A pirate adventure in five islands. Sail there, win the fight, and solve the word that opens each chest.</p>
        <Link href="/voyage" className="btn btn--gold btn--large">
          Set sail
          <ArrowRight />
        </Link>
      </div>
    </section>
  );
}
