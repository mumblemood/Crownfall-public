// Dialog-Editor: Lesen, Schreiben und Prüfen von gespraeche.md.
//
// Grundsatz: Die Datei bleibt das einzige Original. Was der Editor nicht
// angefasst hat, schreibt er Zeichen für Zeichen so zurück, wie es war.
// Nur geänderte Abschnitte werden neu geschrieben.
//
// Die Regeln folgen engine/packs_loader/gespraeche_md.gd (das Spiel liest
// die Datei damit). Ändert sich dort etwas, muss es auch hier geändert werden.

export const ROHSTOFFE = ["gold", "erz", "korn", "knochen", "kraeuter", "seelensteine"];

// Zusätze unter einer Antwort, in der Reihenfolge, in der der Editor sie anbietet
export const ZUSAETZE = [
  { k: "nur wenn", hilfe: "Antwort nur zeigen, wenn sich das Spiel das Merkmal gemerkt hat", art: "merkmal" },
  { k: "nur wenn nicht", hilfe: "Antwort nur zeigen, wenn das Merkmal fehlt", art: "merkmal" },
  { k: "merkt sich", hilfe: "Das Spiel merkt sich ein Merkmal (mehrere mit Komma)", art: "merkmal" },
  { k: "vergisst", hilfe: "Das Spiel vergisst ein Merkmal", art: "merkmal" },
  { k: "aktion", hilfe: "Löst etwas im Spiel aus, z. B. folgen, bleiben, fliehen, kampf", art: "aktion" },
  { k: "kostet", hilfe: "Handel: was Een bezahlt, z. B. 20 gold", art: "menge" },
  { k: "gibt", hilfe: "Handel: was Een bekommt, z. B. 1 heiltrank", art: "menge" },
  { k: "gold", hilfe: "Rohstoff für Een (Zahl)", art: "zahl" },
  { k: "erz", hilfe: "Rohstoff für Een (Zahl)", art: "zahl" },
  { k: "korn", hilfe: "Rohstoff für Een (Zahl)", art: "zahl" },
  { k: "knochen", hilfe: "Rohstoff für Een (Zahl)", art: "zahl" },
  { k: "kraeuter", hilfe: "Rohstoff für Een (Zahl)", art: "zahl" },
  { k: "seelensteine", hilfe: "Rohstoff für Een (Zahl)", art: "zahl" },
  { k: "ruf", hilfe: "Ruf an einem Ort, z. B. kalmbach, dank +3, furcht +10", art: "ruf" },
  { k: "schutz", hilfe: "Herrschaft über einen Ort, z. B. kalmbach, abgabe keine", art: "schutz" },
  { k: "chronik", hilfe: "Eintrag in die Chronik", art: "text" },
  { k: "zufall", hilfe: "Geht zufällig zu einem der Abschnitte (mit Komma trennen)", art: "abschnitte" },
];
const ZUSATZ_KEYS = new Set(ZUSAETZE.map((z) => z.k));

// ------------------------------------------------------------------ Lesen

function erstesWort(s) {
  s = s.trim();
  for (const t of [" ", "·", "\t"]) {
    const i = s.indexOf(t);
    if (i > 0) s = s.slice(0, i);
  }
  return s.trim();
}

function rest(s, id) {
  // alles hinter dem Schlüssel in der Überschrift, z. B. " · Sylka (Wächterin)"
  const t = s.replace(/^\s+/, "");
  return t.startsWith(id) ? t.slice(id.length) : " " + t;
}

export function liste(w) {
  return String(w)
    .split(",")
    .map((t) => t.trim())
    .filter((t) => t !== "");
}

let _uid = 0;
const uid = () => "u" + ++_uid;

