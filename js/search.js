// Zoeklogica voor de Kamerstukken-zoeker.
// Werkt zonder server: zoekt live in de open data van officielebekendmakingen.nl
// (SRU-zoekdienst van KOOP) en rangschikt daarna de afzonderlijke passages
// (vraag + antwoord, alinea's) op relevantie. Geen DOM-afhankelijkheden, zodat
// dit bestand ook in Node getest kan worden.

import { SYNONIEMEN } from "./synoniemen.js?v=20261210f";
import { termsOf } from "./onderwerpen.js?v=20261210f";

export const SRU_URL = "https://repository.overheid.nl/sru";
const RARE_DF = 300; // termen die in maximaal zoveel stukken staan, halen we volledig op
const TIMEOUT_MS = 20000;     // zoekdienst
const DOC_TIMEOUT_MS = 12000; // één document ophalen

export const DOC_TYPES = {
  aanhangsel: { label: "Antwoorden op Kamervragen", cql: 'dt.type="Aanhangsel van de Handelingen"' },
  kamerstuk: { label: "Kamerstukken (brieven, nota's, MvT)", cql: 'dt.type="Kamerstuk"' },
  handelingen: { label: "Plenaire debatten (Handelingen)", cql: 'dt.type=="Handeling"' },
};

// Stukken van Arbeid en Vermogen staan niet alleen onder "Belasting": koopkracht
// staat vaak onder Begroting, pensioen onder Sociale zekerheid enz.
const AV_SUBJECTS = [
  "Financiën | Belasting", "Financiën | Begroting", "Financiën | Inkomensbeleid",
  "Sociale zekerheid | Ouderen", "Sociale zekerheid | Organisatie en beleid", "Werk | Arbeidsvoorwaarden",
];
export const SUBJECTS = {
  av: { label: "Arbeid en Vermogen", cql: "(" + AV_SUBJECTS.map((s) => `dt.subject=="${s}"`).join(" OR ") + ")", themes: true },
  belasting: { label: "Financiën | Belasting", cql: 'dt.subject=="Financiën | Belasting"' },
  alles: { label: "Alle onderwerpen", cql: "" },
};

// Zoekmodi: welke soorten stukken. "Wetsbehandeling" = de stukken van een
// wetsvoorstel (MvT, verslagen, nota's n.a.v. het verslag, nota's van wijziging,
// memories van antwoord, advies Raad van State) en de plenaire debatten erover.
const WET_TITLES = [
  "memorie van toelichting", "nota n.a.v.", "nota naar aanleiding van het verslag", "nota naar aanleiding van het nader verslag",
  "nota van wijziging", "memorie van antwoord", "voorlopig verslag", "eindverslag", "verslag (initiatief)wetsvoorstel",
  "advies afdeling advisering raad van state", "voorstel van wet",
];
const titleOr = (ws) => "(" + ws.map((w) => `dt.title="${w}"`).join(" OR ") + ")";
export const MODES = {
  alles: { label: "Alles", types: ["aanhangsel", "kamerstuk"] },
  kamervragen: { label: "Kamervragen", types: ["aanhangsel"] },
  kamerstuk: { label: "Kamerstukken", types: ["kamerstuk"] },
  wetsbehandeling: {
    label: "Wetsbehandeling",
    cql: `((${DOC_TYPES.kamerstuk.cql} AND ${titleOr(WET_TITLES)}) OR (${DOC_TYPES.handelingen.cql} AND ${titleOr(["wet", "wetsvoorstel", "belastingplan", "wijziging"])}))`,
  },
  debatten: { label: "Debatten", types: ["handelingen"] },
};

// Een zoekvraag die begint met "wetsbehandeling", "kamerstuk" enz. kiest die modus.
export function parseMode(query) {
  const m = /^\s*(wetsbehandeling(?:en)?|kamerstuk(?:ken)?|kamervragen|debat(?:ten)?)\b\s*[:\-–]?\s*/i.exec(query || "");
  if (!m) return { mode: null, query };
  const w = m[1].toLowerCase();
  const mode = w.startsWith("wets") ? "wetsbehandeling" : w.startsWith("kamerstuk") ? "kamerstuk" : w.startsWith("debat") ? "debatten" : "kamervragen";
  return { mode, query: query.slice(m[0].length) };
}

// ---------------------------------------------------------------------------
// Tekstverwerking
// ---------------------------------------------------------------------------

export const STOPWORDS = new Set(`
aan aangaande aangezien achter af afgelopen al aldaar aldus alhoewel alle allebei alleen alles als alsnog altijd andere anders ben bent bij bijna
binnen boven bovendien buiten daar daarbij daarin daarna daarnaast daarom daarop daarvan dan dat de deze die dit doch doen door dus echter een eens
en enig enige er erg ermee even ex geen gehad geweest haar had hadden heb hebben hebt heeft hem hen het hier hij hoe hoewel hun iemand iets ik in
inmiddels is ja je jij jou juist kan kon konden kunnen kunt later liever maar meer men met mij mijn moet moeten na naar nadat namelijk niet niets
noch nog nu of ofschoon om omdat ondanks onder ons ook op over reeds rond sinds sindsdien slechts sommige spoedig steeds tamelijk te tegen ten
tenzij ter terwijl toch toen tot totdat tussen u uit uw van vanaf vanwege veel verder via vooraf voor vooral voordat voorts vrij waar waarom
wanneer want waren was wat we weer wel welk welke werd werden wie wij wil willen word worden wordt zal ze zei zelf zich zij zijn zo zoals zodat zou
zouden zullen zowel daaraan hierover hierbij hiervan waarbij waarin waarvan waarop welke welk wiens wier ditmaal
`.trim().split(/\s+/));

