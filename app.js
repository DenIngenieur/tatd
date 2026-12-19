const DELIMITER = "§";

const subjectInputs = document.querySelectorAll('input[name="subject"]');
const statusEl = document.getElementById("status");
const labelsPanel = document.getElementById("labels-panel");
const labelRadiosEl = document.getElementById("label-radios");
const resultsPanel = document.getElementById("results-panel");
const resultsTitleEl = document.getElementById("results-title");
const resultsCountEl = document.getElementById("results-count");
const resultsBodyEl = document.getElementById("results-body");

let currentRows = [];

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

async function loadSubjectCsv(subject) {
  const file = `${subject}.csv`;
  const response = await fetch(file);

  if (!response.ok) {
    throw new Error(`Kon ${file} niet laden (HTTP ${response.status}).`);
  }

  const text = await response.text();
  return { file, rows: parseSectionCsv(text) };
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
    radio.addEventListener("change", () => renderTable(label));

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

function renderTable(selectedLabel) {
  const filtered = currentRows.filter(
    (row) => (row.Label || "(Geen label)") === selectedLabel
  );

  resultsTitleEl.textContent = selectedLabel;
  resultsCountEl.textContent = `${filtered.length} video's`;
  resultsBodyEl.innerHTML = "";

  for (const row of filtered) {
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
      link.rel = "noopener noreferrer";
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

subjectInputs.forEach((input) => {
  input.addEventListener("change", async () => {
    const subject = input.value;
    resultsPanel.hidden = true;
    labelsPanel.hidden = true;
    labelRadiosEl.innerHTML = "";
    statusEl.className = "status";
    statusEl.textContent = `Laden van ${subject}...`;

    try {
      const { file, rows } = await loadSubjectCsv(subject);
      currentRows = rows;
      statusEl.textContent = `${file} geladen (${rows.length} rijen).`;
      renderLabels(rows);
    } catch (err) {
      currentRows = [];
      statusEl.className = "status error";
      statusEl.textContent = err.message;
    }
  });
});
