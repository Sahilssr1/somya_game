/**
 * The Curse of the Forgotten Ship. Seven chapters that run through the five islands and across the sea between them.
 * Steps are played, not read: the server moves them on when something has been done. What was chosen changes what follows.
 */
import type { Quest } from "./quests";
import type { Save } from "./protocol";

// ------------------------------------------------------------------ The crew

export interface Hand {
  id: string;
  name: string;
  role: string;
  gift: string;
  /** Where they stand on deck: u, v and which way they face. */
  u: number;
  v: number;
  face: number;
  look: number;
  /** What they say aboard. The last one whose chapter has begun is used first, then the others in turn. */
  says: { from: string; lines: string[] }[];
}
export const CREW: Hand[] = [
  { id: "juno", name: "Juno Marsh", role: "Bosun", gift: "The Horizon makes better way, whatever the wind", u: 1.35, v: -3.9, face: 2.6, look: 6, says: [
    { from: "b1", lines: ["Every line on this ship is tied with a knot I invented. I have never been aboard before.", "I’m not worried. I’m just saying it twice so that one of us will be."] },
    { from: "b2", lines: ["Thorne reefs early and turns late. Somebody taught her on a ship exactly like this one."] },
    { from: "b4", lines: ["I asked Teo my own name this morning. As a joke. He had to think."] },
    { from: "b6", lines: ["If I forget you, tell me about the time I beat you up a ladder. Lie if you must."] },
  ] },
  { id: "teo", name: "Teo Finch", role: "Carpenter", gift: "Mends the hull while you sail", u: -0.35, v: 5.35, face: -2.4, look: 7, says: [
    { from: "b1", lines: ["I found a repair in the keel. Lovely work. Signed, too, only the name’s been planed off.", "Not by a tool. It’s as if the wood forgot it."] },
    { from: "b3", lines: ["Eleven layers of paint. Eleven captains. Nobody in any port can name one."] },
    { from: "b5", lines: ["She’s ready. I’ve given her everything I know, and she knew most of it already."] },
  ] },
  { id: "bastian", name: "Bastian Kole", role: "Gunner", gift: "Guns are ready a second sooner", u: 1.3, v: 3.1, face: -1.8, look: 8, says: [
    { from: "b2", lines: ["A gun is a question. A broadside is a very rude question."] },
    { from: "b4", lines: ["I’ve named the guns. Somebody on this ship ought to keep their name."] },
    { from: "b6", lines: ["I have been saving something loud."] },
  ] },
  { id: "salim", name: "Salim Noor", role: "Navigator", gift: "Marks hidden words and the wind on your map", u: -1.0, v: -4.75, face: 2.2, look: 9, says: [
    { from: "b3", lines: ["The chart is accurate. It is the sea that is lying.", "There is a place where five bearings cross, and nobody has written anything there. Not even “nothing”."] },
    { from: "b5", lines: ["A hole in a map is still a shape. I can steer for a shape."] },
  ] },
  { id: "amara", name: "Doctor Amara Osei", role: "Surgeon", gift: "You heal faster, even in a fight", u: 0.95, v: 5.5, face: -2.9, look: 10, says: [
    { from: "b4", lines: ["I have treated fever, scurvy and one man who swallowed a compass. I have never treated forgetting.", "Write things down. All of you. Prescription."] },
    { from: "b6", lines: ["Come back with all your fingers. I count them, you know."] },
  ] },
];
export const HAND = new Map(CREW.map((c) => [c.id, c]));

// ------------------------------------------------------------------ Choices

