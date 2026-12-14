import { search, applySynonyms, normalize, stem, tokenize, variantsOf, STOPWORDS, isQuestionsOnly, toezeggingSoort } from "./search.js?v=20261214";
import { makeCache } from "./cache.js?v=20261214";
import { zoekToezeggingen, toezeggingUrl } from "./toezeggingen.js?v=20261214";
import { initNotes } from "./notities.js?v=20261214";
import { ONDERWERPEN, detectOnderwerpen } from "./onderwerpen.js?v=20261214";
import { pdfToParagraphs, pdfPageTexts, findPage } from "./pdf.js?v=20261214";

// pdf.js wordt pas geladen als er een PDF gelezen moet worden.
let pdfjsPromise = null;
function loadPdfjs() {
  pdfjsPromise ??= import("../lib/pdfjs/pdf.min.mjs").then((m) => {
    m.GlobalWorkerOptions.workerSrc = new URL("../lib/pdfjs/pdf.worker.min.mjs", import.meta.url).href;
    return m;
  });
  return pdfjsPromise;
}
const pdfToText = async (data) => pdfToParagraphs(data, await loadPdfjs());

// Geheugen in de browser: opgehaalde stukken en paginateksten (zie js/cache.js).
const docCache = makeCache("docs");
const pagesCache = makeCache("pages");

const $ = (s) => document.querySelector(s);
const els = {
  form: $("#search-form"), q: $("#q"), btn: $("#search-btn"), status: $("#status"),
  termsPanel: $("#terms-panel"), terms: $("#terms"), addTerm: $("#add-term"), newTerm: $("#new-term"), rerun: $("#rerun"),
  results: $("#results"), concept: $("#concept"), selCount: $("#sel-count"), copy: $("#copy-prompt"),
  copyFixed: $("#copy-fixed"), toNote: $("#to-note"), dl: $("#download-sources"), dlPdf: $("#dl-pdf"), dlWord: $("#dl-word"), dlTxt: $("#dl-txt"), fractie: $("#fractie"), fixed: $("#prompt-fixed"), share: $("#share-settings"),
  template: $("#prompt-template"), savePrompt: $("#save-prompt"), resetPrompt: $("#reset-prompt"), level1: $("#level1"),
  docs: $("#docs"), docCount: $("#doc-count"), docList: $("#doc-list"), toast: $("#toast"),
  subject: $("#subject"), themes: $("#themes"), themesBox: $("#themes-box"), from: $("#from"), to: $("#to"), dossier: $("#dossier"),
  toolbar: $("#toolbar"), sort: $("#sort"), onlyQa: $("#only-qa"), onlyRecent: $("#only-recent"), onlyTz: $("#only-tz"), kindFilter: $("#kind-filter"), shown: $("#shown"),
  debates: $("#with-debates"), tzPanel: $("#tz-panel"), tzList: $("#tz-list"), tzCount: $("#tz-count"), tzMore: $("#tz-more"),
};

const DEFAULT_FIXED = `Je bent een ervaren beleidsmedewerker bij het ministerie van Financiën, Directoraat-Generaal Fiscale Zaken. Je stelt CONCEPTantwoorden op voor Kamervragen. Een medewerker controleert elk antwoord.

Bronnen, in deze volgorde:
- Niveau 1: de passages die in de vraag als [niveau 1] zijn gemarkeerd, en de documenten die bij deze chat zijn gevoegd. Zoek hier altijd eerst.
- Niveau 2: de passages die als [niveau 2] zijn gemarkeerd (eerdere Kamerstukken en antwoorden op Kamervragen). Gebruik deze alleen voor het deel dat niet in niveau 1 staat. Meld bij elke lijn uit niveau 2 onder 'Aandachtspunten' dat moet worden nagegaan of die nog actueel is.
Staat het antwoord niet in de bronnen, typ dan op die plek [NIET GEVONDEN IN BRONNEN]. Vul niets zelf aan en gebruik geen eigen kennis.

Regels:
- Begin met een parafrase: 'De leden van de fractie van [partij] vragen …'.
- Hergebruik de bestaande lijn zo letterlijk mogelijk, met dezelfde stelligheid ('kan', 'naar verwachting', 'in beginsel' overnemen).
- Doe geen toezeggingen en kondig geen nieuw beleid aan.
- Een bron die aan de Tweede Kamer is gericht en 'uw Kamer' noemt, gaat over de Tweede Kamer.
- Zet geen bronvermelding in de antwoordtekst zelf. Noem onder BRONNEN bij elke bewering het Kamerstuknummer, de datum en het paginanummer dat bij de passage staat, plus een letterlijk citaat van maximaal twee zinnen. Verzin nooit een paginanummer.

Uitvoer per vraag:
CONCEPTANTWOORD
[alleen de antwoordtekst, zonder bronvermelding — zo kan het direct de nota in]

BRONNEN
- [zin/bewering] → Kamerstuk [nr.], [datum], p. [x]: "[citaat, max. twee zinnen]"

AANDACHTSPUNTEN
- [niveau 2-lijn] → nagaan of deze lijn nog actueel is
- [NIET GEVONDEN IN BRONNEN]: [wat ontbreekt]

Bevestig alleen met: 'Klaar. Stuur de eerste vraag.'`;

const DEFAULT_PROMPT = `Fractie: {{fractie}}
Vraag (letterlijk):
"{{vraag}}"

Gevonden passages uit Kamerstukken (letterlijke tekst, met vindplaats en paginanummer):

{{bronnen}}`;

// Mondelinge beantwoording (debat): Q&A volgens het Q&A-sjabloon.
const DEFAULT_FIXED_M = `Je bent een ervaren beleidsmedewerker bij het ministerie van Financiën, Directoraat-Generaal Fiscale Zaken. Je stelt CONCEPT-Q&A's op voor de mondelinge beantwoording door de bewindspersoon in een debat. Een medewerker controleert elke Q&A.

Bronnen, in deze volgorde:
- Niveau 1: de passages die in de vraag als [niveau 1] zijn gemarkeerd, en de documenten die bij deze chat zijn gevoegd. Zoek hier altijd eerst.
- Niveau 2: de passages die als [niveau 2] zijn gemarkeerd (eerdere Kamerstukken en antwoorden op Kamervragen). Gebruik deze alleen voor het deel dat niet in niveau 1 staat. Meld bij elke lijn uit niveau 2 onder AANDACHTSPUNTEN dat moet worden nagegaan of die nog actueel is.
Staat het antwoord niet in de bronnen, typ dan op die plek [NIET GEVONDEN IN BRONNEN]. Vul niets zelf aan en gebruik geen eigen kennis.

Regels voor de Q&A:
- Bovenaan: het Kamerlid en de partij, bijv. 'Mevrouw Van der Berg (D66)'. Staat de naam niet in de vraag, schrijf dan '[naam Kamerlid] ([partij])'.
- Q: parafraseer de vraag in één zin, in de derde persoon: 'Mevrouw/De heer [naam] vraagt …'.
- A: heldere, korte antwoorden die de bewindspersoon zo kan uitspreken. Schrijf in opsommingstekens, één boodschap per opsommingsteken, korte zinnen, spreektaal. Begin met de kern van het antwoord. Meestal zijn drie tot vijf opsommingstekens genoeg. Geen Kamerstuknummers of bronvermeldingen in de A.
- Bij doorvragen: voorbeelden en andere belangrijke informatie uit de bronnen voor als het Kamerlid doorvraagt, zoals cijfers, achtergrond, eerdere uitspraken of de stand van zaken. Ook in opsommingstekens.
- Hergebruik de bestaande lijn inhoudelijk zo letterlijk mogelijk, met dezelfde stelligheid ('kan', 'naar verwachting', 'in beginsel' overnemen).
- Doe geen toezeggingen en kondig geen nieuw beleid aan. Vraagt het Kamerlid om een toezegging, meld dat dan onder AANDACHTSPUNTEN.
- Een bron die aan de Tweede Kamer is gericht en 'uw Kamer' noemt, gaat over de Tweede Kamer.
- Noem onder BRONNEN bij elke bewering het Kamerstuknummer, de datum en het paginanummer dat bij de passage staat, plus een letterlijk citaat van maximaal twee zinnen. Verzin nooit een paginanummer.

Uitvoer per vraag:
[Kamerlid] ([partij])

Q: [parafrase van de vraag]

A:
- [kort, uitspreekbaar antwoord]
- …

Bij doorvragen
- [voorbeeld of achtergrondinformatie]
- …

BRONNEN
- [zin/bewering] → Kamerstuk [nr.], [datum], p. [x]: "[citaat, max. twee zinnen]"

AANDACHTSPUNTEN
- [niveau 2-lijn] → nagaan of deze lijn nog actueel is
- [NIET GEVONDEN IN BRONNEN]: [wat ontbreekt]

Bevestig alleen met: 'Klaar. Stuur de eerste vraag.'`;

