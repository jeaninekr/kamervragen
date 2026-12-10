// Notities: eigen aantekeningen en (concept)antwoorden per vraag.
// Alles wordt alleen in deze browser op deze computer bewaard (localStorage).
// Er gaat niets naar GitHub, naar officielebekendmakingen.nl of naar collega's.

const KEY = "kz-notes";
const ACTIVE_KEY = "kz-note-active";

export const TEMPLATES = {
  leeg: "",
  qa: "[Kamerlid] ([partij])\n\nQ: \n\nA:\n- \n\nBij doorvragen\n- \n",
  schriftelijk: "Vraag:\n\n\nAntwoord:\n\n\nBronnen:\n- \n",
};

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function when(ts) {
  const d = new Date(ts);
  const today = new Date().toDateString() === d.toDateString();
  const time = d.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
  return today ? `vandaag ${time}` : `${d.toLocaleDateString("nl-NL", { day: "numeric", month: "short" })} ${time}`;
}

function download(name, text, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function initNotes({ toast = () => {}, onCount = () => {} } = {}) {
  const els = {
    list: $("#note-list"), filter: $("#note-filter"), newBtn: $("#note-new"), template: $("#note-template"),
    empty: $("#note-empty"), form: $("#note-form"), title: $("#note-title"), body: $("#note-body"),
    saved: $("#note-saved"), copy: $("#note-copy"), del: $("#note-delete"), warn: $("#note-warn"),
    download: $("#notes-download"), backup: $("#notes-backup"), restore: $("#notes-restore"),
  };

  let notes = [];
  let activeId = null;
  let storageOk = true;
  try {
    notes = JSON.parse(localStorage.getItem(KEY) || "[]");
    if (!Array.isArray(notes)) notes = [];
    activeId = localStorage.getItem(ACTIVE_KEY);
  } catch {
    storageOk = false;
  }

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(notes));
      if (activeId) localStorage.setItem(ACTIVE_KEY, activeId);
      storageOk = true;
    } catch {
      storageOk = false;
    }
    els.warn.hidden = storageOk;
    onCount(notes.length);
    return storageOk;
  }

  const active = () => notes.find((n) => n.id === activeId) || null;
  const sorted = () => [...notes].sort((a, b) => b.updated - a.updated);

  function renderList() {
    const f = els.filter.value.trim().toLowerCase();
    const list = sorted().filter((n) => !f || `${n.title}\n${n.body}`.toLowerCase().includes(f));
    els.list.innerHTML = list.length
      ? list.map((n) => `<li><button type="button" data-id="${esc(n.id)}" class="${n.id === activeId ? "active" : ""}">
          ${esc(n.title.trim() || "(zonder titel)")}<span class="when">${esc(when(n.updated))}</span></button></li>`).join("")
      : `<li class="muted small">${notes.length ? "Geen notities gevonden." : "Nog geen notities."}</li>`;
  }

  function renderEditor() {
    const n = active();
    els.empty.hidden = !!n;
    els.form.hidden = !n;
    if (!n) return;
    if (els.title.value !== n.title) els.title.value = n.title;
    if (els.body.value !== n.body) els.body.value = n.body;
    els.saved.textContent = `Opgeslagen ${when(n.updated)}`;
  }

  function render() {
    renderList();
    renderEditor();
    els.warn.hidden = storageOk;
    onCount(notes.length);
  }

  function open(id) {
    activeId = id;
    try { localStorage.setItem(ACTIVE_KEY, id); } catch { /* geen opslag */ }
    render();
  }

  function create({ title = "", body = "" } = {}) {
    const now = Date.now();
    const n = { id: newId(), title, body, created: now, updated: now };
    notes.push(n);
    activeId = n.id;
    persist();
    render();
    return n;
  }

  // Tekst toevoegen aan notitie `id`. Bestaat die niet (meer), dan komt er een
  // nieuwe notitie met `title` en `intro`. Stukken die er al in staan (herkend
  // aan `key`) worden niet nog een keer toegevoegd.
  function append(texts, { id = null, title = "", intro = "" } = {}) {
    let n = (id && notes.find((x) => x.id === id)) || null;
    if (!n) n = create({ title, body: intro });
    let added = 0;
    for (const { text, key } of texts) {
      if (key && n.body.includes(key)) continue;
      n.body = (n.body.trimEnd() ? n.body.trimEnd() + "\n\n" : "") + text.trim() + "\n";
      added++;
    }
    n.updated = Date.now();
    activeId = n.id;
    persist();
    render();
    return { note: n, added };
  }

  function exists(id) {
    return !!(id && notes.some((n) => n.id === id));
  }

  // Automatisch opslaan tijdens het typen.
  let timer = null;
  function onEdit() {
    const n = active();
    if (!n) return;
    n.title = els.title.value;
    n.body = els.body.value;
    n.updated = Date.now();
    els.saved.textContent = "Opslaan…";
    renderList();
    clearTimeout(timer);
    timer = setTimeout(() => {
      els.saved.textContent = persist() ? `Opgeslagen ${when(n.updated)}` : "Niet opgeslagen";
      renderList();
    }, 400);
  }
  els.title.addEventListener("input", onEdit);
  els.body.addEventListener("input", onEdit);

  els.list.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-id]");
    if (b) open(b.dataset.id);
  });
  els.filter.addEventListener("input", renderList);
  els.newBtn.addEventListener("click", () => {
    create({ body: TEMPLATES[els.template.value] || "" });
    (els.title.value ? els.body : els.title).focus();
  });
  els.copy.addEventListener("click", async () => {
    const n = active();
    if (!n) return;
    const text = [n.title.trim(), n.body.trim()].filter(Boolean).join("\n\n");
    try { await navigator.clipboard.writeText(text); toast("Notitie gekopieerd"); }
    catch { els.body.select(); document.execCommand("copy"); toast("Notitie gekopieerd"); }
  });
  els.del.addEventListener("click", () => {
    const n = active();
    if (!n || !confirm(`Notitie "${n.title.trim() || "(zonder titel)"}" verwijderen? Dit kan niet ongedaan worden gemaakt.`)) return;
    notes = notes.filter((x) => x.id !== n.id);
    activeId = sorted()[0]?.id || null;
    persist();
    render();
    toast("Notitie verwijderd");
  });

  const stamp = () => new Date().toISOString().slice(0, 10);
  els.download.addEventListener("click", () => {
    if (!notes.length) return toast("Er zijn nog geen notities");
    const text = sorted().map((n) => `==== ${n.title.trim() || "(zonder titel)"} ====\nLaatst gewijzigd: ${new Date(n.updated).toLocaleString("nl-NL")}\n\n${n.body.trim()}\n`).join("\n\n");
    download(`notities-${stamp()}.txt`, text);
  });
  els.backup.addEventListener("click", () => {
    if (!notes.length) return toast("Er zijn nog geen notities");
    download(`notities-backup-${stamp()}.json`, JSON.stringify({ versie: 1, gemaakt: new Date().toISOString(), notities: notes }, null, 1), "application/json");
  });
  els.restore.addEventListener("change", async () => {
    const file = els.restore.files[0];
    els.restore.value = "";
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const incoming = (Array.isArray(data) ? data : data.notities || []).filter((n) => n && n.id && typeof n.body === "string");
      let added = 0;
      for (const n of incoming) {
        const mine = notes.find((x) => x.id === n.id);
        const clean = { id: String(n.id), title: String(n.title || ""), body: n.body, created: +n.created || Date.now(), updated: +n.updated || Date.now() };
        if (!mine) { notes.push(clean); added++; }
        else if (clean.updated > mine.updated) { Object.assign(mine, clean); added++; }
      }
      persist();
      render();
      toast(added ? `${added} notitie(s) teruggezet` : "Alle notities uit de back-up stonden er al");
    } catch {
      toast("Dit bestand is geen leesbare back-up");
    }
  });

  if (!active()) activeId = sorted()[0]?.id || null;
  render();
  return { create, append, exists, open, render, count: () => notes.length };
}
