# wordlocksmith

Passphrases you can actually remember, with the strength maths shown
instead of hidden behind a coloured bar.

![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)
![Dependencies: none](https://img.shields.io/badge/dependencies-none-blue.svg)
![Runs: in your browser](https://img.shields.io/badge/runs-in%20your%20browser-orange.svg)

```
cinder-otter-lantern-meadow-velvet-harbor
Strong — 55.6 bits of entropy
```

## Why I built this

I was reusing the same "clever" password everywhere because the strong
ones a generator spat out were impossible to remember, and impossible to
type on a TV remote. Random words fix that. Six words I can picture in my
head beat `P@ssw0rd!` on every measure that matters, as long as the words
are picked at random — not chosen by me, because humans are terrible at
being random.

Most passphrase tools I found either hid how strong the result actually
was, or quietly counted decoration as strength. Title Case on every word
looks stronger and is not: an attacker who knows the format gets it for
free. wordlocksmith counts only the choices that were actually random,
and shows its working.

## What it does

- Forges passphrases from a built-in list of 616 short, concrete,
  easy-to-spell words (about 9.3 bits per word).
- 3–10 words, four separators, three capitalisation modes.
- Optional two-digit number on a random word, and a symbol at the end,
  for sites that demand them.
- Batch mode: forge 5–50 at once, copy one or copy all.
- A strength meter that explains itself, plus a bit-by-bit breakdown of
  where the entropy comes from.
- Crack-time estimates at three stated attacker speeds (online guessing,
  leaked slow hash, leaked fast hash), updated live as you change options.
- Session history in memory only, so you can compare a few before
  choosing. Reload and it is gone.

Randomness comes from `crypto.getRandomValues`, rejection-sampled so no
word is favoured over another. There is no `Math.random` fallback — if a
browser cannot provide proper randomness, the page says so instead of
quietly generating something weak.

## Run it

No build step, no dependencies. Clone and open the page, or serve the
folder with anything static:

```sh
git clone https://github.com/codewithkrrish/wordlocksmith.git
cd wordlocksmith
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` directly from disk works too, and after the first
load the page makes no network requests — you can disconnect and forge
offline.

## The maths, briefly

Entropy is counted from the real choices made:

| Choice | Bits |
| --- | --- |
| Each word from the 616-word list | log2(616) ≈ 9.3 |
| One randomly chosen word capitalised (of n) | log2(n) |
| Two-digit number on a random word | log2(100 × n) |
| One symbol from 8, at the end | 3 |
| Separator, Title Case on every word | 0 — decoration, counted as 0 |

Crack time assumes the attacker knows the format and searches half the
space on average: `2^(bits-1)` guesses at the stated rate. Six words is
about 55.6 bits; seven is about 64.9; eight about 74.2. For email or a
password manager, I use eight.

## Project structure

```
index.html          the page
src/words.js        the 616-word list (auditable, grouped by theme)
src/forge.js        pure logic: picking, entropy, crack time — no DOM
src/app.js          page wiring and rendering
src/style.css       styling
tests/forge.test.mjs
```

The logic is split from the page on purpose: `forge.js` takes an injected
byte source, so the tests drive it with fixed numbers and check the
entropy maths exactly.

## Tests

```sh
node --test
```

15 tests covering the wordlist (unique, lowercase, big enough), unbiased
index picking, entropy accounting for every option, batch uniqueness,
crack-time and duration formatting, and error cases.

## Limitations

- The wordlist is English and 616 words. The EFF's large diceware list
  (7,776 words) packs more bits per word; mine trades some of that for
  words that are short and hard to misspell. The page compensates by
  defaulting to six words and showing the real bit count either way.
- A passphrase is only as safe as where you keep it. This tool generates;
  a password manager (or paper in a drawer) still has to store.
- Crack-time numbers are estimates under stated assumptions, not promises.
  They exist to compare options, not to guarantee a date.

## License

MIT — see [LICENSE](LICENSE).

Built by [Krrish](https://github.com/codewithkrrish) ·
[Instagram @espreesio](https://www.instagram.com/espreesio)
