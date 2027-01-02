/** The cutscenes of The Curse of the Forgotten Ship. Each is a list of shots taken in the world as it stands, with the people who are in it. */
import type { Vector3 } from "three";
import type { ClipName } from "./clips";

/** One held picture: who says what, and where the camera is. */
export interface Take {
  seconds?: number;
  /** A chapter heading or a place. */
  title?: { kicker?: string; main: string; line?: string };
  /** Somebody speaking, or the log being read. */
  who?: string;
  says?: string;
  /** From and to, as the shot runs. */
  from: Aim;
  to?: Aim;
  fov?: [number, number];
  blur?: number;
  /** Black before and after. */
  cut?: boolean;
  start?: () => void;
}
/** An eye, and what it looks at. */
export type Aim = [eye: Vector3, look: Vector3];
/** What a scene can ask of the world. */
export interface Stage {
  /** A place on The Black Horizon, in metres from her middle: to port, up from the keel line, towards the bow. */
  deck(u: number, y: number, v: number): Vector3;
  /** A place relative to the player: to their right, up, and in front. */
  me(right: number, up: number, ahead: number): Vector3;
  /** A place relative to another ship by her colours, or null if she is not there. */
  ship(flag: "comma" | "silence", u: number, y: number, v: number): Vector3 | null;
  /** A place relative to somebody of the crew, or a villager. */
  by(who: string, right: number, up: number, ahead: number): Vector3 | null;
  /** Puts an actor on the deck of The Black Horizon, or of the ship being fought over, until the film ends. */
  actor(kind: "thorne" | "vane" | "captain", on: "horizon" | "prize", u: number, v: number, face: number, clip?: { name: ClipName; hold?: boolean; to?: number }): void;
  act(who: string, clip: ClipName): void;
  /** An island from the sea, going round it. */
  isle(n: number, angle: number, far: number, high: number): Aim;
  bell(): void;
  weather(name: "moonlit" | "storm" | "mist" | "golden" | "dawn" | null): void;
  sound(kind: "chime" | "fanfare" | "thunder" | "creak" | "whisper"): void;
  prize(u: number, y: number, v: number): Vector3 | null;
}

