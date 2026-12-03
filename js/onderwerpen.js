// Onderwerpen van de afdeling Arbeid en Vermogen (DGFZ, directie Directe
// Belastingen & Toeslagen).
//
// Met het onderwerpfilter "Arbeid en Vermogen" zoekt de site alleen in stukken
// waarin minstens één van deze woorden voorkomt. Per onderwerp kun je woorden
// toevoegen of weghalen. Gebruik kleine letters; schrijf meervouden en
// varianten er los bij (de zoekdienst zoekt op hele woorden).
//
// Een onderwerp toevoegen? Kopieer een regel en geef hem een eigen id.

export const ONDERWERPEN = [
  { id: "box1", label: "Box 1 en heffingskortingen", terms: ["box 1", "inkomstenbelasting", "tariefschijf", "tariefschijven", "heffingskorting", "heffingskortingen", "algemene heffingskorting", "arbeidskorting", "inkomensafhankelijke combinatiekorting", "ouderenkorting", "premie volksverzekeringen"] },
  { id: "box2", label: "Box 2 (aanmerkelijk belang)", terms: ["box 2", "aanmerkelijk belang", "aanmerkelijkbelangheffing", "dga", "gebruikelijk loon", "gebruikelijkloonregeling"] },
  { id: "box3", label: "Box 3 (sparen en beleggen)", terms: ["box 3", "sparen en beleggen", "werkelijk rendement", "vermogensrendementsheffing", "vermogenswinstbelasting", "heffingsvrij vermogen", "forfaitair rendement", "rechtsherstel box 3"] },
  { id: "koopkracht", label: "Koopkracht", terms: ["koopkracht", "koopkrachtbeeld", "koopkrachtontwikkeling", "inkomenseffecten", "inkomensbeleid", "lastenverlichting"] },
  { id: "erfschenk", label: "Erf- en schenkbelasting", terms: ["erfbelasting", "schenkbelasting", "schenkingsvrijstelling", "bedrijfsopvolgingsregeling", "successiewet", "doorschuifregeling"] },
  { id: "nsw", label: "Natuurschoonwet", terms: ["natuurschoonwet", "landgoed", "landgoederen"] },
  { id: "zorgkosten", label: "Aftrek specifieke zorgkosten", terms: ["specifieke zorgkosten", "zorgkostenaftrek"] },
  { id: "kansspel", label: "Kansspelbelasting", terms: ["kansspelbelasting", "kansspelen", "online kansspelen"] },
  { id: "verzekeringen", label: "Verzekeringen (assurantiebelasting)", terms: ["assurantiebelasting", "verzekeringen"] },
  { id: "loonbelasting", label: "Loonbelasting", terms: ["loonbelasting", "loonheffing", "loonheffingen", "werkkostenregeling", "30%-regeling", "expatregeling", "fiscale bijtelling", "bijtelling"] },
  { id: "eigenwoning", label: "Eigen woning en aftrekposten", terms: ["eigen woning", "eigenwoningforfait", "eigenwoningschuld", "hypotheekrenteaftrek", "wet hillen", "aftrekpost", "aftrekposten", "persoonsgebonden aftrek", "giftenaftrek"] },
  { id: "pensioen", label: "Pensioen en uitkeringen", terms: ["pensioen", "pensioenen", "lijfrente", "lijfrenten", "oudedagsvoorziening", "aow", "uitkering", "uitkeringen"] },
];

// De woorden van de gekozen onderwerpen (alle onderwerpen als er niets gekozen is).
export function termsOf(ids = []) {
  const list = ids.length ? ONDERWERPEN.filter((o) => ids.includes(o.id)) : ONDERWERPEN;
  return [...new Set(list.flatMap((o) => o.terms))];
}

// Welke onderwerpen komen in een tekst voor? (voor de labels bij de resultaten)
export function detectOnderwerpen(text) {
  const t = " " + String(text).toLowerCase().replace(/[^\p{L}\p{N}%-]+/gu, " ") + " ";
  return ONDERWERPEN.filter((o) => o.terms.some((w) => t.includes(" " + w + " ")));
}
