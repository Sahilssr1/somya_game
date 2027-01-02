import { CHAPTERS } from "./story";

export type Goal =
  | { type: "talk"; npc: string; say: string[] }
  | { type: "defeat"; island: number; count: number; kinds?: string[] }
  | { type: "letters"; island: number }
  | { type: "shrine"; island: number }
  | { type: "open"; chest: string }
  | { type: "locks"; island: number; count: number }
  | { type: "stones"; count: number }
  | { type: "lanterns"; count: number }
  | { type: "dig"; island: number }
  | { type: "sink"; count: number }
  | { type: "salvage"; count: number }
  | { type: "words"; count: number }
  | { type: "finds"; count: number; island?: number; rare?: boolean }
  | { type: "riddles"; count: number }
  | { type: "bottles"; count: number }
  | { type: "find"; thing: string }
  | { type: "visit"; island: number }
  | { type: "aboard" }
  | { type: "search"; things: string[] }
  | { type: "choose"; choice: string }
  | { type: "sail"; metres: number }
  | { type: "flee"; metres: number }
  | { type: "climb"; island: number }
  | { type: "map"; island: number }
  | { type: "board"; count: number }
  | { type: "solve"; count: number }
  | { type: "fit"; count: number }
  | { type: "duel"; who: "thorne" | "vane" }
  | { type: "reach"; x: number; z: number; r: number }
  | { type: "won" };

export interface Step {
  text: string;
  goal: Goal;
  /** A cutscene as the step begins. */
  scene?: string;
  /** Who signs on when it is done. */
  joins?: string;
}
export interface Quest {
  id: string;
  name: string;
  kind: "story" | "main" | "side" | "hidden" | "crew" | "daily";
  island: number;
  text: string;
  /** For the chapters of the story. */
  chapter?: string;
  steps: Step[];
  /** A quest that must be finished first. */
  after?: string;
  reward: { xp: number; coins: number; item?: string; unlock?: number; ship?: string };
}