// Woorden die in (Kamer)vragen vaak voorkomen maar niets over het onderwerp zeggen.
const FILLER = new Set(`
leden lid fractie fracties fractieleden vragen vraagt vraag vroeg vroegen gevraagd verzoek verzoeken verzocht gedaan doen regering kabinet
minister staatssecretaris bewindspersoon kamer tweede eerste duidelijkheid mogelijkheid mogelijkheden eventuele eventueel gevolgen gevolg
nader nadere toelichting toelichten ingaan reflectie reflecteren waarom welke hoe wat wanneer klopt het geven gegeven aangeven aangegeven
beschouwt beschouwen mening oordeel bereid bereidheid onze eigen zoals gedefinieerd opgenomen sprake genoemd genoemde noemt betreft
betreffende ten aanzien aanzien acht achten kunt kunnen wilt willen graag tevens alsmede ervan erop daarover hiervoor waarvoor
liggen ligt lag hoger lager grondslag basis gebaseerd tegenover verwacht verwachte verwachtte zullen zal leiden leidt
wet wetten gaan gaat komen komt maken maakt staan staat houden geldt gelden waarbij namelijk mogelijk aantal deel per
toe zeggen zegt toezeggen
`.trim().split(/\s+/));

const PARTIES = new Set(`
vvd pvv cda d66 sp pvda groenlinks gl glpvda groenlinks-pvda cu christenunie sgp pvdd fvd ja21 bbb nsc volt denk 50plus bij1 pro
`.trim().split(/\s+/));

export function normalize(s) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’`]/g, "'");
}

// Zeer lichte Nederlandse stemmer: alleen gangbare meervouds-/buigingsuitgangen.
export function stem(w) {
  w = w.replace(/'s$/, "");
  if (w.length > 6 && w.endsWith("heden")) return w.slice(0, -5) + "heid";
  if (w.length > 5 && w.endsWith("en")) return w.slice(0, -2);
  if (w.length > 5 && (w.endsWith("s") || w.endsWith("e"))) return w.slice(0, -1);
  return w;
}

const TOKEN_RE = /[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu;

export function tokenize(text) {
  return normalize(text).match(TOKEN_RE) || [];
}

// Haal zoektermen uit een vraag of een reeks steekwoorden.
// Geeft [{term, phrase, parts}] terug in volgorde van voorkomen.
export function extractTerms(input) {
  const terms = [];
  const seen = new Set();
  const add = (t) => {
    const key = t.term;
    if (!seen.has(key)) { seen.add(key); terms.push(t); }
  };

  // 1. Expliciete zinsdelen tussen aanhalingstekens.
  let rest = input.replace(/["“”]([^"“”]{2,80})["“”]/g, (_, p) => {
    add({ term: normalize(p.trim()), phrase: true });
    return " ";
  });

  // 2. Namen van Kamerleden na "het lid"/"de leden" weghalen (Van Eijk, Stultiens, ...).
  rest = rest.replace(/\b(lid|leden|kamerlid|kamerleden)\s+((?:[Vv]an|[Dd]e|[Dd]er|[Dd]en|[Tt]er|[Tt]en|'t)\s+)*\p{Lu}[\p{L}\-']+(\s*(?:,|en)\s*((?:[Vv]an|[Dd]e|[Dd]er|[Dd]en)\s+)*\p{Lu}[\p{L}\-']+)*/gu, " ");

  const raw = rest.match(TOKEN_RE) || [];
  const kept = []; // [{w, idx}]
  raw.forEach((orig, idx) => {
    const w = normalize(orig);
    const parts = w.split("-");
    if (PARTIES.has(w) || parts.every((p) => PARTIES.has(p) || p === "fractie")) return;
    if (/-fractie$/.test(w)) return;
    if (STOPWORDS.has(w) || FILLER.has(w)) return;
    const isNum = /^\d+$/.test(w);
    if (isNum && !(w.length === 4 && +w > 1990 && +w < 2100)) return; // alleen jaartallen
    if (!isNum && w.length < 3) return;
    kept.push({ w, idx });
  });

  kept.forEach(({ w }) => add({ term: w, phrase: false }));

  // 3. Samenstellingen: "realisatie gedrag" -> "realisatiegedrag".
  for (let i = 0; i + 1 < kept.length; i++) {
    const a = kept[i], b = kept[i + 1];
    if (b.idx === a.idx + 1 && /^\p{L}+$/u.test(a.w) && /^\p{L}+$/u.test(b.w)) {
      add({ term: a.w + b.w, phrase: false, compoundOf: [a.w, b.w] });
    }
  }
  return applySynonyms(terms, normalize(input));
}

// Koppel synoniemen aan termen en voeg termen samen die hetzelfde begrip zijn.
export function applySynonyms(terms, normInput = "") {
  const out = [];
  const groupsUsed = new Map(); // groep-index -> term
  for (const t of terms) {
    const gi = SYNONIEMEN.findIndex((g) => g.includes(t.term));
    if (gi < 0) { out.push(t); continue; }
    if (groupsUsed.has(gi)) continue; // al opgenomen als variant
    const nt = { ...t, variants: [...new Set([t.term, ...SYNONIEMEN[gi]])] };
    groupsUsed.set(gi, nt);
    out.push(nt);
  }
  // Begrippen van meerdere woorden die letterlijk in de vraag staan ("box 3",
  // "Wet financieel toezicht"). De losse woorden daarvan vervallen dan.
  const padded = " " + (normInput.match(TOKEN_RE) || []).join(" ") + " ";
  const covered = new Set();
  SYNONIEMEN.forEach((g, gi) => {
    const hits = g.filter((v) => v.includes(" ") && padded.includes(" " + v + " "));
    if (!hits.length) return;
    hits.forEach((h) => h.split(" ").forEach((w) => covered.add(w)));
    if (!groupsUsed.has(gi)) {
      out.push({ term: hits[0], phrase: true, variants: [...g] });
      groupsUsed.set(gi, true);
    }
  });
  return out.filter((t) => {
    if (t.variants || t.phrase) return true;
    if (covered.has(t.term)) return false;
    if (t.compoundOf && t.compoundOf.some((w) => covered.has(w))) return false;
    return true;
  });
}

export function variantsOf(t) {
  return t.variants && t.variants.length ? t.variants : [t.term];
}

// ---------------------------------------------------------------------------
// SRU-zoekdienst
// ---------------------------------------------------------------------------

export function buildBaseQuery({ mode = "", types = ["aanhangsel", "kamerstuk"], subject = "belasting", themes = [], fromDate = "2018-01-01", toDate = "", dossiers = [] } = {}) {
  const parts = ["c.product-area==officielepublicaties"];
  if (MODES[mode]?.cql) {
    parts.push(MODES[mode].cql);
  } else {
    const typeCql = (MODES[mode]?.types || types).map((t) => DOC_TYPES[t]?.cql).filter(Boolean);
    if (typeCql.length) parts.push("(" + typeCql.join(" OR ") + ")");
  }
  const dos = dossiers.map((d) => String(d).replace(/\D/g, "")).filter(Boolean);
  if (dos.length) {
    // Zoeken binnen dossiers: alle stukken van die dossiers, ongeacht het
    // onderwerp-label (sneller, en er valt niets weg).
    parts.push("(" + dos.map((d) => `w.dossiernummer==${d}`).join(" OR ") + ")");
  } else {
    const subj = SUBJECTS[subject]?.cql;
    // Recente, nog "onopgemaakte" stukken hebben nog geen onderwerp-label; die
    // nemen we altijd mee (de zoektermen filteren ze verder).
    if (subj) parts.push(`(${subj} OR w.documentstatus=="Onopgemaakt")`);
    // Arbeid en Vermogen: het stuk moet over minstens één van de onderwerpen gaan.
    if (SUBJECTS[subject]?.themes) {
      parts.push("(" + termsOf(themes).map((t) => `cql.textAndIndexes="${t}"`).join(" OR ") + ")");
    }
  }
  if (fromDate) parts.push(`dt.date>=${fromDate}`);
  if (toDate) parts.push(`dt.date<=${toDate}`);
  return parts.join(" AND ");
}

function termCql(t) {
  const vs = variantsOf(t).map((v) => `cql.textAndIndexes="${v.replace(/"/g, "")}"`);
  return vs.length === 1 ? vs[0] : "(" + vs.join(" OR ") + ")";
}

