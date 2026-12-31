"use client";
import type { Settings } from "../client/settings";
import { type Grade, GRADES, type Save } from "../shared/protocol";
import { type Tongue, TONGUE_IDS, TONGUES } from "../shared/vocabulary";

export function Choices<T extends string>({ legend, name, value, options, onPick, note }: { legend: string; name: string; value: T; options: { value: T; label: string; text?: string }[]; onPick: (v: T) => void; note?: string }) {
  return (
    <fieldset className="p-choices">
      <legend>{legend}</legend>
      <div>
        {options.map((o) => (
          <label key={o.value}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onPick(o.value)} />
            <span>
              <b>{o.label}</b>
              {o.text ? <small>{o.text}</small> : null}
            </span>
          </label>
        ))}
      </div>
      {note ? <p className="p-kind">{note}</p> : null}
    </fieldset>
  );
}
function Slider({ label, value, max = 1, min = 0, onSlide }: { label: string; value: number; max?: number; min?: number; onSlide: (v: number) => void }) {
  return (
    <label className="p-slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={0.05} value={value} onChange={(e) => onSlide(Number(e.target.value))} />
    </label>
  );
}
function Switch({ label, on, onTurn }: { label: string; on: boolean; onTurn: (on: boolean) => void }) {
  return (
    <label className="p-switch">
      <input type="checkbox" checked={on} onChange={(e) => onTurn(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function WordChoices({ save, onPrefs }: { save: Pick<Save, "tongue" | "grade">; onPrefs: (p: { tongue?: Tongue; grade?: Grade }) => void }) {
  return (
    <>
      <Choices legend="Language to learn" name="tongue" value={save.tongue} options={TONGUE_IDS.map((t) => ({ value: t, label: TONGUES[t].name }))} onPick={(tongue) => onPrefs({ tongue })} note="Changing it scatters any letters you have gathered for an unfinished shrine." />
      <Choices legend="Word puzzles" name="grade" value={save.grade} options={(Object.keys(GRADES) as Grade[]).map((g) => ({ value: g, label: GRADES[g].label, text: `${GRADES[g].text}. Rewards × ${GRADES[g].factor}` }))} onPick={(grade) => onPrefs({ grade })} />
    </>
  );
}

export function SettingsForm({ settings: s, onChange, save, onPrefs, inGame = false }: { settings: Settings; onChange: (s: Settings) => void; save: Pick<Save, "tongue" | "grade"> | null; onPrefs: (p: { tongue?: Tongue; grade?: Grade }) => void; inGame?: boolean }) {
  const set = (patch: Partial<Settings>) => onChange({ ...s, ...patch });
  return (
    <div className="p-settings">
      <fieldset>
        <legend>Sound</legend>
        <Switch label="Sound on" on={!s.mute} onTurn={(on) => set({ mute: !on })} />
        <Slider label="Everything" value={s.master} onSlide={(master) => set({ master })} />
        <Slider label="Music" value={s.music} onSlide={(music) => set({ music })} />
        <Slider label="Swords, cannons and footsteps" value={s.effects} max={1.5} onSlide={(effects) => set({ effects })} />
      </fieldset>
      <fieldset>
        <legend>View</legend>
        <Slider label="How fast you look around" value={s.sensitivity} min={0.3} max={2.5} onSlide={(sensitivity) => set({ sensitivity })} />
        <Switch label="Invert up and down" on={s.invert} onTurn={(invert) => set({ invert })} />
        <Switch label="Steady camera, no opening film" on={s.still} onTurn={(still) => set({ still })} />
      </fieldset>
      <Choices
        legend="Picture"
        name="quality"
        value={s.quality}
        options={[
          { value: "auto", label: "Automatic", text: "Suits this device" },
          { value: "low", label: "Light", text: "Older phones and laptops" },
          { value: "medium", label: "Standard", text: "Shadows and sunbeams" },
          { value: "high", label: "Cinematic", text: "Reflections, for strong desktops" },
        ]}
        onPick={(quality) => set({ quality })}
        note={inGame ? "A new picture setting takes effect the next time you set sail." : undefined}
      />
      {save ? <WordChoices save={save} onPrefs={onPrefs} /> : null}
    </div>
  );
}
