import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "../icons";

/** The way into the multiplayer adventure. The picture is a frame from the game itself. */
export function PiratesBand() {
  return (
    <section className="voyage-band" aria-labelledby="pirates-title">
      <Image src="/pirates.jpg" alt="A pirate with a drawn cutlass on a beach at sunset, looking out at a ship at anchor" fill sizes="100vw" />
      <div className="wrap">
        <h2 id="pirates-title">Pirates of the Lost Words</h2>
        <p>Walk, fight and sail through five open islands, alone or with up to five friends. Every lock is a word, and every word is worth keeping.</p>
        <Link href="/pirates" className="btn btn--gold btn--large">
          Join the crew
          <ArrowRight />
        </Link>
      </div>
    </section>
  );
}
