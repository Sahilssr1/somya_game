import { SOMYA_LINKS } from "@/lib/site";
import { ArrowRight } from "../icons";

/** The quiet introduction to the company behind the game. */
export function SomyaBand() {
  return (
    <section className="somya" aria-labelledby="somya-title">
      <div className="wrap">
        <div className="somya__intro">
          <h2 id="somya-title">
            Made by people who <em>translate for a living</em>
          </h2>
          <p>
            Somya Translators has worked between languages since 2009. The team is ISO 17100:2015 certified and covers more than 170
            languages.
          </p>
        </div>
        <ul className="somya__list">
          {SOMYA_LINKS.services.map((s) => (
            <li key={s.name}>
              <a href={s.href}>
                <h3>{s.name}</h3>
                <p>{s.text}</p>
                <ArrowRight />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
