// Geheugen in de browser (IndexedDB) voor opgehaalde stukken en paginateksten.
// Kamerstukken veranderen niet meer na publicatie. Een tweede zoekopdracht over
// hetzelfde onderwerp, of het opzoeken van paginanummers bij het kopiëren, hoeft
// zo'n stuk dus niet opnieuw te downloaden. Alleen de laatste MAX stukken
// worden bewaard; de oudste gaan er automatisch uit. Alles blijft op deze
// computer. Werkt de opslag niet (bijv. privévenster), dan werkt de site
// gewoon zonder geheugen.

const DB_NAME = "kamerzoeker";
const DB_VERSION = 1;
const STORES = ["docs", "pages"];
const MAX = 300;

// Wacht nooit lang op de opslag van de browser: reageert die niet (bijv. omdat
// een werkplekbeleid het blokkeert), dan gaat de site zonder geheugen verder.
const withTimeout = (promise, ms, fallback) =>
  Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(fallback), ms))]);

let dbPromise = null;
function openDb() {
  dbPromise ??= withTimeout(new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of STORES) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: "key" }).createIndex("t", "t");
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  }), 2000, null);
  return dbPromise;
}

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Verwijder de oudste stukken als er meer dan MAX zijn.
async function prune(db, store) {
  const os = db.transaction(store, "readwrite").objectStore(store);
  const n = await request(os.count());
  if (n <= MAX) return;
  let remove = n - MAX;
  const cursorReq = os.index("t").openCursor();
  cursorReq.onsuccess = () => {
    const c = cursorReq.result;
    if (!c || remove-- <= 0) return;
    c.delete();
    c.continue();
  };
}

export function makeCache(store) {
  let writes = 0;
  return {
    async get(key) {
      try {
        const db = await openDb();
        if (!db) return null;
        const row = await withTimeout(request(db.transaction(store).objectStore(store).get(key)), 1500, null);
        return row ? row.value : null;
      } catch {
        return null;
      }
    },
    async set(key, value) {
      try {
        const db = await openDb();
        if (!db) return;
        await request(db.transaction(store, "readwrite").objectStore(store).put({ key, value, t: Date.now() }));
        if (++writes % 20 === 1) await prune(db, store);
      } catch {
        /* vol of niet beschikbaar: dan zonder geheugen verder */
      }
    },
    async clear() {
      try {
        const db = await openDb();
        if (db) await request(db.transaction(store, "readwrite").objectStore(store).clear());
      } catch { /* negeren */ }
    },
  };
}
