"use client";
import { firstGuess, type Graphics, LADDER, PRESET_TEXT, type Preset, PRESETS } from "../client/graphics";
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
export function Slider({ label, value, max = 1, min = 0, onSlide }: { label: string; value: number; max?: number; min?: number; onSlide: (v: number) => void }) {
  return (
    <label className="p-slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={0.05} value={value} onChange={(e) => onSlide(Number(e.target.value))} />
    </label>
  );
}
export function Switch({ label, on, onTurn }: { label: string; on: boolean; onTurn: (on: boolean) => void }) {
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

const PICKS: [keyof Graphics, string, [string, number | string][]][] = [
  ["resolution", "Sharpness", [["Half", 0.5], ["Three quarters", 0.75], ["Nearly full", 0.9], ["Full", 1]]],
  ["shadows", "Shadows", [["Off", 0], ["Soft", 1024], ["Fine", 2048], ["Finest", 4096]]],
  ["textures", "Surfaces", [["Small", "small"], ["Large", "large"]]],
  ["smoothing", "Edge smoothing", [["Off", 0], ["2×", 2], ["4×", 4]]],
  ["effects", "Effects", [["None", 0], ["Sunbeams", 1], ["Contact shade and glow", 2], ["Mirrored sea as well", 3]]],
  ["view", "Distance and plants", [["Near", 0.5], ["Middle", 0.75], ["Far", 1], ["Farthest", 1.3]]],
];
function Picture({ s, set, chosen }: { s: Settings; set: (p: Partial<Settings>) => void; chosen?: Preset }) {
  const title = (p: Preset) => p[0].toUpperCase() + p.slice(1);
  return (
    <>
      <Choices
        legend="Picture"
        name="preset"
        value={s.preset}
        options={[
          { value: "auto", label: "Automatic", text: chosen && s.preset === "auto" ? `Now: ${title(chosen)}` : "Watches the frame rate and adjusts" },
          ...LADDER.map((p) => ({ value: p, label: title(p), text: PRESET_TEXT[p] })),
          ...(s.preset === "custom" ? [{ value: "custom" as const, label: "Your own", text: "Set below" }] : []),
        ]}
        onPick={(preset) => set({ preset, graphics: preset === "auto" ? PRESETS[chosen ?? firstGuess()] : preset === "custom" ? s.graphics : PRESETS[preset] })}
      />
      <details className="p-fine">
        <summary>Fine settings</summary>
        {PICKS.map(([key, label, choices]) => (
          <label key={key} className="p-select">
            <span>{label}</span>
            <select value={String(s.graphics[key])} onChange={(e) => set({ preset: "custom", graphics: { ...s.graphics, [key]: choices.find(([, v]) => String(v) === e.target.value)![1] } as Graphics })}>
              {choices.map(([text, v]) => (
                <option key={text} value={String(v)}>
                  {text}
                </option>
              ))}
            </select>
          </label>
        ))}
      </details>
      <Choices
        legend="Frame rate"
        name="fps"
        value={String(s.fps)}
        options={[
          { value: "0", label: "As high as it goes" },
          { value: "60", label: "60 a second" },
          { value: "30", label: "30 a second", text: "Saves battery" },
        ]}
        onPick={(v) => set({ fps: Number(v) as Settings["fps"] })}
      />
    </>
  );
}

export function SettingsForm({ settings: s, onChange, save, onPrefs, chosen }: { settings: Settings; onChange: (s: Settings) => void; save: Pick<Save, "tongue" | "grade"> | null; onPrefs: (p: { tongue?: Tongue; grade?: Grade }) => void; /** What Automatic has settled on, while playing. */ chosen?: Preset }) {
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
        <Switch label="Hold the mouse inside the game, so that moving it looks round. Esc lets it go" on={s.capture} onTurn={(capture) => set({ capture })} />
        <Switch label="Invert up and down" on={s.invert} onTurn={(invert) => set({ invert })} />
        <Switch label="Steady camera, no opening film" on={s.still} onTurn={(still) => set({ still })} />
      </fieldset>
      <fieldset>
        <legend>Touch controls</legend>
        <Switch label="Left-handed: stick on the right, buttons on the left" on={s.lefty} onTurn={(lefty) => set({ lefty })} />
        <Slider label="Size of the buttons" value={s.controls} min={0.8} max={1.3} onSlide={(controls) => set({ controls })} />
      </fieldset>
      <Picture s={s} set={set} chosen={chosen} />
      {save ? <WordChoices save={save} onPrefs={onPrefs} /> : null}
    </div>
  );
}
