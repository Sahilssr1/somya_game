"use client";
import Link from "next/link";
import { type ReactNode, type RefObject, useRef } from "react";
import { setSound, useSoundSetting } from "@/lib/sound";
import { useFullscreen } from "../Fullscreen";
import { Gear } from "../icons";
import { set3d, use3d } from "../Scene";

export function Switch({ label, note, on, onTurn }: { label: string; note?: string; on: boolean; onTurn: (on: boolean) => void }) {
  return (
    <label className="switch">
      <span>
        {label}
        {note ? <small>{note}</small> : null}
      </span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onTurn(e.target.checked)} />
    </label>
  );
}

/** Sound, picture, rules and the way out, in one place, for the daily puzzles. */
export function GameMenu({ target, onRules, timed, children }: { target: RefObject<HTMLElement | null>; onRules: () => void; timed: boolean; children?: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  const sound = useSoundSetting();
  const threeD = use3d();
  const full = useFullscreen(target);
  const close = () => box.current?.close();
  return (
    <>
      <button type="button" className="menu-btn" onClick={() => box.current?.showModal()} aria-label="Menu and settings">
        <Gear size={22} />
        <span aria-hidden="true">Menu</span>
      </button>
      <dialog ref={box} className="sheet" aria-labelledby="game-menu-title" onClick={(e) => e.target === e.currentTarget && close()}>
        <div className="sheet__body game-menu">
          <h2 id="game-menu-title">Menu</h2>
          {timed ? <p>The timer keeps running while this is open.</p> : null}
          <div className="switches">
            <Switch label="Sound" on={sound} onTurn={setSound} />
            <Switch label="Full screen" on={full.on} onTurn={() => void full.toggle()} />
            <Switch label="3D scenes" note="Off is lighter on older devices" on={threeD} onTurn={set3d} />
          </div>
          <div className="button-row">
            <button type="button" className="btn btn--primary" onClick={close}>
              Back to the puzzle
            </button>
            <button type="button" className="btn btn--line" onClick={() => (close(), onRules())}>
              Rules
            </button>
          </div>
          <p className="game-menu__exit">
            <Link className="text-link" href="/#games-title">
              Save and exit
            </Link>
            <span>Your guesses are kept, so you can come back to this puzzle.</span>
          </p>
          {children}
        </div>
      </dialog>
    </>
  );
}
