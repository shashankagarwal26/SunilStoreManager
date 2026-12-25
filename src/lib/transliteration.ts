/**
 * Rule-based Devanagari -> Hinglish transliteration (never translation).
 *
 * The AI/naming requirement: product names are stored in Hinglish, Hindi and
 * optionally English. When someone types a Hindi name, we transliterate the
 * sounds into Latin script (e.g. बासमती चावल -> Basmati Chawal) instead of
 * translating the meaning. A small lexicon fixes common words that follow
 * conventional Hinglish spelling (घी -> Ghee, हल्दी -> Haldi, चाय -> Chai).
 *
 * This module is pure and client-safe so the product form can suggest a
 * Hinglish name while typing. The suggestion is always editable.
 */

const INDEPENDENT_VOWELS: Record<string, string> = {
  "\u0905": "a", // अ
  "\u0906": "aa", // आ
  "\u0907": "i", // इ
  "\u0908": "ee", // ई
  "\u0909": "u", // उ
  "\u090A": "oo", // ऊ
  "\u090B": "ri", // ऋ
  "\u090F": "e", // ए
  "\u0910": "ai", // ऐ
  "\u0913": "o", // ओ
  "\u0914": "au", // औ
  "\u0911": "o", // ऑ
  "\u090D": "e", // ऍ
  "\u090E": "e", // ऎ
};

const MATRAS: Record<string, string> = {
  "\u093E": "a", // ा
  "\u093F": "i", // ि
  "\u0940": "i", // ी
  "\u0941": "u", // ु
  "\u0942": "oo", // ू
  "\u0943": "ri", // ृ
  "\u0947": "e", // े
  "\u0948": "ai", // ै
  "\u094B": "o", // ो
  "\u094C": "au", // ौ
  "\u0945": "e", // ॅ
  "\u0949": "o", // ॉ
};

const CONSONANTS: Record<string, string> = {
  "\u0915": "k", // क
  "\u0916": "kh", // ख
  "\u0917": "g", // ग
  "\u0918": "gh", // घ
  "\u0919": "ng", // ङ
  "\u091A": "ch", // च
  "\u091B": "chh", // छ
  "\u091C": "j", // ज
  "\u091D": "jh", // झ
  "\u091E": "ny", // ञ
  "\u091F": "t", // ट
  "\u0920": "th", // ठ
  "\u0921": "d", // ड
  "\u0922": "dh", // ढ
  "\u0923": "n", // ण
  "\u0924": "t", // त
  "\u0925": "th", // थ
  "\u0926": "d", // द
  "\u0927": "dh", // ध
  "\u0928": "n", // न
  "\u092A": "p", // प
  "\u092B": "ph", // फ
  "\u092C": "b", // ब
  "\u092D": "bh", // भ
  "\u092E": "m", // म
  "\u092F": "y", // य
  "\u0930": "r", // र
  "\u0932": "l", // ल
  "\u0935": "v", // व
  "\u0936": "sh", // श
  "\u0937": "sh", // ष
  "\u0938": "s", // स
  "\u0939": "h", // ह
  "\u0933": "l", // ळ
  "\u0958": "q", // क़
  "\u0959": "kh", // ख़
  "\u095A": "g", // ग़
  "\u095B": "z", // ज़
  "\u095C": "r", // ड़
  "\u095D": "rh", // ढ़
  "\u095E": "f", // फ़
  "\u095F": "y", // य़
};

const DEVANAGARI_DIGITS: Record<string, string> = {
  "\u0966": "0",
  "\u0967": "1",
  "\u0968": "2",
  "\u0969": "3",
  "\u096A": "4",
  "\u096B": "5",
  "\u096C": "6",
  "\u096D": "7",
  "\u096E": "8",
  "\u096F": "9",
};

const VIRAMA = "\u094D"; // ्
const NUKTA = "\u093C"; // ़
const ANUSVARA = "\u0902"; // ं
const CHANDRABINDU = "\u0901"; // ँ
const VISARGA = "\u0903"; // ः
const AVAGRAHA = "\u093D"; // ऽ

/**
 * Common grocery words with conventional Hinglish spellings that a purely
 * phonetic mapping would get slightly wrong (e.g. ा -> a gives "chal" vs "chaal").
 * Keys must be NFC-normalised Devanagari words.
 */