/** Liest die ganze Datei in Blöcke: roh (Text außerhalb von Gesprächen) und Gespräche. */
export function lesen(text) {
  const zeilen = text.split("\n");
  const doc = { blocks: [] };
  let roh = null; // aktueller Roh-Block
  let g = null; // aktuelles Gespräch
  let k = null; // aktueller Knoten
  const neuRoh = () => {
    roh = { t: "raw", lines: [] };
    doc.blocks.push(roh);
  };
  neuRoh();
  for (let nr = 0; nr < zeilen.length; nr++) {
    const zeile = zeilen[nr];
    const z = zeile.trim();
    const notiz = z.startsWith(">") || z.startsWith("<!--");
    if (!notiz && z.startsWith("### ") && g) {
      k = { id: erstesWort(z.slice(4)), rest: "", raw: [zeile], _uid: uid() };
      k.rest = rest(z.slice(4), k.id);
      g.nodes.push(k);
      continue;
    }
    if (!notiz && z.startsWith("## ")) {
      const key = erstesWort(z.slice(3));
      g = { t: "conv", key, rest: rest(z.slice(3), key), head: [zeile], nodes: [], _uid: uid() };
      doc.blocks.push(g);
      k = null;
      roh = null;
      continue;
    }
    if (!notiz && z.startsWith("# ")) {
      g = null;
      k = null;
      neuRoh();
      roh.lines.push(zeile);
      continue;
    }
    if (k) k.raw.push(zeile);
    else if (g) g.head.push(zeile);
    else {
      if (!roh) neuRoh();
      roh.lines.push(zeile);
    }
  }
  for (const b of doc.blocks) {
    if (b.t !== "conv") continue;
    kopfDeuten(b);
    for (const n of b.nodes) knotenDeuten(n);
  }
  // Fassung beim Lesen, um später zu erkennen, was sich geändert hat
  for (const b of doc.blocks) {
    if (b.t !== "conv") continue;
    b._orig = kopfSchluessel(b);
    for (const n of b.nodes) n._orig = knotenSchluessel(n);
  }
  return doc;
}

function kopfDeuten(g) {
  g.notes = [];
  g.begin = [];
  g.fehler = [];
  let imBeginn = false;
  for (let i = 1; i < g.head.length; i++) {
    const z = g.head[i].trim();
    if (z.startsWith(">") || z.startsWith("<!--")) {
      g.notes.push(z);
      continue;
    }
    if (z.toLowerCase() === "beginn:") {
      imBeginn = true;
      continue;
    }
    if (imBeginn && z.startsWith("- ")) {
      g.begin.push(beginnDeuten(z.slice(2), g.fehler));
      continue;
    }
    if (z !== "") g.notes.push(z); // vom Spiel ignoriert, bleibt aber erhalten
  }
}

export function beginnDeuten(s, fehler = []) {
  const i = s.lastIndexOf(":");
  if (i < 0) return { conds: [], target: s.trim() };
  const bed = s.slice(0, i).trim();
  const e = { conds: [], target: s.slice(i + 1).trim() };
  if (bed === "sonst" || bed === "") return e;
  for (const teil of bed.split(" und ")) {
    const t = teil.trim();
    let neg = null;
    let f = "";
    if (t.startsWith("wenn nicht ")) (neg = true), (f = t.slice(11));
    else if (t.startsWith("nicht ")) (neg = true), (f = t.slice(6));
    else if (t.startsWith("wenn ")) (neg = false), (f = t.slice(5));
    else {
      fehler.push("Beginn-Bedingung unklar: " + t);
      continue;
    }
    for (const m of liste(f)) e.conds.push({ neg, flag: m });
  }
  return e;
}

function knotenDeuten(k) {
  k.notes = [];
  k.answers = [];
  k.fehler = [];
  const textZeilen = [];
  let a = null;
  for (let i = 1; i < k.raw.length; i++) {
    const zeile = k.raw[i].replace(/\s+$/, "");
    const z = zeile.trim();
    if (z.startsWith(">") || z.startsWith("<!--")) {
      k.notes.push(z);
      continue;
    }
    if (zeile.startsWith("- ") || zeile.startsWith("* ")) {
      a = antwortDeuten(z.slice(2), k.fehler);
      k.answers.push(a);
      continue;
    }
    if ((zeile.startsWith("  ") || zeile.startsWith("\t")) && (z.startsWith("- ") || z.startsWith("* "))) {
      if (!a) {
        k.fehler.push("Zusatz ohne Antwort darüber: " + z);
        continue;
      }
      const s = z.slice(2);
      const j = s.indexOf(":");
      if (j < 0) {
        a.extras.push({ k: s.trim(), v: "", kaputt: true });
        continue;
      }
      a.extras.push({ k: s.slice(0, j).trim().toLowerCase(), v: s.slice(j + 1).trim() });
      continue;
    }
    if (z === "") {
      if (textZeilen.length && !k.answers.length) textZeilen.push("");
      continue;
    }
    if (k.answers.length) {
      k.fehler.push("Text nach den Antworten wird vom Spiel nicht gelesen: " + z.slice(0, 50));
      k.nachText = (k.nachText || []).concat(z);
      continue;
    }
    textZeilen.push(z);
  }
  // »oder:« beginnt eine andere Fassung
  const fassungen = [[]];
  for (const t of textZeilen) {
    if (t.toLowerCase().startsWith("oder:")) fassungen.push([t.slice(5).trim()]);
    else fassungen[fassungen.length - 1].push(t);
  }
  k.texts = fassungen
    .map((f) => {
      while (f.length && f[f.length - 1] === "") f.pop();
      return f.join("\n");
    })
    .filter((t, i) => t !== "" || i === 0);
  if (!k.texts.length) k.texts = [""];
}

