const DELIMITER = "§";
const CACHE_PREFIX = "video-browser-";

// Edit this list to exclude simple/common words from the word search.
const STOP_WORDS = new Set([
  "de", "het", "een", "en", "of", "van", "in", "op", "met", "voor",
  "aan", "bij", "uit", "tot", "als", "om", "naar", "over", "door",
  "te", "is", "zijn", "was", "wordt", "worden", "niet", "geen",
  "dan", "ook", "nog", "wel", "zo", "er", "je", "we", "ze", "die",
  "dat", "dit", "deze", "hun", "haar", "zich", "wat", "hoe", "per",
  "tussen", "zonder", "onder", "boven", "na", "meer", "minder"
]);

const subjectInputs = document.querySelectorAll('input[name="subject"]');
const statusEl = document.getElementById("status");
const searchPanel = document.getElementById("search-panel");
const wordSearchInput = document.getElementById("word-search");
const clearSearchBtn = document.getElementById("clear-search");
const wordSuggestionsEl = document.getElementById("word-suggestions");
const labelsPanel = document.getElementById("labels-panel");
const labelRadiosEl = document.getElementById("label-radios");
const resultsPanel = document.getElementById("results-panel");
const resultsTitleEl = document.getElementById("results-title");
const resultsCountEl = document.getElementById("results-count");
const resultsBodyEl = document.getElementById("results-body");

let currentRows = [];
let currentWordIndex = new Map(); // word -> Set of row indices
let activeWord = null;

function parseSectionCsv(text) {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length === 0) return [];

  const headers = lines[0].split(DELIMITER).map((h) => h.trim());
  const rows = [];

  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(DELIMITER);
    const row = {};
    headers.forEach((header, idx) => {
      row[header] = (parts[idx] ?? "").trim();
    });
    rows.push(row);
  }

  return rows;
}

function getCacheKey(subject) {
  return `${CACHE_PREFIX}${subject}`;
}