export const HINGLISH_LEXICON: Record<string, string> = {
  // Grains & pulses
  "\u091A\u093E\u0935\u0932": "chawal", // चावल
  "\u0926\u093E\u0932": "dal", // दाल
  "\u0906\u091F\u093E": "aata", // आटा
  "\u092E\u0948\u0926\u093E": "maida", // मैदा
  "\u0938\u0942\u091C\u0940": "sooji", // सूजी
  "\u092C\u0947\u0938\u0928": "besan", // बेसन
  "\u0924\u0942\u0930": "toor", // तूर
  "\u0905\u0930\u0939\u0930": "arhar", // अरहर
  "\u091A\u0928\u093E": "chana", // चना
  "\u092E\u0942\u0902\u0917": "moong", // मूंग
  "\u0927\u0941\u0932\u0940": "dhuli", // धुली
  "\u0938\u0930\u0938\u094B\u0902": "sarson", // सरसों
  "\u0917\u0947\u0939\u0942\u0902": "gehun", // गेहूं
  "\u0915\u093E\u091C\u0942": "kaju", // काजू
  "\u092C\u093E\u0926\u093E\u092E": "badam", // बादाम
  "\u0915\u093F\u0936\u092E\u093F\u0936": "kishmish", // किशमिश
  // Oils, dairy & sweeteners
  "\u0918\u0940": "ghee", // घी
  "\u0924\u0947\u0932": "tel", // तेल
  "\u0938\u0942\u0930\u091C\u092E\u0941\u0916\u0940": "surajmukhi", // सूरजमुखी
  "\u0930\u093F\u092B\u093E\u0907\u0902\u0921": "refined", // रिफाइंड
  "\u0926\u0942\u0927": "doodh", // दूध
  "\u0926\u0939\u0940": "dahi", // दही
  "\u092E\u0915\u094D\u0916\u0928": "makhan", // मक्खन
  "\u092A\u0928\u0940\u0930": "paneer", // पनीर
  "\u091A\u0940\u0928\u0940": "chini", // चीनी
  "\u0936\u0915\u094D\u0915\u0930": "shakkar", // शक्कर
  "\u0917\u0941\u095C": "gud", // गुड़
  "\u092E\u093F\u0936\u094D\u0930\u0940": "mishri", // मिश्री
  // Spices & salt
  "\u0928\u092E\u0915": "namak", // नमक
  "\u0939\u0932\u094D\u0926\u0940": "haldi", // हल्दी
  "\u092E\u093F\u0930\u094D\u091A": "mirch", // मिर्च
  "\u092E\u093F\u0930\u094D\u091A\u0940": "mirchi", // मिर्ची
  "\u092E\u0938\u093E\u0932\u093E": "masala", // मसाला
  "\u0917\u0930\u092E": "garam", // गरम
  "\u0926\u0947\u0917\u094D\u0917\u0940": "deggi", // देग्गी
  "\u0932\u093E\u0932": "lal", // लाल
  "\u0927\u0928\u093F\u092F\u093E": "dhaniya", // धनिया
  "\u091C\u0940\u0930\u093E": "jeera", // जीरा
  "\u0907\u0932\u093E\u092F\u091A\u0940": "elaichi", // इलायची
  "\u0932\u094C\u0902\u0917": "laung", // लौंग
  "\u0926\u093E\u0932\u091A\u0940\u0928\u0940": "dalchini", // दालचीनी
  "\u0905\u092E\u091A\u0942\u0930": "amchur", // अमचूर
  "\u0930\u093E\u0908": "rai", // राई
  "\u0938\u094C\u0902\u092B": "saunf", // सौंफ
  "\u0905\u091C\u0935\u093E\u0907\u0928": "ajwain", // अजवाइन
  "\u0915\u093E\u0932\u0940": "kali", // काली
  "\u0915\u093E\u0932\u093E": "kala", // काला
  // Tea, snacks & household
  "\u091A\u093E\u092F": "chai", // चाय
  "\u092C\u093F\u0938\u094D\u0915\u093F\u091F": "biscuit", // बिस्किट
  "\u0938\u093E\u092C\u0941\u0928": "sabun", // साबुन
  "\u092A\u093E\u0909\u0921\u0930": "powder", // पाउडर
  "\u0921\u093F\u091F\u0930\u094D\u091C\u0947\u0902\u091F": "detergent", // डिटर्जेंट
  "\u091F\u0942\u0925\u092A\u0947\u0938\u094D\u091F": "toothpaste", // टूथपेस्ट
  "\u0915\u094D\u0930\u0940\u092E": "cream", // क्रीम
  "\u0936\u0948\u092E\u094D\u092A\u0942": "shampoo", // शैम्पू
  // Units
  "\u0915\u093F\u0932\u094B": "kilo", // किलो
  "\u0915\u093F\u0932\u094B\u0917\u094D\u0930\u093E\u092E": "kilogram", // किलोग्राम
  "\u0917\u094D\u0930\u093E\u092E": "gram", // ग्राम
  "\u0932\u0940\u091F\u0930": "litre", // लीटर
  "\u092C\u094B\u0930\u0940": "bori", // बोरी
  "\u092A\u0948\u0915\u0947\u091F": "packet", // पैकेट
  "\u0921\u093F\u092C\u094D\u092C\u093E": "dibba", // डिब्बा
  "\u092C\u094B\u0924\u0932": "botal", // बोतल
  "\u091F\u093F\u0928": "tin", // टिन
  "\u0926\u0930\u094D\u091C\u0928": "darjan", // दर्जन
  "\u092A\u0940\u0938": "piece", // पीस
  "\u092A\u093E\u0909\u091A": "pouch", // पाउच
  "\u091C\u093E\u0930": "jar", // जार
  // Brands / common words
  "\u0907\u0902\u0921\u093F\u092F\u093E": "India", // इंडिया
  "\u0917\u0947\u091F": "Gate", // गेट
  "\u092C\u093E\u0938\u092E\u0924\u0940": "Basmati", // बासमती
  "\u0915\u094D\u0932\u093E\u0938\u093F\u0915": "Classic", // क्लासिक
  "\u0915\u094D\u0932\u093E\u0938\u093F\u0915\u0932": "Classic", // क्लासिकल
  "\u0906\u0936\u0940\u0930\u094D\u0935\u093E\u0926": "Aashirvaad", // आशीर्वाद
  "\u0936\u0915\u094D\u0924\u093F": "Shakti", // शक्ति
  "\u091A\u0915\u094D\u0915\u0940": "Chakki", // चक्की
  "\u0924\u093E\u091C\u093E": "Taaza", // ताजा
  "\u092E\u093F\u0932\u094D\u0915": "Milk", // मिल्क
  "\u092E\u0916\u0928": "Makhan", // मखन
  "\u092C\u091F\u0930": "Butter", // बटर
  "\u0938\u0948\u0928\u0940\u0915": "Sainik", // सैनिक
  "\u092A\u094D\u0930\u094B\u0935\u093F\u091C\u0928": "Provision", // प्रोविजन
};

