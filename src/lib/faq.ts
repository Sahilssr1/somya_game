import { PUZZLE_TIMEZONE_LABEL } from "./calendar";

/** Questions and answers shown on the home page and on "How to play". The first ones matter most to a newcomer. */
export const FAQ: [question: string, answer: string][] = [
  ["Does it cost anything, or need an account?", "No. Every game is free and opens straight away. Your progress is saved in this browser, and there are no adverts."],
  ["When do new puzzles arrive?", `Every day at ${PUZZLE_TIMEZONE_LABEL}, for everyone in the world at the same moment.`],
  ["How do I play Pirates of the Lost Words with friends?", "Open Pirates, choose “Sail with a crew” and start one. Send your friends the invitation link or the five-letter code. Up to six of you share the same world, and each keeps their own progress."],
  ["Will Pirates run on my phone or laptop?", "It runs in an up-to-date browser on phones, tablets and computers. Picture quality adjusts to your device, and you can choose Low in Settings if it feels slow."],
  ["How do the levels work?", "Daily puzzles are gentle on Monday and Tuesday, medium from Wednesday to Friday and hard at the weekend. Harder puzzles earn more XP."],
  ["What keeps a streak alive?", "Winning at least one daily puzzle on its own day. Archive and practice games do not count towards a streak."],
  ["How does the leaderboard work?", "It adds up your points from daily puzzles finished on their day. Scores are worked out on our server. You appear only if you choose a public name."],
  ["Can I play on two devices?", "Yes. Create a sync key in your profile and enter it on the other device."],
];