const DEFAULT_PROMPT_M = `Mondelinge beantwoording (Q&A)
Fractie: {{fractie}}
Vraag (zoals gesteld in het debat):
"{{vraag}}"

Gevonden passages uit Kamerstukken (letterlijke tekst, met vindplaats en paginanummer):

{{bronnen}}`;

const KINDS = {
  schriftelijk: { a: DEFAULT_FIXED, b: DEFAULT_PROMPT, keyA: "kz-prompt-a", keyB: "kz-prompt-b" },
  mondeling: { a: DEFAULT_FIXED_M, b: DEFAULT_PROMPT_M, keyA: "kz-prompt-a-qa", keyB: "kz-prompt-b-qa" },
};

const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* geen opslag beschikbaar */ } },
};

let state = { query: "", terms: [], passages: [], selected: new Set() };
let dlBusy = false; // bronnen worden gedownload

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function toast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => els.toast.classList.remove("show"), 2600);
}

function setStatus(msg, { busy = false, error = false } = {}) {
  els.status.className = "status" + (error ? " error" : "");
  els.status.innerHTML = (busy ? '<span class="spinner" aria-hidden="true"></span>' : "") + esc(msg);
}

function fmtDate(d) {
  if (!d) return "";
  const dt = new Date(d + "T12:00:00");
  return isNaN(dt) ? d : dt.toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" });
}

function shortYear(vj) {
  // "2025-2026" -> "2025/26"
  const m = /^(\d{4})-(\d{4})$/.exec(vj || "");
  return m ? `${m[1]}/${m[2].slice(2)}` : vj || "";
}

// Gangbare bronvermelding, bijv. "Kamerstukken II 2025/26, 36748, nr. 6".
export function citation(doc) {
  const kamer = /Eerste Kamer/i.test(doc.creator) ? "I" : "II";
  const vj = shortYear(doc.vergaderjaar);
  let m;
  if ((m = /^ah-(tk|ek)-(\d{4})(\d{4})-(\d+)/.exec(doc.id))) {
    return `Aanhangsel Handelingen ${m[1] === "ek" ? "I" : "II"} ${m[2]}/${m[3].slice(2)}, nr. ${m[4]}`;
  }
  if (/^kst-/.test(doc.id) && doc.dossier && doc.ondernummer) {
    return `Kamerstukken ${kamer}${vj ? " " + vj : ""}, ${doc.dossier}, nr. ${doc.ondernummer}`;
  }
  if ((m = /^kst-(.+)-([^-]+)$/.exec(doc.id))) {
    return `Kamerstukken ${kamer}${vj ? " " + vj : ""}, ${doc.dossier || m[1]}, nr. ${doc.ondernummer || m[2]}`;
  }
  if ((m = /^h-(tk|ek)-(\d{4})(\d{4})-(.+)$/.exec(doc.id))) {
    return `Handelingen ${m[1] === "ek" ? "I" : "II"} ${m[2]}/${m[3].slice(2)}, nr. ${m[4].split("-")[0]}, item ${m[4].split("-")[1] || ""}`.replace(/, item $/, "");
  }
  return doc.id;
}

function typeLabel(doc) {
  if (/Aanhangsel/.test(doc.type)) return { text: "Antwoord Kamervragen", cls: "answer" };
  if (/^Handeling/.test(doc.type)) return { text: /^h-ek-/.test(doc.id) ? "Debat Eerste Kamer" : "Debat Tweede Kamer", cls: "debate" };
  if (isMotie(doc)) return { text: "Motie", cls: "motie" };
  if (isQuestionsOnly(doc)) return { text: "Verslag (alleen vragen)", cls: "" };
  let sub = doc.subtype && !/^Overig/.test(doc.subtype) ? doc.subtype.replace(/\s*\(nader\/[^)]*\)/, "").replace("n.a.v.", "naar aanleiding van") : "";
  // Bij "Overig" (vaak Eerste Kamer) staat de soort stuk in de titel, bijv. "Memorie van antwoord".
  if (!sub) {
    const part = doc.title.split(/\s*;\s*/)[1] || "";
    sub = part && part.length < 50 && !/^(Brief|Overig)/i.test(part) ? part : "Kamerstuk";
  }
  return { text: sub, cls: "" };
}

// Soort stuk, voor de keuzelijst boven de resultaten. De volgorde telt: de
// eerste categorie die past, wordt gekozen.
const CATEGORIES = [
  ["kv", "Antwoorden op Kamervragen", (d) => /Aanhangsel/.test(d.type)],
  ["debat", "Debatten", (d) => /^Handeling/.test(d.type)],
  ["motie", "Moties", (d) => isMotie(d)],
  ["vragen", "Verslagen met alleen vragen", (d) => isQuestionsOnly(d)],
  ["mvt", "Memorie van toelichting", (d, k) => /memorie van toelichting/i.test(k)],
  ["nota", "Nota naar aanleiding van het verslag", (d, k) => /nota naar aanleiding van het/i.test(k)],
  ["mva", "Memorie van antwoord", (d, k) => /memorie van antwoord/i.test(k)],
  ["nvw", "Nota van wijziging", (d, k) => /nota van wijziging/i.test(k)],
  ["lijst", "Lijsten van vragen en antwoorden", (d, k) => /lijst van vragen en antwoorden/i.test(k)],
  ["overleg", "Verslagen van overleggen", (d, k) => /verslag van (een|het) [\w ]*(overleg|debat)/i.test(k)],
  ["brief", "Brieven", (d, k) => /\bbrief\b/i.test(k)],
  ["overig", "Overige stukken", () => true],
];
function categoryOf(doc) {
  if (!doc._cat) {
    const k = `${typeLabel(doc).text} | ${(doc.title || "").split(/\s*;\s*/).slice(1, 3).join(" | ")} | ${doc.subtype || ""}`;
    doc._cat = CATEGORIES.find(([, , test]) => test(doc, k))[0];
  }
  return doc._cat;
}
// Keuzelijst vullen met de soorten die in de resultaten voorkomen, met aantallen.
function renderKindOptions() {
  const counts = new Map();
  for (const p of state.passages) counts.set(categoryOf(p.doc), (counts.get(categoryOf(p.doc)) || 0) + 1);
  const cur = els.kindFilter.value;
  els.kindFilter.innerHTML = `<option value="">Alle soorten (${state.passages.length})</option>` + CATEGORIES
    .filter(([id]) => counts.has(id))
    .map(([id, label]) => `<option value="${id}">${esc(label)} (${counts.get(id)})</option>`).join("");
  els.kindFilter.value = counts.has(cur) ? cur : "";
}

function isMotie(doc) {
  return /^Motie/i.test(doc.subtype || "") || /;\s*Motie\b/i.test(doc.title || "");
}