async function fetchOnce(fetchFn, url, timeout = TIMEOUT_MS, init = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetchFn(url, { ...init, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  } finally {
    clearTimeout(timer);
  }
}

// Eén keer opnieuw proberen bij een haperende verbinding. Na een time-out niet
// opnieuw proberen: dan reageert de server niet en kost wachten alleen tijd.
async function fetchWithTimeout(fetchFn, url, timeout = TIMEOUT_MS, init = {}) {
  try {
    return await fetchOnce(fetchFn, url, timeout, init);
  } catch (e) {
    if (e.name === "AbortError") throw e;
    await new Promise((r) => setTimeout(r, 800));
    return fetchOnce(fetchFn, url, timeout, init);
  }
}

const sruCache = new Map(); // zoekopdracht -> { t, value }
const SRU_TTL = 10 * 60 * 1000;
async function sru(fetchFn, query, maximumRecords = 0, startRecord = 1) {
  const key = `${maximumRecords}|${startRecord}|${query}`;
  const hit = sruCache.get(key);
  if (hit && Date.now() - hit.t < SRU_TTL) return hit.value;
  const value = await sruFetch(fetchFn, query, maximumRecords, startRecord);
  sruCache.set(key, { t: Date.now(), value });
  if (sruCache.size > 500) sruCache.delete(sruCache.keys().next().value);
  return value;
}

async function sruFetch(fetchFn, query, maximumRecords, startRecord) {
  const params = new URLSearchParams({
    query,
    maximumRecords: String(maximumRecords),
    startRecord: String(startRecord),
    httpAccept: "application/json",
  });
  // Lange zoekopdrachten (bijv. met alle A&V-onderwerpen) passen niet in een
  // webadres; die sturen we als formulier (POST).
  const url = `${SRU_URL}?${params}`;
  const res = url.length > 1800
    ? await fetchWithTimeout(fetchFn, SRU_URL, TIMEOUT_MS, { method: "POST", body: params })
    : await fetchWithTimeout(fetchFn, url);
  if (!res.ok) throw new Error(`Zoekdienst gaf fout ${res.status}`);
  const data = await res.json();
  const r = data.searchRetrieveResponse || {};
  let recs = r.records?.record || [];
  if (!Array.isArray(recs)) recs = [recs];
  return { total: Number(r.numberOfRecords || 0), records: recs.map(parseRecord).filter(Boolean) };
}

function val(x) {
  if (x == null) return "";
  if (Array.isArray(x)) return x.map(val).join(", ");
  if (typeof x === "object") return x.$ ?? "";
  return String(x);
}

export function parseRecord(rec) {
  try {
    const gzd = rec.recordData.gzd;
    const m = gzd.originalData.meta;
    const tp = m.tpmeta || {};
    const id = m.owmskern.identifier;
    const enriched = gzd.enrichedData || {};
    const items = [].concat(enriched.itemUrl || []);
    const itemOf = (kind) => items.find((x) => x.manifestation === kind)?.$ || "";
    const xmlUrl = itemOf("xml") || (/\.xml$/.test(enriched.url || "") ? enriched.url : "");
    const pdfUrl = itemOf("pdf") || (/\.pdf$/.test(enriched.url || "") ? enriched.url : "");
    const odtUrl = itemOf("odt"); // Word-versie (opent in Word), niet bij de nieuwste stukken
    return {
      id,
      title: m.owmskern.title,
      type: val(m.owmskern.type),
      subtype: val(tp.subrubriek),
      date: m.owmsmantel.date || m.owmsmantel.issued || "",
      dossier: tp.dossiernummer ? String(tp.dossiernummer) : "",
      dossierTitle: tp.dossiertitel || "",
      ondernummer: tp.ondernummer != null ? String(tp.ondernummer) : "",
      indiener: val(tp.indiener),
      ontvanger: val(tp.ontvanger),
      vraagnummer: tp.vraagnummer || "",
      vergaderjaar: tp.vergaderjaar || "",
      creator: val(m.owmskern.creator),
      xmlUrl,
      pdfUrl,
      odtUrl,
      unformatted: tp.documentstatus === "Onopgemaakt",
      url: enriched.preferredUrl || `https://zoek.officielebekendmakingen.nl/${id}.html`,
    };
  } catch {
    return null;
  }
}

// Grote verzameldocumenten, zoals begrotingen en jaarverslagen van andere
// ministeries, bevatten bijna elk woord (en zijn vaak 5 MB).
// Ze worden alleen nog opgehaald als ze echt goed bij de vraag passen.
export function isVerzameldocument(doc) {
  const dos = doc.dossier || "";
  const title = doc.title || "";
  // Stukken van Financiën zelf (begroting, jaarverslag, Miljoenennota en bijlagen) niet.
  if (/-IX[AB]?$/i.test(dos) || /Financiën/.test(title)) return false;
  if (/^\d+-[IVXLC]+[AB]?$/i.test(dos)) return true;
  return /jaarverslag|vaststelling van de begrotingsstaten|slotwet/i.test(title);
}

// Kleine helper om met beperkte gelijktijdigheid te werken.
async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      try { out[k] = await fn(items[k], k); } catch (e) { out[k] = { error: e }; }
    }
  });
  await Promise.all(workers);
  return out;
}