function antwortDeuten(s, fehler) {
  let i = s.lastIndexOf("→");
  let pfeil = 1;
  if (i < 0) {
    i = s.lastIndexOf("->");
    pfeil = 2;
  }
  if (i < 0) {
    fehler.push("Antwort ohne → (endet das Gespräch): " + s.slice(0, 40));
    return { text: s.trim(), target: "", extras: [], ohnePfeil: true };
  }
  const ziel = s.slice(i + pfeil).trim();
  return { text: s.slice(0, i).trim(), target: ziel.toLowerCase() === "ende" ? "" : ziel, extras: [] };
}

// ---------------------------------------------------------------- Schreiben

function kopfSchluessel(g) {
  return JSON.stringify([g.key, g.rest, g.notes, g.begin]);
}
function knotenSchluessel(k) {
  return JSON.stringify([k.id, k.rest, k.notes, k.texts, k.answers.map((a) => [a.text, a.target, a.extras])]);
}
export const kopfGeaendert = (g) => g._orig !== kopfSchluessel(g);
export const knotenGeaendert = (k) => k._orig !== knotenSchluessel(k);

export function bedingungText(conds) {
  if (!conds.length) return "sonst";
  return conds.map((c) => (c.neg ? "wenn nicht " : "wenn ") + c.flag).join(" und ");
}

function kopfSchreiben(g) {
  const out = ["## " + g.key + g.rest, ""];
  if (g.notes.length) out.push(...g.notes, "");
  out.push("Beginn:");
  for (const e of g.begin) out.push("- " + bedingungText(e.conds) + ": " + e.target);
  out.push("");
  return out;
}

function knotenSchreiben(k) {
  const out = ["### " + k.id + k.rest];
  if (k.notes.length) out.push(...k.notes);
  k.texts.forEach((t, i) => {
    const zl = t.replace(/\r/g, "").split("\n").map((z) => z.trim());
    while (zl.length && zl[zl.length - 1] === "") zl.pop();
    while (zl.length && zl[0] === "") zl.shift();
    if (!zl.length) return;
    if (i > 0) zl[0] = "oder: " + zl[0];
    // eine Leerzeile direkt vor »oder:« ist erlaubt, wird aber nicht gebraucht
    out.push(...zl);
  });
  out.push("");
  for (const a of k.answers) {
    out.push("- " + einzeilig(a.text) + " → " + (a.target || "Ende"));
    for (const x of a.extras) out.push("  - " + x.k + ": " + einzeilig(x.v));
  }
  if (k.answers.length) out.push("");
  return out;
}

const einzeilig = (s) => String(s).replace(/\s*\n\s*/g, " ").trim();

/** Schreibt das Dokument zurück. alles=true schreibt jeden Abschnitt neu (für Tests). */
export function schreiben(doc, alles = false) {
  const out = [];
  for (const b of doc.blocks) {
    if (b.t === "raw") {
      out.push(...b.lines);
      continue;
    }
    if (!alles && !kopfGeaendert(b) && b.head) out.push(...b.head);
    else {
      // Leerzeilen am Ende des alten Kopfs beibehalten, damit der Abstand gleich bleibt
      out.push(...kopfSchreiben(b));
    }
    for (const k of b.nodes) {
      if (!alles && !knotenGeaendert(k) && k.raw) out.push(...k.raw);
      else {
        const neu = knotenSchreiben(k);
        // folgt ein Gespräch oder Abschnitt, steht davor eine Leerzeile
        out.push(...neu);
      }
    }
  }
  return out.join("\n");
}

// ---------------------------------------------------------- Für das Spiel

