// Page wiring only — all the actual passphrase maths lives in forge.js so
// it can be tested without a browser. State here is memory-only on purpose:
// nothing is written to localStorage, cookies, or anywhere else.

import {
  crackSeconds,
  formatDuration,
  generateBatch,
  generatePassphrase,
  strengthLabel,
} from "./forge.js";

const $ = (id) => document.getElementById(id);

const els = {
  phrase: $("phrase"),
  copyBtn: $("copyBtn"),
  regenBtn: $("regenBtn"),
  strengthLabel: $("strengthLabel"),
  strengthBits: $("strengthBits"),
  strengthFill: $("strengthFill"),
  strengthAdvice: $("strengthAdvice"),
  wordCount: $("wordCount"),
  wordCountOut: $("wordCountOut"),
  separatorGroup: $("separatorGroup"),
  capitalisationGroup: $("capitalisationGroup"),
  addNumber: $("addNumber"),
  addSymbol: $("addSymbol"),
  batchCount: $("batchCount"),
  batchBtn: $("batchBtn"),
  batchWrap: $("batchWrap"),
  batchList: $("batchList"),
  copyBatchBtn: $("copyBatchBtn"),
  breakdownList: $("breakdownList"),
  errorBox: $("errorBox"),
  historyList: $("historyList"),
  clearHistoryBtn: $("clearHistoryBtn"),
  toast: $("toast"),
  crack: {
    online: document.querySelector('[data-crack="online"]'),
    slow: document.querySelector('[data-crack="slow"]'),
    fast: document.querySelector('[data-crack="fast"]'),
  },
};

const CRACK_RATES = { online: 100, slow: 10_000, fast: 10_000_000_000 };
const HISTORY_LIMIT = 30;

const state = {
  separator: "hyphen",
  capitalisation: "lower",
  current: null,
  batch: [],
  history: [],
};

let toastTimer = null;
function toast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2200);
}

function showError(message) {
  els.errorBox.textContent = message;
  els.errorBox.hidden = !message;
}

function readOptions() {
  return {
    wordCount: Number(els.wordCount.value),
    separator: state.separator,
    capitalisation: state.capitalisation,
    addNumber: els.addNumber.checked,
    addSymbol: els.addSymbol.checked,
  };
}

function meterLevel(bits) {
  if (bits < 40) return "weak";
  if (bits < 50) return "okay";
  if (bits < 65) return "strong";
  return "very-strong";
}

function render(result) {
  state.current = result;
  els.phrase.textContent = result.phrase;

  const { label, advice } = strengthLabel(result.entropyBits);
  els.strengthLabel.textContent = label;
  els.strengthBits.textContent = `${result.entropyBits.toFixed(1)} bits of entropy`;
  els.strengthAdvice.textContent = advice;
  els.strengthFill.dataset.level = meterLevel(result.entropyBits);
  // 80 bits fills the bar; beyond that the label carries the message.
  els.strengthFill.style.width = `${Math.min(100, (result.entropyBits / 80) * 100)}%`;

  els.breakdownList.replaceChildren(
    ...result.breakdown.map((part) => {
      const li = document.createElement("li");
      li.textContent = `${part.label} — ${part.bits.toFixed(1)} bits`;
      return li;
    }),
  );

  for (const [key, rate] of Object.entries(CRACK_RATES)) {
    els.crack[key].textContent = formatDuration(crackSeconds(result.entropyBits, rate));
  }
}

function renderHistory() {
  if (state.history.length === 0) {
    const li = document.createElement("li");
    li.className = "history-empty";
    li.textContent = "Nothing yet — your forged passphrases will show up here.";
    els.historyList.replaceChildren(li);
    return;
  }
  els.historyList.replaceChildren(
    ...state.history.map((phrase) => {
      const li = document.createElement("li");
      const code = document.createElement("code");
      code.textContent = phrase;
      li.append(code, copyButton(phrase));
      return li;
    }),
  );
}

function remember(phrase) {
  if (state.history[0] === phrase) return;
  state.history.unshift(phrase);
  state.history = state.history.slice(0, HISTORY_LIMIT);
  renderHistory();
}

function forge() {
  try {
    showError("");
    const result = generatePassphrase(readOptions());
    render(result);
    remember(result.phrase);
  } catch (error) {
    // The realistic failure here is a browser without crypto.getRandomValues.
    // Say so plainly instead of falling back to Math.random, which would be
    // quietly unsafe.
    showError(error.message);
    els.phrase.textContent = "Could not forge a passphrase in this browser.";
  }
}

async function copyText(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    toast(message);
    return true;
  } catch {
    // Clipboard API needs a secure context and permission; fall back to the
    // old textarea trick so copy still works from a plain file:// page.
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    area.remove();
    toast(ok ? message : "Copy failed — select the passphrase and copy it manually.");
    return ok;
  }
}

function copyButton(phrase) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "copy-one";
  button.textContent = "Copy";
  button.addEventListener("click", () => copyText(phrase, "Copied to clipboard."));
  return button;
}

function forgeBatch() {
  const count = Number(els.batchCount.value);
  try {
    showError("");
    state.batch = generateBatch(count, readOptions());
  } catch (error) {
    showError(error.message);
    return;
  }
  render(state.batch[0]);
  state.batch.forEach((item) => remember(item.phrase));
  els.batchList.replaceChildren(
    ...state.batch.map((item) => {
      const li = document.createElement("li");
      const code = document.createElement("code");
      code.textContent = item.phrase;
      li.append(code, copyButton(item.phrase));
      return li;
    }),
  );
  els.batchWrap.hidden = false;
  toast(`Forged ${state.batch.length} passphrases.`);
}

function wireSegmented(group, key) {
  group.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    for (const sibling of group.querySelectorAll("button")) {
      sibling.classList.toggle("is-active", sibling === button);
      sibling.setAttribute("aria-pressed", String(sibling === button));
    }
    state[key] = button.dataset[key];
    forge();
  });
}

els.wordCount.addEventListener("input", () => {
  els.wordCountOut.textContent = els.wordCount.value;
  forge();
});
wireSegmented(els.separatorGroup, "separator");
wireSegmented(els.capitalisationGroup, "capitalisation");
els.addNumber.addEventListener("change", forge);
els.addSymbol.addEventListener("change", forge);
els.regenBtn.addEventListener("click", forge);
els.copyBtn.addEventListener("click", () => {
  if (state.current) copyText(state.current.phrase, "Passphrase copied. Keep it somewhere safe.");
});
els.batchBtn.addEventListener("click", forgeBatch);
els.copyBatchBtn.addEventListener("click", () => {
  if (state.batch.length) {
    copyText(state.batch.map((item) => item.phrase).join("\n"), "Whole batch copied.");
  }
});
els.clearHistoryBtn.addEventListener("click", () => {
  state.history = [];
  renderHistory();
  toast("History cleared.");
});
document.addEventListener("keydown", (event) => {
  const tag = event.target.tagName;
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
  if (event.key.toLowerCase() === "r" && !event.metaKey && !event.ctrlKey && !event.altKey) {
    forge();
  }
});

forge();