function* combinations(arr, k, start = 0, prefix = []) {
  if (prefix.length === k) { yield prefix; return; }
  for (let i = start; i < arr.length; i++) yield* combinations(arr, k, i + 1, [...prefix, arr[i]]);
}

// ---------------------------------------------------------------------------
// Documenten ophalen en in passages opdelen
// ---------------------------------------------------------------------------

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function decode(s) {
  return s
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
      if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
      return ENTITIES[e] ?? m;
    });
}
function stripTags(s) {
  return decode(s.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
}

// Zet de XML van een officiële publicatie om in een lijst blokken.
export function xmlToBlocks(xml) {
  // Metadata en kop niet meenemen.
  xml = xml.replace(/<metadata>[\s\S]*?<\/metadata>/, "");
  xml = xml.replace(/<(kamervraagkop|kamerstukkop|handelingenkop)[\s\S]*?<\/\1>/g, "");
  xml = xml.replace(/<noot\b[\s\S]*?<\/noot>/g, ""); // voetnoten
  const blocks = [];
  let ctx = null; // "vraag" | "antwoord" | "mededeling"
  const re = /<(vraag|antwoord|mededeling)\b[^>]*>|<\/(vraag|antwoord|mededeling)>|<(tussenkop|kop|titel|al|kamervraagomschrijving|spreker)\b[^>]*>([\s\S]*?)<\/\3>/g;
  let m;
  while ((m = re.exec(xml))) {
    if (m[1]) { ctx = m[1]; continue; }
    if (m[2]) { ctx = null; continue; }
    const tag = m[3];
    let text = stripTags(m[4]);
    if (!text) continue;
    if (tag === "spreker") {
      const pol = /<politiek>([\s\S]*?)<\/politiek>/.exec(m[4]);
      const name = stripTags(m[4].replace(/<politiek>[\s\S]*?<\/politiek>/, ""));
      blocks.push({ kind: "spreker", text: pol ? `${name} (${stripTags(pol[1])})` : name, role: pol ? "kamerlid" : "", ctx });
      continue;
    }
    const kind = tag === "al" ? "al" : tag === "kamervraagomschrijving" ? "omschrijving" : "kop";
    blocks.push({ kind, text, ctx });
  }
  return blocks;
}

const QUESTION_START = /^(de leden (van )?de?\s*|deze leden|het lid|de leden der|ook de leden|tevens vragen|daarnaast vragen|voorts vragen|verder vragen)/i;

// Verslagen bij een wetsvoorstel bevatten alleen vragen van de Kamer, geen
// antwoorden. Dat geldt ook voor het (voorlopig, nader, tweede) verslag van de
// Eerste Kamer. Een "verslag van een schriftelijk overleg" bevat wel antwoorden.
export function isQuestionsOnly(doc) {
  if (/^Verslag \(initiatief\)wetsvoorstel|lijst van vragen$/i.test(doc.subtype || "")) return true;
  const kind = ((doc.title || "").split(/\s*;\s*/)[1] || "").trim();
  return /^((voorlopig|nader voorlopig|nader|tweede|tweede nader|derde|vierde|eind)\s*)?verslag$/i.test(kind);
}

// Voetnoot met de samenstelling van de commissie (in PDF's van verslagen).
const NOISE = /^\d*\s*Samenstelling:/;

// Sprekerregel in een debat, bijv. "Staatssecretaris Eerenberg:" of
// "De heer Van Rooijen (50PLUS): Voorzitter. …" (in PDF's staat de tekst er soms achter).
const SPEAKER = /^((?:De heer|Mevrouw|De voorzitter|Voorzitter|Staatssecretaris|Minister(?:-president)?)\b[^:.?!]{0,90}):\s*([\s\S]*)$/;
export function speakerRole(label) {
  if (/^(staatssecretaris|minister)/i.test(label)) return "bewindspersoon";
  if (/voorzitter/i.test(label)) return "voorzitter";
  if (/\([^)]+\)\s*$/.test(label)) return "kamerlid";
  return "";
}

