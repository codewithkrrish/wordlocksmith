// Core passphrase logic. Everything here is pure and testable: the random
// source is injected, so tests can drive it with fixed numbers while the
// page passes in crypto.getRandomValues-backed randomness. No DOM, no
// storage, no network anywhere in this file.

import { WORDS } from "./words.js";

export const MIN_WORDS = 3;
export const MAX_WORDS = 10;
export const MAX_BATCH = 50;
export const SEPARATORS = Object.freeze({
  hyphen: "-",
  dot: ".",
  underscore: "_",
  space: " ",
});
export const CAPITALISATIONS = Object.freeze(["lower", "title", "one-random"]);
// Eight symbols people can actually type on any keyboard layout.
export const SYMBOLS = Object.freeze(["!", "#", "$", "%", "&", "*", "?", "@"]);

/**
 * Pick an unbiased index in [0, size) from a byte source.
 * Plain `byte % size` would favour low indices when 256 is not a multiple
 * of size, so bytes in the leftover range are rejected and redrawn.
 * @param {number} size - number of choices, 1..256
 * @param {() => number} nextByte - returns an integer byte 0..255
 * @returns {number} index in [0, size)
 */
export function pickIndex(size, nextByte) {
  if (!Number.isInteger(size) || size < 1 || size > 256) {
    throw new RangeError(`pickIndex size must be 1-256, got ${size}`);
  }
  const limit = 256 - (256 % size);
  for (;;) {
    const byte = nextByte();
    if (!Number.isInteger(byte) || byte < 0 || byte > 255) {
      throw new RangeError(`byte source returned ${byte}, expected 0-255`);
    }
    if (byte < limit) return byte % size;
    // Rejected: drawing again keeps every index equally likely.
  }
}

/**
 * Build a nextByte function backed by crypto.getRandomValues.
 * Bytes are drawn in small pools so a batch does not call the API per word.
 * @param {Crypto} [cryptoObj] - injectable for tests
 * @returns {() => number}
 */
export function cryptoByteSource(cryptoObj = globalThis.crypto) {
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== "function") {
    throw new Error(
      "crypto.getRandomValues is not available in this browser, so passphrases cannot be generated safely here.",
    );
  }
  let pool = new Uint8Array(0);
  let offset = 0;
  return function nextByte() {
    if (offset >= pool.length) {
      pool = new Uint8Array(64);
      cryptoObj.getRandomValues(pool);
      offset = 0;
    }
    return pool[offset++];
  };
}

function validateOptions(options) {
  const {
    wordCount = 6,
    separator = "hyphen",
    capitalisation = "lower",
    addNumber = false,
    addSymbol = false,
  } = options ?? {};
  if (!Number.isInteger(wordCount) || wordCount < MIN_WORDS || wordCount > MAX_WORDS) {
    throw new RangeError(`word count must be ${MIN_WORDS}-${MAX_WORDS}, got ${wordCount}`);
  }
  if (!(separator in SEPARATORS)) {
    throw new RangeError(
      `separator must be one of ${Object.keys(SEPARATORS).join(", ")}, got ${separator}`,
    );
  }
  if (!CAPITALISATIONS.includes(capitalisation)) {
    throw new RangeError(
      `capitalisation must be one of ${CAPITALISATIONS.join(", ")}, got ${capitalisation}`,
    );
  }
  return {
    wordCount,
    separator,
    capitalisation,
    addNumber: Boolean(addNumber),
    addSymbol: Boolean(addSymbol),
  };
}

/**
 * Entropy in bits for a set of options, counted from the real choices made.
 * Deterministic decoration (Title Case on every word, a fixed separator)
 * adds zero bits and is counted as zero — that is the honest part.
 * @param {object} options - same shape as generatePassphrase options
 * @param {number} [listSize] - wordlist size, defaults to the real list
 * @returns {{total: number, parts: Array<{label: string, bits: number}>}}
 */
export function entropyBreakdown(options, listSize = WORDS.length) {
  const opts = validateOptions(options);
  const perWord = Math.log2(listSize);
  const parts = [
    {
      label: `${opts.wordCount} words from a ${listSize}-word list`,
      bits: opts.wordCount * perWord,
    },
  ];
  if (opts.capitalisation === "one-random") {
    parts.push({
      label: `one randomly chosen word capitalised (of ${opts.wordCount})`,
      bits: Math.log2(opts.wordCount),
    });
  }
  if (opts.addNumber) {
    // A two-digit number (00-99) attached to a randomly chosen word.
    parts.push({
      label: `two-digit number on a random word (100 x ${opts.wordCount} choices)`,
      bits: Math.log2(100 * opts.wordCount),
    });
  }
  if (opts.addSymbol) {
    parts.push({
      label: `one symbol from ${SYMBOLS.length}, at the end`,
      bits: Math.log2(SYMBOLS.length),
    });
  }
  return { total: parts.reduce((sum, part) => sum + part.bits, 0), parts };
}

/**
 * Generate one passphrase.
 * @param {object} [options]
 * @param {number} [options.wordCount] - 3..10, default 6
 * @param {string} [options.separator] - hyphen | dot | underscore | space
 * @param {string} [options.capitalisation] - lower | title | one-random
 * @param {boolean} [options.addNumber] - append a two-digit number to a random word
 * @param {boolean} [options.addSymbol] - append one random symbol at the end
 * @param {() => number} [options.nextByte] - byte source; defaults to crypto
 * @param {readonly string[]} [options.wordlist] - override, mainly for tests
 * @returns {{phrase: string, words: string[], entropyBits: number,
 *            breakdown: Array<{label: string, bits: number}>}}
 */
