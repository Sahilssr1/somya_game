"use client";
import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { usePlayer } from "@/components/player";
import { ApiError, api } from "@/lib/client";
import { HEROES } from "../client/looks";
import type { HeroPreview } from "../client/preview";
import { loadSettings, type Settings, storeSettings } from "../client/settings";
import { freshSave, type Grade, MAX_CREW, type Save } from "../shared/protocol";
import { levelOf, QUESTS } from "../shared/quests";
import type { Tongue } from "../shared/vocabulary";
import { Book, type Tab } from "./Book";
import { Anchor, Crew, Hat } from "./icons";
import { Controls, Play } from "./Play";
import { SettingsForm, WordChoices } from "./Settings";
import { Sheet } from "./Sheet";

interface Me {
  save: Save | null;
  name: string | null;
  named?: boolean;
}
type Screen = "title" | "hero" | "crews";
type Prefs = { tongue?: Tongue; grade?: Grade; look?: number };

export function Pirates() {
  const root = useRef<HTMLDivElement>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState("");
  const [screen, setScreen] = useState<Screen>("title");
  const [sheet, setSheet] = useState<null | "book" | "settings" | "help">(null);
  const [tab, setTab] = useState<Tab>("quests");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [game, setGame] = useState<{ code: string; first: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [invited, setInvited] = useState("");
  /** Where to go once a new pirate has been chosen. */
  const [next, setNext] = useState<"solo" | "crews" | "title">("solo");
  const { refresh } = usePlayer();

  const load = useCallback(async () => {
    try {
      const mine = await api<Me>("pirates");
      setMe(mine);
      return mine;
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    setSettings(loadSettings());
    const code = new URLSearchParams(location.search).get("crew");
    if (code) setInvited(code.toUpperCase().slice(0, 6));
    void load().then((mine) => {
      if (!code || !mine) return;
      // Somebody new chooses a pirate before joining their friends.
      setNext("crews");
      setScreen(mine.save ? "crews" : "hero");
    });
  }, [load]);
  useEffect(() => {
    document.documentElement.classList.toggle("has-voyage", game !== null);
    return () => document.documentElement.classList.remove("has-voyage");
  }, [game]);
  const change = useCallback((s: Settings) => {
    setSettings(s);
    storeSettings(s);
  }, []);

  /** Runs something that needs the server, showing what went wrong if it does. */
  const attempt = async (run: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await run();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    }
    setBusy(false);
  };
  const prefs = async (p: Prefs) => {
    const { save } = await api<Me>("pirates", { method: "PATCH", body: p });
    setMe((m) => ({ ...(m ?? { name: null }), save }));
  };
  const sail = (code: string, first: number | null = null) => setGame({ code, first });
  const solo = (first: number | null = null) =>
    attempt(async () => {
      const { code } = await api<{ code: string }>("pirates/rooms", { body: { open: false, pvp: false, solo: true } });
      sail(code, first);
    });
  const known = Boolean(me?.save);

  if (game && settings)
    return (
      <div ref={root} className="pirates is-playing">
        <Play
          code={game.code}
          first={game.first}
          root={root}
          settings={settings}
          onSettings={change}
          onLeave={() => {
            setGame(null);
            setScreen("title");
            // The invitation has been used.
            const here = new URL(location.href);
            here.searchParams.delete("crew");
            history.replaceState(null, "", here);
            setInvited("");
            void load();
            void refresh();
          }}
        />
      </div>
    );
  const save = me?.save ?? null;
  const quest = save ? QUESTS.find((q) => q.kind === "main" && save.quests[q.id]?.step >= 0) : null;
  return (
    <div ref={root} className={`pirates pirates--${screen}`}>
      <img className="p-back" src="/pirates.jpg" alt="" />
      {screen === "title" ? (
        <div className="p-title">
          <div>
            <h1>
              Pirates of the <span>Lost Words</span>
            </h1>
            <p className="p-title__lead">Someone is tearing words out of the world. Sail five islands, alone or with a crew, and win them back with a sword and a good vocabulary.</p>
            {error ? (
              <p className="p-wrong" role="alert">
                {error}
              </p>
            ) : null}
            <nav className="p-menu" aria-label="Game menu">
              <button type="button" disabled={!me || busy} onClick={() => (known ? void solo() : (setNext("solo"), setScreen("hero")))}>
                {!me && !error ? "One moment…" : known ? "Continue" : "Begin the adventure"}
                {save ? (
                  <small>
                    Level {levelOf(save.xp)}, {quest ? quest.name : "the islands are yours"}
                  </small>
                ) : (
                  <small>No account needed. Progress saves by itself.</small>
                )}
              </button>
              <button type="button" disabled={!me || busy} onClick={() => (known ? setScreen("crews") : (setNext("crews"), setScreen("hero")))}>
                Sail with a crew
                <small>Up to {MAX_CREW} players in the same world</small>
              </button>
              {save ? (
                <>
                  <button type="button" onClick={() => setSheet("book")}>
                    Captain’s book
                  </button>
                  <button type="button" onClick={() => (setNext("title"), setScreen("hero"))}>
                    Change your pirate
                  </button>
                </>
              ) : null}
              <button type="button" onClick={() => setSheet("settings")}>
                Settings
              </button>
              <button type="button" onClick={() => setSheet("help")}>
                Controls
              </button>
            </nav>
          </div>
          <Link href="/" className="p-home">
            Back to LingoQuest
          </Link>
        </div>
      ) : screen === "hero" && settings ? (
        <HeroScreen
          me={me}
          still={settings.still}
          busy={busy}
          error={error}
          back={() => setScreen("title")}
          confirm={(choice, name) =>
            attempt(async () => {
              const signed = await api<Me>("pirates", { method: "POST" });
              if (name && name !== signed.name) await api("me", { method: "PATCH", body: { name } });
              await prefs(choice);
              await load();
              void refresh();
              if (next === "solo") {
                const { code } = await api<{ code: string }>("pirates/rooms", { body: { open: false, pvp: false, solo: true } });
                sail(code);
              } else setScreen(next);
            })
          }
          label={next === "title" ? "Keep this pirate" : next === "crews" ? "Find a crew" : "Set sail"}
        />
      ) : screen === "crews" ? (
        <Crews
          invited={invited}
          busy={busy}
          known={known}
          error={error}
          back={() => setScreen("title")}
          sail={(code) =>
            attempt(async () => {
              if (!known) await api("pirates", { method: "POST" });
              sail(code);
            })
          }
          attempt={attempt}
        />
      ) : null}
      {sheet === "book" && save ? (
        <Sheet title="Captain’s book" hideTitle onClose={() => setSheet(null)} kind="p-sheet--wide">
          <Book save={save} name={me?.name ?? "You"} tab={tab} onTab={setTab} tracked={quest?.id ?? "m0"} onTrack={() => {}} onIsland={(i) => (setSheet(null), void solo(i))} />
        </Sheet>
      ) : null}
      {sheet === "settings" && settings ? (
        <Sheet title="Settings" onClose={() => setSheet(null)}>
          <SettingsForm settings={settings} onChange={change} save={save} onPrefs={(p) => void attempt(() => prefs(p))} />
          {save ? <StartAgain done={load} /> : null}
        </Sheet>
      ) : null}
      {sheet === "help" ? (
        <Sheet title="Controls" onClose={() => setSheet(null)}>
          <Controls />
        </Sheet>
      ) : null}
    </div>
  );
}

function StartAgain({ done }: { done: () => Promise<unknown> }) {
  const [sure, setSure] = useState(false);
  const [note, setNote] = useState("");
  const go = async () => {
    try {
      await api("pirates", { method: "DELETE" });
      await done();
      setNote("Your pirate has been set ashore. Begin again from the title.");
    } catch (e) {
      setNote((e as Error).message);
    }
    setSure(false);
  };
  return (
    <fieldset>
      <legend>Start again</legend>
      {note ? <p role="status">{note}</p> : null}
      {sure ? (
        <>
          <p>This deletes your level, coins, words and quests in this game. Your other LingoQuest records stay.</p>
          <div className="p-row">
            <button type="button" className="p-btn p-btn--red" onClick={go}>
              Delete my pirate
            </button>
            <button type="button" className="p-btn p-btn--plain" onClick={() => setSure(false)}>
              Keep my pirate
            </button>
          </div>
        </>
      ) : (
        <button type="button" className="p-link" onClick={() => setSure(true)}>
          Delete this pirate and begin a new one
        </button>
      )}
    </fieldset>
  );
}

function HeroScreen({ me, still, busy, error, back, confirm, label }: { me: Me | null; still: boolean; busy: boolean; error: string; back: () => void; confirm: (p: Prefs, name: string) => void; label: string }) {
  const base = me?.save ?? freshSave();
  const [look, setLook] = useState(base.look);
  const [words, setWords] = useState({ tongue: base.tongue, grade: base.grade });
  const [name, setName] = useState(me?.named ? (me.name ?? "") : "");
  const stage = useRef<HTMLDivElement>(null);
  const preview = useRef<HeroPreview | null>(null);
  const shown = useRef(look);
  shown.current = look;
  useEffect(() => {
    let live = true;
    import("../client/preview")
      .then(({ HeroPreview }) => {
        if (!live || !stage.current) return;
        preview.current = new HeroPreview(stage.current, still);
        preview.current.show(shown.current);
      })
      .catch(() => {
        /* Without WebGL the names and descriptions still do the job. */
      });
    return () => {
      live = false;
      preview.current?.dispose();
      preview.current = null;
    };
  }, [still]);
  useEffect(() => preview.current?.show(look), [look]);
  const hero = HEROES[look];
  return (
    <div className="p-hero">
      <div ref={stage} className="p-hero__stage" onPointerMove={(e) => e.buttons && preview.current?.turn(e.movementX * 0.012)} />
      <form
        className="p-paper p-hero__form"
        onSubmit={(e) => {
          e.preventDefault();
          confirm({ look, ...words }, name.trim());
        }}
      >
        <h1>Who sails?</h1>
        <fieldset className="p-heroes">
          <legend className="p-hidden">Choose a pirate</legend>
          {HEROES.map((h, n) => (
            <label key={h.name}>
              <input type="radio" name="look" checked={look === n} onChange={() => setLook(n)} />
              <span>{h.name}</span>
            </label>
          ))}
        </fieldset>
        <p className="p-says" aria-live="polite">
          {hero.text}
        </p>
        <label className="p-field">
          <span>Your name on the crew list</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder={me?.name ?? "Optional"} autoComplete="nickname" />
          <small>Other players can see it. Leave it empty to sail as a numbered sailor.</small>
        </label>
        <WordChoices save={words} onPrefs={(p) => setWords((w) => ({ ...w, ...p }))} />
        {error ? (
          <p className="p-wrong" role="alert">
            {error}
          </p>
        ) : null}
        <div className="p-row p-hero__go">
          <button type="submit" className="p-btn" disabled={busy}>
            <Hat /> {busy ? "One moment…" : label}
          </button>
          <button type="button" className="p-btn p-btn--plain" onClick={back}>
            Back
          </button>
        </div>
      </form>
    </div>
  );
}

function Crews({ invited, busy, known, error, back, sail, attempt }: { invited: string; busy: boolean; known: boolean; error: string; back: () => void; sail: (code: string) => void; attempt: (run: () => Promise<void>) => Promise<void> }) {
  const [rooms, setRooms] = useState<{ code: string; name: string; pvp: boolean; crew: number }[] | null>(null);
  const [code, setCode] = useState(invited);
  const [name, setName] = useState("");
  const [open, setOpen] = useState(true);
  const [pvp, setPvp] = useState(false);
  useEffect(() => {
    let live = true;
    const look = () =>
      document.hidden ||
      api<{ rooms: typeof rooms }>("pirates/rooms")
        .then((r) => live && setRooms(r.rooms))
        .catch(() => live && setRooms((old) => old ?? []));
    look();
    const t = setInterval(look, 6000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);
  const join = (e: FormEvent) => {
    e.preventDefault();
    void attempt(async () => {
      const { room } = await api<{ room: { code: string } }>(`pirates/rooms?code=${encodeURIComponent(code)}`);
      sail(room.code);
    });
  };
  const create = (e: FormEvent) => {
    e.preventDefault();
    void attempt(async () => {
      const made = await api<{ code: string }>("pirates/rooms", { body: { name, open, pvp, solo: false } });
      sail(made.code);
    });
  };
  return (
    <div className="p-crews">
      <div className="p-paper">
        <h1>Find a crew</h1>
        <p>Everyone in a crew shares one world. You fight the same enemies, solve locks together and keep your own progress.</p>
        {error ? (
          <p className="p-wrong" role="alert">
            {error}
          </p>
        ) : null}
        <div className="p-columns">
          <section>
            <h2>Join with a code</h2>
            <form onSubmit={join} className="p-write">
              <label>
                <span>Crew code</span>
                <input className="p-code-input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} maxLength={5} autoCapitalize="characters" autoComplete="off" spellCheck={false} />
              </label>
              <button type="submit" className="p-btn" disabled={busy || code.length < 5}>
                <Anchor /> Join
              </button>
            </form>
            <h2>Crews looking for hands</h2>
            {rooms === null ? (
              <p>Looking along the quay…</p>
            ) : rooms.length ? (
              <ul className="p-rooms">
                {rooms.map((r) => (
                  <li key={r.code}>
                    <div>
                      <h3>{r.name}</h3>
                      <p className="p-kind">
                        {r.crew} of {MAX_CREW} aboard{r.pvp ? ", duels on" : ""}
                      </p>
                    </div>
                    <button type="button" className="p-btn p-btn--small" disabled={busy} onClick={() => sail(r.code)} aria-label={`Join ${r.name}`}>
                      Join
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No public crew is at sea right now. Start one, and it will appear here for others.</p>
            )}
          </section>
          <section>
            <h2>Start a crew</h2>
            <form onSubmit={create} className="p-form">
              <label className="p-field">
                <span>Crew name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder="Optional" autoComplete="off" />
              </label>
              <label className="p-switch">
                <input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} />
                <span>
                  Public<small>Anyone can find it in the list. Private crews need the code.</small>
                </span>
              </label>
              <label className="p-switch">
                <input type="checkbox" checked={pvp} onChange={(e) => setPvp(e.target.checked)} />
                <span>
                  Duels<small>Crewmates’ swords and cannons can hurt each other.</small>
                </span>
              </label>
              <button type="submit" className="p-btn" disabled={busy}>
                <Crew /> Launch the crew
              </button>
            </form>
          </section>
        </div>
        <button type="button" className="p-link" onClick={back}>
          Back to the title
        </button>
        {known ? null : <p className="p-kind">You will sail as Rohan Vale until you choose a pirate from the title screen.</p>}
      </div>
    </div>
  );
}
