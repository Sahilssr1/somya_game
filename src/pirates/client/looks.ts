import type { Look } from "@/voyage/pirate";
import type { EnemyKind } from "../shared/world";

export const HEROES: { name: string; text: string; look: Look }[] = [
  { name: "Rohan Vale", text: "Chartmaker. Never lost, often elsewhere.", look: { coat: "coat", hat: "tricorn", beard: 0.45, seed: 4, skin: "skin" } },
  { name: "Isolde Marr", text: "Gunner. Speaks softly to cannons.", look: { coat: "coatRed", hat: "tricorn", beard: 0, longHair: true, seed: 21, skin: "skinPale" } },
  { name: "Tende Okoro", text: "Linguist. Has argued in eleven languages.", look: { coat: "coatGreen", hat: "scarf", beard: 0.2, seed: 33, skin: "skinDark" } },
  { name: "Zaynab Qureshi", text: "Duellist. Finishes your sentences.", look: { coat: "coatPlum", hat: "scarf", beard: 0, longHair: true, seed: 47, skin: "skin" } },
  { name: "Old Fenwick", text: "Bosun. Has forgotten more knots than you know.", look: { coat: "coatSand", hat: "scarf", beard: 1, grey: true, seed: 58, skin: "skinPale" } },
  { name: "Mei Tanaka", text: "Navigator. Reads stars and small print.", look: { coat: "coat", hat: "none", beard: 0, longHair: true, seed: 63, skin: "skinPale" } },
  { name: "Kofi Asante", text: "Shipwright. If it floats, he made it.", look: { coat: "coatSand", hat: "none", beard: 0.7, seed: 71, skin: "skinDark" } },
  { name: "Marisol Reyes", text: "Quartermaster. Counts everything twice.", look: { coat: "coatGreen", hat: "tricorn", beard: 0, longHair: true, seed: 85, skin: "skin" } },
];
export const hero = (n: number): Look => ({ ...(HEROES[n] ?? HEROES[0]).look, detail: 0.6 });

export const FOES: Record<EnemyKind, Look> = {
  deckhand: { coat: "coatSand", hat: "scarf", beard: 0.4, seed: 101, detail: 0.1, skin: "skin" },
  raider: { coat: "coatRed", hat: "scarf", beard: 0.8, seed: 102, detail: 0.1, skin: "skinPale" },
  musketeer: { coat: "coatRed", hat: "tricorn", beard: 0.2, seed: 103, detail: 0.1, skin: "skin", arm: "musket" },
  brute: { coat: "coatAsh", hat: "none", beard: 1, seed: 104, detail: 0.15, skin: "skinDark" },
  scribe: { coat: "coatAsh", hat: "hood", beard: 0, seed: 105, detail: 0.1, skin: "skinPale", pale: true },
  chief: { coat: "coatInk", hat: "scarf", beard: 1, seed: 106, detail: 0.4, skin: "skin" },
  vellum: { coat: "coatRed", hat: "tricorn", beard: 1, grey: true, seed: 9, detail: 0.7, skin: "skinPale" },
  unwriter: { coat: "coatInk", hat: "hood", beard: 0, seed: 108, detail: 0.5, skin: "skinPale", pale: true },
};
export const FOLK: Look[] = [
  { coat: "coatPlum", hat: "tricorn", beard: 0, longHair: true, seed: 201, detail: 0.45, skin: "skinDark", arm: "none" },
  { coat: "coatGreen", hat: "scarf", beard: 0.6, seed: 202, detail: 0.4, skin: "skin", arm: "none" },
  { coat: "coatSand", hat: "hood", beard: 0, grey: true, longHair: true, seed: 203, detail: 0.4, skin: "skin", arm: "none" },
  { coat: "coat", hat: "none", beard: 1, grey: true, seed: 204, detail: 0.45, skin: "skinPale", arm: "none" },
  { coat: "coatGreen", hat: "scarf", beard: 0, longHair: true, seed: 205, detail: 0.4, skin: "skinPale", arm: "none" },
  { coat: "coatAsh", hat: "none", beard: 0.8, seed: 206, detail: 0.45, skin: "skinDark", arm: "none" },
];