// Deel een document op in passages van behapbare grootte.
export function blocksToPassages(blocks, doc) {
  const passages = [];
  const isAanhangsel = /Aanhangsel/.test(doc.type);
  let heading = "";

  if (isAanhangsel) {
    // Elke vraag met het bijbehorende antwoord vormt één passage.
    let cur = null;
    const intro = blocks.filter((b) => b.kind === "omschrijving").map((b) => b.text).join(" ");
    for (const b of blocks) {
      if (b.ctx === "vraag") {
        if (!cur || cur.answer.length) { cur && passages.push(cur); cur = { question: [], answer: [] }; }
        cur.question.push(b.text);
      } else if (b.ctx === "antwoord") {
        if (!cur) cur = { question: [], answer: [] };
        cur.answer.push(b.text);
      }
    }
    if (cur) passages.push(cur);
    const out = passages.map((p, i) => ({
      heading: p.question[0]?.match(/^(Vraag [\d\s,en-]+)/)?.[1] || `Vraag ${i + 1}`,
      question: p.question.filter((t) => !/^Vraag [\d\s,en-]+$/.test(t)).join("\n"),
      answer: p.answer.filter((t) => !/^Antwoord [\d\s,en-]+$/.test(t)).join("\n"),
    }));
    if (!out.length && intro) out.push({ heading: "", question: "", answer: blocks.filter((b) => b.kind === "al").map((b) => b.text).join("\n") });
    return out.map((p) => ({ ...p, intro }));
  }

  // Overige stukken: groepeer alinea's per kopje; begin een nieuwe passage bij
  // "De leden van de ...-fractie vragen" (verslagen/nota's) of als het te lang wordt.
  // Debatten: een nieuwe passage bij elke spreker; de spreker wordt de kop.
  const isDebate = /^Handeling/.test(doc.type);
  let cur = [];
  let curLen = 0;
  let speaker = "", role = "";
  const flush = () => {
    if (!cur.length) return;
    passages.push({ heading: isDebate && speaker ? speaker : heading, text: cur.join("\n"), role: isDebate ? role : "" });
    cur = []; curLen = 0;
  };
  for (let b of blocks) {
    if (b.kind === "kop") { flush(); heading = b.text; continue; }
    if (b.kind === "omschrijving" || NOISE.test(b.text)) continue;
    if (b.kind === "spreker") {
      flush();
      if (isDebate) { speaker = b.text; role = b.role || ""; } else { cur.push(b.text + ":"); curLen += b.text.length; }
      continue;
    }
    if (isDebate) {
      const sm = SPEAKER.exec(b.text);
      if (sm && b.text.length - sm[2].length < 110 && sm[1].split(/\s+/).length <= 8) {
        flush();
        speaker = sm[1].trim();
        role = speakerRole(speaker) || role;
        if (!sm[2].trim()) continue;
        b = { ...b, text: sm[2].trim() };
      }
    }
    const startsQuestion = !isDebate && QUESTION_START.test(b.text) && curLen > 0;
    if (startsQuestion || curLen + b.text.length > 1600) flush();
    cur.push(b.text);
    curLen += b.text.length;
  }
  flush();
  // Kleine restpassages samenvoegen met de vorige.
  const merged = [];
  for (const p of passages) {
    const last = merged[merged.length - 1];
    if (last && last.heading === p.heading && p.text.length < 200 && last.text.length < 1800) last.text += "\n" + p.text;
    else merged.push(p);
  }
  if (isDebate) return merged.map((p) => ({ heading: p.heading, question: "", answer: p.text, role: p.role }));
  // Een verslag bij een wetsvoorstel bevat alleen vragen van de Kamer.
  if (isQuestionsOnly(doc)) return merged.map((p) => ({ heading: p.heading, question: p.text, answer: "", questionsOnly: true }));
  return merged.map((p) => {
    // Splits "vraag" en "antwoord" als de passage begint met een vraag van leden.
    const lines = p.text.split("\n");
    if (QUESTION_START.test(lines[0]) && lines.length > 1) {
      return { heading: p.heading, question: lines[0], answer: lines.slice(1).join("\n") };
    }
    if (QUESTION_START.test(lines[0])) {
      const qa = splitQuestionAnswer(lines[0]);
      if (qa) return { heading: p.heading, question: qa.question, answer: qa.answer };
    }
    return { heading: p.heading, question: "", answer: p.text };
  });
}

