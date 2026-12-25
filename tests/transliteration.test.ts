import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  HINGLISH_LEXICON,
  transliterateHindiToHinglish,
} from "../src/lib/transliteration";

describe("transliterateHindiToHinglish", () => {
  it("transliterates grocery words to Hinglish (sounds, not translation)", () => {
    assert.equal(transliterateHindiToHinglish("बासमती चावल"), "Basmati chawal");
    assert.equal(transliterateHindiToHinglish("चीनी"), "chini");
    assert.equal(transliterateHindiToHinglish("दूध"), "doodh");
    assert.equal(transliterateHindiToHinglish("घी"), "ghee");
    assert.equal(transliterateHindiToHinglish("हल्दी पाउडर"), "haldi powder");
    assert.equal(transliterateHindiToHinglish("सरसों तेल"), "sarson tel");
    assert.equal(transliterateHindiToHinglish("मूंग दाल"), "moong dal");
    assert.equal(transliterateHindiToHinglish("पैकेट"), "packet");
  });

  it("title-cases unknown words and keeps known brand spellings", () => {
    assert.equal(
      transliterateHindiToHinglish("इंडिया गेट बासमती चावल (क्लासिक)"),
      "India Gate Basmati chawal (Classic)",
    );
    assert.equal(
      transliterateHindiToHinglish("आशीर्वाद चक्की आटा"),
      "Aashirvaad Chakki aata",
    );
    assert.equal(transliterateHindiToHinglish("टाटा नमक"), "Tata namak");
  });

  it("leaves Latin text, punctuation and danda untouched", () => {
    assert.equal(transliterateHindiToHinglish("Basmati Rice"), "Basmati Rice");
    assert.equal(transliterateHindiToHinglish("Tata Salt नमक"), "Tata Salt namak");
    assert.equal(transliterateHindiToHinglish("चावल।"), "chawal।");
    assert.equal(transliterateHindiToHinglish("100% शुद्ध"), "100% Shuddh");
    assert.equal(transliterateHindiToHinglish(""), "");
    assert.equal(transliterateHindiToHinglish("   "), "");
    assert.equal(transliterateHindiToHinglish(null as unknown as string), "");
  });

  it("converts Devanagari digits", () => {
    assert.equal(transliterateHindiToHinglish("१२३ किलो"), "123 kilo");
  });

  it("keeps a lexicon of conventional Hinglish spellings", () => {
    assert.equal(HINGLISH_LEXICON["चावल"], "chawal");
    assert.equal(HINGLISH_LEXICON["घी"], "ghee");
    assert.equal(HINGLISH_LEXICON["हल्दी"], "haldi");
    assert.ok(Object.keys(HINGLISH_LEXICON).length >= 50);
  });
});
