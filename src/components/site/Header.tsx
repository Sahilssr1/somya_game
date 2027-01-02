"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { setSound, useSoundSetting } from "@/lib/sound";
import { Close, Flame, Mark, Menu, SoundOff, SoundOn } from "../icons";
import { usePlayer } from "../player";

const LINKS = [
  ["/", "Today"],
  ["/pirates", "Pirates"],
  ["/voyage", "Voyage"],
  ["/practice", "Practice"],
  ["/archive", "Archive"],
  ["/leaderboard", "Leaderboard"],
  ["/how-to-play", "How to play"],
] as const;

export function Header() {
  const path = usePathname();
  const { player } = usePlayer();
  const sound = useSoundSetting();
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  // On the home page the bar lies over the picture until the page moves.
  const [clear, setClear] = useState(true);
  useEffect(() => {
    const see = () => setClear(window.scrollY < 24);
    see();
    window.addEventListener("scroll", see, { passive: true });
    return () => window.removeEventListener("scroll", see);
  }, []);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  const links = LINKS.map(([href, label]) => (
    <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
      {label}
    </Link>
  ));
  return (
    <header className={`header ${path === "/" ? `header--over ${clear ? "is-clear" : ""}` : ""}`}>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <div className="wrap header__row">
        <Link href="/" className="wordmark" aria-label="LingoQuest by Somya Translators, home">
          <Mark />
          <span>
            LingoQuest<small>by Somya Translators</small>
          </span>
        </Link>
        <nav className="header__nav" aria-label="Main">
          {links}
        </nav>
        <div className="header__tools">
          <button type="button" className="icon-btn" onClick={() => setSound(!sound)} aria-pressed={sound} aria-label="Sound effects">
            {sound ? <SoundOn /> : <SoundOff />}
          </button>
          <Link href="/profile" className="player-chip" aria-label={player ? `Your profile. Streak: ${player.streak}. Level ${player.level.number}.` : "Your profile"}>
            {player ? (
              <>
                <span className="player-chip__streak">
                  <Flame size={17} />
                  {player.streak}
                </span>
                <span className="avatar">{player.avatar}</span>
              </>
            ) : (
              <span>Profile</span>
            )}
          </Link>
          <button type="button" className="icon-btn header__burger" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}>
            <Menu />
          </button>
        </div>
      </div>
      <dialog ref={dialog} className="menu" onClose={() => setOpen(false)} aria-label="Menu">
        <button type="button" className="icon-btn menu__close" onClick={() => setOpen(false)} aria-label="Close menu">
          <Close />
        </button>
        <nav aria-label="Menu" onClick={() => setOpen(false)}>
          {links}
          <Link href="/profile" aria-current={path === "/profile" ? "page" : undefined}>
            Profile
          </Link>
        </nav>
      </dialog>
    </header>
  );
}