export function generatePassphrase(options = {}) {
  const opts = validateOptions(options);
  const wordlist = options.wordlist ?? WORDS;
  if (!Array.isArray(wordlist) || wordlist.length < 2 || wordlist.length > 65536) {
    throw new RangeError("wordlist must contain between 2 and 65536 words");
  }
  const nextByte = options.nextByte ?? cryptoByteSource();

  // Word indices need more than one byte when the list is bigger than 256:
  // draw a 16-bit value and rejection-sample it the same way as pickIndex.
  const pickWord = () => {
    const size = wordlist.length;
    if (size <= 256) return wordlist[pickIndex(size, nextByte)];
    const limit = 65536 - (65536 % size);
    for (;;) {
      const value = nextByte() * 256 + nextByte();
      if (value < limit) return wordlist[value % size];
    }
  };

  const words = Array.from({ length: opts.wordCount }, pickWord);
  const display = [...words];

  if (opts.capitalisation === "title") {
    for (let i = 0; i < display.length; i++) {
      display[i] = display[i][0].toUpperCase() + display[i].slice(1);
    }
  } else if (opts.capitalisation === "one-random") {
    const at = pickIndex(opts.wordCount, nextByte);
    display[at] = display[at][0].toUpperCase() + display[at].slice(1);
  }

  if (opts.addNumber) {
    const at = pickIndex(opts.wordCount, nextByte);
    // Two independent digits, each rejection-sampled, so 00-99 is uniform.
    const number = pickIndex(10, nextByte) * 10 + pickIndex(10, nextByte);
    display[at] = `${display[at]}${String(number).padStart(2, "0")}`;
  }

  let phrase = display.join(SEPARATORS[opts.separator]);
  if (opts.addSymbol) {
    phrase += SYMBOLS[pickIndex(SYMBOLS.length, nextByte)];
  }

  const { total, parts } = entropyBreakdown(opts, wordlist.length);
  return { phrase, words, entropyBits: total, breakdown: parts };
}

/**
 * Generate a batch of distinct passphrases.
 * @param {number} count - 1..50
 * @param {object} [options] - same shape as generatePassphrase options
 * @returns {ReturnType<typeof generatePassphrase>[]}
 */
export function generateBatch(count, options = {}) {
  if (!Number.isInteger(count) || count < 1 || count > MAX_BATCH) {
    throw new RangeError(`batch size must be 1-${MAX_BATCH}, got ${count}`);
  }
  const seen = new Set();
  const batch = [];
  // The space of possible phrases is huge, so collisions basically never
  // happen; the attempt cap just stops a broken byte source looping forever.
  let attempts = 0;
  while (batch.length < count) {
    if (++attempts > count * 100) {
      throw new Error("could not generate distinct passphrases — the random source looks broken");
    }
    const item = generatePassphrase(options);
    if (seen.has(item.phrase)) continue;
    seen.add(item.phrase);
    batch.push(item);
  }
  return batch;
}

/**
 * Expected seconds to guess a passphrase: on average an attacker searches
 * half the space, so 2^(bits-1) guesses at the stated rate.
 * @param {number} bits - entropy in bits
 * @param {number} guessesPerSecond - attacker speed assumption
 * @returns {number} expected seconds (may be Infinity for huge bit counts)
 */
export function crackSeconds(bits, guessesPerSecond) {
  if (!(bits >= 0) || !(guessesPerSecond > 0)) {
    throw new RangeError("bits must be >= 0 and guessesPerSecond must be > 0");
  }
  return 2 ** (bits - 1) / guessesPerSecond;
}

const DURATION_UNITS = [
  ["year", 365.25 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
  ["second", 1],
];

/**
 * Human duration for a crack-time estimate, e.g. "about 3,400 years".
 * Anything past a million years is reported as such instead of printing
 * an absurdly precise number nobody can picture.
 * @param {number} seconds
 * @returns {string}
 */
export function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return "longer than the age of the universe";
  if (seconds < 1) return "under a second";
  for (const [unit, size] of DURATION_UNITS) {
    if (seconds >= size) {
      const value = seconds / size;
      if (unit === "year" && value >= 1e6) {
        return `about ${(value / 1e6).toPrecision(2)} million years`;
      }
      const rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
      const text = rounded.toLocaleString("en-US");
      return `about ${text} ${unit}${rounded === 1 ? "" : "s"}`;
    }
  }
  return "under a second";
}

/**
 * Plain-language strength label. Thresholds are deliberately conservative:
 * under 40 bits falls to offline cracking, 65+ is where I stop worrying.
 * @param {number} bits
 * @returns {{label: string, advice: string}}
 */
export function strengthLabel(bits) {
  if (bits < 40) {
    return {
      label: "Too weak",
      advice: "Fine for a throwaway login, not for anything you care about. Add words.",
    };
  }
  if (bits < 50) {
    return {
      label: "Okay",
      advice: "Holds up against online guessing; a leaked password hash would fall faster. One more word helps a lot.",
    };
  }
  if (bits < 65) {
    return {
      label: "Strong",
      advice: "Good for everyday accounts, including ones with two-factor turned on.",
    };
  }
  return {
    label: "Very strong",
    advice: "Suitable for your email, password manager, or anything that can reset everything else.",
  };
}