// Toon van een lange Kamerstuk-titel alleen het informatieve deel.
function niceTitle(doc) {
  const parts = doc.title.split(/\s*;\s*/);
  if (parts.length >= 3) return parts.slice(2).join("; ");
  if (parts.length === 2) return parts[1];
  return doc.title;
}

// Markeer zoektermen (inclusief varianten en verbuigingen) in een tekst.
function highlighter(terms) {
  const single = new Set();
  const stems = new Set();
  for (const t of terms) {
    for (const v of variantsOf(t)) {
      for (const w of tokenize(v)) {
        if (w.length < 3 || STOPWORDS.has(w)) continue;
        single.add(w);
        stems.add(stem(w));
      }
    }
  }
  const re = /[\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*/gu;
  return (text) => {
    let out = "", last = 0, m;
    while ((m = re.exec(text))) {
      const w = normalize(m[0]);
      const hit = single.has(w) || stems.has(stem(w));
      out += esc(text.slice(last, m.index)) + (hit ? `<mark>${esc(m[0])}</mark>` : esc(m[0]));
      last = m.index + m[0].length;
    }
    return out + esc(text.slice(last));
  };
}

// Alinea's met markering. Bij ingekorte weergave beginnen we bij de eerste
// alinea met een treffer, zodat de relevante tekst direct zichtbaar is.
function paras(text, hl, { fromHit = false } = {}) {
  let ps = text.split("\n").filter(Boolean).map((p) => hl(p));
  if (fromHit) {
    const first = ps.findIndex((p) => p.includes("<mark>"));
    if (first > 1) ps = ['<p class="muted">…</p>', ...ps.slice(first)];
    else ps = ps.map((p) => p);
  }
  return ps.map((p) => (p.startsWith("<p") ? p : `<p>${p}</p>`)).join("");
}

// Fractienaam(en) uit de vraag halen, in de schrijfwijze van de Schrijfwijzer.
const PARTY_NAMES = {
  bbb: "BBB", cda: "CDA", christenunie: "ChristenUnie", cu: "ChristenUnie", d66: "D66", fvd: "FvD",
  "groenlinks-pvda": "GroenLinks-PvdA", "gl-pvda": "GroenLinks-PvdA", glpvda: "GroenLinks-PvdA", groenlinks: "GroenLinks-PvdA",
  ja21: "JA21", pvdd: "PvdD", pvv: "PVV", sgp: "SGP", sp: "SP", volt: "Volt", vvd: "VVD", "50plus": "50PLUS",
  nsc: "NSC", denk: "DENK", pro: "PRO", osf: "OSF",
};
export function extractFractie(q) {
  const found = [];
  const add = (raw) => {
    const k = raw.toLowerCase().replace(/[’']/g, "");
    const name = PARTY_NAMES[k] || (/^[A-Z0-9][\w-]{1,20}$/.test(raw) ? raw : null);
    if (name && !found.includes(name)) found.push(name);
  };
  for (const m of q.matchAll(/\b([\w-]{2,20})-fractie/giu)) add(m[1]);
  for (const m of q.matchAll(/fracties? van (?:de |het )?([\w-]{2,20})((?:\s*(?:,|en)\s*(?:de |het )?[\w-]{2,20})*)/giu)) {
    add(m[1]);
    for (const x of (m[2] || "").split(/\s*(?:,|en)\s*/)) if (x) add(x.replace(/^(de|het)\s+/i, ""));
  }
  for (const m of q.matchAll(/\((BBB|CDA|ChristenUnie|D66|FvD|GroenLinks-PvdA|JA21|PvdD|PVV|SGP|SP|Volt|VVD|50PLUS|NSC|DENK)\)/g)) add(m[1]);
  if (found.length <= 1) return found[0] || "";
  return found.slice(0, -1).join(", ") + " en " + found[found.length - 1];
}

const parseDossiers = (v) => (v || "").split(/[\s,;]+/).map((x) => x.replace(/\D/g, "")).filter(Boolean);

// ---------------------------------------------------------------------------
// Zoeken
// ---------------------------------------------------------------------------

const checkedThemes = () => [...els.themes.querySelectorAll("input:checked")].map((i) => i.value);

function currentOptions() {
  const dossiers = els.dossier.value.split(/[\s,;]+/).filter(Boolean);
  const th = checkedThemes();
  // Alle onderwerpen aangevinkt = geen beperking binnen A&V (lijst leeg laten).
  const themes = th.length === ONDERWERPEN.length ? [] : th;
  const types = ["aanhangsel", "kamerstuk", ...(els.debates.checked ? ["handelingen"] : [])];
  return { types, subject: els.subject.value, themes, fromDate: els.from.value, toDate: els.to.value, dossiers };
}

async function runSearch({ query, terms } = {}) {
  query = (query ?? els.q.value).trim();
  if (!query && !terms?.length) { els.q.focus(); return; }
  const opts = currentOptions();
  if (opts.subject === "av" && !checkedThemes().length) {
    setStatus("Vink bij Filters minimaal één onderwerp aan.", { error: true });
    return;
  }

  // Dezelfde vraag opnieuw zoeken (bijv. met andere termen): zelfde notitie houden.
  const noteId = state.query === query ? state.noteId : null;
  state = { query, terms: [], passages: [], selected: new Set(), partial: false, noteId, tz: [] };
  els.kindFilter.value = ""; // nieuwe zoekopdracht: weer alle soorten
  els.tzPanel.hidden = true;
  // pdf.js alvast laden: recente stukken zijn PDF's, en zo staat de lezer klaar
  // als de eerste documenten binnenkomen.
  loadPdfjs().catch(() => {});
  els.fractie.value = extractFractie(query);
  els.btn.disabled = true;
  els.results.innerHTML = "";
  els.docs.hidden = true;
  updateUrl(query);
  const t0 = performance.now();
  // Laat zien dat de tool nog bezig is: teller in seconden, en na 12 seconden
  // een melding dat de zoekdienst traag reageert.
  let busyMsg = "Zoeken…";
  const busy = (msg) => {
    if (msg) busyMsg = msg;
    const secs = Math.round((performance.now() - t0) / 1000);
    const slow = secs >= 12 ? " De zoekdienst van officielebekendmakingen.nl reageert nu traag; de tool is nog bezig." : "";
    setStatus(`${busyMsg}${secs >= 3 ? ` (${secs} s)` : ""}${slow}`, { busy: true });
  };
  const ticker = setInterval(() => { if (els.btn.disabled) busy(); }, 1000);
  busy("Zoeken…");
  try {
    const level1 = parseDossiers(els.level1.value);
    const searchOpts = { ...opts, terms, pdfToText, docCache };
    // Tussentijdse resultaten tonen zodra de eerste documenten binnen zijn.
    let res1 = null, latest = null, finished = false, docsDone = 0, docsTotal = 0;
    const partialStatus = () => busy(`Eerste resultaten staan hieronder. Nog bezig: ${docsDone} van ${docsTotal} documenten gelezen…`);
    const showPartial = () => {
      if (finished || !latest) return;
      state.terms = latest.allTerms;
      state.passages = mergePassages(latest.passages, res1?.passages, level1);
      state.partial = true;
      renderTerms();
      renderResults();
      partialStatus();
    };
    // Niveau 1-dossier(s) apart doorzoeken, zodat die stukken er altijd tussen staan.
    const level1Search = level1.length && !opts.dossiers.length
      ? search(query, { ...searchOpts, dossiers: level1, maxDocs: 8, maxPassages: 8 }).then((r) => { res1 = r; showPartial(); return r; }).catch(() => null)
      : Promise.resolve(null);
    const res = await search(query, {
      ...searchOpts,
      onProgress: (m) => {
        const c = /\((\d+)\/(\d+)\)/.exec(m);
        if (c) { docsDone = +c[1]; docsTotal = +c[2]; }
        if (!latest) busy(m);
        else if (c) partialStatus();
      },
      onPartial: (part) => { latest = part; docsDone = part.docsDone; docsTotal = part.docsTotal; showPartial(); },
    });
    if (level1.length && !opts.dossiers.length && !res1) {
      busy("Bijna klaar: niveau 1-dossier doorzoeken…");
      res1 = await level1Search;
    }
    finished = true;
    state.partial = false;
    const merged = mergePassages(res.passages, res1?.passages, level1);
    state.terms = res.allTerms;
    state.passages = merged;
    renderTerms();
    renderDocs(res.candidates);
    loadToezeggingen(res.terms, query);
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    if (res.docsUnavailable && !merged.length) {
      renderFallback(res.candidates);
      setStatus("De documentendatabank van officielebekendmakingen.nl reageert nu niet. Daardoor kunnen geen tekstfragmenten worden getoond. Hieronder staan wel de best passende stukken.", { error: true });
      return;
    }
    renderResults();
    setStatus(res.passages.length
      ? `${state.passages.length} relevante passages uit ${res.candidates.length} documenten (${secs} s).${res1?.passages?.length ? ` Waarvan ${state.passages.filter((p) => p.level1).length} uit niveau 1.` : ""}`
      : "Geen passende passages gevonden. Probeer andere of minder zoektermen.");
    if (res.failed && !res.docsUnavailable) {
      els.status.insertAdjacentHTML("beforeend", ` <span class="muted">(${res.failed} documenten konden niet worden opgehaald.)</span>`);
    }
  } catch (e) {
    console.error(e);
    if (e.allTerms) { state.terms = e.allTerms; renderTerms(); }
    const msg = e.name === "AbortError" ? "De zoekdienst reageert niet. Probeer het later opnieuw." : e.message;
    setStatus(msg, { error: true });
  } finally {
    clearInterval(ticker);
    els.btn.disabled = false;
    if (state.partial) { state.partial = false; renderResults(); }
  }
}

// Resultaten van de hoofdzoekopdracht en het niveau 1-dossier samenvoegen.
function mergePassages(main, lvl1 = [], level1 = []) {
  const key = (p) => `${p.doc.id}#${p.index}`;
  const seen = new Set();
  const merged = [];
  for (const p of [...(lvl1 || []), ...main]) {
    if (seen.has(key(p))) continue;
    seen.add(key(p));
    merged.push({ ...p, level1: level1.includes(p.doc.dossier) });
  }
  // Niveau 1 bovenaan, verder op relevantie.
  merged.sort((a, b) => (b.level1 - a.level1) || b.score - a.score);
  return merged;
}

function updateUrl(query) {
  try {
    const u = new URL(location.href);
    u.searchParams.set("q", query);
    u.searchParams.delete("in");
    history.replaceState(null, "", u);
  } catch { /* negeren */ }
}

// ---------------------------------------------------------------------------
// Weergave
// ---------------------------------------------------------------------------

function renderTerms() {
  els.termsPanel.hidden = false;
  els.terms.innerHTML = state.terms.map((t, i) => {
    const syn = variantsOf(t).filter((v) => v !== t.term);
    const title = syn.length ? `Ook gezocht op: ${syn.join(", ")}` : "";
    return `<span class="chip${t.df === 0 ? " zero" : ""}" title="${esc(title)}">
      ${esc(t.term)}${syn.length ? ` <span class="syn">+${syn.length}</span>` : ""}
      <span class="n">${t.df ?? ""}</span>
      <button type="button" data-i="${i}" aria-label="Verwijder ${esc(t.term)}">×</button></span>`;
  }).join("");
}

const OLD_DAYS = 730; // antwoorden ouder dan 2 jaar krijgen een waarschuwing
const ageDays = (d) => (Date.now() - new Date(d + "T12:00:00")) / 864e5;

// Welke passages tonen we, in welke volgorde (filters en sortering uit de balk).
function visiblePassages() {
  let list = state.passages.map((p, i) => ({ p, i }));
  if (els.onlyQa.checked) list = list.filter(({ p }) => p.question && p.answer);
  if (els.onlyRecent.checked) list = list.filter(({ p }) => ageDays(p.doc.date) <= OLD_DAYS);
  if (els.onlyTz.checked) list = list.filter(({ p }) => tzKind(p) || isMotie(p.doc));
  if (els.kindFilter.value) list = list.filter(({ p }) => categoryOf(p.doc) === els.kindFilter.value);
  if (els.sort.value === "date") list.sort((a, b) => (b.p.level1 - a.p.level1) || b.p.doc.date.localeCompare(a.p.doc.date) || b.p.score - a.p.score);
  return list;
}

// Draagt dit stuk de lijn van het kabinet uit? (Niet bij vragen van de Kamer,
// moties, amendementen of verslagen van deskundigenbijeenkomsten.)
function carriesGovLine(doc) {
  if (isQuestionsOnly(doc)) return false;
  const kind = `${doc.subtype || ""} ${(doc.title || "").split(/\s*;\s*/)[1] || ""}`;
  return !/\b(motie|amendement|deskundigenbijeenkomst|rondetafelgesprek|hoorzitting)\b/i.test(kind);
}

// Nieuwste kabinetsstuk per dossier onder de resultaten, om te wijzen op een mogelijk nieuwere lijn.
function newestPerDossier() {
  const m = new Map();
  for (const p of state.passages) {
    const k = p.doc.dossier;
    if (!k || !carriesGovLine(p.doc)) continue;
    if (!m.has(k) || p.doc.date > m.get(k).date) m.set(k, p.doc);
  }
  return m;
}

function renderResults() {
  const hl = highlighter(state.terms.filter((t) => t.df > 0));
  els.concept.hidden = state.passages.length === 0;
  els.toolbar.hidden = state.passages.length === 0;
  renderKindOptions();
  const list = visiblePassages();
  const newest = newestPerDossier();
  els.shown.textContent = list.length === state.passages.length ? "" : `${list.length} van ${state.passages.length} getoond`;
  if (state.passages.length && !list.length) {
    els.results.innerHTML = `<div class="empty">Geen passages over met deze filters.</div>`;
    updateSelection();
    return;
  }
  els.results.innerHTML = list.map(({ p, i }) => {
    const d = p.doc;
    const old = ageDays(d.date) > OLD_DAYS;
    const nd = d.dossier && newest.get(d.dossier);
    const newer = nd && nd.id !== d.id && nd.date > d.date ? nd : null;
    const notices = [];
    if (old) notices.push(`<strong>Let op:</strong> dit antwoord is ouder dan 2 jaar. Controleer of dit nog de lijn van het kabinet is.`);
    if (newer) notices.push(`Er is een nieuwer stuk in dit dossier: <a href="${esc(newer.url)}" target="_blank" rel="noopener">${esc(citation(newer))}</a> (${esc(fmtDate(newer.date))}).`);
    if (p.questionsOnly) notices.push(`Dit is een vraag uit een verslag van de Kamer. Dit stuk bevat geen antwoord. Het antwoord van het kabinet staat in de nota naar aanleiding van het verslag of de memorie van antwoord die daarna verscheen.`);
    if (p.alsoIn?.length) notices.push(`Dezelfde tekst staat ook in: ${p.alsoIn.map((o) => `<a href="${esc(o.url)}" target="_blank" rel="noopener">${esc(citation(o))}</a>`).join(", ")}.`);
    const type = typeLabel(d);
    const long = (p.question.length + p.answer.length) > 1100;
    const sel = state.selected.has(i);
    return `<article class="result${sel ? " selected" : ""}" data-i="${i}">
      <div class="result-meta">
        ${p.level1 ? `<span class="badge level1" title="Uit het dossier dat je als niveau 1 hebt ingesteld">Niveau 1</span>` : ""}
        <span class="badge ${type.cls}">${esc(type.text)}</span>
        <span>${esc(fmtDate(d.date))}</span>
        ${d.unformatted ? `<span class="badge new" title="Dit stuk is recent gepubliceerd en nog niet definitief opgemaakt. De tekst komt uit de PDF.">Nieuw · nog niet opgemaakt</span>` : ""}
        ${old ? `<span class="badge old" title="Controleer of dit nog de actuele lijn is">Ouder dan 2 jaar</span>` : ""}
        ${d.indiener && /Aanhangsel/.test(d.type) ? `<span>Vragensteller: ${esc(d.indiener)}</span>` : ""}
        ${tzBadge(p)}
        ${themeBadges(p)}
      </div>
      <h3><a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(niceTitle(d))}</a></h3>
      <div class="ref">${esc(citation(d))}${p.page ? ` · <span class="page">blz. ${p.page}</span>` : ""}</div>
      ${p.heading && !/^Vraag/.test(p.heading) ? `<div class="heading">${esc(p.heading)}</div>` : ""}
      <div class="qa${long ? " clamp" : ""}">
        ${p.question ? `<div class="q">${paras(p.question, hl)}</div>` : ""}
        ${p.answer ? `<div class="a${p.question ? " labelled" : ""}">${paras(p.answer, hl, { fromHit: long })}</div>` : ""}
      </div>
      ${notices.map((n) => `<div class="notice">${n}</div>`).join("")}
      <div class="result-actions">
        <label${state.partial ? ' title="Even wachten tot het zoeken klaar is"' : ""}><input type="checkbox" class="pick" ${sel ? "checked" : ""}${state.partial ? " disabled" : ""}> Gebruik als bron</label>
        ${long ? `<button type="button" class="linkish more">Toon alles</button>` : ""}
        <button type="button" class="linkish copy-one">Kopieer passage</button>
        <button type="button" class="linkish to-note-one"${state.partial ? " disabled" : ""}>Zet in notitie</button>
        <a href="${esc(d.url)}" target="_blank" rel="noopener">Open document ↗</a>
      </div>
    </article>`;
  }).join("");
  updateSelection();
}

// Toezegging in de passage? "gedaan": het kabinet doet of noemt een toezegging;
// "gevraagd": een Kamerlid vraagt erom.
function tzKind(p) {
  if (p.tzKind === undefined) p.tzKind = toezeggingSoort(p);
  return p.tzKind;
}
function tzBadge(p) {
  const k = tzKind(p);
  if (k === "gedaan") return `<span class="badge tz" title="In deze passage wordt een toezegging gedaan of genoemd. Controleer de stand in het toezeggingenregister.">Toezegging</span>`;
  if (k === "gevraagd") return `<span class="badge tz-ask" title="Een Kamerlid vraagt hier om een toezegging.">Vraagt om toezegging</span>`;
  return "";
}

// Labels met de A&V-onderwerpen waar de passage over gaat (max. 3).
function themeBadges(p) {
  p.themes ??= detectOnderwerpen(`${p.heading || ""} ${p.question} ${p.answer}`).slice(0, 3);
  return p.themes.map((o) => `<span class="badge theme">${esc(o.label)}</span>`).join("");
}

// Als de teksten niet op te halen zijn: toon de gevonden stukken als lijst met links.
function renderFallback(docs) {
  els.concept.hidden = true;
  els.toolbar.hidden = true;
  els.results.innerHTML = `<div class="notice-box">
      <strong>Storing bij officielebekendmakingen.nl.</strong> Het zoeken werkt, maar de tekst van de stukken is op dit moment niet op te halen.
      Hieronder staan de stukken die het best bij je vraag passen, op volgorde van relevantie. Open een stuk om de tekst te lezen, of probeer het later opnieuw.
    </div>` + docs.slice(0, 20).map((d) => {
    const type = typeLabel(d);
    return `<article class="result">
      <div class="result-meta"><span class="badge ${type.cls}">${esc(type.text)}</span><span>${esc(fmtDate(d.date))}</span></div>
      <h3><a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(niceTitle(d))}</a></h3>
      <div class="ref">${esc(citation(d))}</div>
    </article>`;
  }).join("");
}

function renderDocs(docs) {
  els.docs.hidden = !docs.length;
  els.docCount.textContent = docs.length;
  els.docList.innerHTML = docs.map((d) =>
    `<li><a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(niceTitle(d))}</a> <span class="muted">— ${esc(citation(d))}, ${esc(fmtDate(d.date))}</span></li>`
  ).join("");
}

function updateSelection() {
  const n = state.selected.size;
  els.selCount.textContent = n;
  els.copy.disabled = n === 0;
  els.toNote.disabled = state.partial;
  els.dl.disabled = n === 0 || state.partial || dlBusy;
}

// ---------------------------------------------------------------------------
// Prompt voor conceptantwoord
// ---------------------------------------------------------------------------

function passageText(p) {
  const parts = [];
  if (p.question) parts.push(`${p.questionsOnly ? "Vraag uit een verslag (dit stuk bevat geen antwoord)" : "Vraag"}: ${p.question.replace(/\n/g, " ")}`);
  if (p.answer) parts.push(`${p.question ? "Antwoord: " : ""}${p.answer}`);
  return parts.join("\n");
}

function addressedTo(d) {
  if (/^ah-ek-|^h-ek-/.test(d.id) || /Eerste Kamer/i.test(d.creator)) return "Eerste Kamer";
  return "Tweede Kamer";
}

function sourceBlock(p, n) {
  const d = p.doc;
  const level = p.level1 ? "[niveau 1] " : parseDossiers(els.level1.value).length ? "[niveau 2] " : "";
  const page = p.page ? `blz. ${p.page}` : p.pageUnknown ? "paginanummer niet gevonden, controleer in het document" : "";
  return [
    `[${n}] ${level}${citation(d)} – ${niceTitle(d)} (${fmtDate(d.date)})${page ? ", " + page : ""}`,
    /^Handeling/.test(d.type)
      ? `Plenair debat in de ${addressedTo(d)}${p.heading ? ` · Spreker: ${p.heading}` : ""}`
      : `Gericht aan: ${addressedTo(d)}${p.heading && !/^Vraag/.test(p.heading) ? ` · Paragraaf: ${p.heading}` : ""}`,
    `Link: ${d.url}`,
    passageText(p),
  ].join("\n");
}

// Paginanummers opzoeken in de PDF van elk geselecteerd stuk (één keer per stuk).
const pageCache = new Map();
async function addPageNumbers(passages) {
  const todo = passages.filter((p) => !p.page && !p.pageUnknown && p.doc.pdfUrl);
  if (!todo.length) return;
  setStatus("Paginanummers opzoeken in de PDF…", { busy: true });
  const pdfjs = await loadPdfjs().catch(() => null);
  await Promise.all([...new Set(todo.map((p) => p.doc))].map(async (doc) => {
    if (!pageCache.has(doc.id)) {
      pageCache.set(doc.id, (async () => {
        const saved = await pagesCache.get(doc.pdfUrl);
        if (saved) return saved;
        const r = await fetch(doc.pdfUrl);
        if (!r.ok) throw new Error(r.status);
        const pages = await pdfPageTexts(new Uint8Array(await r.arrayBuffer()), pdfjs);
        pagesCache.set(doc.pdfUrl, pages);
        return pages;
      })().catch(() => null));
    }
  }));
  for (const p of todo) {
    const pages = await pageCache.get(p.doc.id);
    const page = pages && (findPage(pages, p.question || p.answer) || findPage(pages, p.answer));
    if (page) p.page = page; else p.pageUnknown = true;
  }
  setStatus(`${state.passages.length} relevante passages. Paginanummers toegevoegd.`);
  renderResults();
}

function selectedPassages() {
  return [...state.selected].sort((a, b) => a - b).map((i) => state.passages[i]);
}

function buildPrompt() {
  const tpl = els.template.value || KINDS[kind].b;
  const picked = selectedPassages();
  // Niveau 1 eerst in de bronnenlijst.
  picked.sort((a, b) => (b.level1 || 0) - (a.level1 || 0));
  const bronnen = picked.map((p, k) => sourceBlock(p, k + 1)).join("\n\n");
  return tpl
    .replaceAll("{{fractie}}", els.fractie.value.trim() || "[partij]")
    .replaceAll("{{vraag}}", state.query)
    .replaceAll("{{bronnen}}", bronnen);
}

// Instellingen delen via een link (in het #-deel, dat niet naar een server gaat).
async function packSettings(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let data = bytes;
  if (typeof CompressionStream !== "undefined") {
    const cs = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    data = new Uint8Array(await new Response(cs).arrayBuffer());
  }
  let bin = "";
  data.forEach((b) => { bin += String.fromCharCode(b); });
  return (typeof CompressionStream !== "undefined" ? "z" : "p") + btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function unpackSettings(str) {
  const kind = str[0];
  const b64 = str.slice(1).replace(/-/g, "+").replace(/_/g, "/");
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  let data = bytes;
  if (kind === "z") {
    const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    data = new Uint8Array(await new Response(ds).arrayBuffer());
  }
  return JSON.parse(new TextDecoder().decode(data));
}

async function copyText(text, msg) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text; document.body.appendChild(ta); ta.select();
    document.execCommand("copy"); ta.remove();
  }
  toast(msg);
}

// ---------------------------------------------------------------------------
// Gebeurtenissen
// ---------------------------------------------------------------------------

els.form.addEventListener("submit", (e) => { e.preventDefault(); runSearch(); });
els.q.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); runSearch(); }
});

