// Toezeggingen van bewindspersonen in de Tweede Kamer, uit de open data van de
// Tweede Kamer (gegevensmagazijn.tweedekamer.nl). Alleen het ministerie van
// Financiën. Toezeggingen in de Eerste Kamer staan hier niet in; die staan in
// het toezeggingenregister op eerstekamer.nl.

import { variantsOf, termHits } from "./search.js?v=20261210b";

const API = "https://gegevensmagazijn.tweedekamer.nl/OData/v4/2.0/Toezegging";

export const toezeggingUrl = (nummer) => `https://www.tweedekamer.nl/kamerstukken/toezeggingen/detail?id=${encodeURIComponent(nummer)}`;

// Veel toezeggingen staan in hoofdletters; maak er gewone zinnen van.
function leesbaar(s = "") {
  const t = String(s).trim();
  if (t.length > 20 && t === t.toUpperCase()) {
    const low = t.toLowerCase();
    return low.charAt(0).toUpperCase() + low.slice(1).replace(/([.?!]\s+)(\p{Ll})/gu, (m, p, c) => p + c.toUpperCase());
  }
  return t;
}

/**
 * Zoek toezeggingen die passen bij de gewogen zoektermen van een zoekopdracht.
 * Geeft een lijst terug, de best passende eerst.
 */
export async function zoekToezeggingen(terms, { fetchFn = (...a) => fetch(...a), max = 60 } = {}) {
  // Alleen op de specifieke zoektermen zoeken: met algemene woorden (bijv.
  // "dekking") komen er vooral toezeggingen die nergens over gaan.
  const ranked = terms.filter((t) => t.df > 0 && !t.weak).sort((a, b) => b.idf - a.idf);
  let pick = ranked.filter((t) => t.idf >= 1.9).slice(0, 3); // hooguit in ~15% van de stukken
  if (!pick.length) pick = ranked.slice(0, 2);
  const words = [...new Set(pick.flatMap((t) => variantsOf(t)))].filter((w) => w.length >= 3).slice(0, 12);
  if (!words.length) return [];
  const cond = words.map((w) => `contains(Tekst,'${w.replace(/'/g, "''")}')`).join(" or ");
  const filter = `Verwijderd eq false and Ministerie eq 'Financiën' and (${cond})`;
  const url = `${API}?$filter=${encodeURIComponent(filter)}&$orderby=${encodeURIComponent("Aanmaakdatum desc")}&$top=${max}`
    + "&$select=Nummer,Tekst,Naam,Achternaam,Tussenvoegsel,Functie,Status,Aanmaakdatum,DatumNakoming";
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetchFn(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const list = (data.value || []).map((t) => ({
      nummer: t.Nummer,
      tekst: leesbaar(t.Tekst),
      status: t.Status || "",
      datum: String(t.Aanmaakdatum || "").slice(0, 10),
      wie: [t.Functie, [t.Tussenvoegsel, t.Achternaam].filter((x) => x && x !== "None").join(" ")].filter(Boolean).join(", "),
      hits: termHits(t.Tekst || "", terms),
    }));
    // Eerst de toezeggingen die bij de meeste (en zeldzaamste) zoektermen passen, dan de nieuwste.
    // Alleen toezeggingen waarin minstens één van de specifieke zoektermen staat.
    return list
      .filter((t) => termHits(t.tekst, pick).n > 0)
      .sort((a, b) => b.hits.score - a.hits.score || b.datum.localeCompare(a.datum));
  } finally {
    clearTimeout(timer);
  }
}
