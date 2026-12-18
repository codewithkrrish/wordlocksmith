import { test } from "node:test";
import assert from "node:assert/strict";

import { WORDS } from "../src/words.js";
import {
  crackSeconds,
  entropyBreakdown,
  formatDuration,
  generateBatch,
  generatePassphrase,
  pickIndex,
  strengthLabel,
} from "../src/forge.js";

// Deterministic byte source: cycles through the given bytes forever.
function byteCycle(bytes) {
  let i = 0;
  return () => bytes[i++ % bytes.length];
}

test("wordlist is large, unique, and plain lowercase", () => {
  assert.ok(WORDS.length >= 512, `expected 512+ words, got ${WORDS.length}`);
  assert.equal(new Set(WORDS).size, WORDS.length, "duplicate words shrink entropy");
  for (const word of WORDS) assert.match(word, /^[a-z]{2,}$/);
});

test("pickIndex rejects bytes in the biased range", () => {
  // size 10: limit is 250, so 250-255 must be redrawn, not wrapped.
  const source = byteCycle([255, 251, 37]);
  assert.equal(pickIndex(10, source), 7);
});

test("pickIndex validates its inputs", () => {
  assert.throws(() => pickIndex(0, () => 0), RangeError);
  assert.throws(() => pickIndex(257, () => 0), RangeError);
  assert.throws(() => pickIndex(10, () => 300), RangeError);
});

test("generatePassphrase joins words with the chosen separator", () => {
  const list = ["alpha", "bravo", "charlie", "delta"];
  const { phrase, words } = generatePassphrase({
    wordCount: 3,
    separator: "dot",
    wordlist: list,
    nextByte: byteCycle([0, 1, 2]),
  });
  assert.deepEqual(words, ["alpha", "bravo", "charlie"]);
  assert.equal(phrase, "alpha.bravo.charlie");
});

test("entropy comes from the real list size, not a round number", () => {
  const { total, parts } = entropyBreakdown({ wordCount: 6 });
  assert.ok(Math.abs(total - 6 * Math.log2(WORDS.length)) < 1e-9);
  assert.equal(parts.length, 1);
  assert.match(parts[0].label, new RegExp(`${WORDS.length}-word list`));
});

test("title case adds no entropy; one-random adds log2(wordCount)", () => {
  const base = entropyBreakdown({ wordCount: 5 }).total;
  assert.equal(entropyBreakdown({ wordCount: 5, capitalisation: "title" }).total, base);
  const oneRandom = entropyBreakdown({ wordCount: 5, capitalisation: "one-random" }).total;
  assert.ok(Math.abs(oneRandom - (base + Math.log2(5))) < 1e-9);
});

test("number and symbol entropy match the choices actually made", () => {
  const base = entropyBreakdown({ wordCount: 4 }).total;
  const withNumber = entropyBreakdown({ wordCount: 4, addNumber: true }).total;
  assert.ok(Math.abs(withNumber - (base + Math.log2(400))) < 1e-9);
  const withSymbol = entropyBreakdown({ wordCount: 4, addSymbol: true }).total;
  assert.ok(Math.abs(withSymbol - (base + 3)) < 1e-9); // 8 symbols = 3 bits
});

test("number lands on one word, symbol at the very end", () => {
  const list = ["alpha", "bravo", "charlie", "delta"];
  const { phrase } = generatePassphrase({
    wordCount: 3,
    separator: "hyphen",
    addNumber: true,
    addSymbol: true,
    wordlist: list,
    // words: 0,1,2 -> alpha bravo charlie; number on word index 1,
    // digits 4 and 2; symbol index 0 -> "!"
    nextByte: byteCycle([0, 1, 2, 1, 4, 2, 0]),
  });
  assert.equal(phrase, "alpha-bravo42-charlie!");
});

test("one-random capitalises exactly one word", () => {
  const { phrase } = generatePassphrase({
    wordCount: 4,
    separator: "space",
    capitalisation: "one-random",
    wordlist: ["alpha", "bravo", "charlie", "delta"],
    nextByte: byteCycle([0, 1, 2, 3, 2]),
  });
  assert.equal(phrase, "alpha bravo Charlie delta");
});

test("invalid options throw readable errors", () => {
  assert.throws(() => generatePassphrase({ wordCount: 2 }), /word count must be 3-10/);
  assert.throws(() => generatePassphrase({ wordCount: 11 }), RangeError);
  assert.throws(() => generatePassphrase({ separator: "pipe" }), /separator must be one of/);
  assert.throws(() => generatePassphrase({ capitalisation: "shout" }), RangeError);
});

test("batch returns distinct phrases and respects bounds", () => {
  let seed = 7;
  const nextByte = () => {
    seed = (seed * 1103515245 + 12345) % 256;
    return seed;
  };
  const batch = generateBatch(20, { wordCount: 5, nextByte });
  assert.equal(batch.length, 20);
  assert.equal(new Set(batch.map((b) => b.phrase)).size, 20);
  assert.throws(() => generateBatch(0), RangeError);
  assert.throws(() => generateBatch(51), RangeError);
});

test("crack time is half the search space at the stated rate", () => {
  assert.equal(crackSeconds(11, 100), 2 ** 10 / 100);
  assert.throws(() => crackSeconds(50, 0), RangeError);
});

test("formatDuration stays human at every scale", () => {
  assert.equal(formatDuration(0.2), "under a second");
  assert.equal(formatDuration(90), "about 1.5 minutes");
  assert.equal(formatDuration(3600), "about 1 hour");
  assert.match(formatDuration(400 * 365.25 * 24 * 3600), /about 400 years/);
  assert.match(formatDuration(5e6 * 365.25 * 24 * 3600), /million years/);
  assert.equal(formatDuration(Infinity), "longer than the age of the universe");
});

test("strength labels step up with bits", () => {
  assert.equal(strengthLabel(28).label, "Too weak");
  assert.equal(strengthLabel(46).label, "Okay");
  assert.equal(strengthLabel(56).label, "Strong");
  assert.equal(strengthLabel(74).label, "Very strong");
});

test("default generation uses crypto and returns the promised shape", () => {
  const result = generatePassphrase({ wordCount: 6 });
  assert.equal(result.words.length, 6);
  for (const word of result.words) assert.ok(WORDS.includes(word));
  assert.ok(result.entropyBits > 55 && result.entropyBits < 56);
});