export interface Choice {
  id: string;
  title: string;
  text: string;
  options: { id: string; label: string; text: string; /** What came of it, for the log. */ log: string }[];
}
export const CHOICES: Choice[] = [
  {
    id: "secret", title: "Mara is waiting for an answer", text: "The log has a page for the new captain. The last name on it has been rubbed out, and the paper is still warm.",
    options: [
      { id: "tell", label: "Show her the log", text: "Mara will mend your ship for nothing at every jetty. She will also have questions.", log: "I showed Mara the log. She touched the empty line and could not say why she was crying." },
      { id: "keep", label: "Say you found nothing", text: "Sell the silver clasp from the cover for 150 coins. Nobody need know.", log: "I told Mara there was nothing aboard. She knew. I kept the silver." },
    ],
  },
  {
    id: "mercy", title: "Captain Thorne is on her knees", text: "“That is my ship,” she says. “I can’t prove it. I can’t even tell you how I know.”",
    options: [
      { id: "spare", label: "Give her back her sword", text: "You gain nothing today. A captain with a long memory owes you her life.", log: "I gave Thorne back her sword. She looked at it as if nobody had ever given her anything." },
      { id: "plunder", label: "Take everything she has", text: "300 coins and her best guns. She will not forget you.", log: "We stripped the Red Comma to the ribs. Thorne watched every crate go over the side." },
    ],
  },
  {
    id: "sisters", title: "Two sisters, one of them forgotten", text: "Cassia Thorne was Cassia Quill. She commanded The Black Horizon for three years, and when she left the ship the whole world forgot her. Mara sets a second cup every evening and does not know why.",
    options: [
      { id: "tell", label: "Tell Mara she has a sister", text: "It may break her heart. It may also bring two captains to your side.", log: "I told Mara. She said the name out loud, and somewhere out at sea a woman dropped a glass." },
      { id: "hide", label: "Keep it from her", text: "Some doors should be opened by the people behind them. Mara sends you off with 250 coins for the crew.", log: "I said nothing. Mara poured the second cup, and I drank it." },
    ],
  },
  {
    id: "name", title: "The ship must be called something", text: "The curse is a bargain, and bargains can be signed again. The pen is in your hand.",
    options: [
      { id: "sign", label: "Sign your name in the log", text: "You become her captain for as long as she floats. The Horizon is fitted with the finest of everything.", log: "I signed. The ink went in like water into sand. She is mine, and I am hers." },
      { id: "free", label: "Write down all the others", text: "Every name she ever swallowed goes home. 1,000 coins, and a crew who will never forget you.", log: "I wrote until the pen ran dry. Eleven captains. Four hundred hands. I saved the last line for Cassia." },
    ],
  },
];
export const CHOICE = new Map(CHOICES.map((c) => [c.id, c]));
/** Thorne comes to the last battle for those who earned it. */
export const allied = (save: Pick<Save, "choices">) => save.choices.mercy === "spare" || save.choices.sisters === "tell";

// ------------------------------------------------------------------ Places at sea

/** Where the Red Comma waits, and where five bearings cross. */
export const COMMA = { x: 120, z: -625 };
export const STILLWATER = { x: -40, z: -655, r: 75 };

// ------------------------------------------------------------------ The chapters