export const QUESTS: Quest[] = [
  ...CHAPTERS,
  {
    id: "m0", name: "The Torn Page", kind: "main", island: 0, text: "The Red Errata have scattered a word across Saffron Cove. Put it back together.",
    steps: [
      { text: "Speak to Mara Quill by the jetty", goal: { type: "talk", npc: "mara", say: ["You're awake, then. Good. The Red Errata came in the night and tore a page out of the Lexicon.", "It held one word. They smashed it, and the letters blew all over the cove. You'll see them glow.", "Clear their deckhands out first, or they'll have your fingers while you're bending down."] } },
      { text: "Drive off the Errata deckhands", goal: { type: "defeat", island: 0, count: 3 } },
      { text: "Gather the scattered letters", goal: { type: "letters", island: 0 } },
      { text: "Rebuild the word at the shrine", goal: { type: "shrine", island: 0 } },
      { text: "Open the great chest on the beach", goal: { type: "open", chest: "grand-0" } },
    ],
    reward: { xp: 120, coins: 90, item: "page-0", unlock: 1 },
  },
  {
    id: "m1", name: "What the Water Said", kind: "main", island: 1, after: "m0", text: "Sail to Whispering Falls and find out who is stealing words.",
    steps: [
      { text: "Sail to Whispering Falls", goal: { type: "visit", island: 1 } },
      { text: "Speak to Old Tomas", goal: { type: "talk", npc: "tomas", say: ["Mara's bird said you'd come. The falls have gone hoarse since Bosun Smudge camped above them.", "He keeps an old treasure map. I copied it before he caught me: walk inland, then along the shore away from the huts, to where the ground was turned.", "Dig there. Then deal with Smudge."] } },
      { text: "Dig where the map is marked", goal: { type: "dig", island: 1 } },
      { text: "Gather the scattered letters", goal: { type: "letters", island: 1 } },
      { text: "Defeat Bosun Smudge", goal: { type: "defeat", island: 1, count: 1, kinds: ["chief"] } },
      { text: "Rebuild the word at the shrine", goal: { type: "shrine", island: 1 } },
      { text: "Open the great chest", goal: { type: "open", chest: "grand-1" } },
    ],
    reward: { xp: 260, coins: 180, item: "page-1", unlock: 2 },
  },
  {
    id: "m2", name: "Forty Scripts", kind: "main", island: 2, after: "m1", text: "The Temple of Tongues keeps its secrets in cipher.",
    steps: [
      { text: "Sail to the Temple of Tongues", goal: { type: "visit", island: 2 } },
      { text: "Speak to Ilyas", goal: { type: "talk", npc: "ilyas", say: ["Careful. You're standing on a verb.", "Three stones here carry messages in cipher. The Errata want them badly enough to blockade us.", "Read the stones, sink a raider to thin them out, and the temple will give up its word."] } },
      { text: "Read the cipher stones", goal: { type: "stones", count: 3 } },
      { text: "Sink an Errata ship", goal: { type: "sink", count: 1 } },
      { text: "Gather the scattered letters", goal: { type: "letters", island: 2 } },
      { text: "Rebuild the word at the shrine", goal: { type: "shrine", island: 2 } },
      { text: "Open the great chest", goal: { type: "open", chest: "grand-2" } },
    ],
    reward: { xp: 420, coins: 300, item: "page-2", unlock: 3 },
  },
  {
    id: "m3", name: "The Man Who Burned Books", kind: "main", island: 3, after: "m2", text: "Captain Vellum hides in the dark of Lantern Cavern.",
    steps: [
      { text: "Sail to Lantern Cavern", goal: { type: "visit", island: 3 } },
      { text: "Speak to Wick", goal: { type: "talk", npc: "wick", say: ["Shh. He's asleep, or pretending.", "Vellum put my lamps out, one by one. Each will light again for a word spoken properly.", "Light all four and he'll have nowhere to hide. Then it's you and him."] } },
      { text: "Relight the four lanterns", goal: { type: "lanterns", count: 4 } },
      { text: "Gather the scattered letters", goal: { type: "letters", island: 3 } },
      { text: "Defeat Captain Vellum", goal: { type: "defeat", island: 3, count: 1, kinds: ["vellum"] } },
      { text: "Rebuild the word at the shrine", goal: { type: "shrine", island: 3 } },
      { text: "Open the great chest", goal: { type: "open", chest: "grand-3" } },
    ],
    reward: { xp: 640, coins: 450, item: "page-3", unlock: 4 },
  },
  {
    id: "m4", name: "The Last Word", kind: "main", island: 4, after: "m3", text: "On the Isle of the Lexicon, something older than language is unmaking it.",
    steps: [
      { text: "Sail to the Isle of the Lexicon", goal: { type: "visit", island: 4 } },
      { text: "Speak to the Archivist", goal: { type: "talk", npc: "archivist", say: ["A voice! Say it again. No, anything. Oh, that is good.", "Vellum was only ever a pair of hands. The Unwriter is what he worked for. It eats meanings.", "Rebuild the last word. When you speak it, the Unwriter will hear, and it will come."] } },
      { text: "Break the word locks", goal: { type: "locks", island: 4, count: 3 } },
      { text: "Gather the scattered letters", goal: { type: "letters", island: 4 } },
      { text: "Rebuild the last word", goal: { type: "shrine", island: 4 } },
      { text: "Defeat the Unwriter", goal: { type: "defeat", island: 4, count: 1, kinds: ["unwriter"] } },
      { text: "Open the great chest", goal: { type: "open", chest: "grand-4" } },
    ],
    reward: { xp: 1200, coins: 1000, item: "page-4" },
  },
  { id: "s0", name: "Sefa's Questions", kind: "side", island: 0, text: "Grandmother Sefa will not say who taught her these riddles.", steps: [{ text: "Answer three riddles", goal: { type: "riddles", count: 3 } }], reward: { xp: 60, coins: 45 } },
  { id: "s1", name: "Locks and Loanwords", kind: "side", island: 0, text: "The Errata lock what they steal with words they cannot read.", steps: [{ text: "Open the three word-locked chests in Saffron Cove", goal: { type: "locks", island: 0, count: 3 } }], reward: { xp: 90, coins: 70 } },
  { id: "s2", name: "Flotsam", kind: "side", island: 1, after: "m0", text: "Half of Pia's stock is still floating.", steps: [{ text: "Haul six crates out of the sea", goal: { type: "salvage", count: 6 } }], reward: { xp: 130, coins: 140 } },
  { id: "s3", name: "Clear the Lanes", kind: "side", island: 2, after: "m1", text: "Every raider sunk is a letter delivered.", steps: [{ text: "Sink four Errata ships", goal: { type: "sink", count: 4 } }], reward: { xp: 320, coins: 280 } },
  { id: "s4", name: "A Working Vocabulary", kind: "side", island: 0, text: "Words weigh nothing, so carry as many as you can.", steps: [{ text: "Collect twenty-five words", goal: { type: "words", count: 25 } }], reward: { xp: 250, coins: 200 } },
  { id: "s5", name: "Carved and Forgotten", kind: "side", island: 0, text: "The old settlers left words in the land itself. Look behind the rocks, and listen for whispering.", steps: [{ text: "Capture three hidden words in Saffron Cove", goal: { type: "finds", count: 3, island: 0 } }], reward: { xp: 110, coins: 80 } },
  { id: "s6", name: "From the Crow’s Nest", kind: "side", island: 0, text: "Every watchtower guards a rare word, and every rare word knows where something is buried.", steps: [{ text: "Capture the rare word on each of the five islands", goal: { type: "finds", count: 5, rare: true } }], reward: { xp: 600, coins: 500 } },
  { id: "h0", name: "Letters to Nobody", kind: "hidden", island: 0, text: "Five bottles, one handwriting.", steps: [{ text: "Find the five bottled letters", goal: { type: "bottles", count: 5 } }], reward: { xp: 350, coins: 300 } },
  { id: "h1", name: "Inkblot", kind: "hidden", island: 1, text: "Something small and black is watching you from the rocks above the falls.", steps: [{ text: "Win the cat's trust", goal: { type: "find", thing: "cat-1" } }], reward: { xp: 120, coins: 0, item: "ships-cat" } },
  { id: "k0", name: "Two Hands on the Door", kind: "crew", island: 2, after: "m1", text: "The temple vault opens only while two people stand on its two plates. Bring a friend.", steps: [{ text: "Open the vault together", goal: { type: "open", chest: "vault-2" } }], reward: { xp: 400, coins: 400, item: "elixir" } },
];
export const QUEST = new Map(QUESTS.map((q) => [q.id, q]));