/** Ergebnis wie gespraeche_md.gd: {id: {einstieg, knoten}} (für Probespielen). */
export function spielform(g) {
  const knoten = {};
  for (const k of g.nodes) {
    const kn = { text: k.texts[0] || "", antworten: k.answers.map(antwortSpielform) };
    const v = k.texts.filter((t) => t.trim() !== "");
    if (v.length > 1) kn.varianten = v;
    knoten[k.id] = kn;
  }
  const einstieg = g.begin.map((e) => {
    const r = { knoten: e.target };
    const w = e.conds.filter((c) => !c.neg).map((c) => c.flag);
    const n = e.conds.filter((c) => c.neg).map((c) => c.flag);
    if (w.length) r.wenn = w;
    if (n.length) r.nicht = n;
    return r;
  });
  return { einstieg, knoten };
}

export function antwortSpielform(a) {
  const r = { text: a.text, weiter: a.target };
  const dazu = (key, w) => {
    r[key] = (r[key] || []).concat(liste(w));
  };
  for (const x of a.extras) {
    switch (x.k) {
      case "nur wenn": dazu("wenn", x.v); break;
      case "nur wenn nicht": dazu("nicht", x.v); break;
      case "merkt sich": dazu("merke", x.v); break;
      case "vergisst": dazu("vergiss", x.v); break;
      case "aktion": r.aktion = x.v; break;
      case "chronik": r.chronik = x.v; break;
      case "kostet": (r.handel = r.handel || {}).kosten = mengen(x.v); break;
      case "gibt": (r.handel = r.handel || {}).gibt = mengen(x.v); break;
      case "zufall": r.zufall = liste(x.v); break;
      case "ruf": {
        const l = liste(x.v);
        const o = { gebiet: l[0] || "" };
        for (const t of l.slice(1)) {
          const p = t.split(/\s+/);
          if (p.length === 2 && !isNaN(parseFloat(p[1]))) o[p[0]] = parseFloat(p[1]);
        }
        r.ruf = o;
        break;
      }
      case "schutz": {
        const l = liste(x.v);
        const o = { gebiet: l[0] || "" };
        for (const t of l.slice(1)) {
          const p = t.split(/\s+/);
          if (p.length === 2) o[p[0]] = p[1];
        }
        r.schutz = o;
        break;
      }
      default:
        if (ROHSTOFFE.includes(x.k) && !isNaN(parseFloat(x.v))) r[x.k] = parseFloat(x.v);
    }
  }
  return r;
}

export function mengen(w) {
  const d = {};
  for (const t of liste(w)) {
    const p = t.split(/\s+/).filter(Boolean);
    if (p.length === 2 && !isNaN(parseFloat(p[0]))) d[p[1]] = parseFloat(p[0]);
    else if (p.length === 1) d[p[0]] = 1;
  }
  return d;
}

// wie dialog.gd
export function istAuftrag(a) {
  if (String(a.aktion || "").startsWith("auftraege")) return true;
  return (a.merke || []).some((t) => t.endsWith("_an") || t.endsWith("_auftrag") || t.startsWith("q_"));
}
export function istDrohung(a) {
  if (a.ruf && (a.ruf.furcht || 0) > 0) return true;
  if (["kampf", "verjagen"].includes(String(a.aktion || ""))) return true;
  return ["drohen", "kampf"].includes(a.weiter);
}

// ----------------------------------------------------------- Zusammenhänge

export const gespraeche = (doc) => doc.blocks.filter((b) => b.t === "conv");

/** Ziele einer Antwort (weiter + zufall). */
export function ziele(a) {
  const z = [];
  if (a.target) z.push(a.target);
  for (const x of a.extras) if (x.k === "zufall") z.push(...liste(x.v));
  return z;
}

export function flagsVon(a, keys) {
  const r = [];
  for (const x of a.extras) if (keys.includes(x.k)) r.push(...liste(x.v));
  return r;
}