function getCachedEntry(subject) {
  try {
    const raw = localStorage.getItem(getCacheKey(subject));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.rows)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function setCachedEntry(subject, rows, versionTag) {
  try {
    localStorage.setItem(
      getCacheKey(subject),
      JSON.stringify({ versionTag, rows })
    );
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function extractVersionTag(headers) {
  const etag = headers.get("etag") || "";
  const lastModified = headers.get("last-modified") || "";
  const length = headers.get("content-length") || "";
  const tag = `${etag}|${lastModified}|${length}`;
  return tag === "||" ? null : tag;
}

async function getRemoteVersionTag(file) {
  try {
    const head = await fetch(file, { method: "HEAD", cache: "no-store" });
    if (!head.ok) return null;
    return extractVersionTag(head.headers);
  } catch {
    return null;
  }
}

async function loadSubjectCsv(subject) {
  const file = `${subject}.csv`;
  const cached = getCachedEntry(subject);
  const remoteTag = await getRemoteVersionTag(file);

  if (cached && remoteTag && cached.versionTag === remoteTag) {
    return { file, rows: cached.rows, fromCache: true };
  }

  const response = await fetch(file, { cache: "no-cache" });
  if (!response.ok) {
    throw new Error(`Kon ${file} niet laden (HTTP ${response.status}).`);
  }

  const text = await response.text();
  const rows = parseSectionCsv(text);
  const fallbackTag = `${rows.length}:${text.slice(0, 120)}:${text.slice(-120)}`;
  const versionTag = remoteTag || extractVersionTag(response.headers) || fallbackTag;

  setCachedEntry(subject, rows, versionTag);
  return { file, rows, fromCache: false };
}

function tokenize(text) {
  if (!text) return [];
  return text
    .toLowerCase()
    .split(/[\s/(),&+;:.!?'"„“–—-]+/)
    .map((tok) => tok.trim())
    .filter((tok) => tok.length > 1 && !STOP_WORDS.has(tok));
}

function buildWordIndex(rows) {
  const index = new Map();
  rows.forEach((row, rowIdx) => {
    const tokens = new Set([
      ...tokenize(row.Label),
      ...tokenize(row.Details),
    ]);
    for (const token of tokens) {
      if (!index.has(token)) {
        index.set(token, new Set());
      }
      index.get(token).add(rowIdx);
    }
  });
  return index;
}

function renderWordSuggestions(query) {
  wordSuggestionsEl.innerHTML = "";
  const trimmed = query.trim().toLowerCase();

  clearSearchBtn.hidden = trimmed.length === 0 && !activeWord;

  if (!trimmed) {
    return;
  }

  const matches = [...currentWordIndex.entries()]
    .filter(([word]) => word.includes(trimmed))
    .sort((a, b) => a[0].localeCompare(b[0], "nl", { sensitivity: "base" }));

  if (matches.length === 0) {
    const empty = document.createElement("p");
    empty.className = "word-empty";
    empty.textContent = `Geen woorden gevonden voor "${query.trim()}".`;
    wordSuggestionsEl.appendChild(empty);
    return;
  }

  for (const [word, rowSet] of matches) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "word-chip" + (word === activeWord ? " active" : "");

    const wordSpan = document.createElement("span");
    wordSpan.textContent = word;

    const countSpan = document.createElement("span");
    countSpan.className = "count";
    countSpan.textContent = rowSet.size;

    btn.append(wordSpan, countSpan);
    btn.addEventListener("click", () => {
      activeWord = word;
      const checkedLabel = labelRadiosEl.querySelector('input[name="label"]:checked');
      if (checkedLabel) checkedLabel.checked = false;

      const matchingRows = [...rowSet].map((idx) => currentRows[idx]);
      renderTable(`Woord: "${word}"`, matchingRows);
      renderWordSuggestions(wordSearchInput.value);
    });

    wordSuggestionsEl.appendChild(btn);
  }
}

function renderLabels(rows) {
  const counts = new Map();
  for (const row of rows) {
    const label = row.Label || "(Geen label)";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }

  const sortedLabels = [...counts.entries()].sort((a, b) =>
    a[0].localeCompare(b[0], "nl", { sensitivity: "base" })
  );

  labelRadiosEl.innerHTML = "";

  for (const [label, count] of sortedLabels) {
    const option = document.createElement("label");
    option.className = "label-option";

    const left = document.createElement("span");
    left.className = "label-left";

    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "label";
    radio.value = label;
    radio.addEventListener("change", () => {
      activeWord = null;
      renderWordSuggestions(wordSearchInput.value);
      const filtered = currentRows.filter(
        (row) => (row.Label || "(Geen label)") === label
      );
      renderTable(label, filtered);
    });

    const text = document.createElement("span");
    text.className = "label-text";
    text.textContent = label;
    text.title = label;

    const countSpan = document.createElement("span");
    countSpan.className = "count";
    countSpan.textContent = count;

    left.append(radio, text);
    option.append(left, countSpan);
    labelRadiosEl.appendChild(option);
  }

  labelsPanel.hidden = false;
}

function isSafeUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function renderTable(title, rows) {
  resultsTitleEl.textContent = title;
  resultsCountEl.textContent = `${rows.length} video's`;
  resultsBodyEl.innerHTML = "";

  for (const row of rows) {
    const tr = document.createElement("tr");

    const cells = [row.Jaar, row.Examen, row.Vraag, row.Details];
    for (const value of cells) {
      const td = document.createElement("td");
      td.textContent = value || "—";
      tr.appendChild(td);
    }

    const urlTd = document.createElement("td");
    if (row.URL && isSafeUrl(row.URL)) {
      const link = document.createElement("a");
      link.href = row.URL;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = row.URL;
      urlTd.appendChild(link);
    } else {
      urlTd.textContent = row.URL || "—";
    }
    tr.appendChild(urlTd);

    resultsBodyEl.appendChild(tr);
  }

  resultsPanel.hidden = false;
}

wordSearchInput.addEventListener("input", () => {
  renderWordSuggestions(wordSearchInput.value);
});

clearSearchBtn.addEventListener("click", () => {
  wordSearchInput.value = "";
  activeWord = null;
  wordSuggestionsEl.innerHTML = "";
  clearSearchBtn.hidden = true;
  if (!labelRadiosEl.querySelector('input[name="label"]:checked')) {
    resultsPanel.hidden = true;
  }
  wordSearchInput.focus();
});

subjectInputs.forEach((input) => {
  input.addEventListener("change", async () => {
    const subject = input.value;
    activeWord = null;
    wordSearchInput.value = "";
    wordSuggestionsEl.innerHTML = "";
    clearSearchBtn.hidden = true;
    resultsPanel.hidden = true;
    searchPanel.hidden = true;
    labelsPanel.hidden = true;
    labelRadiosEl.innerHTML = "";
    statusEl.className = "status";
    statusEl.textContent = `Laden van ${subject}...`;

    try {
      const { file, rows, fromCache } = await loadSubjectCsv(subject);
      currentRows = rows;
      currentWordIndex = buildWordIndex(rows);
      statusEl.textContent = `${file} geladen (${rows.length} rijen${fromCache ? ", uit cache" : ""}).`;
      searchPanel.hidden = false;
      renderLabels(rows);
    } catch (err) {
      currentRows = [];
      currentWordIndex = new Map();
      statusEl.className = "status error";
      statusEl.textContent = err.message;
    }
  });
});