export interface Daily {
  id: string;
  text: string;
  count: number;
  event: "defeat" | "solve" | "salvage" | "sink" | "coins";
  reward: { xp: number; coins: number };
}
const DAILIES: Omit<Daily, "id">[] = [
  { text: "Defeat ten of the Errata", count: 10, event: "defeat", reward: { xp: 90, coins: 70 } },
  { text: "Solve five word puzzles", count: 5, event: "solve", reward: { xp: 110, coins: 60 } },
  { text: "Haul in four crates", count: 4, event: "salvage", reward: { xp: 80, coins: 80 } },
  { text: "Sink two Errata ships", count: 2, event: "sink", reward: { xp: 120, coins: 110 } },
  { text: "Earn 150 coins", count: 150, event: "coins", reward: { xp: 90, coins: 50 } },
  { text: "Solve eight word puzzles", count: 8, event: "solve", reward: { xp: 160, coins: 90 } },
];
/** Three tasks a day, the same for everybody. */
export function dailiesFor(day: string): Daily[] {
  const seed = [...day].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  const picked: Daily[] = [];
  for (let i = 0; picked.length < 3; i++) {
    const d = DAILIES[(seed + i * 5 + (i >> 1)) % DAILIES.length];
    if (!picked.some((p) => p.event === d.event)) picked.push({ ...d, id: `${day}-${d.event}` });
    if (i > 40) break;
  }
  return picked;
}

export const BOTTLES = [
  "“If you find this, I am still learning how to say goodbye. In my language we only say until.”",
  "“They asked me for a map. I gave them my grandmother's songs. Every verse is a headland.”",
  "“Today I forgot the word for blue. I looked at the sea until it told me.”",
  "“The man with the red sails collects books to burn. I have started memorising mine.”",
  "“It is finished. One book, every word. I have hidden it where nobody shouts. Come and read it to me.”",
];

export const TROPHIES = [
  { id: "first-blood", name: "First Mate", text: "Defeat your first enemy." },
  { id: "first-word", name: "First Words", text: "Solve your first word puzzle." },
  { id: "ten-words", name: "Phrasebook", text: "Collect ten words." },
  { id: "all-words", name: "Polyglot Pirate", text: "Collect every word in one language." },
  { id: "smudge", name: "Blotted Out", text: "Defeat Bosun Smudge." },
  { id: "vellum", name: "Overdue Book", text: "Defeat Captain Vellum." },
  { id: "unwriter", name: "The Last Word", text: "Defeat the Unwriter." },
  { id: "sinker", name: "Red Ink", text: "Sink an Errata ship." },
  { id: "crew", name: "All Hands", text: "Solve a puzzle beside a crewmate." },
  { id: "rich", name: "Purse Strings", text: "Hold a thousand coins." },
  { id: "expert", name: "Native Speaker", text: "Solve an expert puzzle." },
  { id: "hunter", name: "Word Hunter", text: "Capture ten hidden words." },
  { id: "cache", name: "X Marks Nothing", text: "Open a cache that is on no map." },
  { id: "duet", name: "Duet", text: "Sing a chorus stone with a crewmate." },
  { id: "horizon", name: "Somebody’s Captain", text: "Take The Black Horizon out of the bay." },
  { id: "hands", name: "All Five of Them", text: "Sign on the whole crew." },
  { id: "boarder", name: "Uninvited", text: "Take an enemy ship by boarding her." },
  { id: "thorne", name: "Third Gun Pulls Left", text: "Beat Captain Thorne." },
  { id: "vane", name: "Remembered", text: "Beat the Nameless Captain and lift the curse." },
  { id: "captain", name: "Unabridged", text: "Command a galleon." },
];

export const levelOf = (xp: number) => {
  let level = 1;
  while (xpFor(level + 1) <= xp) level++;
  return level;
};
/** Total experience needed to reach a level. */
export const xpFor = (level: number) => 60 * (level - 1) * level;
export const maxHealth = (level: number) => 100 + (level - 1) * 8;