/** Max word length accepted per Devanagari run (keeps the UI responsive). */
const MAX_WORD_LENGTH = 80;

function transliterateRun(run: string): string {
  let out = "";
  let inherentA = false;
  let syllableCount = 0;

  for (let i = 0; i < run.length; i++) {
    const ch = run[i];

    if (ch === NUKTA) continue;

    const consonant = CONSONANTS[ch];
    if (consonant !== undefined) {
      out += consonant;
      out += "a";
      inherentA = true;
      syllableCount++;
      continue;
    }

    if (ch === VIRAMA) {
      if (inherentA) {
        out = out.slice(0, -1);
        inherentA = false;
      }
      continue;
    }

    const matra = MATRAS[ch];
    if (matra !== undefined) {
      if (inherentA) {
        out = out.slice(0, -1);
        inherentA = false;
      }
      out += matra;
      syllableCount++;
      continue;
    }

    const vowel = INDEPENDENT_VOWELS[ch];
    if (vowel !== undefined) {
      out += vowel;
      inherentA = false;
      syllableCount++;
      continue;
    }

    if (ch === ANUSVARA || ch === CHANDRABINDU) {
      out += "n";
      inherentA = false;
      continue;
    }

    if (ch === VISARGA) {
      out += "h";
      inherentA = false;
      continue;
    }

    if (ch === AVAGRAHA) continue;

    if (ch === "\u0964" || ch === "\u0965") {
      out += ".";
      inherentA = false;
      continue;
    }

    const digit = DEVANAGARI_DIGITS[ch];
    if (digit !== undefined) {
      out += digit;
      inherentA = false;
      continue;
    }

    out += ch;
    inherentA = false;
  }

  // Schwa deletion: words of more than one syllable don't pronounce the final 'a'.
  if (inherentA && syllableCount > 1) {
    out = out.slice(0, -1);
  }

  return out;
}

function titleCaseWord(word: string): string {
  if (!word) return word;
  return word[0].toUpperCase() + word.slice(1);
}

function transliterateToken(token: string): string {
  // Handle trailing punctuation that is outside the Devanagari block.
  const match = /^([\u0900-\u0963\u0966-\u097F]+)(.*)$/u.exec(token);
  if (!match) return token;
  const [, core, tail] = match;
  if (core.length > MAX_WORD_LENGTH) return token;

  const key = core.normalize("NFC");
  const lexiconHit = HINGLISH_LEXICON[key];
  if (lexiconHit) return `${lexiconHit}${tail}`;

  return `${titleCaseWord(transliterateRun(key))}${tail}`;
}

/**
 * Transliterates Devanagari text to Hinglish. Latin text, digits and
 * punctuation are left untouched so mixed product names round-trip safely.
 */
export function transliterateHindiToHinglish(input: string): string {
  const text = String(input ?? "").normalize("NFC");
  if (!text.trim()) return "";
  // Devanagari block excluding danda (।) and double danda (॥); those stay as-is.
  const pattern = /[\u0900-\u0963\u0966-\u097F]+/gu;
  return text.replace(pattern, (run) => transliterateToken(run));
}