/** Register aller Merkmale: wer setzt, prüft, vergisst sie. */
export function merkmalRegister(doc, spiel = null) {
  const reg = new Map();
  const eintrag = (f) => {
    if (!reg.has(f)) reg.set(f, { name: f, setzt: [], prueft: [], vergisst: [] });
    return reg.get(f);
  };
  for (const g of gespraeche(doc)) {
    g.begin.forEach((e, i) => {
      for (const c of e.conds) eintrag(c.flag).prueft.push({ g: g.key, k: null, i, neg: c.neg, wo: "Beginn → " + e.target });
    });
    for (const k of g.nodes) {
      k.answers.forEach((a, i) => {
        const ref = (neg) => ({ g: g.key, k: k.id, i, neg, wo: "„" + kurz(a.text, 40) + "“" });
        for (const f of flagsVon(a, ["merkt sich"])) eintrag(f).setzt.push(ref(false));
        for (const f of flagsVon(a, ["vergisst"])) eintrag(f).vergisst.push(ref(false));
        for (const f of flagsVon(a, ["nur wenn"])) eintrag(f).prueft.push(ref(false));
        for (const f of flagsVon(a, ["nur wenn nicht"])) eintrag(f).prueft.push(ref(true));
      });
    }
  }
  for (const e of reg.values()) {
    e.spielSetzt = spiel ? spielKennt(spiel.setzt, e.name) : null;
    e.spielPrueft = spiel ? spielKennt(spiel.prueft, e.name) : null;
  }
  return reg;
}

/** Findet ein Merkmal in der Spielwissen-Liste: genau, als Anfang (abc_*) oder Ende (*_abc). */
export function spielKennt(l, f) {
  if (!l) return null;
  for (const m of l) {
    if (m === f) return m;
    if (m.includes("*") && musterRegex(m).test(f)) return m;
  }
  return null;
}

const _muster = new Map();
function musterRegex(m) {
  if (!_muster.has(m)) _muster.set(m, new RegExp("^" + m.split("*").map((t) => t.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".+") + "$"));
  return _muster.get(m);
}

export const kurz = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/** Welche Abschnitte führen hierher? */
export function eingaenge(g, id) {
  const r = [];
  g.begin.forEach((e, i) => {
    if (e.target === id) r.push({ k: null, i });
  });
  for (const k of g.nodes) k.answers.forEach((a, i) => {
    if (ziele(a).includes(id)) r.push({ k: k.id, i });
  });
  return r;
}

/** Erreichbarkeit und Ebenen (Abstand vom Beginn) für die Karte. */
export function ebenen(g) {
  const ids = new Map(g.nodes.map((k) => [k.id, k]));
  const tiefe = new Map();
  let welle = [];
  for (const e of g.begin) if (ids.has(e.target) && !tiefe.has(e.target)) tiefe.set(e.target, 0), welle.push(e.target);
  if (!welle.length && g.nodes.length) tiefe.set(g.nodes[0].id, 0), welle.push(g.nodes[0].id);
  let t = 0;
  while (welle.length) {
    t++;
    const naechste = [];
    for (const id of welle)
      for (const a of ids.get(id).answers)
        for (const z of ziele(a))
          if (ids.has(z) && !tiefe.has(z)) tiefe.set(z, t), naechste.push(z);
    welle = naechste;
  }
  return tiefe;
}

/** Abschnitt umbenennen: alle Verweise in diesem Gespräch mitziehen. */
export function knotenUmbenennen(g, alt, neu) {
  for (const k of g.nodes) {
    if (k.id === alt) k.id = neu;
    for (const a of k.answers) {
      if (a.target === alt) a.target = neu;
      for (const x of a.extras) if (x.k === "zufall") x.v = liste(x.v).map((z) => (z === alt ? neu : z)).join(", ");
    }
  }
  for (const e of g.begin) if (e.target === alt) e.target = neu;
}

/** Merkmal überall umbenennen. Gibt die Zahl der Stellen zurück. */
export function merkmalUmbenennen(doc, alt, neu) {
  let n = 0;
  for (const g of gespraeche(doc)) {
    for (const e of g.begin) for (const c of e.conds) if (c.flag === alt) (c.flag = neu), n++;
    for (const k of g.nodes)
      for (const a of k.answers)
        for (const x of a.extras)
          if (["nur wenn", "nur wenn nicht", "merkt sich", "vergisst"].includes(x.k)) {
            const l = liste(x.v);
            if (l.includes(alt)) {
              x.v = l.map((f) => (f === alt ? neu : f)).join(", ");
              n++;
            }
          }
  }
  return n;
}

export function neuerKnoten(id) {
  const k = { id, rest: "", notes: [], texts: [""], answers: [{ text: "(Weiter)", target: "", extras: [] }], fehler: [], _uid: uid(), _orig: null };
  return k;
}

export function neuesGespraech(key, name) {
  return {
    t: "conv", key, rest: name ? " · " + name : "", head: null, notes: [], begin: [{ conds: [], target: "start" }],
    nodes: [neuerKnoten("start")], fehler: [], _uid: uid(), _orig: null,
  };
}

