import type { Look } from "./body";
import type { EnemyKind } from "../shared/world";

export const HEROES: { name: string; text: string; look: Look }[] = [
  { name: "Rohan Vale", text: "Chartmaker. Never lost, often elsewhere.", look: { coat: "coat", hat: "tricorn", beard: 0.45, seed: 4, skin: "skin", dress: "coat", sash: 0x8c2f2a, breeches: 0xb9a888 } },
  { name: "Isolde Marr", text: "Gunner. Speaks softly to cannons.", look: { coat: "coatRed", hat: "tricorn", beard: 0, longHair: true, seed: 21, dress: "coat", slight: true, sash: 0xd9b36a, breeches: 0x2f2a2a, skin: "skinPale" } },
  { name: "Tende Okoro", text: "Linguist. Has argued in eleven languages.", look: { coat: "coatGreen", hat: "scarf", beard: 0.2, seed: 33, dress: "vest", sash: 0xc9782b, breeches: 0x4b4036, skin: "skinDark" } },
  { name: "Zaynab Qureshi", text: "Duellist. Finishes your sentences.", look: { coat: "coatPlum", hat: "scarf", beard: 0, longHair: true, seed: 47, dress: "coat", slight: true, sash: 0xd8a64a, breeches: 0x2c2430, skin: "skin" } },
  { name: "Old Fenwick", text: "Bosun. Has forgotten more knots than you know.", look: { coat: "coatSand", hat: "scarf", beard: 1, grey: true, seed: 58, dress: "vest", sash: 0x6e2a25, breeches: 0x55606b, skin: "skinPale" } },
  { name: "Mei Tanaka", text: "Navigator. Reads stars and small print.", look: { coat: "coat", hat: "none", beard: 0, longHair: true, seed: 63, dress: "coat", slight: true, sash: 0x8d3b46, breeches: 0xcabf9f, skin: "skinPale" } },
  { name: "Kofi Asante", text: "Shipwright. If it floats, he made it.", look: { coat: "coatSand", hat: "none", beard: 0.7, seed: 71, dress: "vest", bulk: 1.08, sash: 0x2f5d5b, breeches: 0x4a3b2c, skin: "skinDark" } },
  { name: "Marisol Reyes", text: "Quartermaster. Counts everything twice.", look: { coat: "coatGreen", hat: "tricorn", beard: 0, longHair: true, seed: 85, dress: "coat", slight: true, sash: 0xb8442f, breeches: 0x3b3430, skin: "skin" } },
];
export const hero = (n: number): Look => ({ ...(HEROES[n] ?? HEROES[0]).look, detail: 0.6 });

export const FOES: Record<EnemyKind, Look> = {
  drowned: { coat: "coatAsh", hat: "none", beard: 0.6, seed: 120, dress: "shirt", sash: 0x3c5a5c, breeches: 0x2c3a3c, longHair: true, skin: "skinPale", pale: true },
  thorne: { coat: "coatRed", hat: "tricorn", beard: 0, longHair: true, seed: 121, dress: "coat", slight: true, epaulettes: true, sash: 0xe0d3b0, breeches: 0x24262c, skin: "skin" },
  vane: { coat: "coatInk", hat: "tricorn", beard: 1, grey: true, longHair: true, seed: 122, dress: "coat", bulk: 1.12, epaulettes: true, sash: 0x4f6f70, breeches: 0x1d2226, skin: "skinPale", pale: true },
  deckhand: { coat: "coatSand", hat: "scarf", beard: 0.4, seed: 101, dress: "shirt", sash: 0x7a2b22, breeches: 0x5b4c3a, detail: 0.1, skin: "skin" },
  raider: { coat: "coatRed", hat: "scarf", beard: 0.8, seed: 102, dress: "vest", sash: 0x2a2725, breeches: 0x3b322b, detail: 0.1, skin: "skinPale" },
  musketeer: { coat: "coatRed", hat: "tricorn", beard: 0.2, seed: 103, dress: "coat", sash: 0xc7b48a, breeches: 0xc2b595, detail: 0.1, skin: "skin", arm: "musket" },
  brute: { coat: "coatAsh", hat: "none", beard: 1, seed: 104, dress: "vest", bulk: 1.24, sash: 0x6d2620, breeches: 0x35302c, detail: 0.15, skin: "skinDark" },
  scribe: { coat: "coatAsh", hat: "hood", beard: 0, seed: 105, dress: "robe", slight: true, detail: 0.1, skin: "skinPale", pale: true },
  chief: { coat: "coatInk", hat: "scarf", beard: 1, seed: 106, dress: "coat", bulk: 1.1, epaulettes: true, sash: 0x9a2a22, breeches: 0x29262a, detail: 0.4, skin: "skin" },
  vellum: { coat: "coatRed", hat: "tricorn", beard: 1, grey: true, seed: 9, dress: "coat", epaulettes: true, sash: 0xd0a850, breeches: 0xd6cbb0, detail: 0.7, skin: "skinPale" },
  unwriter: { coat: "coatInk", hat: "hood", beard: 0, seed: 108, dress: "robe", detail: 0.5, skin: "skinPale", pale: true },
};
export const FOLK: Look[] = [
  { coat: "coatPlum", hat: "tricorn", beard: 0, longHair: true, seed: 201, dress: "coat", slight: true, sash: 0xc79a45, breeches: 0x3a3238, detail: 0.45, skin: "skinDark", arm: "none" },
  { coat: "coatGreen", hat: "scarf", beard: 0.6, seed: 202, dress: "vest", sash: 0x7f3a25, breeches: 0x4c463a, detail: 0.4, skin: "skin", arm: "none" },
  { coat: "coatSand", hat: "hood", beard: 0, grey: true, longHair: true, seed: 203, dress: "robe", slight: true, detail: 0.4, skin: "skin", arm: "none" },
  { coat: "coat", hat: "none", beard: 1, grey: true, seed: 204, dress: "coat", sash: 0x7b2d2d, breeches: 0xa99a7c, detail: 0.45, skin: "skinPale", arm: "none" },
  { coat: "coatGreen", hat: "scarf", beard: 0, longHair: true, seed: 205, dress: "vest", slight: true, sash: 0xb07a2e, breeches: 0x4f4a3c, detail: 0.4, skin: "skinPale", arm: "none" },
  { coat: "coatAsh", hat: "none", beard: 0.8, seed: 206, dress: "vest", bulk: 1.1, sash: 0x42596b, breeches: 0x3f352a, detail: 0.45, skin: "skinDark", arm: "none" },
  // The crew of The Black Horizon.
  { coat: "coatSand", hat: "scarf", beard: 0, longHair: true, seed: 210, dress: "vest", slight: true, sash: 0x8c2f2a, breeches: 0x3b4450, skin: "skinDark" },
  { coat: "coatGreen", hat: "none", beard: 0, longHair: true, seed: 211, dress: "shirt", slight: true, sash: 0xb07a2e, breeches: 0x5a4632, skin: "skinPale", arm: "none" },
  { coat: "coatRed", hat: "scarf", beard: 1, seed: 212, dress: "vest", bulk: 1.18, sash: 0x2a2725, breeches: 0x4a3b2c, skin: "skin" },
  { coat: "coat", hat: "hood", beard: 0.5, seed: 213, dress: "robe", sash: 0xc79a45, skin: "skin", arm: "none" },
  { coat: "coatPlum", hat: "none", beard: 0, longHair: true, grey: true, seed: 214, dress: "coat", slight: true, sash: 0xe8e2cf, breeches: 0x2f2a2a, skin: "skinDark", arm: "none" },
];
