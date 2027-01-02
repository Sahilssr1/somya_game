/** The words of the adventure, in six languages. Each entry has the word as written and, where useful, in Latin letters. */
import { CARGO, CARGO_MEANINGS } from "./cargo";

export const TONGUES = {
  es: { name: "Spanish", native: "Español" },
  fr: { name: "French", native: "Français" },
  de: { name: "German", native: "Deutsch" },
  it: { name: "Italian", native: "Italiano" },
  pt: { name: "Portuguese", native: "Português" },
  hi: { name: "Hindi", native: "हिन्दी" },
} as const;
export type Tongue = keyof typeof TONGUES;
export const TONGUE_IDS = Object.keys(TONGUES) as Tongue[];

/** english | es | fr | de | it | pt | hi | hi in Latin letters. The tier is the island that teaches it. */
const TABLE: [string, string, string, string, string, string, string, string][][] = [
  [
    ["sea", "mar", "mer", "Meer", "mare", "mar", "समुद्र", "samudra"],
    ["water", "agua", "eau", "Wasser", "acqua", "água", "पानी", "pani"],
    ["sun", "sol", "soleil", "Sonne", "sole", "sol", "सूरज", "suraj"],
    ["fish", "pez", "poisson", "Fisch", "pesce", "peixe", "मछली", "machhli"],
    ["bread", "pan", "pain", "Brot", "pane", "pão", "रोटी", "roti"],
    ["friend", "amigo", "ami", "Freund", "amico", "amigo", "दोस्त", "dost"],
    ["house", "casa", "maison", "Haus", "casa", "casa", "घर", "ghar"],
    ["tree", "árbol", "arbre", "Baum", "albero", "árvore", "पेड़", "ped"],
    ["fire", "fuego", "feu", "Feuer", "fuoco", "fogo", "आग", "aag"],
    ["island", "isla", "île", "Insel", "isola", "ilha", "द्वीप", "dweep"],
    ["harbour", "puerto", "port", "Hafen", "porto", "porto", "बंदरगाह", "bandargah"],
  ],
  [
    ["ship", "barco", "navire", "Schiff", "nave", "navio", "जहाज़", "jahaz"],
    ["wind", "viento", "vent", "Wind", "vento", "vento", "हवा", "hawa"],
    ["river", "río", "rivière", "Fluss", "fiume", "rio", "नदी", "nadi"],
    ["stone", "piedra", "pierre", "Stein", "pietra", "pedra", "पत्थर", "patthar"],
    ["bird", "pájaro", "oiseau", "Vogel", "uccello", "pássaro", "पक्षी", "pakshi"],
    ["rain", "lluvia", "pluie", "Regen", "pioggia", "chuva", "बारिश", "barish"],
    ["mountain", "montaña", "montagne", "Berg", "montagna", "montanha", "पहाड़", "pahad"],
    ["flower", "flor", "fleur", "Blume", "fiore", "flor", "फूल", "phool"],
    ["rope", "cuerda", "corde", "Seil", "corda", "corda", "रस्सी", "rassi"],
    ["map", "mapa", "carte", "Karte", "mappa", "mapa", "नक्शा", "naksha"],
  ],
  [
    ["temple", "templo", "temple", "Tempel", "tempio", "templo", "मंदिर", "mandir"],
    ["door", "puerta", "porte", "Tür", "porta", "porta", "दरवाज़ा", "darwaza"],
    ["key", "llave", "clé", "Schlüssel", "chiave", "chave", "चाबी", "chabi"],
    ["gold", "oro", "or", "Gold", "oro", "ouro", "सोना", "sona"],
    ["king", "rey", "roi", "König", "re", "rei", "राजा", "raja"],
    ["book", "libro", "livre", "Buch", "libro", "livro", "किताब", "kitab"],
    ["wall", "muro", "mur", "Mauer", "muro", "muro", "दीवार", "deewar"],
    ["sword", "espada", "épée", "Schwert", "spada", "espada", "तलवार", "talwar"],
    ["snake", "serpiente", "serpent", "Schlange", "serpente", "cobra", "साँप", "saanp"],
    ["treasure", "tesoro", "trésor", "Schatz", "tesoro", "tesouro", "ख़ज़ाना", "khazana"],
  ],
  [
    ["night", "noche", "nuit", "Nacht", "notte", "noite", "रात", "raat"],
    ["moon", "luna", "lune", "Mond", "luna", "lua", "चाँद", "chaand"],
    ["star", "estrella", "étoile", "Stern", "stella", "estrela", "तारा", "tara"],
    ["shadow", "sombra", "ombre", "Schatten", "ombra", "sombra", "परछाई", "parchhai"],
    ["cave", "cueva", "grotte", "Höhle", "grotta", "caverna", "गुफा", "gufa"],
    ["light", "luz", "lumière", "Licht", "luce", "luz", "रोशनी", "roshni"],
    ["fear", "miedo", "peur", "Angst", "paura", "medo", "डर", "dar"],
    ["enemy", "enemigo", "ennemi", "Feind", "nemico", "inimigo", "दुश्मन", "dushman"],
    ["silence", "silencio", "silence", "Stille", "silenzio", "silêncio", "सन्नाटा", "sannata"],
    ["dream", "sueño", "rêve", "Traum", "sogno", "sonho", "सपना", "sapna"],
  ],
  [
    ["storm", "tormenta", "tempête", "Sturm", "tempesta", "tempestade", "तूफ़ान", "toofan"],
    ["truth", "verdad", "vérité", "Wahrheit", "verità", "verdade", "सच", "sach"],
    ["memory", "memoria", "mémoire", "Erinnerung", "memoria", "memória", "याद", "yaad"],
    ["language", "idioma", "langue", "Sprache", "lingua", "língua", "भाषा", "bhasha"],
    ["voice", "voz", "voix", "Stimme", "voce", "voz", "आवाज़", "aawaz"],
    ["courage", "valor", "courage", "Mut", "coraggio", "coragem", "साहस", "sahas"],
    ["freedom", "libertad", "liberté", "Freiheit", "libertà", "liberdade", "आज़ादी", "azadi"],
    ["world", "mundo", "monde", "Welt", "mondo", "mundo", "दुनिया", "duniya"],
    ["story", "historia", "histoire", "Geschichte", "storia", "história", "कहानी", "kahani"],
    ["word", "palabra", "mot", "Wort", "parola", "palavra", "शब्द", "shabd"],
  ],
];