/** Liste der Personen mit automatischem Gespräch (Notizen unter »# Personen mit automatischem Gespräch«). */
export function automatische(doc) {
  const r = [];
  let an = false;
  for (const b of doc.blocks) {
    if (b.t !== "raw") continue;
    for (const z of b.lines) {
      if (z.startsWith("# ")) an = /automatisch/i.test(z);
      else if (an && z.startsWith("> ")) {
        const t = z.slice(2);
        const key = erstesWort(t);
        r.push({ key, name: t.slice(key.length).replace(/^\s*·\s*/, "") });
      }
    }
  }
  return r;
}

// ------------------------------------------------------------------ Prüfen

const PLATZHALTER_STANDARD = ["abgabe", "anrede", "aufgabe", "auftraege", "bericht", "buchort", "buch", "erz", "er", "gold",
  "kraeuter", "lied", "name", "ort", "qualitaet", "rang", "seines", "seine", "verkaeufer", "zeit"];
const AKTIONEN_STANDARD = ["folgen", "bleiben", "arbeiten", "erkunden", "galerie", "unterricht", "auftraege_annehmen",
  "auftraege_abgeben", "verjagen", "fliehen", "beitreten", "alarm", "kampf", "unterwerfen", "herbeirufen", "plaene"];
const AKTION_VORSILBEN = ["ans:", "beg:", "bitt:", "geist:", "drama:"];

export function aktionen(spiel) {
  return (spiel && spiel.aktionen) || AKTIONEN_STANDARD;
}

/**
 * Prüft alles. Jede Meldung: {stufe: "fehler"|"warnung"|"hinweis", g, k, i, text, art}
 * art gruppiert gleichartige Meldungen.
 */