const LOOK: Record<string, [number, number, number, number, number, number]> = {
  // eye (u, y, v) then look (u, y, v)
  bow: [13, 3, 24, 0, 6, 0], port: [26, 5, 3, 0, 7, 0], high: [14, 21, -17, 0, 4, 2], stern: [-9, 6, -24, 0, 6, -6], keel: [17, 0.9, 12, 0, 9, 0], deck: [2.4, 4, -4.2, -0.4, 3.4, 5], wheel: [1.9, 5.7, -4.6, 0, 5.1, -8.5], table: [1.7, 4, -3.8, -0.1, 3.1, -5.6], log: [0.3, 5.5, -9.3, 1.8, 4.95, -10.5], mast: [3, 3.4, 4, 0, 16, -1],
};
export function scene(id: string, s: Stage): Take[] | null {
  const hz = (a: string, b = a): { from: Aim; to: Aim } => {
    const [p, q] = [LOOK[a], LOOK[b]];
    return { from: [s.deck(p[0], p[1], p[2]), s.deck(p[3], p[4], p[5])], to: [s.deck(q[0] * (a === b ? 0.84 : 1), q[1] + (a === b ? 0.5 : 0), q[2] * (a === b ? 0.9 : 1)), s.deck(q[3], q[4], q[5])] };
  };
  const on = (who: string, near = 1.5): { from: Aim; to: Aim } | null => {
    const eye = s.by(who, 0.55, 1.55, near);
    const face = s.by(who, 0, 1.52, 0);
    const end = s.by(who, 0.35, 1.56, near * 0.8);
    return eye && face && end ? { from: [eye, face], to: [end, face] } : null;
  };
  const you: { from: Aim; to: Aim } = { from: [s.me(0.7, 1.6, 1.9), s.me(0, 1.5, 0)], to: [s.me(0.45, 1.6, 1.5), s.me(0, 1.52, 0)] };
  const foe = (flag: "comma" | "silence", eye: [number, number, number], end: [number, number, number], look: [number, number, number] = [0, 7, 0]) => {
    const [a, b, c] = [s.ship(flag, ...eye), s.ship(flag, ...end), s.ship(flag, ...look)];
    return a && b && c ? { from: [a, c] as Aim, to: [b, c] as Aim } : hz("stern");
  };
  /** Whoever is aboard speaks; if they are not in sight the camera stays on the ship. */
  const say = (who: string, name: string, says: string, clip: ClipName = "interact"): Take => ({ ...(on(who) ?? hz("deck")), who: name, says, blur: 0.5, fov: [40, 36], start: () => s.act(who, clip) });
  const log = (says: string): Take => ({ ...hz("log"), who: "The captain’s log", says, blur: 0.6, fov: [38, 33] });
  const told = (says: string, view: string, more: Partial<Take> = {}): Take => ({ ...hz(view), says, ...more });

  switch (id) {
    case "arrival":
      return [
        { ...hz("keel"), cut: true, fov: [44, 38], title: { kicker: "Chapter One", main: "The Ship That Came Alone" }, start: () => (s.weather("dawn"), s.sound("creak")) },
        told("She came in on the night tide, against the wind, with no light at her mast.", "bow"),
        told("Nobody in Saffron Cove heard an anchor drop. Nobody saw a soul on deck.", "high", { start: () => s.sound("whisper") }),
        told("And when people turned away from her, they forgot what they had been looking at. All but you.", "port"),
      ];
    case "deck":
      return [told("The deck is swept. The ropes are coiled. Somebody kept this ship well, and not long ago.", "deck", { cut: true }), { ...hz("wheel"), says: "The wheel moves a little, to and fro, as if a hand had only just left it.", blur: 0.5 }];
    case "found-log":
      return [log("Eleven captains have signed this book. I hold the page to the light. Eleven names have been rubbed out."), log("Under the last, the paper is still warm.")];
    case "found-lamp":
      return [{ from: [s.deck(-0.4, 5, -9.4), s.deck(-1.75, 4.8, -10.5)], to: [s.deck(-0.9, 5, -9.8), s.deck(-1.75, 4.8, -10.5)], says: "The lantern burns with no oil in it. In its light your shadow has a companion.", blur: 0.7, start: () => s.sound("whisper") }];
    case "found-bell":
      return [{ from: [s.deck(2, 4, 4.3), s.deck(0.75, 3.8, 6.15)], to: [s.deck(1.5, 4, 4.9), s.deck(0.75, 3.8, 6.15)], says: "THE BLACK HORIZON, says the bell. Below that there is a list of her crew. It is perfectly smooth.", blur: 0.7, start: () => s.bell() }];
    case "chest":
      return [
        told("Inside lie a scrap of chart, a silver clasp, and one hundred and seventy empty labels, each tied with a thread.", "deck", { cut: true, start: () => s.sound("chime") }),
        { ...hz("mast"), who: "A voice in the timbers", says: "One hundred and seventy words. They were my cargo. Find them, captain, before I forget what I was carrying.", start: () => s.sound("whisper") },
      ];
    case "after-secret-tell":
      return [say("mara", "Mara Quill", "Eleven captains, and not one name. Then I’ll tell you this: bring her to any jetty I have a say in, and she’ll be mended. No bill."), say("mara", "Mara Quill", "And, captain… if you find out who the last one was, come and tell me. I don’t know why I want to know.")];
    case "after-secret-keep":
      return [say("mara", "Mara Quill", "Nothing at all? No. Well. People don’t usually hold their coat shut like that over nothing.")];
    case "crew":
      return [
        { ...hz("stern"), cut: true, title: { kicker: "Chapter Two", main: "Hands for the Ropes" }, start: () => s.sound("fanfare") },
        told("One pair of hands can steer her. It takes more to fight her, and a good deal more to trust her.", "wheel"),
      ];
    case "rival":
      return [
        { ...hz("deck"), cut: true, says: "Three of you, on a deck made for forty. It sounds less empty than it did.", start: () => s.bell() },
        say("juno", "Juno Marsh", "Word from the Falls, captain. There’s a woman asking after this ship. Red sail. Calls herself Thorne."),
        say("teo", "Teo Finch", "She told the harbour there’s a loose board by the third gun. There is. I found it an hour ago."),
        { ...hz("bow"), cut: true, title: { kicker: "Chapter Three", main: "The Red Comma" } },
      ];
    case "comma":
      return [
        told("A red sail stands off in the open water between the islands. She is not hiding. She is waiting.", "stern", { cut: true }),
        say("bastian", "Bastian Kole", "She’ll try for your stern, captain. Everyone with sense does. Keep your side to her, hurt her, then go aboard and finish it."),
      ];
    case "yield": {
      s.actor("thorne", "prize", 0.2, 3.9, Math.PI, { name: "dieKnees", hold: true, to: 0.42 });
      const [a, b, c, d] = [s.prize(1.5, 3.7, 2), s.prize(0.2, 3.35, 3.9), s.prize(1.1, 3.6, 2.4), s.prize(6, 7, -4)];
      const close: { from: Aim; to: Aim } = a && b && c ? { from: [a, b], to: [c, b] } : hz("deck");
      return [
        { from: d && b ? [d, b] : hz("high").from, to: close.from, cut: true, who: "Captain Thorne", says: "Go on, then. Ask me how I knew about the gun." },
        { ...close, who: "Captain Thorne", says: "I dream about that ship. I know where the floor creaks. I know there’s a cup hook in the cabin at just my height.", blur: 0.5 },
        { ...close, who: "Captain Thorne", says: "And every port I was ever happy in tells me they have never seen my face.", blur: 0.5 },
      ];
    }
    case "after-mercy-spare":
      return [{ ...you, says: "You hand her the sword, hilt first. It is a while before she takes it." }, { ...hz("stern"), who: "Captain Thorne", says: "You’re a fool, captain. Stay one. When you need a red sail, look behind you." }];
    case "after-mercy-plunder":
      return [{ ...hz("deck"), says: "Crate after crate comes over the rail. Bastian will not look at you." }, { ...hz("stern"), who: "Captain Thorne", says: "I have a very long memory. It’s the only one I’ve got. You’re in it now." }];
    case "chart":
      return [
        { ...hz("table"), cut: true, title: { kicker: "Chapter Four", main: "The Lying Chart" } },
        { ...hz("table"), says: "Two scraps, drawn by one hand. Where they should show open water, they show a hole.", blur: 0.5 },
        say("juno", "Juno Marsh", "There’s a man at the temple who reads stars. He’s been writing to this ship for nine years. The letters were in the chest."),
      ];
    case "liar":
      return [
        { ...hz("table"), cut: true, says: "Three scraps now. Five bearings run in from five islands, and they all stop at the same empty place.", blur: 0.5 },
        say("salim", "Salim Noor", "This line cannot be right. I have sailed it. There is nothing there. And yet my hand is shaking, captain, and my hand is never wrong."),
        told("Then follow it, and see what nothing looks like.", "wheel"),
      ];
    case "hunted":
      return [
        { ...foe("silence", [24, 3, 30], [18, 5, 24]), cut: true, says: "The wind drops. The gulls stop. Behind you, where there was no ship, there is a ship.", start: () => (s.weather("mist"), s.sound("whisper")) },
        say("salim", "Salim Noor", "The Silence. Do not fire on her. You cannot hurt what nobody remembers. Put the wind behind you and run!", "raise"),
      ];
    case "forgetting":
      return [
        told("You lose her in the dark. By morning something else is lost.", "high", { cut: true, start: () => s.weather(null) }),
        say("juno", "Juno Marsh", "My mother taught me this knot. Her name was… She had red hands. She sang. Captain, what was my mother’s name?"),
        say("teo", "Teo Finch", "It’s in the wood. Every crew, every time. First they forget home. Then home forgets them."),
        { ...hz("bow"), cut: true, title: { kicker: "Chapter Five", main: "Names in the Dark" } },
      ];
    case "portrait":
      s.actor("captain", "horizon", 0.9, -11, 0.3);
      return [
        log("“Cassia Quill, of Saffron Cove. Three good years. Then I went ashore to buy bread, and the baker asked my name, and I did not have one.”"),
        log("“I have a sister who sets out two cups. If you are reading this, go and tell her whose the second one is.”"),
        say("amara", "Doctor Osei", "Quill. Like your harbour mistress. And a woman with a red sail who knows where the floor creaks."),
        { ...hz("stern"), says: "Captain Thorne did not want to steal this ship. She was trying to come home." },
      ];
    case "after-sisters-tell":
      return [say("mara", "Mara Quill", "Cassia. Cass. She can’t whistle. She thinks she can. Oh. Oh, I had a sister."), say("mara", "Mara Quill", "Find her. Tell her the tea’s gone cold. Tell her I made it anyway, every night.")];
    case "after-sisters-hide":
      return [say("mara", "Mara Quill", "You’ve a kind face when you lie. Here. For your crew. Somebody ought to be looked after.")];
    case "isle":
      return [
        { from: s.isle(4, 0.4, 2.3, 9), to: s.isle(4, 0.7, 1.9, 14), cut: true, fov: [40, 34], title: { kicker: "Chapter Six", main: "What the Sea Forgot" } },
        { ...hz("wheel"), says: "The last scrap is on the isle where the Unwriter keeps what it has eaten. It would be. Nobody ever hid a thing where it was easy." },
      ];
    case "whole":
      s.actor("vane", "horizon", 0, -8.1, 0);
      return [
        { ...hz("table"), cut: true, says: "The chart is whole. So is the letter on the back of it.", blur: 0.5, start: () => s.sound("chime") },
        { ...hz("wheel"), who: "Elias Vane, first captain", says: "The storm offered me a bargain. Every man would live. I had only to give it their names. I gave them.", start: () => s.weather("storm") },
        { ...hz("wheel"), who: "Elias Vane, first captain", says: "Nobody has ever thanked me. Nobody knows who I am. So nobody shall know anything at all.", blur: 0.4 },
        { ...(on("salim") ?? hz("deck")), who: "Salim Noor", says: "Then the Unwriter is not the monster. It is only his shadow. He is still at sea. He is where the five lines cross.", start: () => s.weather(null) },
      ];
    case "council":
      return [
        { ...hz("deck"), cut: true, says: "You ring the bell. They come, all of them, and for once nobody makes a joke.", start: () => s.bell() },
        say("bastian", "Bastian Kole", "I have been saving something loud.", "cheer"),
        say("amara", "Doctor Osei", "I’ve written everyone’s name on their own sleeve. Do not take your coats off."),
        say("juno", "Juno Marsh", "Shadow first, then the man. Say the word, captain, and we’ll remember who said it.", "raise"),
        { ...hz("bow"), cut: true, title: { kicker: "The Last Chapter", main: "The Curse of the Forgotten Ship" }, start: () => s.sound("fanfare") },
      ];
    case "shadow":
      return [
        { ...hz("high"), cut: true, says: "The Unwriter is gone, and every voice in the islands comes back at once. But far out, where five lines cross, it is still quiet." },
        { ...hz("wheel"), says: "Stillwater. No wind has ever been written down there. Set a course." },
      ];
    case "silence":
      return [
        { ...hz("stern"), cut: true, says: "The swell dies. The rain falls and makes no sound.", start: () => (s.weather("storm"), s.sound("thunder")) },
        { ...foe("silence", [30, 2, 26], [20, 4, 20]), who: "The Nameless Captain", says: "You have brought my ship home." },
        { ...foe("silence", [-15, 9, -22], [-12, 12, -16]), who: "The Nameless Captain", says: "Come aboard, all of you. There is always room. Nobody is ever here." },
      ];
    case "fall": {
      s.actor("vane", "prize", 0, 3.9, Math.PI, { name: "dieKnees", hold: true, to: 0.45 });
      const [a, b, c] = [s.prize(1.6, 3.8, 1.9), s.prize(0, 3.4, 3.9), s.prize(1.1, 3.7, 2.4)];
      const close: { from: Aim; to: Aim } = a && b && c ? { from: [a, b], to: [c, b] } : hz("deck");
      return [
        { ...close, cut: true, who: "The Nameless Captain", says: "I kept them alive. Tell me that was worth something.", blur: 0.4 },
        { ...you, says: "You open the log at the first page. The ink has come back. You read it to him out loud." },
        { ...close, who: "Elias Vane", says: "Elias. Yes. That was it. My mother used to shout it from the door. Elias… supper.", blur: 0.5, start: () => s.sound("chime") },
      ];
    }
    case "after-name-sign":
      return [{ ...hz("log"), says: "You sign. The ink goes in like water into sand. Every rope on the ship pulls tight at once.", blur: 0.5, start: () => s.sound("creak") }];
    case "after-name-free":
      return [{ ...hz("log"), says: "You write until the pen runs dry. Eleven captains. Four hundred hands. On every shore somebody looks up from their supper and says a name.", blur: 0.5, start: () => s.sound("chime") }];
    case "signed":
      return [
        { ...hz("bow"), cut: true, says: "They tell stories about her still. The black ship with a captain nobody can describe, who is always there when a word goes missing.", start: () => s.weather("golden") },
        { ...hz("stern"), says: "You have not been ashore for bread in some time. You are not sure you would want to." },
        { ...hz("keel"), cut: true, fov: [44, 34], title: { kicker: "The Curse of the Forgotten Ship", main: "The Black Horizon has a captain" }, start: () => s.sound("fanfare") },
      ];
    case "freed":
      return [
        { ...hz("bow"), cut: true, says: "In Saffron Cove a woman with a red sail walks up from the jetty. She stops at an open door. There are two cups on the table.", start: () => s.weather("golden") },
        { ...(on("mara") ?? hz("port")), who: "Mara Quill", says: "You’re late, Cass.", blur: 0.5 },
        { ...hz("deck"), says: "And aboard The Black Horizon, for the first time in a hundred years, somebody has written out the whole crew, and every name has stayed." },
        { ...hz("keel"), cut: true, fov: [44, 34], title: { kicker: "The Curse of the Forgotten Ship", main: "Every name came home" }, start: () => s.sound("fanfare") },
      ];
    case "scrap-1":
      return [{ ...you, says: "Under glass, in a dead man’s hand: “The wind asked what I would give. I said, anything.”", start: () => s.sound("whisper") }];
    case "scrap-2":
      return [{ ...you, says: "“At supper I raised a glass to them, and could not think of a single name.”", start: () => s.sound("whisper") }];
    case "scrap-3":
      return [{ ...you, says: "“They went ashore and their wives did not know them. They came back aboard. Where else could they go?”", start: () => s.sound("whisper") }];
    case "scrap-4":
      return [{ ...you, says: "“If they cannot have their names, then nobody shall have any.” It is signed, and the signature is a hole in the paper.", start: () => s.sound("whisper") }];
  }
  // The first sight of an island.
  const land = /^land-([1-4])$/.exec(id);
  if (land) {
    const n = Number(land[1]);
    const words = [
      "", "Water falls from the cliffs here with a sound like a crowd in the next room.", "Forty peoples carved their letters into these walls. The sea has read most of them.",
      "It is always night under the rock. The lamps went out one by one, and nobody would say who put them out.", "No birds. No surf. Even your own footsteps arrive a little late.",
    ];
    return [
      { from: s.isle(n, 0.2, 2.1, 6), to: s.isle(n, 0.55, 1.7, 17), cut: true, seconds: 5, fov: [42, 34], title: { main: ["", "Whispering Falls", "The Temple of Tongues", "Lantern Cavern", "The Isle of the Lexicon"][n] }, start: () => s.sound("fanfare") },
      { from: s.isle(n, 1.1, 1.25, 24), to: s.isle(n, 1.35, 1.1, 15), says: words[n], seconds: 5 },
    ];
  }
  return null;
}
/** Long enough to read, and no longer. */
export const lasts = (t: Take) => t.seconds ?? (t.title ? 4.6 : Math.min(9.5, 2.2 + (t.says?.length ?? 0) * 0.052));
/** Every scene there is, for the tests. */
export const SCENES = [
  "arrival", "deck", "found-log", "found-lamp", "found-bell", "chest", "after-secret-tell", "after-secret-keep", "crew", "rival", "comma", "yield", "after-mercy-spare", "after-mercy-plunder", "chart", "liar", "hunted", "forgetting", "portrait",
  "after-sisters-tell", "after-sisters-hide", "isle", "whole", "council", "shadow", "silence", "fall", "after-name-sign", "after-name-free", "signed", "freed", "scrap-1", "scrap-2", "scrap-3", "scrap-4", "land-1", "land-2", "land-3", "land-4",
];