/** Words that lie hidden in the world, five to an island and then its rare one. The locks never ask for them. */
const HIDDEN: typeof TABLE = [
  [
    ["wave", "ola", "vague", "Welle", "onda", "onda", "लहर", "lahar"],
    ["bridge", "puente", "pont", "Brücke", "ponte", "ponte", "पुल", "pul"],
    ["milk", "leche", "lait", "Milch", "latte", "leite", "दूध", "doodh"],
    ["egg", "huevo", "œuf", "Ei", "uovo", "ovo", "अंडा", "anda"],
    ["song", "canción", "chanson", "Lied", "canzone", "canção", "गीत", "geet"],
    ["anchor", "ancla", "ancre", "Anker", "ancora", "âncora", "लंगर", "langar"],
  ],
  [
    ["forest", "bosque", "forêt", "Wald", "foresta", "floresta", "जंगल", "jangal"],
    ["leaf", "hoja", "feuille", "Blatt", "foglia", "folha", "पत्ता", "patta"],
    ["cloud", "nube", "nuage", "Wolke", "nuvola", "nuvem", "बादल", "badal"],
    ["horse", "caballo", "cheval", "Pferd", "cavallo", "cavalo", "घोड़ा", "ghoda"],
    ["morning", "mañana", "matin", "Morgen", "mattina", "manhã", "सुबह", "subah"],
    ["waterfall", "cascada", "cascade", "Wasserfall", "cascata", "cachoeira", "झरना", "jharna"],
  ],
  [
    ["queen", "reina", "reine", "Königin", "regina", "rainha", "रानी", "rani"],
    ["bell", "campana", "cloche", "Glocke", "campana", "sino", "घंटी", "ghanti"],
    ["window", "ventana", "fenêtre", "Fenster", "finestra", "janela", "खिड़की", "khidki"],
    ["road", "camino", "route", "Straße", "strada", "estrada", "सड़क", "sadak"],
    ["crown", "corona", "couronne", "Krone", "corona", "coroa", "मुकुट", "mukut"],
    ["knowledge", "conocimiento", "connaissance", "Wissen", "conoscenza", "conhecimento", "ज्ञान", "gyaan"],
  ],
  [
    ["candle", "vela", "bougie", "Kerze", "candela", "vela", "मोमबत्ती", "mombatti"],
    ["bone", "hueso", "os", "Knochen", "osso", "osso", "हड्डी", "haddi"],
    ["spider", "araña", "araignée", "Spinne", "ragno", "aranha", "मकड़ी", "makdi"],
    ["mirror", "espejo", "miroir", "Spiegel", "specchio", "espelho", "शीशा", "sheesha"],
    ["iron", "hierro", "fer", "Eisen", "ferro", "ferro", "लोहा", "loha"],
    ["darkness", "oscuridad", "obscurité", "Dunkelheit", "oscurità", "escuridão", "अँधेरा", "andhera"],
  ],
  [
    ["heart", "corazón", "cœur", "Herz", "cuore", "coração", "दिल", "dil"],
    ["letter", "carta", "lettre", "Brief", "lettera", "carta", "चिट्ठी", "chitthi"],
    ["peace", "paz", "paix", "Frieden", "pace", "paz", "शांति", "shanti"],
    ["time", "tiempo", "temps", "Zeit", "tempo", "tempo", "समय", "samay"],
    ["laughter", "risa", "rire", "Lachen", "risata", "riso", "हँसी", "hansi"],
    ["hope", "esperanza", "espoir", "Hoffnung", "speranza", "esperança", "आशा", "asha"],
  ],
];
/** What each word means, in a few plain words. */
const MEANINGS: Record<string, string> = {
  sea: "The great salt water around the land", water: "What falls as rain and fills rivers and cups", sun: "The star that gives us day", fish: "An animal that breathes under water", bread: "Food baked from flour", friend: "Somebody you like and trust", house: "A building people live in", tree: "A tall plant with a wooden trunk", fire: "Flames that give heat and light", island: "Land with water on every side", harbour: "A sheltered place where ships can stop",
  ship: "A large boat that crosses the sea", wind: "Air that moves", river: "Fresh water that runs to the sea", stone: "A hard piece of rock", bird: "An animal with feathers and wings", rain: "Water that falls from clouds", mountain: "Land that rises very high", flower: "The coloured part of a plant that makes seeds", rope: "Thick, strong cord", map: "A drawing that shows where places are",
  temple: "A building for prayer", door: "What you open to go into a room", key: "A piece of metal that opens a lock", gold: "A yellow metal worth a lot of money", king: "A man who rules a country by birth", book: "Pages with words, bound together", wall: "A side of a room, or stones built up as a barrier", sword: "A weapon with a long blade", snake: "A long animal without legs", treasure: "Gold, jewels and other precious things",
  night: "The dark part of the day", moon: "What shines and changes shape in the night sky", star: "A point of light in the night sky", shadow: "The dark shape you make when you block the light", cave: "A large hole in a cliff or under the ground", light: "What lets you see", fear: "What you feel when there is danger", enemy: "Somebody who wishes you harm", silence: "No sound at all", dream: "What you see in your mind while asleep",
  storm: "Very bad weather with wind and rain", truth: "What is really so", memory: "Something you remember", language: "The words a people speak", voice: "The sound you make when you speak", courage: "Doing what is hard although you are afraid", freedom: "Being able to do as you choose", world: "The earth and everyone on it", story: "An account of things that happened, true or made up", word: "The smallest piece of language that means something",
  wave: "A hill of water that moves across the sea", bridge: "A way over water or a valley", milk: "The white drink that comes from cows", egg: "What a bird hatches from", song: "Words set to music", anchor: "The heavy hook that holds a ship in place", forest: "A large area full of trees", leaf: "A flat green part of a plant", cloud: "A white or grey mass in the sky that can bring rain", horse: "A large animal that people ride", morning: "The first part of the day", waterfall: "A river that drops over a cliff",
  queen: "A woman who rules a country by birth", bell: "A hollow metal thing that rings", window: "Glass in a wall that lets in light", road: "A way made for people and carts", crown: "What a king or queen wears on the head", knowledge: "All that somebody knows", candle: "A stick of wax that burns to give light", bone: "A hard part inside the body", spider: "A small animal with eight legs that spins webs", mirror: "Glass in which you see yourself", iron: "A strong grey metal", darkness: "When there is no light",
  heart: "What beats in your chest", letter: "A written message sent to somebody", peace: "When there is no war", time: "What clocks measure", laughter: "The sound of people who find something funny", hope: "The feeling that good things may come",
};
export const DIFFICULTY = ["Beginner", "Easy", "Medium", "Hard", "Advanced"];

