export interface Item {
  id: string;
  name: string;
  text: string;
  kind: "weapon" | "coat" | "potion" | "trinket" | "relic";
  /** Coins at a trader. Missing means it cannot be bought. */
  price?: number;
  damage?: number;
  armour?: number;
  heal?: number;
  /** The first island whose trader stocks it. */
  tier?: number;
}
const list: Item[] = [
  { id: "rusty-cutlass", name: "Rusty cutlass", text: "It has seen better captains.", kind: "weapon", damage: 12 },
  { id: "harbour-cutlass", name: "Harbour cutlass", text: "Honest steel, ground sharp every Sunday.", kind: "weapon", damage: 17, price: 120, tier: 0 },
  { id: "falchion", name: "Falls falchion", text: "Broad and heavy. It lands like a dropped anchor.", kind: "weapon", damage: 23, price: 320, tier: 1 },
  { id: "scribes-rapier", name: "Scribe's rapier", text: "Its owner signed his name with it.", kind: "weapon", damage: 30, price: 700, tier: 2 },
  { id: "vellums-sabre", name: "Vellum's sabre", text: "Taken from the captain who burned books to stay warm.", kind: "weapon", damage: 38 },
  { id: "linen-shirt", name: "Linen shirt", text: "Keeps off the sun, and nothing else.", kind: "coat", armour: 0 },
  { id: "quilted-coat", name: "Quilted coat", text: "Three layers of sailcloth and one of hope.", kind: "coat", armour: 0.15, price: 160, tier: 0 },
  { id: "bosuns-leather", name: "Bosun's leather", text: "Stiff with salt. Blades slide off it.", kind: "coat", armour: 0.28, price: 480, tier: 2 },
  { id: "rum", name: "Ginger tonic", text: "Restores 45 health. The label says rum; the label lies.", kind: "potion", heal: 45, price: 25, tier: 0 },
  { id: "elixir", name: "Temple elixir", text: "Restores all health.", kind: "potion", heal: 1000, price: 90, tier: 2 },
  { id: "lucky-coin", name: "Lucky coin", text: "Heads on both sides. You find a tenth more gold.", kind: "trinket", price: 260, tier: 1 },
  { id: "page-0", name: "The First Page", text: "Torn from the Lost Lexicon. Its ink is still wet.", kind: "relic" },
  { id: "page-1", name: "The Silver Quill", text: "It writes only what is true.", kind: "relic" },
  { id: "page-2", name: "The Stone Alphabet", text: "Heavier than it looks, like most first words.", kind: "relic" },
  { id: "page-3", name: "The Night Cipher", text: "It can be read only in the dark.", kind: "relic" },
  { id: "page-4", name: "The Lost Lexicon", text: "Every word ever lost, home again.", kind: "relic" },
  { id: "first-log", name: "The First Log", text: "Every captain of The Black Horizon, in their own hand. The last line is yours.", kind: "relic" },
  { id: "ships-cat", name: "Inkblot", text: "A small black cat. She has decided that you are hers.", kind: "trinket" },
];
export const ITEMS = new Map(list.map((i) => [i.id, i]));
export const shopStock = (island: number) => list.filter((i) => i.price && (i.tier ?? 9) <= island);

export interface ShipClass {
  id: string;
  name: string;
  text: string;
  price: number;
  hull: number;
  speed: number;
  guns: number;
  scale: number;
  tier: number;
}
export const SHIPS: ShipClass[] = [
  { id: "sloop", name: "The Marginalia", text: "Small, quick to turn, and yours.", price: 0, hull: 100, speed: 11.5, guns: 14, scale: 0.78, tier: 0 },
  { id: "brig", name: "The Second Edition", text: "More sail, more guns, fewer leaks.", price: 650, hull: 170, speed: 13.5, guns: 21, scale: 0.92, tier: 1 },
  { id: "galleon", name: "The Unabridged", text: "Nothing has been left out.", price: 1600, hull: 280, speed: 14.5, guns: 31, scale: 1.1, tier: 3 },
  // Never for sale. She is found, in `story.ts`.
  { id: "horizon", name: "The Black Horizon", text: "She came in on the night tide with nobody aboard.", price: Infinity, hull: 190, speed: 12.6, guns: 20, scale: 1.25, tier: 99 },
];
export const shipClass = (id: string) => SHIPS.find((s) => s.id === id) ?? SHIPS[0];