els.terms.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-i]");
  if (!b) return;
  state.terms.splice(+b.dataset.i, 1);
  renderTerms();
});

els.addTerm.addEventListener("submit", (e) => {
  e.preventDefault();
  const v = els.newTerm.value.trim();
  if (!v) return;
  const term = normalize(v.replace(/["“”]/g, ""));
  const extra = applySynonyms([{ term, phrase: term.includes(" ") }], term);
  for (const t of extra) if (!state.terms.some((x) => x.term === t.term)) state.terms.push({ ...t, df: undefined });
  els.newTerm.value = "";
  renderTerms();
});

els.rerun.addEventListener("click", () => {
  if (!state.terms.length) return;
  const terms = state.terms.map(({ term, phrase, variants, compoundOf }) => ({ term, phrase, variants, compoundOf }));
  runSearch({ query: state.query || els.q.value, terms });
});

els.results.addEventListener("click", (e) => {
  const card = e.target.closest(".result");
  if (!card) return;
  const i = +card.dataset.i;
  if (e.target.classList.contains("more")) {
    const p = state.passages[i];
    const hl = highlighter(state.terms.filter((t) => t.df > 0));
    const a = card.querySelector(".a");
    if (a) a.innerHTML = paras(p.answer, hl);
    card.querySelector(".qa").classList.remove("clamp");
    e.target.remove();
  } else if (e.target.classList.contains("copy-one")) {
    copyText(sourceBlock(state.passages[i], 1).replace(/^\[1\] /, ""), "Passage gekopieerd");
  } else if (e.target.classList.contains("to-note-one")) {
    passagesToNote([state.passages[i]]);
  }
});
els.results.addEventListener("change", (e) => {
  if (!e.target.classList.contains("pick")) return;
  const card = e.target.closest(".result");
  const i = +card.dataset.i;
  if (e.target.checked) state.selected.add(i); else state.selected.delete(i);
  card.classList.toggle("selected", e.target.checked);
  updateSelection();
});

for (const el of [els.sort, els.onlyQa, els.onlyRecent, els.onlyTz, els.kindFilter]) el.addEventListener("change", renderResults);
// Sortering: standaard nieuwste eerst; een andere keuze wordt onthouden.
els.sort.value = store.get("kz-sort", "date") === "relevance" ? "relevance" : "date";
els.sort.addEventListener("change", () => store.set("kz-sort", els.sort.value));

els.copy.addEventListener("click", async () => {
  els.copy.disabled = true;
  try {
    await addPageNumbers(selectedPassages());
  } catch { /* zonder paginanummers verder */ }
  els.copy.disabled = state.selected.size === 0;
  copyText(buildPrompt(), "Vraag + bronnen gekopieerd – plak ze in je AI-chatbot");
});
els.copyFixed.addEventListener("click", () => copyText(els.fixed.value || KINDS[kind].a, "Vaste instructie gekopieerd – plak die als eerste bericht in een nieuw gesprek"));

// Twee sets prompts: schriftelijke en mondelinge beantwoording.
// Bewerkingen blijven bewaard bij het wisselen; "Opslaan" zet ze in de browser.
const prompts = {};
for (const [k, d] of Object.entries(KINDS)) prompts[k] = { a: store.get(d.keyA, d.a), b: store.get(d.keyB, d.b) };
let kind = KINDS[store.get("kz-kind", "")] ? store.get("kz-kind", "") : "schriftelijk";
const kindRadio = (k) => document.querySelector(`input[name="kind"][value="${k}"]`);
function showKind() {
  kindRadio(kind).checked = true;
  els.fixed.value = prompts[kind].a;
  els.template.value = prompts[kind].b;
  $("#kind-name").textContent = kind;
}
const keepEdits = () => { prompts[kind] = { a: els.fixed.value, b: els.template.value }; };
document.querySelectorAll('input[name="kind"]').forEach((r) => r.addEventListener("change", () => {
  keepEdits();
  kind = r.value;
  store.set("kz-kind", kind);
  showKind();
}));
showKind();
els.level1.value = store.get("kz-level1", "");
els.debates.checked = store.get("kz-debates", "") === "1";
els.debates.addEventListener("change", () => store.set("kz-debates", els.debates.checked ? "1" : ""));

// Onderwerpen (A&V): aanvinklijst, onthouden in deze browser.
function renderThemes(checked) {
  els.themes.innerHTML = ONDERWERPEN.map((o) => `<label title="${esc(o.terms.join(", "))}">
    <input type="checkbox" value="${esc(o.id)}" ${!checked || checked.includes(o.id) ? "checked" : ""}> ${esc(o.label)}</label>`).join("");
}
const saveThemes = () => { store.set("kz-themes", JSON.stringify(checkedThemes())); store.set("kz-subject", els.subject.value); };
const syncThemesBox = () => { els.themesBox.hidden = els.subject.value !== "av"; };
let storedThemes = null;
try { storedThemes = JSON.parse(store.get("kz-themes", "null")); } catch { /* standaard: alles */ }
renderThemes(Array.isArray(storedThemes) ? storedThemes : null);
els.subject.value = store.get("kz-subject", "av") || "av";
if (!els.subject.value) els.subject.value = "av";
syncThemesBox();
els.themes.addEventListener("change", saveThemes);
els.subject.addEventListener("change", () => { syncThemesBox(); saveThemes(); });
$("#themes-all").addEventListener("click", () => { renderThemes(null); saveThemes(); });
$("#themes-none").addEventListener("click", () => { renderThemes([]); saveThemes(); });
els.level1.addEventListener("change", () => store.set("kz-level1", els.level1.value.trim()));
const saveSettings = () => {
  keepEdits();
  for (const [k, d] of Object.entries(KINDS)) { store.set(d.keyA, prompts[k].a); store.set(d.keyB, prompts[k].b); }
  store.set("kz-level1", els.level1.value.trim());
};
els.savePrompt.addEventListener("click", () => { saveSettings(); toast("Prompts opgeslagen in deze browser"); });
els.resetPrompt.addEventListener("click", () => {
  if (!confirm(`Beide prompts voor ${kind}e beantwoording terugzetten naar de standaardtekst?`)) return;
  els.fixed.value = KINDS[kind].a; els.template.value = KINDS[kind].b; saveSettings();
  toast("Standaardprompts teruggezet");
});
els.share.addEventListener("click", async () => {
  saveSettings();
  const packed = await packSettings({ a: prompts.schriftelijk.a, b: prompts.schriftelijk.b, am: prompts.mondeling.a, bm: prompts.mondeling.b, l1: els.level1.value.trim(), s: els.subject.value, th: checkedThemes() });
  const url = `${location.origin}${location.pathname}#instellingen=${packed}`;
  copyText(url, "Link met instellingen gekopieerd – stuur hem naar je collega's");
});

// Instellingen van een collega overnemen (link met #instellingen=…).
(async () => {
  const m = /#instellingen=([\w-]+)/.exec(location.hash);
  if (!m) return;
  try {
    const st = await unpackSettings(m[1]);
    if (confirm("Deze link bevat prompts en instellingen van een collega. Wil je die overnemen? Je eigen prompts worden dan vervangen.")) {
      if (st.a) prompts.schriftelijk.a = st.a;
      if (st.b) prompts.schriftelijk.b = st.b;
      if (st.am) prompts.mondeling.a = st.am;
      if (st.bm) prompts.mondeling.b = st.bm;
      showKind();
      if (typeof st.l1 === "string") els.level1.value = st.l1;
      if (st.s && els.subject.querySelector(`option[value="${st.s}"]`)) els.subject.value = st.s;
      if (Array.isArray(st.th)) renderThemes(st.th);
      syncThemesBox();
      saveThemes();
      saveSettings();
      toast("Instellingen overgenomen");
    }
  } catch {
    toast("Deze link met instellingen is niet leesbaar");
  }
  history.replaceState(null, "", location.pathname + location.search);
})();

// ---------------------------------------------------------------------------
// Aangevinkte bronnen downloaden: elk bestand los, in zijn eigen formaat
// (PDF, Word-versie en een bronnenlijst als .txt)
// ---------------------------------------------------------------------------

// Veilige bestandsnaam (ook voor Windows): geen verboden tekens, geen accenten.
function safeFileName(text, max = 110) {
  return String(text)
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[’‘]/g, "'").replace(/[“”«»]/g, "").replace(/[–—]/g, "-")
    .replace(/\//g, "-")
    .replace(/[\\:*?"<>|\u0000-\u001f]/g, "")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/\s+/g, " ").trim()
    .slice(0, max).replace(/[ .]+$/, "");
}

async function fetchBytes(url, ms = 60000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

const MIME = { pdf: "application/pdf", odt: "application/vnd.oasis.opendocument.text", txt: "text/plain;charset=utf-8" };
function saveFile(name, data) {
  const ext = name.split(".").pop();
  const url = URL.createObjectURL(new Blob([data], { type: MIME[ext] || "application/octet-stream" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Welke soorten bestanden? (onthouden in deze browser)
const dlChoice = () => ({ pdf: els.dlPdf.checked, word: els.dlWord.checked, txt: els.dlTxt.checked });
{
  const saved = store.get("kz-dl", "pdf,word,txt").split(",");
  els.dlPdf.checked = saved.includes("pdf");
  els.dlWord.checked = saved.includes("word");
  els.dlTxt.checked = saved.includes("txt");
  for (const el of [els.dlPdf, els.dlWord, els.dlTxt]) {
    el.addEventListener("change", () => store.set("kz-dl", Object.entries(dlChoice()).filter(([, v]) => v).map(([k]) => k).join(",")));
  }
}

async function downloadSources() {
  const picked = selectedPassages();
  if (!picked.length || dlBusy) return;
  const want = dlChoice();
  if (!want.pdf && !want.word && !want.txt) { toast("Vink onder de knop aan welke bestanden je wilt"); return; }
  picked.sort((a, b) => (b.level1 || 0) - (a.level1 || 0)); // zelfde volgorde als in de bronnenlijst voor de chatbot
  const docs = [];
  for (const p of picked) if (!docs.includes(p.doc)) docs.push(p.doc);
  dlBusy = true;
  els.dl.disabled = true;
  const files = [];
  const failed = [];
  const base = new Map();
  let done = 0;
  setStatus(`Bronnen ophalen (0/${docs.length})…`, { busy: true });
  const pdfjs = await loadPdfjs().catch(() => null);
  docs.forEach((d, i) => {
    const what = /Aanhangsel|^Handeling/.test(d.type) ? niceTitle(d) : typeLabel(d).text;
    base.set(d, `${i + 1} - ${safeFileName(`${citation(d)} - ${what}`, 100)}`);
  });
  // Hooguit drie stukken tegelijk ophalen. De PDF is ook nodig voor de
  // paginanummers in de bronnenlijst.
  let next = 0;
  const worker = async () => {
    while (next < docs.length) {
      const i = next++;
      const d = docs[i];
      const name = base.get(d);
      const need = picked.filter((p) => p.doc === d && !p.page && !p.pageUnknown);
      if (d.pdfUrl && (want.pdf || (want.txt && need.length))) {
        try {
          const pdf = await fetchBytes(d.pdfUrl);
          if (want.pdf) files.push({ order: i, ext: 0, name: `${name}.pdf`, data: pdf });
          // Paginanummers uit deze PDF halen. pdf.js neemt de data over, dus een kopie meegeven.
          if (need.length && pdfjs) {
            let pages = await pagesCache.get(d.pdfUrl);
            if (!pages) {
              pages = await pdfPageTexts(pdf.slice(), pdfjs);
              pagesCache.set(d.pdfUrl, pages);
            }
            for (const p of need) {
              const page = findPage(pages, p.question || p.answer) || findPage(pages, p.answer);
              if (page) p.page = page; else p.pageUnknown = true;
            }
          }
        } catch {
          if (want.pdf) failed.push(`${name}.pdf`);
        }
      }
      if (d.odtUrl && want.word) {
        try {
          files.push({ order: i, ext: 1, name: `${name}.odt`, data: await fetchBytes(d.odtUrl) });
        } catch {
          failed.push(`${name}.odt (Word-versie)`);
        }
      }
      setStatus(`Bronnen ophalen (${++done}/${docs.length})…`, { busy: true });
    }
  };
  try {
    await Promise.all([worker(), worker(), worker()]);
    files.sort((a, b) => a.order - b.order || a.ext - b.ext);
    if (want.txt) {
      // Bronnenlijst met vindplaats, paginanummer, link, passage en bestandsnaam.
      const blocks = picked.map((p, k) => {
        const own = files.filter((f) => f.name.startsWith(base.get(p.doc) + ".")).map((f) => f.name);
        return `${sourceBlock(p, k + 1)}${own.length ? `\nBestand: ${own.join(" en ")}` : ""}`;
      });
      const today = new Date();
      const list = [
        "Bronnen bij de vraag:",
        state.query,
        "",
        `Opgehaald op ${today.toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" })} met "Is mijn vraag al gesteld?".`,
        "",
        blocks.join("\n\n"),
        ...(failed.length ? ["", "Niet gelukt om te downloaden (open de link hierboven):", ...failed.map((f) => `- ${f}`)] : []),
        "",
      ].join("\n").replace(/\r?\n/g, "\r\n");
      files.push({ name: `Bronnenlijst - ${safeFileName(state.query.split("\n")[0], 50)}.txt`, data: new TextEncoder().encode(list) });
    }
    // Elk bestand los opslaan, met een korte pauze ertussen (anders houdt de
    // browser soms bestanden tegen). De browser kan één keer vragen of de site
    // meerdere bestanden mag downloaden.
    for (const [k, f] of files.entries()) {
      if (k) await new Promise((r) => setTimeout(r, 400));
      saveFile(f.name, f.data);
    }
    const count = (ext) => files.filter((f) => f.name.endsWith(ext)).length;
    const parts = [
      count(".pdf") && `${count(".pdf")} PDF${count(".pdf") === 1 ? "" : "'s"}`,
      count(".odt") && `${count(".odt")} Word-bestand${count(".odt") === 1 ? "" : "en"}`,
      count(".txt") && "de bronnenlijst",
    ].filter(Boolean);
    const what = parts.length > 1 ? parts.slice(0, -1).join(", ") + " en " + parts[parts.length - 1] : parts[0] || "geen bestanden";
    setStatus(`Gedownload: ${what}.${failed.length ? ` ${failed.length} bestand(en) niet gelukt${want.txt ? "; zie de bronnenlijst" : ""}.` : ""}`);
    toast(files.length ? "Bronnen gedownload" : "Er was niets te downloaden");
    renderResults(); // gevonden paginanummers tonen
  } catch (e) {
    console.error(e);
    setStatus("Het downloaden van de bronnen is niet gelukt. Probeer het opnieuw.", { error: true });
  } finally {
    dlBusy = false;
    updateSelection();
  }
}
els.dl.addEventListener("click", downloadSources);

// ---------------------------------------------------------------------------
// Toezeggingen in de Tweede Kamer (open data Tweede Kamer)
// ---------------------------------------------------------------------------

async function loadToezeggingen(terms, query) {
  try {
    const list = await zoekToezeggingen(terms);
    if (state.query !== query) return; // intussen een nieuwe zoekopdracht
    state.tz = list;
    renderToezeggingen(false);
  } catch {
    els.tzPanel.hidden = true; // niet bereikbaar: dan geen blok
  }
}
function renderToezeggingen(all) {
  const list = state.tz || [];
  els.tzPanel.hidden = !list.length;
  if (!list.length) return;
  els.tzCount.textContent = `(${list.length})`;
  const hl = highlighter(state.terms.filter((t) => t.df > 0));
  els.tzList.innerHTML = (all ? list : list.slice(0, 4)).map((t, i) => `<li>
      <div class="tz-meta">
        <span class="badge ${t.status === "Openstaand" ? "tz-open" : "tz-done"}">${esc(t.status || "Onbekend")}</span>
        <span>${esc(fmtDate(t.datum))}</span>
        <span>${esc(t.wie)}</span>
        <a href="${esc(toezeggingUrl(t.nummer))}" target="_blank" rel="noopener">${esc(t.nummer)} ↗</a>
      </div>
      <div class="tz-text">${hl(t.tekst)}</div>
      <button type="button" class="linkish tz-note" data-i="${i}">Zet in notitie</button>
    </li>`).join("");
  els.tzMore.hidden = all || list.length <= 4;
  els.tzMore.textContent = `Toon alle ${list.length}`;
}
els.tzMore.addEventListener("click", () => renderToezeggingen(true));
els.tzList.addEventListener("click", (e) => {
  const b = e.target.closest(".tz-note");
  if (!b) return;
  const t = state.tz[+b.dataset.i];
  const text = `Toezegging Tweede Kamer ${t.nummer} (${t.status}, ${fmtDate(t.datum)}, ${t.wie}):\n${t.tekst}\nLink: ${toezeggingUrl(t.nummer)}`;
  addToNote([{ text, key: t.nummer }]);
});

// ---------------------------------------------------------------------------
// Tabbladen en notities
// ---------------------------------------------------------------------------

const notes = initNotes({ toast, onCount: (n) => { $("#notes-count").textContent = n ? `(${n})` : ""; } });

const tabs = {
  zoeken: { btn: $("#tab-btn-zoeken"), panel: $("#tab-zoeken") },
  notities: { btn: $("#tab-btn-notities"), panel: $("#tab-notities") },
};
function setTab(name) {
  for (const [k, t] of Object.entries(tabs)) {
    const on = k === name;
    t.panel.hidden = !on;
    t.btn.classList.toggle("active", on);
    t.btn.setAttribute("aria-selected", String(on));
    t.btn.tabIndex = on ? 0 : -1;
  }
  store.set("kz-tab", name);
  if (name === "notities") notes.render();
}
for (const [k, t] of Object.entries(tabs)) {
  t.btn.addEventListener("click", () => setTab(k));
  t.btn.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const next = k === "zoeken" ? "notities" : "zoeken";
    setTab(next);
    tabs[next].btn.focus();
  });
}

// Een passage als bron in een notitie.
function noteSource(p) {
  const d = p.doc;
  const page = p.page ? `, blz. ${p.page}` : "";
  return [`Bron: ${citation(d)} – ${niceTitle(d)} (${fmtDate(d.date)})${page}`, passageText(p), `Link: ${d.url}`].join("\n");
}
function noteIntro() {
  const fr = els.fractie.value.trim();
  const head = `Vraag (letterlijk)${fr ? ` – ${fr}` : ""}:\n${state.query}\n\n`;
  return kind === "mondeling"
    ? `${head}[Kamerlid] (${fr || "partij"})\n\nQ: \n\nA:\n- \n\nBij doorvragen\n- \n\nBRONNEN`
    : `${head}Antwoord:\n\n\nBRONNEN`;
}
const shortTitle = (t) => (t.length > 60 ? t.slice(0, 57) + "…" : t);

// Passages toevoegen aan de notitie van deze vraag (de eerste keer wordt die gemaakt).
async function passagesToNote(ps, { openTab = false } = {}) {
  if (ps.length) {
    try { await addPageNumbers(ps); } catch { /* zonder paginanummers verder */ }
  }
  addToNote(ps.map((p) => ({ text: noteSource(p), key: passageText(p).slice(0, 80) })), { openTab });
}
function addToNote(items, { openTab = false } = {}) {
  const first = state.query.split("\n")[0] || "Notitie";
  const title = first.length > 90 ? first.slice(0, 90).replace(/\s+\S*$/, "") + " …" : first;
  const isNew = !notes.exists(state.noteId);
  const { note, added } = notes.append(items, { id: state.noteId, title, intro: noteIntro() });
  state.noteId = note.id;
  if (openTab) setTab("notities");
  toast(isNew
    ? `Notitie gemaakt${added ? ` met ${added} bron${added === 1 ? "" : "nen"}` : ""}`
    : added ? `Toegevoegd aan notitie "${shortTitle(note.title)}"` : "Dit staat al in je notitie");
}
els.toNote.addEventListener("click", () => passagesToNote(selectedPassages(), { openTab: true }));

// Lege staat met voorbeelden.
const VOORBEELDEN = [
  "De leden van de JA21-fractie vragen wat de eventuele gevolgen van de carry-back zullen zijn in een brede vermogenswinstbelasting.",
  "gegevenslevering banken 2028",
  "box 3 groene beleggingen",
  "Waarom zijn cryptoactiva niet opgenomen in de vermogenswinstbelasting?",
];
function renderEmpty() {
  els.results.innerHTML = `<div class="empty">
    <strong>Tip:</strong> plak de volledige Kamervraag.  De zoeker haalt zelf de belangrijke woorden eruit, zoekt ook op synoniemen
    (bijv. crypto ↔ cryptovaluta) en laat per document de best passende vraag-en-antwoordpassages zien.
    <div class="examples">${VOORBEELDEN.map((v) => `<button type="button" class="btn">${esc(v.length > 60 ? v.slice(0, 57) + "…" : v)}</button>`).join("")}</div>
  </div>`;
  els.results.querySelectorAll(".examples button").forEach((b, i) =>
    b.addEventListener("click", () => { els.q.value = VOORBEELDEN[i]; runSearch(); }));
}

// Zoekvraag uit de link (gedeelde links werken zo direct).
const params = new URLSearchParams(location.search);
const initial = params.get("q");
if (initial) { els.q.value = initial; runSearch({ query: initial }); } else { renderEmpty(); }
setTab(initial ? "zoeken" : location.hash === "#notities" ? "notities" : store.get("kz-tab", "zoeken") === "notities" ? "notities" : "zoeken");