export interface Word {
  id: string;
  english: string;
  meaning: string;
  tier: number;
  /** Lies hidden in the world instead of behind a lock, and its number there; 5 is the rare one. */
  hidden?: number;
  forms: Record<Tongue, { text: string; latin: string }>;
}
const entry = (tier: number, [english, es, fr, de, it, pt, hi, latin]: (typeof TABLE)[number][number], hidden?: number): Word => ({
    id: english,
    english,
    meaning: MEANINGS[english] ?? CARGO_MEANINGS[english],
    tier,
    hidden,
    forms: { es: { text: es, latin: es }, fr: { text: fr, latin: fr }, de: { text: de, latin: de }, it: { text: it, latin: it }, pt: { text: pt, latin: pt }, hi: { text: hi, latin } },
  });
export const WORDS: Word[] = [...TABLE.flatMap((rows, tier) => rows.map((row) => entry(tier, row))), ...CARGO.flatMap((rows, tier) => rows.map((row) => entry(tier, row))), ...HIDDEN.flatMap((rows, tier) => rows.map((row, n) => entry(tier, row, n)))];
export const hiddenWord = (island: number, n: number): Word => WORDS.find((w) => w.tier === island && w.hidden === n)!;
const byId = new Map(WORDS.map((w) => [w.id, w]));
export const word = (id: string): Word | undefined => byId.get(id);

