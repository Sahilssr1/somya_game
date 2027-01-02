import Image from "next/image";
import Link from "next/link";
import { DIFFICULTY, TONGUE_IDS, TONGUES, WORDS } from "@/pirates/shared/vocabulary";
import { MAX_CREW } from "@/pirates/shared/protocol";
import { CHAPTERS } from "@/pirates/shared/story";
import { ISLANDS } from "@/pirates/shared/world";
import { ArrowRight } from "../icons";

const Facts = ({ rows }: { rows: [string, string][] }) => (
  <dl className="facts">
    {rows.map(([name, value]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);
const list = (words: string[]) => `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;

/** The two 3D games. Every picture is a frame from the game itself, and every number comes from its data. */
export function Adventures() {
  return (
    <>
      <section className="pirates-ad" aria-labelledby="pirates-title">
        <div className="wrap">
          <div className="pirates-ad__head">
            <h3 id="pirates-title">Pirates of the Lost Words</h3>
            <p>A black ship drifts into the bay with nobody aboard. Become her captain, sign on a crew, and win back {WORDS.length} lost words across five islands.</p>
          </div>
          <ul className="pirates-ad__shots">
            <li>
              <Image src="/home/word.webp" alt="A pirate reaches out to a carved stone while its letters float in the air as gold plates" width={1200} height={750} sizes="(max-width: 799px) 92vw, 62vw" />
              <h4>Find hidden words</h4>
              <p>They wait in carved stones, torn scrolls and on top of watchtowers.</p>
            </li>
            <li>
              <Image src="/home/duel.webp" alt="Two pirates cross swords under the palms, sparks flying" width={1200} height={750} sizes="(max-width: 799px) 92vw, 30vw" />
              <h4>Win your duels</h4>
              <p>Strike, block and dodge.</p>
            </li>
            <li>
              <Image src="/home/sail.webp" alt="A three-masted ship fires its guns at a raider with red sails" width={1200} height={750} sizes="(max-width: 799px) 92vw, 30vw" />
              <h4>Command a ship</h4>
              <p>Use the wind, and board your enemies.</p>
            </li>
          </ul>
          <div className="pirates-ad__foot">
            <Facts
              rows={[
                ["Players", `1 to ${MAX_CREW}, in one world`],
                ["The story", `${CHAPTERS.length} chapters on ${ISLANDS.length} islands`],
                ["To collect", `${WORDS.length} words, ${DIFFICULTY[0].toLowerCase()} to ${DIFFICULTY[DIFFICULTY.length - 1].toLowerCase()}`],
                ["You learn", list(TONGUE_IDS.map((t) => TONGUES[t].name)).replace(" and ", " or ")],
                ["Plays on", "Phone, tablet and computer"],
                ["Progress", "Saved as you play"],
              ]}
            />
            <Link href="/pirates" className="btn btn--gold btn--large">
              Join the pirates <ArrowRight />
            </Link>
          </div>
        </div>
      </section>
      <section className="voyage-ad" aria-labelledby="voyage-title">
        <div className="voyage-ad__picture">
          <Image src="/voyage.jpg" alt="A pirate ship under full sail at sunset, mirrored in a calm sea" fill sizes="(max-width: 799px) 100vw, 55vw" />
        </div>
        <div className="voyage-ad__text">
          <h3 id="voyage-title">The Lost Lexicon</h3>
          <p>A shorter story to play alone. Sail to an island, win the fight at sea, then solve the word that opens its chest.</p>
          <Facts
            rows={[
              ["Players", "1"],
              ["The story", "5 islands, 5 chests"],
              ["Puzzles", "Borrowed words, as in LingoWord"],
            ]}
          />
          <Link href="/voyage" className="btn btn--primary btn--large">
            Set sail <ArrowRight />
          </Link>
        </div>
      </section>
    </>
  );
}