export const CHAPTERS: Quest[] = [
  {
    id: "b0", name: "The Ship That Came Alone", kind: "story", island: 0, chapter: "Chapter One", text: "A black ship lies at the end of the jetty. No lights, no crew, and her anchor has never been dropped.",
    steps: [
      { text: "Go aboard the black ship", goal: { type: "aboard" }, scene: "arrival" },
      { text: "Search her deck", goal: { type: "search", things: ["hz-log", "hz-lamp", "hz-bell"] }, scene: "deck" },
      { text: "Open the sea chest", goal: { type: "search", things: ["hz-chest"] } },
      { text: "Ask Mara Quill about her", goal: { type: "talk", npc: "mara", say: ["The Black Horizon? My grandmother used to frighten us with her. “She takes on captains,” she’d say, “and nobody ever asks where they went.”", "I know every ship on this coast. I know who built them and who’s behind on the rent. I look at that one and I… what was I saying?", "Did you find anything aboard? Anything with a name on it?"] }, scene: "chest" },
      { text: "Decide what to tell Mara", goal: { type: "choose", choice: "secret" } },
      { text: "Take the wheel and sail her out of the bay", goal: { type: "sail", metres: 220 } },
    ],
    reward: { xp: 110, coins: 60, ship: "horizon" },
  },
  {
    id: "b1", name: "Hands for the Ropes", kind: "story", island: 0, after: "b0", chapter: "Chapter Two", text: "A ship this size wants a crew, and word has got about that she is cursed.",
    steps: [
      { text: "Speak to Juno Marsh in the village", goal: { type: "talk", npc: "juno", say: ["You’re the one who walked onto that thing and walked off again. I’m a bosun. I had a ship once. I think.", "I don’t sail under anyone who won’t go up the rigging. Climb the watchtower. Stand at the top where I can see you."] }, scene: "crew" },
      { text: "Climb to the top of the watchtower", goal: { type: "climb", island: 0 } },
      { text: "Go back to Juno", goal: { type: "talk", npc: "juno", say: ["Most people look down. You looked at the horizon.", "All right. I’ll sign. In ink, mind. I’d like to be able to find it again."] }, joins: "juno" },
      { text: "Speak to Teo Finch by the jetty", goal: { type: "talk", npc: "teo", say: ["I’ve been listening to her all night. She’s got a hull like a cello. Somebody loved that ship.", "I could make her sing. But I need timber that’s been in salt water for years. There’s plenty drifting out there. Bring me two crates of it."] } },
      { text: "Haul two crates out of the sea", goal: { type: "salvage", count: 2 } },
      { text: "Take the timber to Teo", goal: { type: "talk", npc: "teo", say: ["Oh, that’s good. That’s forty years of sea in there.", "Give me a bench and a berth, and I’ll keep her afloat under you while you sail."] }, joins: "teo" },
      { text: "Ring the bell aboard The Black Horizon", goal: { type: "search", things: ["hz-bell"] } },
    ],
    reward: { xp: 170, coins: 160 },
  },
  {
    id: "b2", name: "The Red Comma", kind: "story", island: 1, after: "b1", chapter: "Chapter Three", text: "Another captain is asking in every port for a black ship. She describes the inside of the cabins.",
    steps: [
      { text: "Sail The Black Horizon to Whispering Falls", goal: { type: "visit", island: 1 }, scene: "rival" },
      { text: "Speak to Bastian Kole", goal: { type: "talk", npc: "bastian", say: ["You’ve got twenty guns and nobody who knows which end is which. I can hear it from here.", "Show me you’ve the nerve for it. Don’t sink one of those red-sailed pests. Cripple her, go alongside and take her. Then come back."] } },
      { text: "Cripple an Errata ship, board her and take her deck", goal: { type: "board", count: 1 } },
      { text: "Go back to Bastian", goal: { type: "talk", npc: "bastian", say: ["You’ve powder on your face and somebody else’s hat. Perfect.", "I’m in. One thing. A woman with a red sail came through here. She asked if your third gun still pulls to the left. It does."] }, joins: "bastian" },
      { text: "Find the scrap of chart on Whispering Falls", goal: { type: "map", island: 1 } },
      { text: "Meet the Red Comma at sea, and take her", goal: { type: "duel", who: "thorne" }, scene: "comma" },
      { text: "Decide what becomes of Captain Thorne", goal: { type: "choose", choice: "mercy" }, scene: "yield" },
    ],
    reward: { xp: 340, coins: 220 },
  },
  {
    id: "b3", name: "The Lying Chart", kind: "story", island: 2, after: "b2", chapter: "Chapter Four", text: "The scraps belong to one chart. Put together, they show a sea that is not there.",
    steps: [
      { text: "Sail to the Temple of Tongues", goal: { type: "visit", island: 2 }, scene: "chart" },
      { text: "Speak to Salim Noor", goal: { type: "talk", npc: "salim", say: ["You carry a chart drawn by a man called Vane. I know because I have tried for nine years to remember that name, and it has just come back to me.", "He crossed the worst storm there ever was and lost nobody. The songs say so. They also say nobody could tell you who was aboard.", "I will come. But I must know that words stay with you. Win two of them, and return."] } },
      { text: "Win two words", goal: { type: "solve", count: 2 } },
      { text: "Go back to Salim", goal: { type: "talk", npc: "salim", say: ["Say them again. Good. They are still there.", "Then you are the first captain of that ship who may outlive her. Let us see where she wants to go."] }, joins: "salim" },
      { text: "Find the scrap of chart at the temple", goal: { type: "map", island: 2 } },
      { text: "Lay the scraps on the chart table", goal: { type: "search", things: ["hz-chart"] } },
      { text: "Follow the false bearing out to sea", goal: { type: "sail", metres: 450 }, scene: "liar" },
      { text: "Outrun The Silence", goal: { type: "flee", metres: 420 }, scene: "hunted" },
    ],
    reward: { xp: 480, coins: 320 },
  },
  {
    id: "b4", name: "Names in the Dark", kind: "story", island: 3, after: "b3", chapter: "Chapter Five", text: "Juno could not remember her mother’s name at breakfast. It has begun.",
    steps: [
      { text: "Sail to Lantern Cavern", goal: { type: "visit", island: 3 }, scene: "forgetting" },
      { text: "Find the surgeon they call Amara", goal: { type: "talk", npc: "amara", say: ["Keep your voice down. I’m their prisoner. I’m also their doctor, which is why they haven’t noticed the first part.", "They’re camped a stone’s throw off. Deal with them, and I’ll look at your crew. You have the look of a captain whose people are forgetting things."] } },
      { text: "Break the camp that holds her", goal: { type: "defeat", island: 3, count: 2 } },
      { text: "Go back to Amara", goal: { type: "talk", npc: "amara", say: ["Thank you. Show me your tongue. Now tell me the names of your crew.", "You hesitated. So will they. I’m coming with you, and we are going to read that log from the beginning."] }, joins: "amara" },
      { text: "Find the scrap of chart in the cavern", goal: { type: "map", island: 3 } },
      { text: "Read the captain’s log from the beginning", goal: { type: "search", things: ["hz-log"] } },
      { text: "Sail back to Mara in Saffron Cove", goal: { type: "talk", npc: "mara", say: ["You’ve been looking at my table. Everyone does. Two cups. I’ve always done it.", "It’s foolish. I live alone. I have always lived alone.", "Haven’t I?"] }, scene: "portrait" },
      { text: "Decide what to tell Mara", goal: { type: "choose", choice: "sisters" } },
    ],
    reward: { xp: 640, coins: 420 },
  },
  {
    id: "b5", name: "What the Sea Forgot", kind: "story", island: 4, after: "b4", chapter: "Chapter Six", text: "One scrap is missing. It lies on the Isle of the Lexicon, where the Unwriter keeps the things it has eaten.",
    steps: [
      { text: "Sail to the Isle of the Lexicon", goal: { type: "visit", island: 4 }, scene: "isle" },
      { text: "Find the last scrap of the chart", goal: { type: "map", island: 4 } },
      { text: "Put the whole chart together at the chart table", goal: { type: "search", things: ["hz-chart"] } },
      { text: "Make ready for battle: fit two improvements at the carpenter’s bench", goal: { type: "fit", count: 2 }, scene: "whole" },
      { text: "Ring the bell and tell the crew where you are bound", goal: { type: "search", things: ["hz-bell"] } },
    ],
    reward: { xp: 820, coins: 500 },
  },
  {
    id: "b6", name: "The Curse of the Forgotten Ship", kind: "story", island: 4, after: "b5", chapter: "The Last Chapter", text: "The Unwriter was only his shadow. The man himself is still at sea.",
    steps: [
      { text: "Defeat the Unwriter on the Isle of the Lexicon", goal: { type: "won" }, scene: "council" },
      { text: "Sail to Stillwater, where five bearings cross", goal: { type: "reach", x: STILLWATER.x, z: STILLWATER.z, r: STILLWATER.r }, scene: "shadow" },
      { text: "Cripple The Silence, board her and face her captain", goal: { type: "duel", who: "vane" }, scene: "silence" },
      { text: "Decide what becomes of The Black Horizon", goal: { type: "choose", choice: "name" }, scene: "fall" },
    ],
    reward: { xp: 2200, coins: 1200, item: "first-log" },
  },
];