/** Compares typed answers kindly: case, accents, spaces and ß/ss do not matter. */
export const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/œ/g, "oe")
    .normalize("NFD")
    .replace(/[^a-z\u0900-\u097f]/g, "");

/** The word whose letters lie scattered over each island. */
export const ISLAND_WORDS = ["harbour", "stone", "treasure", "shadow", "language"];
export const lettersFor = (island: number, tongue: Tongue) => plain(word(ISLAND_WORDS[island])!.forms[tongue].latin).toUpperCase();

export const RIDDLES: { text: string; answer: string }[] = [
  { text: "I have no legs, yet I run to the sea. I have a mouth, yet I never speak.", answer: "river" },
  { text: "The more of me you take, the more you leave behind you in the sand. But today I ask for something simpler: what grows, has bark, and cannot bite?", answer: "tree" },
  { text: "I am fed and I live. Give me a drink and I die.", answer: "fire" },
  { text: "I have cities without people, rivers without water and forests without trees.", answer: "map" },
  { text: "I follow you all day, and leave you in the dark.", answer: "shadow" },
  { text: "I am so fragile that saying my name breaks me.", answer: "silence" },
  { text: "I fill the sails, I bend the palms, and nobody has ever seen me.", answer: "wind" },
  { text: "I fall all day and never get hurt.", answer: "rain" },
  { text: "I have teeth but no mouth, and I open what others close.", answer: "key" },
  { text: "I can be kept only after I am given.", answer: "word" },
  { text: "I hang by night, thin as a hook or round as a coin, and the tide does what I say.", answer: "moon" },
  { text: "I have leaves but no branches, a spine but no bones.", answer: "book" },
];
