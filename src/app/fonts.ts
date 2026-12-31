/**
 * Newsreader and Geist are Somya's own typefaces. The Noto faces cover the scripts used in puzzles:
 * each is split by unicode range and not preloaded, so a browser downloads one only when it needs it.
 */
import {
  Geist, Newsreader, Noto_Naskh_Arabic, Noto_Sans_Canadian_Aboriginal, Noto_Serif_Armenian, Noto_Serif_Bengali, Noto_Serif_Devanagari,
  Noto_Serif_Ethiopic, Noto_Serif_Georgian, Noto_Serif_Gujarati, Noto_Serif_Gurmukhi, Noto_Serif_Hebrew, Noto_Serif_Kannada, Noto_Serif_Khmer,
  Noto_Serif_Lao, Noto_Serif_Malayalam, Noto_Serif_Myanmar, Noto_Serif_Oriya, Noto_Serif_Sinhala, Noto_Serif_Tamil, Noto_Serif_Telugu,
  Noto_Serif_Thai, Noto_Serif_Tibetan,
} from "next/font/google";

const display = Newsreader({ subsets: ["latin", "latin-ext", "vietnamese"], style: ["normal", "italic"], axes: ["opsz"], variable: "--font-display" });
const sans = Geist({ subsets: ["latin", "latin-ext"], variable: "--font-sans" });

const arabic = Noto_Naskh_Arabic({ subsets: ["arabic"], variable: "--s-arab", preload: false, adjustFontFallback: false });
const syllabics = Noto_Sans_Canadian_Aboriginal({ subsets: ["canadian-aboriginal"], variable: "--s-cans", preload: false, adjustFontFallback: false });
const armenian = Noto_Serif_Armenian({ subsets: ["armenian"], variable: "--s-armn", preload: false, adjustFontFallback: false });
const bengali = Noto_Serif_Bengali({ subsets: ["bengali"], variable: "--s-beng", preload: false, adjustFontFallback: false });
const devanagari = Noto_Serif_Devanagari({ subsets: ["devanagari"], variable: "--s-deva", preload: false, adjustFontFallback: false });
const ethiopic = Noto_Serif_Ethiopic({ subsets: ["ethiopic"], variable: "--s-ethi", preload: false, adjustFontFallback: false });
const georgian = Noto_Serif_Georgian({ subsets: ["georgian"], variable: "--s-geor", preload: false, adjustFontFallback: false });
const gujarati = Noto_Serif_Gujarati({ subsets: ["gujarati"], variable: "--s-gujr", preload: false, adjustFontFallback: false });
const gurmukhi = Noto_Serif_Gurmukhi({ subsets: ["gurmukhi"], variable: "--s-guru", preload: false, adjustFontFallback: false });
const hebrew = Noto_Serif_Hebrew({ subsets: ["hebrew"], variable: "--s-hebr", preload: false, adjustFontFallback: false });
const kannada = Noto_Serif_Kannada({ subsets: ["kannada"], variable: "--s-knda", preload: false, adjustFontFallback: false });
const khmer = Noto_Serif_Khmer({ subsets: ["khmer"], variable: "--s-khmr", preload: false, adjustFontFallback: false });
const lao = Noto_Serif_Lao({ subsets: ["lao"], variable: "--s-laoo", preload: false, adjustFontFallback: false });
const malayalam = Noto_Serif_Malayalam({ subsets: ["malayalam"], variable: "--s-mlym", preload: false, adjustFontFallback: false });
const myanmar = Noto_Serif_Myanmar({ subsets: ["myanmar"], weight: "500", variable: "--s-mymr", preload: false, adjustFontFallback: false });
const oriya = Noto_Serif_Oriya({ subsets: ["oriya"], variable: "--s-orya", preload: false, adjustFontFallback: false });
const sinhala = Noto_Serif_Sinhala({ subsets: ["sinhala"], variable: "--s-sinh", preload: false, adjustFontFallback: false });
const tamil = Noto_Serif_Tamil({ subsets: ["tamil"], variable: "--s-taml", preload: false, adjustFontFallback: false });
const telugu = Noto_Serif_Telugu({ subsets: ["telugu"], variable: "--s-telu", preload: false, adjustFontFallback: false });
const thai = Noto_Serif_Thai({ subsets: ["thai"], variable: "--s-thai", preload: false, adjustFontFallback: false });
const tibetan = Noto_Serif_Tibetan({ subsets: ["tibetan"], variable: "--s-tibt", preload: false, adjustFontFallback: false });

export const fontVariables = [
  display, sans, arabic, syllabics, armenian, bengali, devanagari, ethiopic, georgian, gujarati, gurmukhi, hebrew, kannada, khmer, lao, malayalam,
  myanmar, oriya, sinhala, tamil, telugu, thai, tibetan,
]
  .map((f) => f.variable)
  .join(" ");
