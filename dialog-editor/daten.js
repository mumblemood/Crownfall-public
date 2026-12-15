// Spieldaten (JSON) lesen, schreiben, prüfen und zusammenführen.
//
// Die Dateien im Pack schreibt Python mit json.dumps(..., indent=1,
// ensure_ascii=False). Der Editor schreibt sie genauso, damit ein Commit
// nur die wirklich geänderten Zeilen enthält. Zahlen, die anders im Text
// stehen als JavaScript sie schreiben würde (z. B. 0.0), merkt er sich.

const ROH = "\u0001roh"; // versteckte Eigenschaft: Originalschreibweise von Zahlen

// ------------------------------------------------------------ Lesen/Schreiben

export function jsonLesen(text) {
  return JSON.parse(text, function (k, v, ctx) {
    if (typeof v === "number" && ctx && ctx.source !== undefined && String(v) !== ctx.source) {
      if (!Object.prototype.hasOwnProperty.call(this, ROH)) Object.defineProperty(this, ROH, { value: {}, enumerable: true, writable: true, configurable: true });
      this[ROH][k] = ctx.source;
    }
    return v;
  });
}

function zahl(v, roh) {
  if (roh !== undefined) {
    if (Number(roh) === v) return roh;
    if (/[.eE]/.test(roh) && Number.isInteger(v)) return v + ".0"; // war eine Kommazahl
  }
  if (!Number.isFinite(v)) return "null";
  return String(v);
}