export function pruefen(doc, spiel = null) {
  const m = [];
  const add = (stufe, art, g, k, i, text) => m.push({ stufe, art, g, k, i, text });
  const keys = new Map();
  const akt = aktionen(spiel);
  const vors = (spiel && spiel.aktion_vorsilben) || AKTION_VORSILBEN;
  const platz = new Set((spiel && spiel.platzhalter) || PLATZHALTER_STANDARD);
  for (const g of gespraeche(doc)) {
    if (keys.has(g.key)) add("fehler", "doppelt", g.key, null, null, `Gespräch »${g.key}« gibt es zweimal. Das Spiel nimmt nur das untere.`);
    keys.set(g.key, g);
    for (const f of g.fehler || []) add("fehler", "format", g.key, null, null, f);
    const ids = new Map();
    for (const k of g.nodes) {
      if (ids.has(k.id)) add("fehler", "doppelt", g.key, k.id, null, `Abschnitt »${k.id}« gibt es zweimal. Das Spiel nimmt nur den unteren.`);
      ids.set(k.id, k);
      if (!/^[A-Za-z0-9_äöüÄÖÜß-]+$/.test(k.id)) add("fehler", "name", g.key, k.id, null, `Abschnittsname »${k.id}« darf nur Buchstaben, Ziffern und _ enthalten.`);
    }
    if (!g.nodes.length) add("fehler", "leer", g.key, null, null, "Gespräch ohne Abschnitte.");
    if (!g.begin.length) add("fehler", "beginn", g.key, null, null, "Kein »Beginn:«. Im Spiel schließt sich das Gespräch sofort.");
    else {
      const sonst = g.begin.findIndex((e) => !e.conds.length);
      if (sonst < 0) add("warnung", "beginn", g.key, null, null, "Keine »sonst«-Zeile im Beginn. Passt keine Bedingung, schließt sich das Gespräch sofort.");
      else if (sonst < g.begin.length - 1) add("warnung", "beginn", g.key, null, sonst + 1, "Zeilen nach »sonst« im Beginn kommen nie zum Zug.");
    }
    g.begin.forEach((e, i) => {
      if (!ids.has(e.target)) add("fehler", "ziel", g.key, null, i, `Beginn führt zu unbekanntem Abschnitt »${e.target}«.`);
    });
    const tiefe = ebenen(g);
    for (const k of g.nodes) {
      for (const f of k.fehler || []) add("fehler", "format", g.key, k.id, null, f);
      if (!tiefe.has(k.id)) add("hinweis", "unerreichbar", g.key, k.id, null, `Kein Weg führt zu »${k.id}«. Nur sinnvoll, wenn das Spiel ihn selbst öffnet.`);
      if (!k.texts.some((t) => t.trim())) add("warnung", "leer", g.key, k.id, null, "Abschnitt ohne Text.");
      for (const t of k.texts)
        for (const p of t.matchAll(/\{([a-z_]+)\}/g))
          if (!platz.has(p[1])) add("warnung", "platzhalter", g.key, k.id, null, `Unbekannter Platzhalter {${p[1]}}. Das Spiel füllt ihn nicht aus.`);
      k.answers.forEach((a, i) => {
        if (!a.text.trim()) add("fehler", "leer", g.key, k.id, i, "Antwort ohne Text.");
        for (const z of ziele(a)) if (!ids.has(z)) add("fehler", "ziel", g.key, k.id, i, `Antwort »${kurz(a.text, 30)}« führt zu unbekanntem Abschnitt »${z}«.`);
        let aktion = "";
        for (const x of a.extras) {
          if (x.kaputt) add("fehler", "format", g.key, k.id, i, `Zusatz ohne Doppelpunkt: »${x.k}«`);
          else if (!ZUSATZ_KEYS.has(x.k)) add("fehler", "format", g.key, k.id, i, `Unbekannter Zusatz »${x.k}«. Das Spiel überspringt ihn.`);
          else if (ROHSTOFFE.includes(x.k) && isNaN(parseFloat(x.v))) add("fehler", "format", g.key, k.id, i, `»${x.k}« braucht eine Zahl.`);
          else if (x.k === "aktion") aktion = x.v;
          else if (["kostet", "gibt"].includes(x.k))
            for (const t of liste(x.v)) {
              const p = t.split(/\s+/).filter(Boolean);
              if (!(p.length === 1 || (p.length === 2 && !isNaN(parseFloat(p[0])))))
                add("fehler", "format", g.key, k.id, i, `Menge unklar: »${t}« (so: 20 gold)`);
            }
          else if (x.k === "ruf")
            for (const t of liste(x.v).slice(1)) {
              const p = t.split(/\s+/);
              if (!(p.length === 2 && !isNaN(parseFloat(p[1])))) add("fehler", "format", g.key, k.id, i, `Ruf unklar: »${t}« (so: dank +3)`);
            }
        }
        if (aktion && !akt.includes(aktion) && !vors.some((v) => aktion.startsWith(v)))
          add("warnung", "aktion", g.key, k.id, i, `Aktion »${aktion}« kennt das Spiel nicht.`);
        if (aktion === "folgen" && !flagsVon(a, ["nur wenn nicht"]).some((f) => f.endsWith("_folgt")))
          add("hinweis", "folgen", g.key, k.id, i, `»folgen« ohne »nur wenn nicht: ${g.key}_folgt«. Die Antwort erscheint auch, wenn die Person schon folgt.`);
        if (aktion === "bleiben" && !flagsVon(a, ["nur wenn"]).some((f) => f.endsWith("_folgt")))
          add("hinweis", "folgen", g.key, k.id, i, `»bleiben« ohne »nur wenn: ${g.key}_folgt«.`);
      });
    }
  }
  // Merkmale über alle Gespräche
  for (const e of merkmalRegister(doc, spiel).values()) {
    const ref = e.prueft[0] || e.setzt[0] || e.vergisst[0];
    if (e.prueft.length && !e.setzt.length && !e.spielSetzt)
      add(spiel ? "warnung" : "hinweis", "merkmal", ref.g, ref.k, ref.i, `Merkmal »${e.name}« wird geprüft, aber nirgends gesetzt${spiel ? "" : " (Spielwissen fehlt, vielleicht setzt es das Spiel)"}.`);
    if (e.setzt.length && !e.prueft.length && !e.spielPrueft)
      add("hinweis", "merkmal", ref.g, ref.k, ref.i, `Merkmal »${e.name}« wird gesetzt, aber nirgends benutzt.`);
  }
  const rang = { fehler: 0, warnung: 1, hinweis: 2 };
  m.sort((a, b) => rang[a.stufe] - rang[b.stufe]);
  return m;
}

// ------------------------------------------------------------------ Unterschied