// ------------------------------------------------------------------ The log

/** Pages of the captain's log, readable once their step has been reached. */
export const LOG: { chapter: string; step: number; title: string; text: string }[] = [
  { chapter: "b0", step: 2, title: "First page, in an old hand", text: "“I, Elias Vane, take command of The Black Horizon, with one hundred and seventy words in her hold that nobody else remembers. God keep us in the crossing.”" },
  { chapter: "b2", step: 5, title: "A scrap of chart, from the Falls", text: "On the back: “The wind asked what I would give. I said, anything. I ought to have asked what it meant by it.”" },
  { chapter: "b3", step: 5, title: "A scrap of chart, from the temple", text: "On the back: “We came through without losing one man. At supper I raised a glass to them and could not think of a single name.”" },
  { chapter: "b4", step: 5, title: "A scrap of chart, from the cavern", text: "On the back: “They went ashore and their wives did not know them. They came back aboard. Where else could they go?”" },
  { chapter: "b4", step: 6, title: "The eleventh captain", text: "“Cassia Quill, of Saffron Cove. I have a sister who sets out two cups. If you are reading this, go and tell her whose the second one is.”" },
  { chapter: "b5", step: 2, title: "The last scrap", text: "On the back: “If they cannot have their names, then nobody shall have any. I will take every word there is, and we shall all be lost together, and it will be fair.”" },
];
/** Steps reached, counting a finished chapter as all of them. */
export const reached = (save: Pick<Save, "quests">, chapter: string, step: number) => {
  const at = save.quests[chapter];
  return Boolean(at && (at.step === -1 || at.step >= step));
};
export const captainOf = (save: Pick<Save, "quests">) => save.quests.b0?.step === -1;

/** What is called across the water. Each captain sounds like themselves. */
export const BARKS: Record<"thorne" | "vane", Record<"meet" | "rake" | "flee" | "lame" | "deck" | "half" | "mist", string[]>> = {
  thorne: {
    meet: ["You’re sailing her like a rented mule! Mind the third gun, it pulls left!"], rake: ["Your stern’s wide open, captain. It always was her weak side.", "Too slow! She turns better if you ask her nicely."],
    flee: ["I’ll take the wind, thank you. You can keep the smoke."], lame: ["Enough! Come aboard, then, and let’s see whose ship she is."], deck: ["I know that deck better than you know your own hands."], half: ["Good. You’re good. I hate that."], mist: [],
  },
  vane: {
    meet: ["You bring my ship home. Who are you? No. Don’t tell me. It won’t keep."], rake: ["I had a gunner once. He was the best there ever was. What was he called?"], flee: [], lame: ["Come, then. Everyone comes aboard in the end."],
    deck: ["I kept them alive. Every one. Do you know what that is worth? Ask them. Ask them their names."], half: ["Say it! Say what I was called! Nobody can! Nobody can!"], mist: ["The fog forgets where I am. So will you."],
  },
};