const ESC = { '"': '\\"', "\\": "\\\\", "\b": "\\b", "\f": "\\f", "\n": "\\n", "\r": "\\r", "\t": "\\t" };
function str(s) {
  return '"' + s.replace(/["\\\u0000-\u001f]/g, (c) => ESC[c] || "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")) + '"';
}

/** Wie Python json.dumps(o, indent=1, ensure_ascii=False); nl: mit Zeilenumbruch am Ende */
export function jsonSchreiben(o, nl = true) {
  const out = [];
  const w = (v, tiefe, roh) => {
    if (v === null || v === undefined) return out.push("null");
    if (typeof v === "number") return out.push(zahl(v, roh));
    if (typeof v === "boolean") return out.push(v ? "true" : "false");
    if (typeof v === "string") return out.push(str(v));
    const ein = " ".repeat(tiefe + 1);
    const r = v[ROH] || {};
    if (Array.isArray(v)) {
      if (!v.length) return out.push("[]");
      out.push("[");
      v.forEach((x, i) => {
        out.push("\n" + ein);
        w(x, tiefe + 1, r[String(i)]);
        if (i < v.length - 1) out.push(",");
      });
      return out.push("\n" + " ".repeat(tiefe) + "]");
    }
    const keys = Object.keys(v).filter((k) => k !== ROH && v[k] !== undefined);
    if (!keys.length) return out.push("{}");
    out.push("{");
    keys.forEach((k, i) => {
      out.push("\n" + ein + str(k) + ": ");
      w(v[k], tiefe + 1, r[k]);
      if (i < keys.length - 1) out.push(",");
    });
    out.push("\n" + " ".repeat(tiefe) + "}");
  };
  w(o, 0);
  return out.join("") + (nl ? "\n" : "");
}

export const gleich = (a, b) => jsonSchreiben(a) === jsonSchreiben(b);

// ------------------------------------------------------------ Beschreibungen

// Felder, die der Editor mit Namen, Hilfe und passender Eingabe zeigt.
// art: text, lang (mehrzeilig), zahl, janein, wahl (optionen), liste (Vorschläge),
//      pos (zwei Zahlen), merkmal, werte (Schlüssel→Zahl), json
export const ITEM_FELDER = [
  { g: "Grunddaten", k: "id", n: "Schlüssel", art: "fest", h: "Daran erkennt das Spiel das Item. Bleibt fest." },
  { g: "Grunddaten", k: "name", n: "Name", art: "text" },
  { g: "Grunddaten", k: "art", n: "Art", art: "wahl", o: [["verbrauch", "Verbrauch (Trank, Bombe, Speise)"], ["ausruestung", "Ausrüstung"], ["material", "Material"]] },
  { g: "Grunddaten", k: "text", n: "Beschreibung", art: "lang", h: "Steht im Inventar unter dem Namen." },
  { g: "Grunddaten", k: "geschichte", n: "Geschichte", art: "lang", h: "Die Legende des Gegenstands (Item-Fenster)." },
  { g: "Ausrüstung", k: "platz", n: "Platz", art: "wahl", o: [["waffe", "Waffe"], ["kopf", "Kopf"], ["gesicht", "Gesicht"], ["hals", "Hals"], ["ring", "Ring"], ["mantel", "Mantel"], ["ruestung", "Rüstung"]], nur: (i) => i.art === "ausruestung" },
  { g: "Ausrüstung", k: "traeger", n: "Träger", art: "wahl", o: [["een", "Lord Een"], ["diener", "Diener"], ["vran", "Vran"]], nur: (i) => i.art === "ausruestung" },
  { g: "Ausrüstung", k: "bonus", n: "Bonus", art: "werte", vor: ["schaden", "ruestung", "tempo", "zauberkraft", "mana_faktor", "mana_regen", "verdacht"], h: "Anteile: 0.25 = +25 %", nur: (i) => i.art === "ausruestung" },
  { g: "Ausrüstung", k: "legendaer", n: "Legendär", art: "janein", nur: (i) => i.art === "ausruestung" },
  { g: "Ausrüstung", k: "vernichtung", n: "Kann vernichtet werden (Seelenschmiede)", art: "janein", nur: (i) => i.art === "ausruestung" },
  { g: "Verbrauch", k: "ziel", n: "Wirkt auf", art: "wahl", o: [["een", "Lord Een"], ["freund", "Een oder Verbündete"], ["diener", "Diener"], ["person", "Person"]], nur: (i) => i.art === "verbrauch" },
  { g: "Verbrauch", k: "wirkung", n: "Wirkung", art: "werte", vor: ["heilen", "mana_prozent", "raserei", "unsichtbar", "verdacht", "brand", "radius", "zauber", "buff"], nur: (i) => i.art === "verbrauch" },
  { g: "Verbrauch", k: "speise", n: "Speise oder Getränk", art: "wahl", o: [["", "nein"], ["speise", "Speise"], ["getraenk", "Getränk"]], nur: (i) => i.art === "verbrauch" },
];

export const NPC_FELDER = [
  { g: "Wer", k: "id", n: "Schlüssel", art: "fest", h: "Daran erkennt das Spiel die Person (auch im Gespräch). Bleibt fest." },
  { g: "Wer", k: "name", n: "Name", art: "text" },
  { g: "Wer", k: "titel", n: "Rolle", art: "text", h: "Steht in Klammern hinter dem Namen." },
  { g: "Wer", k: "geschlecht", n: "Geschlecht", art: "wahl", o: [["m", "männlich"], ["w", "weiblich"], ["n", "keines / unbestimmt"]] },
  { g: "Wer", k: "rasse", n: "Rasse", art: "liste", quelle: "rasse" },
  { g: "Wer", k: "alter", n: "Alter", art: "wahl", o: [["kind", "Kind"], ["jugendlich", "jugendlich"], ["erwachsen", "erwachsen"], ["alt", "alt"], ["alterslos", "alterslos"]] },
  { g: "Wer", k: "wesen", n: "Wesen", art: "liste", quelle: "wesen", h: "Charakterzug, z. B. gerecht, listig, grausam." },
  { g: "Steckbrief", k: "profil", n: "Geschichte", art: "lang", h: "Steht im Steckbrief der Person." },
  { g: "Steckbrief", k: "aussehen", n: "Aussehen", art: "lang", h: "Beschreibung für Porträts und Figuren." },
  { g: "Wo", k: "gebiet", n: "Gebiet", art: "liste", quelle: "gebiet" },
  { g: "Wo", k: "pos", n: "Position (x, y)", art: "pos" },
  { g: "Wo", k: "wandern", n: "Wanderweite", art: "zahl", h: "0 = bleibt stehen" },
  { g: "Wo", k: "befehl", n: "Tut am Anfang", art: "wahl", o: [["", "(nichts Besonderes)"], ["arbeiten", "arbeiten"], ["wandern", "wandern"], ["warten", "warten"]] },
  { g: "Wo", k: "erscheint_wenn", n: "Erscheint erst, wenn", art: "merkmal" },
  { g: "Wo", k: "verschwindet_wenn", n: "Verschwindet, wenn", art: "merkmal" },
  { g: "Kampf", k: "fraktion", n: "Fraktion", art: "wahl", o: [["dorf", "Dorf"], ["stadt", "Stadt"], ["wache", "Wache"], ["diener", "Diener von Een"], ["feind", "Feind"], ["kult", "Kult"]] },
  { g: "Kampf", k: "stufe", n: "Stufe", art: "zahl", h: "Alle 10 Stufen verdoppeln sich Kraft und Leben." },
  { g: "Kampf", k: "hp", n: "Lebenspunkte", art: "zahl" },
  { g: "Kampf", k: "schaden", n: "Schaden", art: "zahl" },
  { g: "Kampf", k: "sicht", n: "Sichtweite", art: "zahl" },
  { g: "Bild", k: "bild", n: "Figur", art: "bild" },
  { g: "Bild", k: "portraet", n: "Porträt", art: "text", h: "Name des Porträts, wenn es nicht wie die Person heißt." },
  { g: "Gespräch", k: "gespraech", n: "Gespräch", art: "gespraech", h: "Schlüssel des Gesprächs in der Gesprächsdatei, wenn es nicht wie die Person heißt." },
];

// ------------------------------------------------------------ Prüfen

/**
 * Prüft Items und Personen. Meldungen wie in model.js:
 * {stufe, art, bereich: "item"|"npc", id, text}
 */
export function datenPruefen(proto, items, gespraechKeys, gebiete) {
  const m = [];
  const add = (stufe, bereich, id, text, art = "daten") => m.push({ stufe, art, bereich, id, text });
  const ids = new Set();
  for (const p of npcs(proto)) {
    if (!p.id) add("fehler", "npc", "", "Person ohne Schlüssel.");
    else if (ids.has(p.id) && !p._ereignis) add("fehler", "npc", p.id, `Schlüssel »${p.id}« gibt es zweimal.`);
    ids.add(p.id);
    if (p.gebiet && gebiete.size && !gebiete.has(p.gebiet)) add("warnung", "npc", p.id, `Gebiet »${p.gebiet}« gibt es nicht.`);
    if (p.gespraech && !gespraechKeys.has(p.gespraech)) add("hinweis", "npc", p.id, `Gespräch »${p.gespraech}« steht nicht in der Gesprächsdatei. Das Spiel erzeugt dann eines, das zur Lage passt.`);
    if (!p.name) add("warnung", "npc", p.id, "Person ohne Namen.");
  }
  const iids = new Set();
  for (const i of (items && items.items) || []) {
    if (iids.has(i.id)) add("fehler", "item", i.id, `Item »${i.id}« gibt es zweimal.`);
    iids.add(i.id);
    if (!i.name) add("warnung", "item", i.id, "Item ohne Namen.");
    if (i.art === "ausruestung" && (!i.platz || !i.traeger)) add("warnung", "item", i.id, "Ausrüstung ohne Platz oder Träger.");
  }
  if (items) {
    for (const k of Object.keys(items.start || {})) if (k !== ROH && !iids.has(k) && !/^(gold|erz|korn|knochen|kraeuter|seelensteine)$/.test(k)) add("fehler", "item", k, `Startbestand nennt unbekanntes Item »${k}«.`);
    for (const k of [...(items.start_angelegt || []), ...(items.start_legendaer || [])]) if (!iids.has(k)) add("fehler", "item", k, `Startliste nennt unbekanntes Item »${k}«.`);
  }
  return m;
}

/** Alle Personen: Hauptliste und Personen aus Ereignissen (mit _ereignis markiert, nicht gespeichert). */
export function npcs(proto) {
  if (!proto) return [];
  const r = [...(proto.personen || [])];
  for (const e of proto.ereignisse || []) for (const p of e.personen || []) r.push(Object.defineProperty(p, "_ereignis", { value: e.id, enumerable: false, configurable: true, writable: true }));
  return r;
}

// ------------------------------------------------------------ Zusammenführen

/**
 * Eigene Änderungen (mein gegen basis) auf eine neuere Fassung (fremd)
 * übertragen. Listen von Objekten mit id werden Eintrag für Eintrag
 * zusammengeführt, alles andere Schlüssel für Schlüssel.
 */
export function zusammenfuehren(basis, mein, fremd, pfad = "", konflikte = []) {
  if (gleich(mein, basis)) return { wert: fremd, konflikte };
  if (gleich(fremd, basis)) return { wert: mein, konflikte };
  const istIdListe = (x) => Array.isArray(x) && x.length && x.every((e) => e && typeof e === "object" && "id" in e);
  if (istIdListe(basis) && Array.isArray(mein) && Array.isArray(fremd)) {
    const B = new Map(basis.map((e) => [e.id, e]));
    const M = new Map(mein.map((e) => [e.id, e]));
    const out = fremd.slice();
    for (const [id, e] of M) {
      const b = B.get(id);
      const fi = out.findIndex((x) => x.id === id);
      if (!b) {
        if (fi < 0) out.push(e);
        continue;
      }
      if (gleich(b, e)) continue;
      if (fi < 0) {
        konflikte.push(`${pfad}${id}: woanders gelöscht, deine Fassung wieder eingefügt.`);
        out.push(e);
        continue;
      }
      const r = zusammenfuehren(b, e, out[fi], pfad + id + ".", konflikte);
      out[fi] = r.wert;
    }
    for (const id of B.keys()) {
      if (M.has(id)) continue;
      const fi = out.findIndex((x) => x.id === id);
      if (fi >= 0) out.splice(fi, 1);
    }
    return { wert: out, konflikte };
  }
  const obj = (x) => x && typeof x === "object" && !Array.isArray(x);
  if (obj(basis) && obj(mein) && obj(fremd)) {
    const out = { ...fremd };
    if (fremd[ROH] || mein[ROH]) Object.defineProperty(out, ROH, { value: { ...(fremd[ROH] || {}), ...(mein[ROH] || {}) }, enumerable: true, writable: true, configurable: true });
    const keys = new Set([...Object.keys(basis), ...Object.keys(mein)].filter((k) => k !== ROH));
    for (const k of keys) {
      if (!(k in mein)) {
        delete out[k];
        continue;
      }
      if (!(k in basis)) {
        out[k] = mein[k];
        continue;
      }
      out[k] = zusammenfuehren(basis[k], mein[k], k in fremd ? fremd[k] : basis[k], pfad + k + ".", konflikte).wert;
    }
    return { wert: out, konflikte };
  }
  konflikte.push(`${pfad.replace(/\.$/, "")}: beide geändert, deine Fassung gilt.`);
  return { wert: mein, konflikte };
}

/** Feldweise Unterschiede eines Eintrags (für die Vorschau vor dem Speichern). */
export function feldUnterschiede(alt, neu, pfad = "") {
  const r = [];
  const obj = (x) => x && typeof x === "object" && !Array.isArray(x);
  if (obj(alt) && obj(neu)) {
    const keys = new Set([...Object.keys(alt), ...Object.keys(neu)].filter((k) => k !== ROH));
    for (const k of keys) r.push(...feldUnterschiede(alt[k], neu[k], pfad ? pfad + "." + k : k));
    return r;
  }
  const a = alt === undefined ? undefined : JSON.stringify(alt), b = neu === undefined ? undefined : JSON.stringify(neu);
  if (a !== b) r.push({ pfad, alt: a, neu: b });
  return r;
}

export { ROH };
