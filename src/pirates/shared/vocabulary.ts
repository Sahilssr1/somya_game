/** The words of the adventure, in six languages. Each entry has the word as written and, where useful, in Latin letters. */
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

export interface Word {
  id: string;
  english: string;
  tier: number;
  forms: Record<Tongue, { text: string; latin: string }>;
}
export const WORDS: Word[] = TABLE.flatMap((rows, tier) =>
  rows.map(([english, es, fr, de, it, pt, hi, latin]) => ({
    id: english,
    english,
    tier,
    forms: { es: { text: es, latin: es }, fr: { text: fr, latin: fr }, de: { text: de, latin: de }, it: { text: it, latin: it }, pt: { text: pt, latin: pt }, hi: { text: hi, latin } },
  })),
);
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
