"use client";
import { useEffect, useState } from "react";
import type { Session, View } from "../client/session";
import { SHIPS, shopStock } from "../shared/items";
import type { Save } from "../shared/protocol";
import { shipOf } from "../shared/ship";
import { HAND } from "../shared/story";
import { NPCS } from "../shared/world";
import { effect, ItemIcon } from "./Book";
import { Anchor, Coin, Shop as ShopIcon, Tick } from "./icons";
import { Sheet } from "./Sheet";

export function SpeechSheet({ session, speech }: { session: Session; speech: NonNullable<View["speech"]> }) {
  const npc = NPCS.find((n) => n.id === speech.npc)!;
  const hand = HAND.get(speech.npc);
  const [n, setN] = useState(0);
  const last = n >= speech.lines.length - 1;
  return (
    <Sheet title={npc.name} onClose={() => session.closeSpeech()} kind="p-speech">
      <p className="p-kind">{hand?.role ?? npc.role}</p>
      <p className="p-says" key={n} aria-live="polite">
        {speech.lines[n]}
      </p>
      <div className="p-row">
        {last ? (
          <button type="button" className="p-btn" autoFocus key="end" onClick={() => session.closeSpeech()}>
            {speech.quest ? "I’ll see to it" : "Farewell"}
          </button>
        ) : (
          <button type="button" className="p-btn" autoFocus key="next" onClick={() => setN(n + 1)}>
            Go on
          </button>
        )}
        {npc.shop && !speech.quest ? (
          <button type="button" className="p-btn p-btn--plain" onClick={() => session.openShop(npc.id)}>
            <ShopIcon /> See the wares
          </button>
        ) : null}
      </div>
    </Sheet>
  );
}

export function ShopSheet({ session, npc: id, save, hull }: { session: Session; npc: string; save: Save; hull: number }) {
  const npc = NPCS.find((n) => n.id === id)!;
  const owned = SHIPS.findIndex((s) => s.id === save.ship);
  const ships = SHIPS.filter((s, n) => n > owned && s.tier <= npc.island);
  const missing = Math.ceil((shipOf(save).hull - hull) * (save.choices.secret === "tell" ? 0 : 0.4));
  return (
    <Sheet title={`${npc.name}’s wares`} onClose={() => session.close("shop")} kind="p-shop">
      <p className="p-purse">
        <Coin /> {save.coins.toLocaleString("en")} coins
      </p>
      <ul className="p-goods">
        {shopStock(npc.island).map((i) => {
          const have = i.kind !== "potion" && Boolean(save.items[i.id]);
          return (
            <li key={i.id}>
              <ItemIcon item={i} />
              <div>
                <h4>{i.name}</h4>
                <p>{i.text}</p>
                <p className="p-kind">
                  {effect(i)}
                  {i.kind === "potion" ? `${effect(i) ? ". " : ""}You have ${save.items[i.id] ?? 0}` : ""}
                </p>
              </div>
              {have ? (
                <span className="p-worn">
                  <Tick size={18} /> Yours
                </span>
              ) : (
                <button type="button" className="p-btn p-btn--small" disabled={save.coins < i.price!} onClick={() => session.send({ t: "buy", item: i.id })} aria-label={`Buy ${i.name} for ${i.price} coins`}>
                  <Coin size={18} /> {i.price}
                </button>
              )}
            </li>
          );
        })}
        {ships.map((s) => (
          <li key={s.id}>
            <Anchor size={30} />
            <div>
              <h4>{s.name}</h4>
              <p>{s.text}</p>
              <p className="p-kind">
                Ship. Hull {s.hull}, {s.guns} damage a shot
              </p>
            </div>
            <button type="button" className="p-btn p-btn--small" disabled={save.coins < s.price} onClick={() => session.send({ t: "buy", item: s.id })} aria-label={`Buy ${s.name} for ${s.price} coins`}>
              <Coin size={18} /> {s.price}
            </button>
          </li>
        ))}
        {missing > 0 ? (
          <li>
            <Anchor size={30} />
            <div>
              <h4>Repair your ship</h4>
              <p>Pitch, planks and a discreet word with the bosun.</p>
            </div>
            <button type="button" className="p-btn p-btn--small" disabled={save.coins < missing} onClick={() => session.send({ t: "repair" })} aria-label={`Repair for ${missing} coins`}>
              <Coin size={18} /> {missing}
            </button>
          </li>
        ) : null}
      </ul>
    </Sheet>
  );
}

export function LetterSheet({ session, text }: { session: Session; text: string }) {
  return (
    <Sheet title="A letter in a bottle" onClose={() => session.close("letter")} kind="p-letter">
      <p className="p-says">{text}</p>
      <button type="button" className="p-btn" autoFocus onClick={() => session.close("letter")}>
        Fold it away
      </button>
    </Sheet>
  );
}

export function Slain({ session, slain, sea }: { session: Session; slain: NonNullable<View["slain"]>; sea: boolean }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), Math.max(0, slain.at + 3700 - Date.now()));
    return () => clearTimeout(t);
  }, [slain.at]);
  return (
    <div className="p-slain" role="alertdialog" aria-label="You were beaten">
      <h2>{sea ? "Lost with all hands" : "Lost for words"}</h2>
      <p>{slain.by ? `${slain.by} got the better of you.` : "You were beaten."} You dropped a few coins, and nothing else.</p>
      <button type="button" className="p-btn" disabled={!ready} onClick={() => session.send({ t: "rise" })}>
        {ready ? "Get back up" : "Catching your breath…"}
      </button>
    </div>
  );
}

export function Victory({ session, save }: { session: Session; save: Save }) {
  return (
    <Sheet title="Every word is home" onClose={() => session.close("victory")} kind="p-victory">
      <p className="p-says">The Lexicon is whole. The Archivist reads the first page aloud, and for the first time in years somebody listens.</p>
      <ul className="p-list">
        <li>
          <span>Words recovered</span>
          <span>{save.words.length}</span>
        </li>
        <li>
          <span>Puzzles solved</span>
          <span>{save.stats.solved}</span>
        </li>
        <li>
          <span>Errata defeated</span>
          <span>{save.stats.defeated}</span>
        </li>
        <li>
          <span>Experience</span>
          <span>{save.xp.toLocaleString("en")} XP</span>
        </li>
      </ul>
      <p>The islands stay open. Side quests, daily tasks and one very particular cat are still out there.</p>
      <button type="button" className="p-btn" autoFocus onClick={() => session.close("victory")}>
        Keep sailing
      </button>
    </Sheet>
  );
}