// In PDF's staan vraag en antwoord soms in één alinea. Neem de openingszinnen
// waarin de leden iets vragen of constateren als vraag, de rest als antwoord.
const ASKING = /\b(vragen|vraagt|vroegen|willen|wensen|constateren|lezen|merken|verzoeken|verwijzen|wijzen|leden|zij|deze leden)\b/i;
export function splitQuestionAnswer(text) {
  const sentences = text.split(/(?<=[.?!])\s+(?=[A-Z«“"])/);
  let k = 0;
  while (k < sentences.length && (k === 0 || ASKING.test(sentences[k].split(" ").slice(0, 6).join(" ")))) k++;
  if (k === 0 || k >= sentences.length) return null;
  return { question: sentences.slice(0, k).join(" "), answer: sentences.slice(k).join(" ") };
}

// ---------------------------------------------------------------------------
// Rangschikken
// ---------------------------------------------------------------------------

function idf(df, N) {
  return Math.log(1 + (N - df + 0.5) / (df + 0.5));
}

// De zoektermen één keer voorbereiden: losse woorden als stam, woordcombinaties
// als zoekstring.
function prepareTerms(terms) {
  return terms.map((t) => {
    const stems = [], phrases = [];
    for (const v of variantsOf(t)) {
      const vt = tokenize(v);
      if (vt.length > 1) phrases.push(" " + vt.join(" ") + " ");
      else if (vt.length === 1) stems.push(stem(vt[0]));
    }
    return { stems, phrases };
  });
}

// Tel per zoekterm hoe vaak hij in de passage voorkomt. Gebeurt één keer per
// passage; scoren kan daarna snel en vaak (voor tussentijdse resultaten).
function analyzePassage(p, prepared) {
  const toks = tokenize(`${p.heading} ${p.question} ${p.answer}`);
  const counts = new Map();
  for (const w of toks) { const st = stem(w); counts.set(st, (counts.get(st) || 0) + 1); }
  let joined = null;
  const tfs = prepared.map(({ stems, phrases }) => {
    let tf = 0;
    for (const st of stems) tf += counts.get(st) || 0;
    if (phrases.length) {
      joined ??= " " + toks.join(" ") + " ";
      for (const needle of phrases) { let i = -1; while ((i = joined.indexOf(needle, i + 1)) !== -1) tf++; }
    }
    return tf;
  });
  return { len: toks.length || 1, tfs };
}

function scoreOne(p, terms, avgLen) {
  const k1 = 1.2, b = 0.6;
  let score = 0;
  const matched = [];
  p.tfs.forEach((tf, k) => {
    if (!tf) return;
    matched.push(terms[k].term);
    score += terms[k].idf * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * p.len / avgLen));
  });
  // Passages die meerdere zoektermen bevatten krijgen extra gewicht.
  const coverage = matched.length / Math.max(1, terms.length);
  score *= 0.5 + coverage;
  if (p.answer && p.question) score *= 1.15; // vraag + antwoord is het meest bruikbaar
  if (p.questionsOnly) score *= 0.6;         // alleen een vraag, geen antwoord
  if (p.role === "bewindspersoon") score *= 1.15;   // in een debat: het antwoord van het kabinet
  else if (p.role === "kamerlid") score *= 0.8;
  else if (p.role === "voorzitter") score *= 0.3;   // vooral procedure
  p.score = score;
  p.matched = matched;
}

// Toezeggingen herkennen. "gedaan": de bewindspersoon of het kabinet doet of
// noemt een toezegging. "gevraagd": een Kamerlid vraagt erom.
const TZ_GEDAAN = /\b(ik zeg\b[^.?!]{0,60}\btoe\b|zeg ik\b[^.?!]{0,40}\btoe\b|dat zeg ik toe|kan ik toezeggen|ik kan\b[^.?!]{0,30}\btoezeggen|(?:die|deze|de|een) toezegging (?:doe|geef) ik|ik doe (?:die|deze|de|een) toezegging|heb ik\b[^.?!]{0,40}\btoegezegd|(?:is|zijn|werd|werden) toegezegd|zoals toegezegd|toezegging(?:en)? (?:gedaan|nagekomen|afgedaan))/i;
const TZ_WOORD = /\b(toezegging(?:en)?|toezeggen|toegezegd)\b/i;
export function toezeggingSoort(p) {
  const text = `${p.question || ""} ${p.answer || ""}`;
  if (!TZ_WOORD.test(text) && !TZ_GEDAAN.test(text)) return null;
  const kamer = p.role === "kamerlid" || p.questionsOnly;
  if (kamer) return "gevraagd";
  if (p.role === "voorzitter") return null;
  return TZ_GEDAAN.test(text) || TZ_WOORD.test(text) ? "gedaan" : null;
}

// Hoe goed past een losse tekst (bijv. een toezegging) bij de zoektermen?
export function termHits(text, terms) {
  const { tfs } = analyzePassage({ heading: "", question: "", answer: text }, prepareTerms(terms));
  let score = 0, n = 0;
  tfs.forEach((tf, k) => { if (tf) { n++; score += terms[k].idf || 1; } });
  return { n, score };
}

export function scorePassages(passages, terms, avgLen) {
  const prepared = prepareTerms(terms);
  for (const p of passages) {
    Object.assign(p, analyzePassage(p, prepared));
    scoreOne(p, terms, avgLen);
  }
  return passages;
}

// Herken (vrijwel) identieke antwoordteksten, bijv. in de nota aan de Tweede
// Kamer en later in de memorie van antwoord aan de Eerste Kamer.
function dedupeKey(p) {
  const t = tokenize(p.answer || p.question).join(" ");
  return t.length > 160 ? t.slice(0, 300) : null;
}

// ---------------------------------------------------------------------------
// Hoofdfunctie
// ---------------------------------------------------------------------------

/**
 * Zoek passages in Kamerstukken die passen bij een vraag of steekwoorden.
 * @param {string} input  Kamervraag of steekwoorden
 * @param {object} opts   {types, subject, themes, fromDate, toDate, dossiers, maxDocs, maxPassages,
 *                         fetchFn, onProgress, onPartial, terms, pdfToText, debug}
 *   onPartial(res) wordt tussentijds aangeroepen met de beste passages tot nu toe,
 *   zodat de eerste resultaten al te zien zijn terwijl er nog documenten binnenkomen.
 */
export async function search(input, opts = {}) {
  const fetchFn = opts.fetchFn || ((...a) => fetch(...a));
  const progress = opts.onProgress || (() => {});
  const base = buildBaseQuery(opts);
  const maxDocs = opts.maxDocs || 30;

  // 1. Zoektermen bepalen en per term tellen hoe vaak hij voorkomt.
  let terms = opts.terms || extractTerms(input);
  if (!terms.length) throw new Error("Geen bruikbare zoektermen gevonden. Probeer andere woorden.");
  progress("Zoektermen wegen…");
  const totalRes = await sru(fetchFn, base, 0);
  const N = Math.max(1, totalRes.total);
  const dfs = await pool(terms, 8, (t) => sru(fetchFn, `${base} AND ${termCql(t)}`, 0).then((r) => r.total));
  terms = terms.map((t, i) => ({ ...t, df: typeof dfs[i] === "number" ? dfs[i] : 0 }));

  // Samenstelling gevonden? Dan de losse delen minder zwaar laten wegen.
  for (const t of terms) {
    if (t.compoundOf && t.df > 0) {
      for (const part of t.compoundOf) {
        const p = terms.find((x) => x.term === part);
        if (p) p.weak = true;
      }
    }
  }
  const allTerms = terms;
  terms = terms.filter((t) => t.df > 0);
  // Heel zeldzame woorden (bijv. Engelse termen) niet laten overheersen.
  // (werkt ook bij een klein aantal stukken, bijv. met een dossierfilter)
  const floorDf = Math.min(15, N * 0.01);
  for (const t of terms) t.idf = idf(Math.max(t.df, floorDf), N) * (t.weak ? 0.5 : 1);
  if (!terms.length) {
    const e = new Error("Geen van de zoektermen komt voor in de geselecteerde stukken.");
    e.allTerms = allTerms;
    throw e;
  }

  // 2. Kandidaat-documenten zoeken. Per document houden we bij welke
  //    zoektermen er zeker in voorkomen; de som van hun gewicht bepaalt welke
  //    documenten we daarna helemaal ophalen.
  progress("Documenten zoeken…");
  const selective = terms.filter((t) => t.df < 0.4 * N).sort((a, b) => b.idf - a.idf);
  const pickFrom = selective.length ? selective : [...terms].sort((a, b) => b.idf - a.idf);
  const rare = pickFrom.filter((t) => t.df <= RARE_DF).slice(0, 6);
  // Veelvoorkomende termen: liefst de specifieke (in hooguit 15% van de stukken).
  // Combinaties van algemene woorden als "ontstaan" of "risico" leveren vooral
  // grote, weinig relevante stukken op (zoals begrotingen) en kosten veel
  // zoekvragen. Die woorden tellen bij het rangschikken van passages wel mee.
  const nonRare = pickFrom.filter((t) => t.df > RARE_DF && !t.weak);
  const common = nonRare.filter((t) => t.df <= 0.15 * N).slice(0, 4);
  const minCommon = Math.min(rare.length ? 2 : 3, nonRare.length);
  for (const t of nonRare) if (common.length < minCommon && !common.includes(t)) common.push(t);

  const docs = new Map(); // id -> doc
  const known = new Map(); // id -> Set(term)
  const note = (r, ts) => {
    if (!r || r.error) return;
    for (const doc of r.records) {
      docs.set(doc.id, doc);
      if (!known.has(doc.id)) known.set(doc.id, new Set());
      ts.forEach((t) => known.get(doc.id).add(t));
    }
  };
  const jobs = [];
  // a. Zeldzame termen: alle documenten ophalen.
  for (const r of rare) jobs.push({ q: termCql(r), max: r.df, ts: [r] });
  // b. Zeldzame x veelvoorkomende term: welke veelvoorkomende termen staan ook in die documenten?
  for (const r of rare.filter((t) => !t.weak).slice(0, 2)) {
    for (const c of common) jobs.push({ q: `${termCql(r)} AND ${termCql(c)}`, max: r.df, ts: [r, c] });
  }
  // c. Combinaties van veelvoorkomende termen (alle, dan steeds één minder).
  const minLevel = rare.length ? 2 : 1;
  for (let level = common.length; level >= minLevel; level--) {
    const combos = [...combinations(common, level)]
      .map((c) => ({ c, w: c.reduce((s, t) => s + t.idf, 0) }))
      .sort((a, b) => b.w - a.w)
      .slice(0, 4);
    for (const { c } of combos) jobs.push({ q: c.map(termCql).join(" AND "), max: 30, ts: c });
  }
  const results = await pool(jobs, 6, (j) => sru(fetchFn, `${base} AND ${j.q}`, j.max));
  results.forEach((r, i) => note(r, jobs[i].ts));

  const cappedIdf = (t) => Math.min(t.idf, idf(Math.min(5, N * 0.005), N));
  const candidates = new Map();
  for (const [id, ts] of known) {
    const doc = docs.get(id);
    let qscore = [...ts].reduce((s, t) => s + cappedIdf(t), 0);
    if (isVerzameldocument(doc)) qscore *= 0.4;
    candidates.set(id, { doc, qscore });
  }

  // Hetzelfde stuk kan als opgemaakte én als onopgemaakte versie bestaan:
  // houd dan de opgemaakte versie.
  const keyOf = (d) => (d.dossier && d.ondernummer ? `kst-${d.dossier}-${d.ondernummer}` : d.vraagnummer ? `ah-${d.vraagnummer}` : d.id);
  const byKey = new Map();
  for (const c of candidates.values()) {
    if (!c.doc.xmlUrl && !(c.doc.pdfUrl && opts.pdfToText)) continue; // geen leesbare tekst
    const k = keyOf(c.doc);
    const prev = byKey.get(k);
    if (!prev || (prev.doc.unformatted && !c.doc.unformatted)) byKey.set(k, { ...c, qscore: Math.max(c.qscore, prev?.qscore || 0) });
  }
  let ranked = [...byKey.values()]
    .sort((a, b) => b.qscore - a.qscore || b.doc.date.localeCompare(a.doc.date))
    .slice(0, maxDocs);

  // 3. Teksten ophalen en in passages opdelen. Elke passage wordt bij binnenkomst
  // één keer geanalyseerd; passages zonder zoekterm vallen meteen af.
  // Reageert de documentendatabank niet (eerste pogingen mislukken allemaal),
  // stop dan meteen in plaats van alle documenten af te wachten.
  const prepared = prepareTerms(terms);
  const kept = [];
  let sumLen = 0, nPass = 0;
  let done = 0, ok = 0, bad = 0;
  const giveUp = () => ok === 0 && bad >= 4;
  const year = new Date().getFullYear();

  function rank() {
    const avgLen = sumLen / Math.max(1, nPass) || 200;
    for (const p of kept) {
      scoreOne(p, terms, avgLen);
      // Recentere stukken licht laten voorgaan.
      const y = parseInt(p.doc.date.slice(0, 4), 10) || year;
      p.score *= 1 + Math.max(0, 0.15 - 0.03 * (year - y));
    }
    const sorted = [...kept].sort((a, b) => b.score - a.score || a.order - b.order || a.index - b.index);
    const perDoc = new Map();
    const top = [];
    const seenText = new Map(); // zelfde antwoord in meerdere stukken -> één keer tonen
    for (const p of sorted) {
      if (p.score <= 0) break;
      if (p.sig === undefined) p.sig = dedupeKey(p);
      if (p.sig && seenText.has(p.sig)) {
        const first = seenText.get(p.sig);
        if (first.doc.id !== p.doc.id && !first.alsoIn.some((d) => d.id === p.doc.id)) first.alsoIn.push(p.doc);
        continue;
      }
      p.alsoIn = [];
      if (p.sig) seenText.set(p.sig, p);
      const n = perDoc.get(p.doc.id) || 0;
      if (n >= 3) continue;
      perDoc.set(p.doc.id, n + 1);
      top.push(p);
      if (top.length >= (opts.maxPassages || 30)) break;
    }
    return top;
  }

  // Tussentijdse resultaten: zodra de meest kansrijke stukken (de eerste vier
  // op de lijst) binnen zijn, of de helft, of na 6 seconden. Daarna hooguit om
  // de twee seconden.
  const tFetch = Date.now();
  const settled = new Array(ranked.length).fill(false);
  const firstK = Math.min(4, ranked.length);
  let lastPartial = 0;
  function maybePartial() {
    if (!opts.onPartial || !kept.length || done >= ranked.length) return;
    if (!lastPartial) {
      const topIn = settled.slice(0, firstK).every(Boolean);
      if (!topIn && done < ranked.length / 2 && Date.now() - tFetch < 6000) return;
    } else if (Date.now() - lastPartial < 2000) return;
    lastPartial = Date.now();
    opts.onPartial({ terms, allTerms, total: N, passages: rank(), docsDone: done, docsTotal: ranked.length, partial: true });
  }

  progress(`Teksten ophalen (0/${ranked.length})…`);
  const texts = await pool(ranked, 6, async ({ doc, qscore }, order) => {
    try {
      if (giveUp()) throw new Error("overgeslagen");
      let blocks;
      try {
        blocks = await fetchBlocks(doc);
        ok++;
      } catch (e) {
        bad++;
        throw e;
      }
      blocksToPassages(blocks, doc).forEach((p, index) => {
        const a = analyzePassage(p, prepared);
        sumLen += a.len;
        nPass++;
        if (a.tfs.some(Boolean)) kept.push({ ...p, ...a, doc, docScore: qscore, index, order });
      });
      progress(`Teksten ophalen (${++done}/${ranked.length})…`);
      return opts.debug ? blocks : true;
    } finally {
      settled[order] = true;
      maybePartial();
    }
  });
  // Kamerstukken veranderen niet meer: een eerder opgehaald stuk komt uit de
  // cache van de browser (opts.docCache), zonder downloaden.
  async function fetchBlocks(doc) {
    const url = doc.xmlUrl || doc.pdfUrl;
    const cached = opts.docCache ? await opts.docCache.get(url).catch(() => null) : null;
    if (cached) return cached;
    let blocks;
    if (doc.xmlUrl) {
      const res = await fetchWithTimeout(fetchFn, doc.xmlUrl, DOC_TIMEOUT_MS);
      blocks = xmlToBlocks(await res.text());
    } else {
      const res = await fetchWithTimeout(fetchFn, doc.pdfUrl, DOC_TIMEOUT_MS);
      const paras = await opts.pdfToText(new Uint8Array(await res.arrayBuffer()), doc.pdfUrl);
      blocks = paras.map((text) => ({ kind: /^\d+(\.\d+)*\.?\s+\S/.test(text) && text.length < 120 ? "kop" : "al", text, ctx: null }));
    }
    opts.docCache?.set(url, blocks).catch(() => {});
    return blocks;
  }

  const failed = texts.filter((t) => t?.error).length;
  progress("Passages rangschikken…");
  const top = rank();
  return { terms, allTerms, total: N, candidates: ranked.map((r) => r.doc), passages: top, failed, docsUnavailable: ranked.length > 0 && ok === 0, ...(opts.debug ? { all: kept, texts } : {}) };
}
