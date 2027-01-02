import type { Difficulty, Mode } from "./types";

export interface ModeInfo {
  id: Mode;
  name: string;
  verb: string;
  tagline: string;
  description: string;
  time: string;
  /** How many goes there are. */
  chances: string;
  rules: string[];
  scoring: string;
}

export const MODE_INFO: Record<Mode, ModeInfo> = {
  lingoword: {
    id: "lingoword",
    name: "LingoWord",
    verb: "Guess the word",
    tagline: "A borrowed word in six guesses",
    description:
      "Every answer is a word that English borrowed from another language. Find it letter by letter, then see where it came from.",
    time: "3 min",
    chances: "Six guesses",
    rules: [
      "Guess the hidden word in six tries. Its length changes from day to day, from four to seven letters.",
      "A blue tile is the right letter in the right place. A gold tile is in the word, but somewhere else. A grey tile is not in the word.",
      "Every answer came into English from another language. Hints reveal the origin, a clue or one letter, and each one costs points.",
    ],
    scoring:
      "1,000 points for a first-guess solve, minus 120 for each extra guess, 100 for the origin or clue and 150 for a letter. A solve is always worth at least 150.",
  },
  "language-explorer": {
    id: "language-explorer",
    name: "Language Explorer",
    verb: "Name the language",
    tagline: "One phrase, a hundred languages",
    description:
      "Read a phrase in its own script and name the language. Each guess tells you how far away you are, and in which direction.",
    time: "4 min",
    chances: "Six guesses",
    rules: [
      "Read the phrase and name its language in six guesses.",
      "Each guess shows the distance and direction to the language's heartland, and whether you have the right family, branch, script and usual word order.",
      "Your guesses appear on the map. Hints reveal the sound, region, meaning or a note on the language.",
    ],
    scoring:
      "1,000 points for a first-guess solve, minus 130 for each miss and 80 for each hint. Without a solve you still earn up to 200 for getting close.",
  },
  "lost-in-translation": {
    id: "lost-in-translation",
    name: "Lost in Translation",
    verb: "Decode the idiom",
    tagline: "What did they really mean?",
    description:
      "An idiom has been translated word for word, and the meaning went missing. Work out what it means, then where it comes from.",
    time: "2 min",
    chances: "Four lives",
    rules: [
      "First choose what the idiom really means. Then choose the language it comes from.",
      "You have four lives for both steps. Each mistake costs a life and reveals a new clue.",
      "You can also ask for a clue without losing a life, for a few points.",
    ],
    scoring: "1,000 points for a clean solve, minus 200 for each mistake and 75 for each clue you ask for. Finding only the meaning earns 200.",
  },
  "phrase-detective": {
    id: "phrase-detective",
    name: "Phrase Detective",
    verb: "Close the case",
    tagline: "Five questions, one case",
    description:
      "Five quick translation mysteries on one theme: false friends, odd numbers and words that lead travellers astray.",
    time: "3 min",
    chances: "Five questions",
    rules: [
      "Answer five multiple-choice questions. Three correct answers close the case.",
      "Play with the timer for a speed bonus, or without it for a calmer game.",
      "Once per case you can remove two wrong options.",
    ],
    scoring:
      "160 points for each correct answer. With the timer on, a quick answer adds up to 40 more. Removing two options costs 60.",
  },
};

export const MODE_LIST = Object.values(MODE_INFO);

export const DIFFICULTY_INFO: Record<Difficulty, { label: string; xp: number; seconds: number }> = {
  easy: { label: "Easy", xp: 1, seconds: 30 },
  medium: { label: "Medium", xp: 1.25, seconds: 25 },
  hard: { label: "Hard", xp: 1.5, seconds: 20 },
};