/** Zeilen-Unterschied (LCS), für die Vorschau vor dem Speichern. */
export function unterschied(alt, neu) {
  const a = alt.split("\n"), b = neu.split("\n");
  // gemeinsamen Anfang und Ende abschneiden, damit es schnell bleibt
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const A = a.slice(s, a.length - e), B = b.slice(s, b.length - e);
  const n = A.length, mm = B.length;
  if (n * mm > 4e6) return { start: s, ops: [...A.map((t) => ["-", t]), ...B.map((t) => ["+", t])] };
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(mm + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = mm - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops = [];
  let i = 0, j = 0;
  while (i < n && j < mm) {
    if (A[i] === B[j]) ops.push(["=", A[i]]), i++, j++;
    else if (L[i + 1][j] >= L[i][j + 1]) ops.push(["-", A[i++]]);
    else ops.push(["+", B[j++]]);
  }
  while (i < n) ops.push(["-", A[i++]]);
  while (j < mm) ops.push(["+", B[j++]]);
  return { start: s, ops };
}

/**
 * Eigene Änderungen auf eine neuere Fassung der Datei übertragen (wenn
 * jemand anderes in der Zwischenzeit gespeichert hat).
 * basis: Text, auf dem die Änderungen beruhen; mein: Dokument mit Änderungen;
 * fremd: neuer Text aus GitHub. Ergebnis: {doc, konflikte: [text]}
 */
export function uebertragen(basisText, mein, fremdText) {
  const basis = lesen(basisText);
  const fremd = lesen(fremdText);
  const konflikte = [];
  const keyMap = (d) => new Map(gespraeche(d).map((g) => [g.key, g]));
  const B = keyMap(basis), F = keyMap(fremd), M = keyMap(mein);
  const nodeText = (g, id) => {
    const k = g && g.nodes.find((n) => n.id === id);
    return k ? knotenSchluessel(k) : null;
  };
  for (const [key, mg] of M) {
    const bg = B.get(key), fg = F.get(key);
    if (!bg) {
      // neues Gespräch
      if (fg) konflikte.push(`Gespräch »${key}« wurde auch woanders neu angelegt. Deine Fassung gilt.`);
      if (fg) fremd.blocks[fremd.blocks.indexOf(fg)] = mg;
      else fremd.blocks.push(mg);
      continue;
    }
    if (!fg) {
      konflikte.push(`Gespräch »${key}« wurde woanders gelöscht. Deine Fassung wird wieder eingefügt.`);
      fremd.blocks.push(mg);
      continue;
    }
    if (kopfSchluessel(mg) !== kopfSchluessel(bg)) {
      if (kopfSchluessel(fg) !== kopfSchluessel(bg)) konflikte.push(`»${key}«, Beginn: beide geändert. Deine Fassung gilt.`);
      fg.rest = mg.rest; fg.notes = mg.notes; fg.begin = mg.begin;
    }
    const bIds = new Set(bg.nodes.map((n) => n.id));
    for (const mk of mg.nodes) {
      const bt = nodeText(bg, mk.id);
      const mt = knotenSchluessel(mk);
      if (bt === mt) continue;
      const fi = fg.nodes.findIndex((n) => n.id === mk.id);
      const ft = fi >= 0 ? knotenSchluessel(fg.nodes[fi]) : null;
      if (ft !== null && bt !== null && ft !== bt) konflikte.push(`»${key} · ${mk.id}«: beide geändert. Deine Fassung gilt.`);
      if (fi >= 0) fg.nodes[fi] = mk;
      else {
        // neuer Abschnitt: hinter den Vorgänger aus meiner Fassung setzen
        const vor = mg.nodes[mg.nodes.indexOf(mk) - 1];
        const vi = vor ? fg.nodes.findIndex((n) => n.id === vor.id) : -1;
        fg.nodes.splice(vi + 1, 0, mk);
      }
    }
    // gelöschte Abschnitte
    for (const id of bIds) {
      if (mg.nodes.some((n) => n.id === id)) continue;
      const fi = fg.nodes.findIndex((n) => n.id === id);
      if (fi >= 0) {
        if (knotenSchluessel(fg.nodes[fi]) !== nodeText(bg, id)) konflikte.push(`»${key} · ${id}«: woanders geändert, von dir gelöscht. Gelöscht.`);
        fg.nodes.splice(fi, 1);
      }
    }
  }
  for (const [key] of B) {
    if (M.has(key)) continue;
    const fg = F.get(key);
    if (fg) fremd.blocks.splice(fremd.blocks.indexOf(fg), 1);
  }
  return { doc: fremd, konflikte };
}
