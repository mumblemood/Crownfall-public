// Crownfall-Editor: Oberfläche für Gespräche, Personen (NPCs) und Items.
// Die Logik steht in model.js (Gespräche), daten.js (JSON-Daten) und github.js.
import * as M from "./model.js";
import * as D from "./daten.js";
import * as G from "./github.js";

// ------------------------------------------------------------------ Zustand

const SPEICHER = "crownfallDialogEditor";
const STANDARD = { repo: "mumblemood/Crownfall", branch: "main", path: "packs/beispiel_pack/data/gespraeche.md", token: "" };

const S = {
  cfg: { ...STANDARD },
  basis: "", // Gesprächsdatei, wie sie auf GitHub liegt
  sha: "",
  doc: null,
  // JSON-Dateien: {name: {pfad, basis (Text), sha, nl, obj (aktuell)}}
  json: {},
  namen: {}, // sprite_namen.json: alter Bildname -> Datei
  spiel: null, // spielwissen.json
  meld: [], // Prüfmeldungen
  register: null,
  basisGespraeche: new Map(), // key -> Text (zum Erkennen von Änderungen)
  rueck: [],
  vor: [],
  graphZoom: 1,
  probe: null,
  lokal: false, // Testbetrieb ohne GitHub (?datei=...)
};
const JSON_DATEIEN = { prototyp: "data/prototyp.json", items: "data/items.json" };

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const enc = encodeURIComponent;
const packOrdner = () => S.cfg.path.replace(/data\/[^/]+$/, "");
const proto = () => S.json.prototyp && S.json.prototyp.obj;
const itemsDaten = () => S.json.items && S.json.items.obj;

function ladeEinstellungen() {
  try {
    const j = JSON.parse(localStorage.getItem(SPEICHER + ".cfg") || "{}");
    Object.assign(S.cfg, j);
  } catch {}
}
function sichereEinstellungen() {
  try {
    localStorage.setItem(SPEICHER + ".cfg", JSON.stringify(S.cfg));
  } catch {}
}

// Entwurf: Änderungen bleiben auf dem Handy, bis sie gespeichert sind
let entwurfTimer = 0;
function entwurfMerken(sofort = false) {
  clearTimeout(entwurfTimer);
  const tun = () => {
    try {
      const geaenderteJson = jsonAenderungen();
      if (!aenderungen().length && !geaenderteJson.length) return localStorage.removeItem(SPEICHER + ".entwurf");
      const json = {};
      for (const a of geaenderteJson) json[a.name] = { basis: S.json[a.name].basis, text: a.text };
      localStorage.setItem(SPEICHER + ".entwurf", JSON.stringify({ cfg: cfgSchluessel(), basis: S.basis, text: M.schreiben(S.doc), json, zeit: Date.now() }));
    } catch (e) {
      melden("Entwurf konnte auf dem Handy nicht zwischengespeichert werden.", true);
    }
  };
  if (sofort) tun();
  else entwurfTimer = setTimeout(tun, 400);
}
const cfgSchluessel = () => S.cfg.repo + "|" + S.cfg.branch + "|" + S.cfg.path;

// ------------------------------------------------------------------ Laden

async function laden() {
  const p = new URLSearchParams(location.search);
  if (p.get("datei")) {
    // Testbetrieb: Dateien direkt vom selben Server lesen, Speichern nur als Anzeige
    S.lokal = true;
    const ordner = p.get("datei").replace(/data\/[^/]+$/, "");
    const holen = async (pfad) => {
      const r = await fetch(pfad);
      return r.ok ? await r.text() : null;
    };
    S.basis = await holen(p.get("datei"));
    S.sha = "lokal";
    if (p.get("spiel")) S.spiel = JSON.parse(await holen(p.get("spiel")));
    for (const [name, pfad] of Object.entries(JSON_DATEIEN)) {
      const t = await holen(ordner + pfad);
      if (t) jsonUebernehmen(name, ordner + pfad, t, "lokal");
    }
    const n = await holen(ordner + "sprite_namen.json");
    S.namen = n ? JSON.parse(n).sprites || {} : {};
    uebernehmen(S.basis);
    return entwurfPruefen();
  }
  if (!S.cfg.token) {
    location.hash = "#einstellungen";
    return;
  }
  $("#haupt").innerHTML = `<p class="laden">Lade Gespräche, Personen und Items aus ${esc(S.cfg.repo)} …</p>`;
  const ordner = packOrdner();
  const [datei, spiel, namen, ...json] = await Promise.all([
    G.laden(S.cfg, S.cfg.path),
    G.laden(S.cfg, "tools/dialog_editor/spielwissen.json").catch(() => null),
    G.laden(S.cfg, ordner + "sprite_namen.json").catch(() => null),
    ...Object.values(JSON_DATEIEN).map((pf) => G.laden(S.cfg, ordner + pf).catch(() => null)),
  ]);
  S.basis = datei.text;
  S.sha = datei.sha;
  S.spiel = spiel ? JSON.parse(spiel.text) : null;
  S.namen = namen ? JSON.parse(namen.text).sprites || {} : {};
  S.json = {};
  Object.keys(JSON_DATEIEN).forEach((name, i) => {
    if (json[i]) jsonUebernehmen(name, ordner + JSON_DATEIEN[name], json[i].text, json[i].sha);
  });
  uebernehmen(S.basis);
  entwurfPruefen();
}

function jsonUebernehmen(name, pfad, text, sha) {
  S.json[name] = { pfad, basis: text, sha, nl: text.endsWith("\n"), obj: D.jsonLesen(text) };
}

function uebernehmen(text, doc = null) {
  S.doc = doc || M.lesen(text);
  S.basisGespraeche = new Map(M.gespraeche(M.lesen(S.basis)).map((g) => [g.key, M.schreiben({ blocks: [g] })]));
  S.rueck = [];
  S.vor = [];
  geaendert(false);
}

function entwurfPruefen() {
  let e = null;
  try {
    e = JSON.parse(localStorage.getItem(SPEICHER + ".entwurf") || "null");
  } catch {}
  if (e && e.cfg === cfgSchluessel() && e.text) {
    const r = M.uebertragen(e.basis, M.lesen(e.text), S.basis);
    S.doc = r.doc;
    const konflikte = r.konflikte;
    for (const [name, j] of Object.entries(e.json || {})) {
      const f = S.json[name];
      if (!f) continue;
      try {
        const z = D.zusammenfuehren(D.jsonLesen(j.basis), D.jsonLesen(j.text), f.obj);
        f.obj = z.wert;
        konflikte.push(...z.konflikte);
      } catch {}
    }
    geaendert(false);
    const n = aenderungen().length + jsonAenderungen().length;
    if (n) melden(`Dein Entwurf mit ungespeicherten Änderungen ist wieder da.` + (konflikte.length ? " " + konflikte.join(" ") : ""));
  }
  zeigen();
}

// ------------------------------------------------------------------ Ändern

function schnappschuss() {
  const j = {};
  for (const [k, f] of Object.entries(S.json)) j[k] = f.obj;
  return structuredClone({ doc: S.doc, json: j });
}
function zurueckholen(s) {
  S.doc = s.doc;
  for (const [k, o] of Object.entries(s.json)) if (S.json[k]) S.json[k].obj = o;
}

/** Vor jeder Änderung aufrufen: merkt den alten Stand fürs Rückgängigmachen. */
function aendern(fn) {
  S.rueck.push(schnappschuss());
  if (S.rueck.length > 30) S.rueck.shift();
  S.vor = [];
  fn();
  geaendert();
}

function geaendert(merken = true) {
  S.meld = M.pruefen(S.doc, S.spiel);
  S.register = M.merkmalRegister(S.doc, S.spiel);
  if (proto() || itemsDaten()) {
    const gebiete = new Set([...((proto() && proto().gebiete) || []), ...((proto() && proto().innenraeume) || [])].map((g) => g.id));
    const keys = new Set(M.gespraeche(S.doc).map((g) => g.key));
    S.meld.push(...D.datenPruefen(proto(), itemsDaten(), keys, gebiete));
    const rang = { fehler: 0, warnung: 1, hinweis: 2 };
    S.meld.sort((a, b) => rang[a.stufe] - rang[b.stufe]);
    // Personen, die erst bei einem Merkmal erscheinen oder verschwinden, gehören ins Register
    for (const p of D.npcs(proto())) {
      for (const [feld, wo] of [["erscheint_wenn", "erscheint, wenn"], ["verschwindet_wenn", "verschwindet, wenn"]]) {
        if (!p[feld]) continue;
        if (!S.register.has(p[feld])) S.register.set(p[feld], { name: p[feld], setzt: [], prueft: [], vergisst: [], spielSetzt: S.spiel ? M.spielKennt(S.spiel.setzt, p[feld]) : null, spielPrueft: "npc" });
        S.register.get(p[feld]).prueft.push({ npc: p.id, wo: (p.name || p.id) + " " + wo });
      }
    }
  }
  if (merken) entwurfMerken();
  const f = S.meld.filter((m) => m.stufe === "fehler").length;
  const w = S.meld.filter((m) => m.stufe === "warnung").length;
  const ni = $("#n-pruef");
  ni.textContent = f || w || "";
  ni.className = f ? "" : "gold";
  $("#n-aend").textContent = aenderungen().length + jsonAenderungen().length || "";
  $("#n-aend").className = "gold";
  $("#rueck").disabled = !S.rueck.length;
  $("#vor").disabled = !S.vor.length;
}

function rueckgaengig() {
  if (!S.rueck.length) return;
  S.vor.push(schnappschuss());
  zurueckholen(S.rueck.pop());
  geaendert();
  zeigen();
}
function wiederholen() {
  if (!S.vor.length) return;
  S.rueck.push(schnappschuss());
  zurueckholen(S.vor.pop());
  geaendert();
  zeigen();
}

const gText = (g) => M.schreiben({ blocks: [g] });
const istGeaendert = (g) => S.basisGespraeche.get(g.key) !== gText(g);

/** Liste der geänderten, neuen und gelöschten Gespräche */
function aenderungen() {
  const r = [];
  const jetzt = new Set();
  for (const g of M.gespraeche(S.doc)) {
    jetzt.add(g.key);
    if (!S.basisGespraeche.has(g.key)) r.push({ key: g.key, art: "neu" });
    else if (istGeaendert(g)) r.push({ key: g.key, art: "geändert" });
  }
  for (const k of S.basisGespraeche.keys()) if (!jetzt.has(k)) r.push({ key: k, art: "gelöscht" });
  return r;
}

/** Geänderte JSON-Dateien: [{name, pfad, text}] */
function jsonAenderungen() {
  const r = [];
  for (const [name, f] of Object.entries(S.json)) {
    const text = D.jsonSchreiben(f.obj, f.nl);
    if (text !== f.basis) r.push({ name, pfad: f.pfad, text });
  }
  return r;
}

const gespraech = (key) => (S.doc ? M.gespraeche(S.doc).find((g) => g.key === key) : null);
const knoten = (g, id) => g && g.nodes.find((k) => k.id === id);
const nameVon = (g) => g.rest.replace(/^\s*·\s*/, "").trim() || g.key;
const kurzName = (g) => nameVon(g).replace(/\s*\(.*$/, "");

// ------------------------------------------------------------------ Meldung

let meldTimer = 0;
function melden(text, fehler = false) {
  const m = $("#meldung");
  m.textContent = text;
  m.className = fehler ? "fehler" : "";
  m.hidden = false;
  clearTimeout(meldTimer);
  meldTimer = setTimeout(() => (m.hidden = true), fehler ? 9000 : 5000);
}
$("#meldung").addEventListener("click", () => ($("#meldung").hidden = true));

// ------------------------------------------------------------------ Bilder

// Bilder heißen im Spiel z. B. »portraets/sylka.png«; die echte Datei steht in sprite_namen.json.
const bilder = new Map();
function bildLaden(logisch, el) {
  if (!logisch || !el) return;
  const datei = S.namen[logisch] || logisch;
  const pfad = packOrdner() + datei;
  if (!bilder.has(pfad)) {
    let p;
    if (S.lokal) {
      const basis = new URLSearchParams(location.search).get("datei").replace(/data\/[^/]+$/, "");
      p = fetch(basis + datei).then((r) => (r.ok ? r.blob() : null));
    } else if (S.cfg.token) p = G.blob(S.cfg, pfad);
    else return;
    bilder.set(pfad, p.then((b) => (b && b.size ? URL.createObjectURL(b) : null)).catch(() => null));
  }
  bilder.get(pfad).then((url) => {
    if (url && el.isConnected) {
      el.style.backgroundImage = `url(${url})`;
      el.textContent = "";
    }
  });
}

/** Porträt einer Person (oder eines Gesprächs mit diesem Schlüssel) */
function portraetName(id) {
  const p = npcVon(id);
  const namen = [p && p.portraet, id].filter(Boolean).map((n) => "portraets/" + n + ".png");
  if (p && p.bild) namen.push("portraets/bild_" + p.bild.split("/").pop().replace(/\.png$/, "") + ".png");
  return namen.find((n) => S.namen[n]) || namen[0];
}
function portraet(key, el) {
  bildLaden(portraetName(key), el);
}

// Bilder in Listen erst laden, wenn sie zu sehen sind
const sichtbar = "IntersectionObserver" in window
  ? new IntersectionObserver((eintraege) => {
      for (const e of eintraege) {
        if (!e.isIntersecting) continue;
        sichtbar.unobserve(e.target);
        bildLaden(e.target.dataset.bild, e.target);
      }
    }, { rootMargin: "200px" })
  : null;

const npcVon = (id) => D.npcs(proto()).find((p) => p.id === id);
/** Person zu einem Gespräch: gleicher Schlüssel oder Feld »gespraech« */
const npcZuGespraech = (key) => D.npcs(proto()).find((p) => p.id === key) || D.npcs(proto()).find((p) => p.gespraech === key);
/** Gespräch einer Person */
const gespraechZuNpc = (p) => gespraech(p.gespraech || p.id);

// ------------------------------------------------------------------ Ansichten

function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  const teile = h.split("/");
  return { ansicht: teile[0] || "personen", a: teile[1], b: teile[2] };
}

let letzteRoute = "";
function zeigen() {
  if (!S.doc && route().ansicht !== "einstellungen") return;
  const r = route();
  const schluessel = location.hash;
  const scroll = schluessel === letzteRoute ? window.scrollY : 0;
  const graphScroll = schluessel === letzteRoute && $(".graph-rahmen") ? [$(".graph-rahmen").scrollLeft, $(".graph-rahmen").scrollTop] : null;
  letzteRoute = schluessel;
  const nav = { personen: "personen", p: "personen", k: "personen", npcs: "npcs", n: "npcs", items: "items", i: "items", merkmale: "merkmale", m: "merkmale", speichern: "speichern" }[r.ansicht];
  document.querySelectorAll("#unten a").forEach((a) => a.classList.toggle("an", a.dataset.nav === nav));
  $("#zurueck").hidden = !["p", "k", "m", "n", "i", "pruefung"].includes(r.ansicht);
  const html = {
    personen: ansichtPersonen,
    p: ansichtPerson,
    k: ansichtKnoten,
    npcs: ansichtNpcs,
    n: ansichtNpc,
    items: ansichtItems,
    i: ansichtItem,
    merkmale: ansichtMerkmale,
    m: ansichtMerkmal,
    pruefung: ansichtPruefung,
    speichern: ansichtSpeichern,
    einstellungen: ansichtEinstellungen,
  }[r.ansicht];
  $("#haupt").innerHTML = html ? html(r) : "";
  nachZeigen(r);
  window.scrollTo(0, scroll);
  const gr = $(".graph-rahmen");
  if (gr) {
    if (graphScroll) [gr.scrollLeft, gr.scrollTop] = graphScroll;
    else gr.scrollLeft = Math.max(0, +gr.dataset.start - gr.clientWidth / 2);
  }
}

function titel(t, u = "") {
  $("#titel b").textContent = t;
  $("#untertitel").textContent = u;
}

// ---------- Personen

let personFilter = "alle";
let personSuche = "";

function ansichtPersonen() {
  titel("Gespräche", `${M.gespraeche(S.doc).length} Gespräche · ${S.cfg.branch}`);
  const fehlerJe = new Map();
  for (const m of S.meld) if (m.stufe !== "hinweis") fehlerJe.set(m.g, (fehlerJe.get(m.g) || 0) + 1);
  const aend = new Set(aenderungen().map((a) => a.key));
  const q = personSuche.toLowerCase();
  const liste = M.gespraeche(S.doc).filter((g) => {
    if (personFilter === "fehler" && !fehlerJe.has(g.key)) return false;
    if (personFilter === "geaendert" && !aend.has(g.key)) return false;
    if (!q) return true;
    if ((g.key + " " + g.rest).toLowerCase().includes(q)) return true;
    // auch im Text suchen
    return g.nodes.some((k) => k.texts.some((t) => t.toLowerCase().includes(q)) || k.answers.some((a) => a.text.toLowerCase().includes(q)));
  });
  return `
  <div class="suche">
    <input id="suche-personen" type="search" placeholder="Person oder Text suchen …" value="${esc(personSuche)}" autocomplete="off">
    <div class="filter">
      ${[["alle", "Alle"], ["fehler", "Mit Meldungen"], ["geaendert", "Geändert"]].map(([k, t]) => `<button data-a="personfilter" data-v="${k}" class="${personFilter === k ? "an" : ""}">${t}</button>`).join("")}
    </div>
  </div>
  <div class="liste">
    ${liste.map((g) => `
      <a class="eintrag ${aend.has(g.key) ? "geaendert" : ""}" href="#p/${enc(g.key)}">
        <span class="ava" data-bild="${esc(portraetName(g.key))}">${esc(kurzName(g)[0] || "?")}</span>
        <span class="wachs"><b>${esc(nameVon(g))}</b><small>${esc(g.key)} · ${g.nodes.length} Abschnitte</small></span>
        ${fehlerJe.has(g.key) ? `<span class="marke m-w">${fehlerJe.get(g.key)}</span>` : ""}
        ${aend.has(g.key) ? `<span class="marke m-g">geändert</span>` : ""}
      </a>`).join("") || `<p class="mut">Nichts gefunden.</p>`}
  </div>
  <p><button class="knopf gruen" data-a="neuesgespraech">+ Neues Gespräch</button></p>`;
}

// ---------- Person (Beginn + Karte/Liste/Probe)

function ansichtPerson(r) {
  const g = gespraech(r.a);
  if (!g) return `<p>Gespräch »${esc(r.a)}« gibt es nicht.</p>`;
  const art = r.b || "karte";
  titel(nameVon(g), g.key);
  const meld = S.meld.filter((m) => m.g === g.key && m.stufe !== "hinweis");
  return `
  <div class="zeile">
    <span class="ava gross" id="ava-person">${esc(kurzName(g)[0] || "?")}</span>
    <div class="wachs">
      <label class="lbl" for="g-name" style="margin-top:0">Name (Rolle)</label>
      <input id="g-name" data-c="gname" data-g="${esc(g.key)}" value="${esc(nameVon(g))}">
      <div class="hilfe">Schlüssel: <b>${esc(g.key)}</b> (bleibt fest, das Spiel erkennt die Person daran)</div>
    </div>
  </div>
  ${(() => {
    const p = npcZuGespraech(g.key);
    return p ? `<p><a class="knopf klein" href="#n/${enc(p.id)}">Steckbrief von ${esc(p.name || p.id)} bearbeiten ›</a></p>` : "";
  })()}
  ${meld.length ? `<ul class="fehlerliste">${meld.slice(0, 4).map(meldungZeile).join("")}${meld.length > 4 ? `<li class="hinweis"><a href="#pruefung">… ${meld.length - 4} weitere</a></li>` : ""}</ul>` : ""}
  <div class="reiter">
    ${[["karte", "Karte"], ["liste", "Liste"], ["probe", "Probespielen"]].map(([k, t]) => `<button data-a="go" data-v="#p/${enc(g.key)}/${k}" class="${art === k ? "an" : ""}">${t}</button>`).join("")}
  </div>
  ${art === "karte" ? ansichtGraph(g) : art === "liste" ? beginnKarte(g) + ansichtListe(g) : ansichtProbe(g)}
  `;
}

function beginnKarte(g) {
  const ids = g.nodes.map((k) => k.id);
  const merkmale = [...S.register.keys()].sort();
  return `
  <div class="karte">
    <h3>Beginn</h3>
    <div class="hilfe">Die erste passende Regel bestimmt, womit das Gespräch anfängt. Besondere Fälle nach oben, »sonst« nach unten.</div>
    ${g.begin.map((e, i) => `
      <div class="beginn-regel">
        ${e.conds.map((c, j) => `
          <div class="bed-zeile">
            <select data-c="bedneg" data-g="${esc(g.key)}" data-i="${i}" data-j="${j}"><option value="0" ${c.neg ? "" : "selected"}>wenn</option><option value="1" ${c.neg ? "selected" : ""}>wenn nicht</option></select>
            <input list="dl-merkmale" data-c="bedflag" data-g="${esc(g.key)}" data-i="${i}" data-j="${j}" value="${esc(c.flag)}">
            <button class="mini" data-a="bedweg" data-g="${esc(g.key)}" data-i="${i}" data-j="${j}" aria-label="Bedingung entfernen">✕</button>
          </div>`).join("") || `<div class="mut klein" style="margin-bottom:6px">sonst (gilt immer)</div>`}
        <div class="zeile">
          <span style="color:var(--gold);font-size:20px">→</span>
          <select class="wachs" data-c="beginziel" data-g="${esc(g.key)}" data-i="${i}">${zielOptionen(ids, e.target, false)}</select>
          <button class="mini" data-a="bedplus" data-g="${esc(g.key)}" data-i="${i}" title="Bedingung dazu">+</button>
          <button class="mini" data-a="beginauf" data-g="${esc(g.key)}" data-i="${i}" ${i ? "" : "disabled"} aria-label="Nach oben">↑</button>
          <button class="mini" data-a="beginweg" data-g="${esc(g.key)}" data-i="${i}" aria-label="Regel entfernen">✕</button>
        </div>
      </div>`).join("")}
    <button class="knopf klein gruen" data-a="beginplus" data-g="${esc(g.key)}">+ Regel</button>
    <datalist id="dl-merkmale">${merkmale.map((f) => `<option value="${esc(f)}">`).join("")}</datalist>
  </div>`;
}

function zielOptionen(ids, wert, mitEnde = true) {
  const opts = [];
  if (mitEnde) opts.push(`<option value="" ${wert === "" ? "selected" : ""}>Ende (Gespräch schließt)</option>`);
  if (wert && !ids.includes(wert)) opts.push(`<option value="${esc(wert)}" selected>⚠ ${esc(wert)} (gibt es nicht)</option>`);
  for (const id of ids) opts.push(`<option value="${esc(id)}" ${id === wert ? "selected" : ""}>${esc(id)}</option>`);
  opts.push(`<option value="__neu">+ Neuer Abschnitt …</option>`);
  return opts.join("");
}

function antwortArt(a) {
  const s = M.antwortSpielform(a);
  if (M.istAuftrag(s)) return "auftrag";
  if (s.handel) return "handel";
  if (M.istDrohung(s)) return "drohung";
  return "";
}

const knotenSig = (k) => JSON.stringify([k.texts, k.answers.map((a) => [a.text, a.target, a.extras])]);
function knotenGeaendertGegenBasis(g, k) {
  if (S._basisKnotenText !== S.basis) {
    S._basisKnoten = new Map();
    for (const bg of M.gespraeche(M.lesen(S.basis))) for (const bk of bg.nodes) S._basisKnoten.set(bg.key + "/" + bk.id, knotenSig(bk));
    S._basisKnotenText = S.basis;
  }
  return S._basisKnoten.get(g.key + "/" + k.id) !== knotenSig(k);
}

function ansichtListe(g) {
  const tiefe = M.ebenen(g);
  const reihen = [...g.nodes].sort((a, b) => (tiefe.get(a.id) ?? 999) - (tiefe.get(b.id) ?? 999));
  const fehl = new Set(S.meld.filter((m) => m.g === g.key && m.stufe === "fehler").map((m) => m.k));
  return reihen.map((k) => {
    const ein = M.eingaenge(g, k.id);
    return `
    <div class="karte ${fehl.has(k.id) ? "fehl" : knotenGeaendertGegenBasis(g, k) ? "gold" : ""}" id="kn-${esc(k.id)}">
      <a href="#k/${enc(g.key)}/${enc(k.id)}" style="color:inherit;text-decoration:none;display:block">
        <div class="zeile"><h3 class="wachs" style="margin:0">${esc(k.id)}</h3>${tiefe.has(k.id) ? "" : `<span class="marke m-h">kein Weg hierher</span>`}<span class="mut">›</span></div>
        <div style="white-space:pre-wrap;margin-top:4px">${esc(M.kurz(k.texts[0] || "", 220))}</div>
        ${k.texts.length > 1 ? `<div class="hilfe">+ ${k.texts.length - 1} weitere Fassung${k.texts.length > 2 ? "en" : ""}</div>` : ""}
      </a>
      <div class="chips">
        ${k.answers.map((a) => `<a class="chip ${antwortArt(a) === "drohung" ? "drohung" : "ziel"}" href="${a.target ? "#kn-" + esc(a.target) : "#"}" data-a="springe" data-v="${esc(a.target)}">${esc(M.kurz(a.text, 34))} → ${esc(a.target || "Ende")}</a>`).join("")}
      </div>
      ${ein.length ? `<div class="hilfe" style="margin-top:6px">Kommt von: ${ein.map((e) => (e.k ? esc(e.k) : "Beginn")).filter((v, i, l) => l.indexOf(v) === i).join(", ")}</div>` : ""}
    </div>`;
  }).join("") + `<button class="knopf gruen" data-a="knotenplus" data-g="${esc(g.key)}">+ Abschnitt</button>`;
}

// ---------- Karte (Graph)

const KB = 156, KH = 64, AX = 16, AY = 54;

function layout(g) {
  const tiefe = M.ebenen(g);
  let max = 0;
  for (const t of tiefe.values()) max = Math.max(max, t);
  const ebenen = [];
  for (const k of g.nodes) {
    const t = tiefe.has(k.id) ? tiefe.get(k.id) : max + 1;
    (ebenen[t] = ebenen[t] || []).push(k);
  }
  const pos = new Map();
  // Reihenfolge je Ebene nach dem Mittel der Vorgänger (zwei Durchgänge)
  const eltern = new Map(g.nodes.map((k) => [k.id, []]));
  for (const k of g.nodes) for (const a of k.answers) for (const z of M.ziele(a)) if (eltern.has(z)) eltern.get(z).push(k.id);
  for (let durch = 0; durch < 2; durch++) {
    ebenen.forEach((reihe, t) => {
      if (!reihe) return;
      if (t > 0 || durch > 0) {
        const mittel = (k) => {
          const ps = eltern.get(k.id).map((p) => pos.get(p)).filter((p) => p && p.t < t);
          return ps.length ? ps.reduce((s, p) => s + p.i, 0) / ps.length : 1e9;
        };
        reihe.sort((a, b) => mittel(a) - mittel(b));
      }
      reihe.forEach((k, i) => pos.set(k.id, { t, i, n: reihe.length }));
    });
  }
  const breit = Math.max(...ebenen.map((r) => (r ? r.length : 0)), 1);
  const B = Math.max(breit * (KB + AX) + AX, 400);
  for (const p of pos.values()) {
    const reiheB = p.n * (KB + AX) - AX;
    p.x = (B - reiheB) / 2 + p.i * (KB + AX);
    p.y = S._graphOben + p.t * (KH + AY);
  }
  const H = S._graphOben + ebenen.length * (KH + AY) + 10;
  return { pos, B, H };
}

function zeilenUmbruch(s, n, max) {
  const w = s.replace(/\s+/g, " ").trim().split(" ");
  const z = [""];
  for (const x of w) {
    if ((z[z.length - 1] + " " + x).trim().length > n) {
      if (z.length >= max) {
        z[z.length - 1] = M.kurz(z[z.length - 1] + " …", n);
        break;
      }
      z.push(x);
    } else z[z.length - 1] = (z[z.length - 1] + " " + x).trim();
  }
  return z;
}

function ansichtGraph(g) {
  S._graphOben = 40 + Math.min(4, g.begin.length) * 15 + 30;
  const { pos, B, H } = layout(g);
  const fehl = new Set(S.meld.filter((m) => m.g === g.key && m.stufe === "fehler").map((m) => m.k));
  const tiefe = M.ebenen(g);
  const kanten = [];
  for (const k of g.nodes) {
    const p = pos.get(k.id);
    k.answers.forEach((a, ai) => {
      const art = antwortArt(a);
      const s = M.antwortSpielform(a);
      const cls = art === "drohung" ? "drohung" : s.merke ? "merke" : s.wenn || s.nicht ? "bed" : "";
      for (const z of M.ziele(a)) {
        const q = pos.get(z);
        if (!q) continue;
        const x1 = p.x + KB / 2 + (ai - (k.answers.length - 1) / 2) * 10, y1 = p.y + KH;
        const x2 = q.x + KB / 2, y2 = q.y;
        if (q.t > p.t) kanten.push(`<path class="g-kante ${cls}" d="M${x1},${y1} C${x1},${y1 + AY / 1.4} ${x2},${y2 - AY / 1.4} ${x2},${y2}" marker-end="url(#pf)"/>`);
        else {
          // zurück oder gleiche Ebene: seitlich herum
          const sx = p.x + KB, sy = p.y + KH / 2, tx = q.x + KB, ty = q.y + KH / 2;
          const aus = 34 + Math.abs(p.t - q.t) * 8;
          kanten.push(`<path class="g-kante zurueck ${cls}" d="M${sx},${sy} C${sx + aus},${sy} ${tx + aus},${ty} ${tx},${ty}" marker-end="url(#pf)"/>`);
        }
      }
    });
  }
  // Beginn oben
  const startZiele = g.begin.map((e) => e.target);
  const beginnText = g.begin.map((e) => (e.conds.length ? M.bedingungText(e.conds).replace(/wenn /g, "") : "sonst") + " → " + e.target);
  const beginnZeilen = beginnText.slice(0, 3).concat(beginnText.length > 3 ? [`+ ${beginnText.length - 3} weitere`] : []);
  const bw = Math.min(B - 20, 330);
  const bh = 14 + beginnZeilen.length * 15;
  const bx = 10;
  const beginn = `<g class="g-beginn" data-a="go" data-v="#p/${enc(g.key)}/liste"><rect x="${bx}" y="6" width="${bw}" height="${bh}" rx="10"/>${beginnZeilen.map((t, i) => `<text x="${bx + 10}" y="${23 + i * 15}">${esc(M.kurz(t, 40))}</text>`).join("")}</g>`;
  for (const z of new Set(startZiele)) {
    const q = pos.get(z);
    if (q && q.t === 0) kanten.push(`<path class="g-kante bed" d="M${bx + 40},${6 + bh} C${bx + 40},${q.y - 20} ${q.x + KB / 2},${6 + bh + 20} ${q.x + KB / 2},${q.y}" marker-end="url(#pf)"/>`);
  }
  const H2 = H;
  const boxen = g.nodes.map((k) => {
    const p = pos.get(k.id);
    const cls = [startZiele.includes(k.id) ? "start" : "", fehl.has(k.id) ? "fehl" : knotenGeaendertGegenBasis(g, k) ? "geaendert" : "", tiefe.has(k.id) ? "" : "weg"].join(" ");
    const zl = zeilenUmbruch(k.texts[0] || "", 26, 2);
    const enden = k.answers.filter((a) => !a.target).length;
    return `<g class="g-knoten ${cls}" data-a="go" data-v="#k/${enc(g.key)}/${enc(k.id)}">
      <rect x="${p.x}" y="${p.y}" width="${KB}" height="${KH}" rx="10"/>
      <text class="id" x="${p.x + 9}" y="${p.y + 18}">${esc(M.kurz(k.id, 18))}${enden ? " ⏹" : ""}</text>
      ${zl.map((t, i) => `<text class="s" x="${p.x + 9}" y="${p.y + 36 + i * 15}">${esc(t)}</text>`).join("")}
    </g>`;
  }).join("");
  const z = S.graphZoom;
  return `
  <div class="zeile"><div class="legende wachs"><span class="l-m">merkt sich</span><span class="l-b">Bedingung</span><span class="l-d">Drohung / Kampf</span><span class="l-z">zurück</span></div>
  <div class="zoom"><button data-a="zoom" data-v="0.8" aria-label="Kleiner">−</button><button data-a="zoom" data-v="1.25" aria-label="Größer">+</button></div></div>
  <div class="graph-rahmen" data-start="${(() => { const sonst = g.begin.find((e) => !e.conds.length); const q = pos.get(sonst ? sonst.target : startZiele.find((t) => pos.has(t))); return q ? (q.x + KB / 2) * z : 0; })()}">
    <svg width="${B * z}" height="${H2 * z}" viewBox="0 0 ${B} ${H2}">
      <defs><marker id="pf" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#8a7a64"/></marker></defs>
      ${beginn}${kanten.join("")}${boxen}
    </svg>
  </div>
  <p class="hilfe">Tippe einen Kasten an, um ihn zu bearbeiten. ⏹ = eine Antwort beendet das Gespräch. Gestrichelte Kästen erreicht man über keine Antwort.</p>
  <button class="knopf gruen" data-a="knotenplus" data-g="${esc(g.key)}">+ Abschnitt</button>
  <button class="knopf" data-a="go" data-v="#p/${enc(g.key)}/liste">Beginn bearbeiten</button>`;
}

// ---------- Abschnitt bearbeiten

function ansichtKnoten(r) {
  const g = gespraech(r.a);
  const k = knoten(g, r.b);
  if (!k) return `<p>Abschnitt nicht gefunden. <a href="#p/${enc(r.a || "")}">Zurück</a></p>`;
  titel(k.id, nameVon(g));
  const ids = g.nodes.map((n) => n.id);
  const meld = S.meld.filter((m) => m.g === g.key && m.k === k.id);
  const ein = M.eingaenge(g, k.id);
  const name = kurzName(g);
  const merkmale = [...S.register.keys()].sort();
  const aktionen = M.aktionen(S.spiel);
  const notizen = k.notes.map((n) => n.replace(/^>\s?/, "")).join("\n");
  return `
  ${meld.length ? `<ul class="fehlerliste">${meld.map(meldungZeile).join("")}</ul>` : ""}
  ${k.texts.map((t, i) => `
    <div class="fassung">
      <div class="zeile"><label class="lbl wachs" for="t-${i}">${i === 0 ? `Was ${esc(name)} sagt` : `Fassung ${i + 1} (bei späteren Besuchen im Wechsel)`}</label>
      ${i > 0 ? `<button class="mini" data-a="fassungweg" data-i="${i}" aria-label="Fassung entfernen">✕</button>` : ""}</div>
      <textarea id="t-${i}" data-c="text" data-i="${i}" rows="${Math.min(10, Math.max(3, Math.ceil(t.length / 38) + t.split("\n").length))}">${esc(t)}</textarea>
    </div>`).join("")}
  <div class="zeile" style="margin-top:6px"><button class="knopf klein" data-a="fassungplus">+ Andere Fassung</button>
  <span class="hilfe wachs">Leerzeile = neuer Absatz. {bericht}, {aufgabe} usw. füllt das Spiel aus.</span></div>

  <h3 style="margin-top:22px">Antworten von Lord Een</h3>
  ${k.answers.map((a, i) => {
    const art = antwortArt(a);
    return `
    <div class="antwort ${art}">
      <div class="zeile">
        <input class="wachs" data-c="atext" data-i="${i}" value="${esc(a.text)}" aria-label="Antworttext">
      </div>
      <div class="ziel"><span>→</span><select data-c="aziel" data-i="${i}" aria-label="Wohin">${zielOptionen(ids, a.target)}</select></div>
      ${a.extras.map((x, j) => {
        const def = M.ZUSAETZE.find((z) => z.k === x.k);
        const dl = def && def.art === "merkmal" ? "dl-merkmale" : def && def.art === "aktion" ? "dl-aktionen" : def && def.art === "abschnitte" ? "dl-abschnitte" : "";
        return `<div class="zus">
          <select data-c="zkey" data-i="${i}" data-j="${j}">${(def ? [] : [`<option selected>${esc(x.k)}</option>`]).concat(M.ZUSAETZE.map((z) => `<option value="${esc(z.k)}" ${z.k === x.k ? "selected" : ""}>${esc(z.k)}</option>`)).join("")}</select>
          <input data-c="zwert" data-i="${i}" data-j="${j}" value="${esc(x.v)}" ${dl ? `list="${dl}"` : ""} autocapitalize="off" autocomplete="off">
          <button class="mini" data-a="zusweg" data-i="${i}" data-j="${j}" aria-label="Zusatz entfernen">✕</button>
        </div>${def ? "" : `<div class="hilfe" style="color:var(--rot)">Diesen Zusatz kennt das Spiel nicht.</div>`}`;
      }).join("")}
      <div class="zeile" style="margin-top:8px">
        <button class="knopf klein gruen" data-a="zusplus" data-i="${i}">+ Zusatz</button>
        <span class="wachs">${art ? `<span class="marke ${art === "auftrag" ? "m-w" : art === "handel" ? "m-g" : "m-f"}">${{ auftrag: "✦ Auftrag", handel: "Handel", drohung: "Drohung" }[art]}</span>` : ""}</span>
        ${a.target ? `<a class="mini" style="display:grid;place-items:center;text-decoration:none" href="#k/${enc(g.key)}/${enc(a.target)}" aria-label="Zum Ziel">›</a>` : ""}
        <button class="mini" data-a="antauf" data-i="${i}" ${i ? "" : "disabled"} aria-label="Nach oben">↑</button>
        <button class="mini" data-a="antweg" data-i="${i}" aria-label="Antwort entfernen">✕</button>
      </div>
    </div>`;
  }).join("")}
  <button class="knopf gruen" data-a="antplus">+ Antwort</button>
  ${!k.answers.length ? `<p class="hilfe">Ohne Antwort zeigt das Spiel »(Weiter)« und beendet das Gespräch.</p>` : ""}

  <div class="karte">
    <h3>Kommt von</h3>
    ${ein.length ? `<div class="chips">${ein.map((e) => (e.k ? `<a class="chip ziel" href="#k/${enc(g.key)}/${enc(e.k)}">${esc(e.k)}: „${esc(M.kurz(knoten(g, e.k).answers[e.i].text, 28))}“</a>` : `<a class="chip bed" href="#p/${enc(g.key)}/liste">Beginn</a>`)).join("")}</div>` : `<p class="mut klein">Keine Antwort führt hierher. Nur sinnvoll, wenn das Spiel den Abschnitt selbst öffnet.</p>`}
  </div>

  <label class="lbl" for="notizen">Notizen (liest das Spiel nicht)</label>
  <textarea id="notizen" data-c="notizen" rows="2">${esc(notizen)}</textarea>

  <div class="zeile" style="margin-top:16px">
    <button class="knopf" data-a="probehier">Probespielen ab hier</button>
    <button class="knopf" data-a="umbenennen">Umbenennen</button>
    <button class="knopf rot" data-a="knotenweg">Löschen</button>
  </div>
  <datalist id="dl-merkmale">${merkmale.map((f) => `<option value="${esc(f)}">`).join("")}</datalist>
  <datalist id="dl-aktionen">${aktionen.map((f) => `<option value="${esc(f)}">`).join("")}</datalist>
  <datalist id="dl-abschnitte">${ids.map((f) => `<option value="${esc(f)}">`).join("")}</datalist>`;
}

// ---------- Probespielen

function probeStart(g, ab = null) {
  const merk = new Set((S.probe && S.probe.g === g.key && S.probe.merk) || []);
  S.probe = { g: g.key, merk, weg: [], log: [], besuche: {}, knoten: null };
  if (ab) return probeGehe(g, ab);
  const sf = M.spielform(g);
  for (const e of sf.einstieg) if (bedingungPasst(e, merk)) return probeGehe(g, e.knoten, "Beginn");
  S.probe.knoten = "";
  S.probe.log.push("Keine Beginn-Regel passt: das Gespräch schließt sofort.");
}

function bedingungPasst(e, merk) {
  return (e.wenn || []).every((m) => merk.has(m)) && (e.nicht || []).every((m) => !merk.has(m));
}

function probeGehe(g, id, von = null) {
  S.probe.knoten = id;
  if (von) S.probe.weg.push(von);
  if (!knoten(g, id)) S.probe.log.push(id ? `Abschnitt »${id}« gibt es nicht: im Spiel endet das Gespräch.` : "Gespräch endet.");
}

function ansichtProbe(g) {
  if (!S.probe || S.probe.g !== g.key) probeStart(g);
  const p = S.probe;
  const k = knoten(g, p.knoten);
  const sf = M.spielform(g);
  // Merkmale, die in diesem Gespräch vorkommen, zum Umschalten
  const hier = new Set();
  for (const e of g.begin) for (const c of e.conds) hier.add(c.flag);
  for (const n of g.nodes) for (const a of n.answers) for (const f of M.flagsVon(a, ["nur wenn", "nur wenn nicht", "merkt sich", "vergisst"])) hier.add(f);
  for (const f of p.merk) hier.add(f);
  let inhalt;
  if (!k) inhalt = `<div class="text mut">— Gespräch beendet —</div>`;
  else {
    const kn = sf.knoten[k.id];
    let text = kn.text;
    if (kn.varianten) {
      const n = p.besuche[k.id] || 0;
      text = kn.varianten[n % kn.varianten.length];
    }
    const textHtml = esc(text).replace(/\{([a-z_]+)\}/g, '<span class="platz">{$1}</span>');
    const antworten = kn.antworten.length ? kn.antworten : [{ text: "(Weiter)", weiter: "" }];
    inhalt = `<div class="text">${textHtml}</div>
      ${kn.varianten ? `<div class="hilfe">Fassung ${((p.besuche[k.id] || 0) % kn.varianten.length) + 1} von ${kn.varianten.length}</div>` : ""}
      <div class="antworten">${antworten.map((a, i) => {
        const ok = bedingungPasst(a, p.merk);
        const cls = M.istAuftrag(a) ? "auftrag" : a.handel ? "handel" : M.istDrohung(a) ? "drohung" : "";
        return `<button class="${cls} ${ok ? "" : "aus"}" data-a="probewahl" data-i="${i}" ${ok ? "" : 'title="Im Spiel nicht sichtbar (Bedingung passt nicht)"'}>${M.istAuftrag(a) ? "✦ " : ""}${esc(a.text)}</button>`;
      }).join("")}</div>
      <p class="hilfe">Durchgestrichen = im Spiel gerade nicht sichtbar. Antippen geht trotzdem.</p>`;
  }
  return `
  <div class="karte">
    <div class="zeile"><h3 class="wachs" style="margin:0">Merkmale</h3><button class="knopf klein" data-a="probeneu">↺ Neu beginnen</button></div>
    <div class="hilfe">Grün = gemerkt. Antippen schaltet um, wie es das Spiel tun würde.</div>
    <div class="chips">${[...hier].sort().map((f) => `<button class="chip ${p.merk.has(f) ? "an" : ""}" data-a="probemerk" data-v="${esc(f)}">${esc(f)}</button>`).join("") || `<span class="mut klein">Keine</span>`}
    <button class="chip" data-a="probemerkneu">+ anderes</button></div>
  </div>
  <div class="probe">
    <div class="oben">
      <span class="ava gross" id="ava-probe">${esc(kurzName(g)[0] || "?")}</span>
      <div><div class="name">${esc(nameVon(g))}${k ? ` <span class="mut klein">· ${esc(k.id)}</span>` : ""}</div>${inhalt}</div>
    </div>
  </div>
  ${k ? `<p><a class="knopf klein" href="#k/${enc(g.key)}/${enc(k.id)}">Diesen Abschnitt bearbeiten</a></p>` : ""}
  ${p.weg.length || p.log.length ? `<div class="protokoll">${p.weg.length ? `<div>Weg: ${esc(p.weg.join(" → "))}${k ? " → " + esc(k.id) : ""}</div>` : ""}${p.log.slice().reverse().map((l) => `<div>${esc(l)}</div>`).join("")}</div>` : ""}`;
}

function probeWahl(g, i) {
  const p = S.probe;
  const sf = M.spielform(g);
  const kn = sf.knoten[p.knoten];
  const a = kn.antworten.length ? kn.antworten[i] : { text: "(Weiter)", weiter: "" };
  if (kn.varianten) p.besuche[p.knoten] = (p.besuche[p.knoten] || 0) + 1;
  const folgen = [];
  for (const m of a.merke || []) p.merk.add(m), folgen.push("merkt sich " + m);
  for (const m of a.vergiss || []) p.merk.delete(m), folgen.push("vergisst " + m);
  if (a.aktion) folgen.push("Aktion: " + a.aktion);
  for (const r of M.ROHSTOFFE) if (a[r]) folgen.push(`${a[r] > 0 ? "+" : ""}${a[r]} ${r}`);
  if (a.handel) folgen.push("Handel: kostet " + JSON.stringify(a.handel.kosten || {}) + ", gibt " + JSON.stringify(a.handel.gibt || {}));
  if (a.ruf) folgen.push("Ruf " + Object.entries(a.ruf).map(([k, v]) => k + " " + v).join(", "));
  if (a.schutz) folgen.push("Schutz " + Object.entries(a.schutz).map(([k, v]) => k + " " + v).join(", "));
  if (a.chronik) folgen.push("Chronik: " + a.chronik);
  let weiter = a.weiter;
  if (a.zufall && a.zufall.length) {
    weiter = a.zufall[Math.floor(Math.random() * a.zufall.length)];
    folgen.push("Zufall wählt " + weiter);
  }
  p.log.push(`„${M.kurz(a.text, 40)}“` + (folgen.length ? ": " + folgen.join(" · ") : ""));
  const von = p.knoten;
  probeGehe(g, weiter, von);
  if (!weiter) p.log.push("Gespräch endet.");
}

// ---------- Merkmale

let merkSuche = "";
let merkFilter = "alle";

function ansichtMerkmale() {
  titel("Merkmale", `${S.register.size} in Gesprächen und Personen`);
  const q = merkSuche.toLowerCase();
  const alle = [...S.register.values()].sort((a, b) => a.name.localeCompare(b.name));
  const liste = alle.filter((e) => {
    if (q && !e.name.includes(q)) return false;
    if (merkFilter === "offen") return (e.prueft.length && !e.setzt.length && !e.spielSetzt) || (e.setzt.length && !e.prueft.length && !e.spielPrueft);
    if (merkFilter === "mehrere") return new Set([...e.setzt, ...e.prueft, ...e.vergisst].map((r) => r.g || r.npc)).size > 1;
    return true;
  });
  return `
  <div class="suche">
    <input id="suche-merkmale" type="search" placeholder="Merkmal suchen …" value="${esc(merkSuche)}" autocapitalize="off" autocomplete="off">
    <div class="filter">${[["alle", "Alle"], ["mehrere", "Verbindet Personen"], ["offen", "Lose Enden"]].map(([k, t]) => `<button data-a="merkfilter" data-v="${k}" class="${merkFilter === k ? "an" : ""}">${t}</button>`).join("")}</div>
  </div>
  <p class="hilfe">Ein Merkmal ist etwas, das sich das Spiel merkt. Hier sieht man über alle Personen hinweg, wer es setzt und wer darauf reagiert.${S.spiel ? "" : " Spielwissen fehlt noch: was das Spiel selbst setzt, ist nicht bekannt."}</p>
  <div class="liste">
    ${liste.map((e) => {
      const personen = new Set([...e.setzt, ...e.prueft, ...e.vergisst].map((r) => r.g || r.npc));
      return `<a class="eintrag" href="#m/${enc(e.name)}">
        <span class="wachs"><b>${esc(e.name)}</b><small>${[...personen].slice(0, 4).map(esc).join(", ")}${personen.size > 4 ? " …" : ""}</small></span>
        ${e.setzt.length ? `<span class="marke m-w">setzt ${e.setzt.length}</span>` : e.spielSetzt ? `<span class="marke m-l">Spiel</span>` : `<span class="marke m-f">nie gesetzt</span>`}
        ${e.prueft.length ? `<span class="marke m-g">prüft ${e.prueft.length}</span>` : e.spielPrueft ? `<span class="marke m-l">Spiel</span>` : `<span class="marke m-h">unbenutzt</span>`}
      </a>`;
    }).join("") || `<p class="mut">Nichts gefunden.</p>`}
  </div>`;
}

function refLink(r) {
  if (r.npc) return `<a class="eintrag" href="#n/${enc(r.npc)}"><span class="wachs"><b>Person ${esc(r.npc)}</b><small>${esc(r.wo)}</small></span><span class="mut">›</span></a>`;
  const g = gespraech(r.g);
  const href = r.k ? `#k/${enc(r.g)}/${enc(r.k)}` : `#p/${enc(r.g)}/liste`;
  return `<a class="eintrag" href="${href}"><span class="wachs"><b>${esc(g ? nameVon(g) : r.g)} · ${esc(r.k || "Beginn")}</b><small>${r.neg ? "wenn nicht · " : ""}${esc(r.wo)}</small></span><span class="mut">›</span></a>`;
}

function ansichtMerkmal(r) {
  const e = S.register.get(r.a);
  titel(r.a || "", "Merkmal");
  if (!e) return `<p>Dieses Merkmal kommt in keinem Gespräch mehr vor. <a href="#merkmale">Zur Liste</a></p>`;
  return `
  ${e.spielSetzt || e.spielPrueft ? `<div class="karte"><span class="marke m-l">Spiel</span> ${e.spielSetzt ? `Das Spiel setzt dieses Merkmal selbst${e.spielSetzt !== e.name ? ` (Muster ${esc(e.spielSetzt)})` : ""}. ` : ""}${e.spielPrueft ? `Das Spiel reagiert selbst darauf${e.spielPrueft !== e.name ? ` (Muster ${esc(e.spielPrueft)})` : ""}.` : ""}</div>` : ""}
  <h3>Wird gesetzt (${e.setzt.length})</h3>
  <div class="liste">${e.setzt.map(refLink).join("") || `<p class="mut klein">${e.spielSetzt ? "Nur vom Spiel." : "Nirgends. Bedingungen darauf passen nie."}</p>`}</div>
  <h3 style="margin-top:18px">Wird geprüft (${e.prueft.length})</h3>
  <div class="liste">${e.prueft.map(refLink).join("") || `<p class="mut klein">Nirgends in den Gesprächen.</p>`}</div>
  <h3 style="margin-top:18px">Wird vergessen (${e.vergisst.length})</h3>
  <div class="liste">${e.vergisst.map(refLink).join("") || `<p class="mut klein">Nirgends.</p>`}</div>
  <p style="margin-top:18px"><button class="knopf" data-a="merkumbenennen" data-v="${esc(e.name)}">Überall umbenennen</button></p>
  ${e.spielSetzt || e.spielPrueft ? `<p class="hilfe">Achtung: Das Spiel kennt den alten Namen. Umbenennen nur, wenn du weißt, dass es passt.</p>` : ""}`;
}

// ---------- Prüfung

let pruefStufe = "fehler+warnung";
function meldungZeile(m) {
  if (m.bereich) {
    const ziel = m.bereich === "npc" ? (npcVon(m.id) ? "#n/" + enc(m.id) : "#npcs") : itemVon(m.id) ? "#i/" + enc(m.id) : "#items";
    return `<li class="${m.stufe}"><a href="${ziel}"><small>${{ fehler: "Fehler", warnung: "Warnung", hinweis: "Hinweis" }[m.stufe]} · ${m.bereich === "npc" ? "Person" : "Item"} · ${esc(m.id)}</small><br>${esc(m.text)}</a></li>`;
  }
  const href = m.k ? `#k/${enc(m.g)}/${enc(m.k)}` : `#p/${enc(m.g)}/liste`;
  const g = gespraech(m.g);
  return `<li class="${m.stufe}"><a href="${href}"><small>${{ fehler: "Fehler", warnung: "Warnung", hinweis: "Hinweis" }[m.stufe]} · ${esc(g ? kurzName(g) : m.g)}${m.k ? " · " + esc(m.k) : ""}</small><br>${esc(m.text)}</a></li>`;
}

function ansichtPruefung() {
  const z = { fehler: 0, warnung: 0, hinweis: 0 };
  for (const m of S.meld) z[m.stufe]++;
  titel("Prüfung", `${z.fehler} Fehler · ${z.warnung} Warnungen · ${z.hinweis} Hinweise`);
  const liste = S.meld.filter((m) => pruefStufe.includes(m.stufe));
  return `
  <div class="filter" style="padding-top:0">${[["fehler+warnung", `Fehler und Warnungen (${z.fehler + z.warnung})`], ["hinweis", `Hinweise (${z.hinweis})`]].map(([k, t]) => `<button data-a="pruefstufe" data-v="${k}" class="${pruefStufe === k ? "an" : ""}">${t}</button>`).join("")}</div>
  ${z.fehler ? `<p class="hilfe">Mit Fehlern kann nicht gespeichert werden, weil das Spiel sonst falsch liest.</p>` : `<p class="hilfe">Keine Fehler. Warnungen und Hinweise darf man bewusst stehen lassen.</p>`}
  <ul class="fehlerliste">${liste.slice(0, 300).map(meldungZeile).join("") || `<li class="hinweis">Alles in Ordnung.</li>`}</ul>
  ${liste.length > 300 ? `<p class="mut">… und ${liste.length - 300} weitere</p>` : ""}
  ${S.spiel ? "" : `<p class="hilfe">Ohne Spielwissen (tools/dialog_editor/spielwissen.json im Repo) weiß die Prüfung nicht, welche Merkmale das Spiel selbst setzt.</p>`}`;
}

// ---------- Personen (NPCs) und Items: Listen

let npcSuche = "";
let npcFilter = "alle";
let itemSuche = "";
let itemFilter = "alle";

const itemVon = (id) => ((itemsDaten() && itemsDaten().items) || []).find((i) => i.id === id);

function basisObj(name) {
  const f = S.json[name];
  if (!f) return null;
  if (f._basisText !== f.basis) {
    f._basisObj = D.jsonLesen(f.basis);
    f._basisText = f.basis;
  }
  return f._basisObj;
}
function npcGeaendert(p) {
  const b = basisObj("prototyp");
  if (!b) return false;
  const alt = D.npcs(b).find((x) => x.id === p.id && x._ereignis === p._ereignis);
  return !alt || !D.gleich(alt, p);
}
function itemGeaendert(i) {
  const b = basisObj("items");
  const alt = b && (b.items || []).find((x) => x.id === i.id);
  return !alt || !D.gleich(alt, i) || startText(b, i.id) !== startText(itemsDaten(), i.id);
}
const startText = (d, id) => JSON.stringify([(d.start || {})[id], (d.start_angelegt || []).includes(id), (d.start_legendaer || []).includes(id)]);

function keineDaten(was) {
  return `<p class="mut" style="margin-top:20vh;text-align:center">${was} konnten nicht geladen werden. Stimmt der Pfad der Gesprächsdatei in den Einstellungen?</p>`;
}

function ansichtNpcs() {
  if (!proto()) return keineDaten("Die Personen");
  const alle = D.npcs(proto());
  titel("Personen", `${alle.length} Personen · ${S.cfg.branch}`);
  const fraktionen = [...new Set(alle.map((p) => p.fraktion).filter(Boolean))].sort();
  const meldJe = new Map();
  for (const m of S.meld) if (m.bereich === "npc" && m.stufe !== "hinweis") meldJe.set(m.id, (meldJe.get(m.id) || 0) + 1);
  const q = npcSuche.toLowerCase();
  const liste = alle.filter((p) => {
    if (npcFilter === "geaendert" && !npcGeaendert(p)) return false;
    if (npcFilter === "ereignis" && !p._ereignis) return false;
    if (!["alle", "geaendert", "ereignis"].includes(npcFilter) && p.fraktion !== npcFilter) return false;
    if (!q) return true;
    return [p.id, p.name, p.titel, p.gebiet, p.rasse].some((x) => String(x || "").toLowerCase().includes(q));
  });
  const zeig = liste.slice(0, 150);
  return `
  <div class="suche">
    <input id="suche-npcs" type="search" placeholder="Name, Rolle, Gebiet, Rasse …" value="${esc(npcSuche)}" autocomplete="off">
    <div class="filter">${[["alle", "Alle"], ["geaendert", "Geändert"], ...fraktionen.map((f) => [f, f[0].toUpperCase() + f.slice(1)]), ["ereignis", "Aus Ereignissen"]].map(([k, t]) => `<button data-a="npcfilter" data-v="${esc(k)}" class="${npcFilter === k ? "an" : ""}">${esc(t)}</button>`).join("")}</div>
  </div>
  <div class="liste">
    ${zeig.map((p) => {
      const geae = npcGeaendert(p);
      return `<a class="eintrag ${geae ? "geaendert" : ""}" href="#n/${enc(p.id)}${p._ereignis ? "/" + enc(p._ereignis) : ""}">
        <span class="ava" data-bild="${esc(portraetName(p.id))}">${esc((p.name || p.id || "?")[0])}</span>
        <span class="wachs"><b>${esc(p.name || p.id)}${p.titel ? ` <span class="mut">(${esc(p.titel)})</span>` : ""}</b><small>${esc(p.id)} · ${esc(p.gebiet || "")}${p.stufe !== undefined ? " · Stufe " + esc(p.stufe) : ""}${p._ereignis ? " · Ereignis " + esc(p._ereignis) : ""}</small></span>
        ${meldJe.has(p.id) ? `<span class="marke m-w">${meldJe.get(p.id)}</span>` : ""}
        ${geae ? `<span class="marke m-g">geändert</span>` : ""}
      </a>`;
    }).join("") || `<p class="mut">Nichts gefunden.</p>`}
  </div>
  ${liste.length > zeig.length ? `<p class="mut">… und ${liste.length - zeig.length} weitere. Suche genauer.</p>` : ""}
  <p class="hilfe">Neue Person: eine ähnliche öffnen und »Kopie anlegen« wählen.</p>`;
}

function ansichtItems() {
  const d = itemsDaten();
  if (!d) return keineDaten("Die Items");
  const alle = d.items || [];
  titel("Items", `${alle.length} Items · ${S.cfg.branch}`);
  const q = itemSuche.toLowerCase();
  const liste = alle.filter((i) => {
    if (itemFilter === "geaendert" && !itemGeaendert(i)) return false;
    if (itemFilter === "legendaer" && !i.legendaer) return false;
    if (["verbrauch", "ausruestung", "material"].includes(itemFilter) && i.art !== itemFilter) return false;
    if (!q) return true;
    return [i.id, i.name, i.text, i.platz].some((x) => String(x || "").toLowerCase().includes(q));
  });
  const artName = { verbrauch: "Verbrauch", ausruestung: "Ausrüstung", material: "Material" };
  const platzName = Object.fromEntries(D.ITEM_FELDER.find((f) => f.k === "platz").o);
  return `
  <div class="suche">
    <input id="suche-items" type="search" placeholder="Item suchen …" value="${esc(itemSuche)}" autocomplete="off">
    <div class="filter">${[["alle", "Alle"], ["geaendert", "Geändert"], ["ausruestung", "Ausrüstung"], ["verbrauch", "Verbrauch"], ["material", "Material"], ["legendaer", "Legendär"]].map(([k, t]) => `<button data-a="itemfilter" data-v="${k}" class="${itemFilter === k ? "an" : ""}">${t}</button>`).join("")}</div>
  </div>
  <div class="liste">
    ${liste.map((i) => {
      const geae = itemGeaendert(i);
      const anzahl = (d.start || {})[i.id];
      return `<a class="eintrag ${geae ? "geaendert" : ""}" href="#i/${enc(i.id)}">
        <span class="ava" data-bild="items/${esc(i.id)}.png">${esc((i.name || i.id)[0])}</span>
        <span class="wachs"><b>${esc(i.name || i.id)}</b><small>${esc(artName[i.art] || i.art || "")}${i.platz ? " · " + esc(platzName[i.platz] || i.platz) : ""}${anzahl ? " · Start " + esc(anzahl) : ""}</small></span>
        ${i.legendaer ? `<span class="marke m-w">legendär</span>` : ""}
        ${geae ? `<span class="marke m-g">geändert</span>` : ""}
      </a>`;
    }).join("") || `<p class="mut">Nichts gefunden.</p>`}
  </div>
  <p class="hilfe">Neues Item: ein ähnliches öffnen und »Kopie anlegen« wählen.</p>`;
}

// ---------- Eigenschaften bearbeiten

/** Wert unter einem Pfad (Liste von Schlüsseln) setzen oder löschen (undefined). */
function setzen(obj, pfad, wert) {
  let o = obj;
  for (let i = 0; i < pfad.length - 1; i++) {
    if (o[pfad[i]] === undefined || o[pfad[i]] === null || typeof o[pfad[i]] !== "object") o[pfad[i]] = {};
    o = o[pfad[i]];
  }
  const k = pfad[pfad.length - 1];
  if (wert === undefined) {
    if (Array.isArray(o)) o.splice(k, 1);
    else delete o[k];
  } else o[k] = wert;
}
function holen(obj, pfad) {
  return pfad.reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

/** Text aus einem Eingabefeld in den passenden Wert verwandeln. */
function deuten(text, typ) {
  const t = String(text);
  if (typ === "s") return t;
  if (typ === "n") {
    const v = t.trim().replace(",", ".");
    if (v === "") return undefined;
    const n = Number(v);
    if (!Number.isFinite(n)) throw new Error(`»${t}« ist keine Zahl.`);
    return n;
  }
  if (typ === "b") return t === "1";
  if (typ === "j") {
    if (!t.trim()) return undefined;
    try {
      return D.jsonLesen(t);
    } catch {
      throw new Error("Das ist kein gültiger Wert (JSON). Bitte Klammern und Anführungszeichen prüfen.");
    }
  }
  if (typ === "l") {
    const teile = t.split(",").map((x) => x.trim()).filter((x) => x !== "");
    return teile.every((x) => x !== "" && Number.isFinite(Number(x))) ? teile.map(Number) : teile;
  }
  // automatisch: Zahl, ja/nein oder Text
  const v = t.trim();
  if (v === "") return "";
  if (/^-?\d+([.,]\d+)?$/.test(v)) return Number(v.replace(",", "."));
  if (v === "true" || v === "ja") return true;
  if (v === "false" || v === "nein") return false;
  return t;
}

const typVon = (v) => (typeof v === "number" ? "n" : typeof v === "boolean" ? "b" : typeof v === "string" ? "s" : Array.isArray(v) && v.every((x) => typeof x !== "object") ? "l" : "j");

/** Eingabe für einen beliebigen Wert (für Felder ohne eigene Beschreibung). */
function wertEingabe(v, pfad, id) {
  const p = esc(JSON.stringify(pfad));
  const t = typVon(v);
  if (t === "b") return `<select id="${id}" data-c="feld" data-p="${p}" data-t="b"><option value="1" ${v ? "selected" : ""}>ja</option><option value="0" ${v ? "" : "selected"}>nein</option></select>`;
  if (t === "n") return `<input id="${id}" data-c="feld" data-p="${p}" data-t="n" inputmode="decimal" value="${esc(v)}">`;
  if (t === "s") return v.length > 60 ? `<textarea id="${id}" data-c="feld" data-p="${p}" data-t="s" rows="3">${esc(v)}</textarea>` : `<input id="${id}" data-c="feld" data-p="${p}" data-t="s" value="${esc(v)}">`;
  if (t === "l") return `<input id="${id}" data-c="feld" data-p="${p}" data-t="l" value="${esc(v.join(", "))}"><div class="hilfe">Mit Komma getrennt</div>`;
  if (v && typeof v === "object" && !Array.isArray(v)) return werteBlock(v, pfad, []);
  return `<textarea id="${id}" data-c="feld" data-p="${p}" data-t="j" rows="4" class="code">${esc(JSON.stringify(v, null, 1))}</textarea>`;
}

let _eid = 0;
/** Schlüssel→Wert-Liste (z. B. Bonus, Wirkung), auch verschachtelt */
function werteBlock(obj, pfad, vorschlaege) {
  const p = esc(JSON.stringify(pfad));
  const dl = vorschlaege.length ? `dl-w-${++_eid}` : "";
  return `<div class="werte">
    ${Object.keys(obj || {}).filter((k) => k !== D.ROH).map((k) => {
      const id = "w" + ++_eid;
      const kind = obj[k] && typeof obj[k] === "object" && !Array.isArray(obj[k]);
      return `<div class="wert-zeile ${kind ? "kind" : ""}"><label for="${id}">${esc(k)}</label><div>${wertEingabe(obj[k], pfad.concat(k), id)}</div><button class="mini" data-a="feldweg" data-p="${esc(JSON.stringify(pfad.concat(k)))}" aria-label="${esc(k)} entfernen">✕</button></div>`;
    }).join("")}
    <button class="knopf klein gruen" data-a="feldplus" data-p="${p}" ${dl ? `data-dl="${dl}"` : ""}>+ Eintrag</button>
    ${dl ? `<datalist id="${dl}">${vorschlaege.map((x) => `<option value="${esc(x)}">`).join("")}</datalist>` : ""}
  </div>`;
}

/** Werte, die es bei einem Feld schon gibt (für Vorschlagslisten) */
function vorhandene(liste, k) {
  return [...new Set(liste.map((x) => x[k]).filter((x) => typeof x === "string" && x))].sort();
}

function feldEingabe(f, rec, alle) {
  const v = rec[f.k];
  const id = "f-" + f.k;
  const p = esc(JSON.stringify([f.k]));
  const hilfe = f.h ? `<div class="hilfe">${esc(f.h)}</div>` : "";
  let e;
  switch (f.art) {
    case "fest":
      e = `<input id="${id}" value="${esc(v)}" readonly>`;
      break;
    case "lang":
      e = `<textarea id="${id}" data-c="feld" data-p="${p}" data-t="s" rows="${Math.min(10, Math.max(3, Math.ceil(String(v || "").length / 40)))}">${esc(v || "")}</textarea>`;
      break;
    case "zahl":
      e = `<input id="${id}" data-c="feld" data-p="${p}" data-t="n" inputmode="decimal" value="${esc(v ?? "")}">`;
      break;
    case "janein":
      e = `<select id="${id}" data-c="feld" data-p="${p}" data-t="b" data-leer="0"><option value="0" ${v ? "" : "selected"}>nein</option><option value="1" ${v ? "selected" : ""}>ja</option></select>`;
      break;
    case "wahl": {
      const opts = f.o.slice();
      if (v !== undefined && v !== "" && !opts.some(([k]) => k === v)) opts.push([v, v]);
      if (v === undefined && !opts.some(([k]) => k === "")) opts.unshift(["", "(nicht gesetzt)"]);
      e = `<select id="${id}" data-c="feld" data-p="${p}" data-t="s" data-leer="">${opts.map(([k, t]) => `<option value="${esc(k)}" ${(v ?? "") === k ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
      break;
    }
    case "liste": {
      const q = f.quelle === "gebiet" ? [...((proto() && proto().gebiete) || []), ...((proto() && proto().innenraeume) || [])].map((g) => g.id) : vorhandene(alle, f.quelle);
      e = `<input id="${id}" data-c="feld" data-p="${p}" data-t="s" data-leer="" list="dl-${f.k}" value="${esc(v ?? "")}" autocapitalize="off"><datalist id="dl-${f.k}">${q.map((x) => `<option value="${esc(x)}">`).join("")}</datalist>`;
      break;
    }
    case "merkmal":
      e = `<input id="${id}" data-c="feld" data-p="${p}" data-t="s" data-leer="" list="dl-merkmale" value="${esc(v ?? "")}" autocapitalize="off">${v ? ` <a class="chip bed" href="#m/${enc(v)}">Merkmal ansehen ›</a>` : ""}`;
      break;
    case "pos": {
      const a = Array.isArray(v) ? v : [];
      e = `<div class="zeile"><input class="wachs" id="${id}" data-c="feld" data-p="${esc(JSON.stringify([f.k, 0]))}" data-t="n" inputmode="decimal" value="${esc(a[0] ?? "")}" aria-label="x"><input class="wachs" data-c="feld" data-p="${esc(JSON.stringify([f.k, 1]))}" data-t="n" inputmode="decimal" value="${esc(a[1] ?? "")}" aria-label="y"></div>`;
      break;
    }
    case "werte":
      e = werteBlock(v || {}, [f.k], f.vor || []);
      break;
    case "bild":
      e = `<div class="zeile"><span class="ava gross" data-bild="${esc(v || "")}"></span><input class="wachs" id="${id}" data-c="feld" data-p="${p}" data-t="s" value="${esc(v ?? "")}" autocapitalize="off"></div>`;
      break;
    case "gespraech": {
      const key = v || rec.id;
      const g = gespraech(key);
      e = `<input id="${id}" data-c="feld" data-p="${p}" data-t="s" data-leer="" list="dl-gespraeche" value="${esc(v ?? "")}" autocapitalize="off" placeholder="${esc(rec.id)}">
        <datalist id="dl-gespraeche">${M.gespraeche(S.doc).map((x) => `<option value="${esc(x.key)}">`).join("")}</datalist>
        <div style="margin-top:6px">${g ? `<a class="knopf klein" href="#p/${enc(g.key)}">Gespräch »${esc(g.key)}« öffnen ›</a>` : `<span class="hilfe">Kein eigenes Gespräch: das Spiel erzeugt eines, das zur Lage passt.</span> <button class="knopf klein gruen" data-a="npcgespraech">+ Gespräch anlegen</button>`}</div>`;
      break;
    }
    default:
      e = `<input id="${id}" data-c="feld" data-p="${p}" data-t="s" value="${esc(v ?? "")}">`;
  }
  return `<label class="lbl" for="${id}">${esc(f.n)}</label>${e}${hilfe}`;
}

function datenEditor(rec, felder, alle, extraOben = "") {
  const gruppen = [];
  for (const f of felder) {
    if (f.nur && !f.nur(rec)) continue;
    let g = gruppen.find((x) => x.n === f.g);
    if (!g) gruppen.push((g = { n: f.g, f: [] }));
    g.f.push(f);
  }
  const bekannt = new Set(felder.map((f) => f.k));
  const rest = Object.keys(rec).filter((k) => !bekannt.has(k) && k !== D.ROH);
  const merkmale = [...S.register.keys()].sort();
  return `${extraOben}
  ${gruppen.map((g) => `<div class="karte"><h3>${esc(g.n)}</h3>${g.f.map((f) => feldEingabe(f, rec, alle)).join("")}</div>`).join("")}
  <div class="karte"><h3>Weitere Eigenschaften</h3>
    ${rest.length ? "" : `<p class="mut klein">Keine.</p>`}
    ${werteBlock(Object.fromEntries(rest.map((k) => [k, rec[k]])), [], vorhandeneSchluessel(alle, bekannt))}
    <p class="hilfe">Felder, die nur manche haben (z. B. wache, untot, magier). Ja/Nein als ja oder nein, Zahlen als Zahl.</p>
  </div>
  <datalist id="dl-merkmale">${merkmale.map((f) => `<option value="${esc(f)}">`).join("")}</datalist>`;
}

function vorhandeneSchluessel(alle, bekannt) {
  const c = new Map();
  for (const r of alle) for (const k of Object.keys(r)) if (!bekannt.has(k) && k !== D.ROH) c.set(k, (c.get(k) || 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

function aktuellerDatensatz(r = route()) {
  if (r.ansicht === "n") return D.npcs(proto()).find((p) => p.id === r.a && (p._ereignis || undefined) === (r.b || undefined));
  if (r.ansicht === "i") return itemVon(r.a);
  return null;
}

function ansichtNpc(r) {
  const p = aktuellerDatensatz(r);
  if (!p) return `<p>Person »${esc(r.a)}« gibt es nicht. <a href="#npcs">Zur Liste</a></p>`;
  titel(p.name || p.id, (p.titel || "") + (p._ereignis ? " · Ereignis " + p._ereignis : ""));
  const meld = S.meld.filter((m) => m.bereich === "npc" && m.id === p.id);
  const kopf = `
  <div class="zeile">
    <span class="ava gross" data-bild="${esc(portraetName(p.id))}">${esc((p.name || "?")[0])}</span>
    <div class="wachs"><b style="font-size:18px">${esc(p.name || p.id)}</b>${p.titel ? ` <span class="mut">(${esc(p.titel)})</span>` : ""}
      <div class="hilfe">${esc([p.rasse, p.alter, p.fraktion, p.gebiet].filter(Boolean).join(" · "))}</div>
      ${npcGeaendert(p) ? `<span class="marke m-g">geändert</span>` : ""}
    </div>
  </div>
  ${meld.length ? `<ul class="fehlerliste">${meld.map(meldungZeile).join("")}</ul>` : ""}`;
  const fuss = `<div class="zeile" style="margin-top:16px">
    ${p._ereignis ? "" : `<button class="knopf" data-a="npckopie">Kopie anlegen</button>`}
    <button class="knopf rot" data-a="npcweg">Löschen</button>
  </div>`;
  return datenEditor(p, D.NPC_FELDER, D.npcs(proto()), kopf) + fuss;
}

function ansichtItem(r) {
  const i = aktuellerDatensatz(r);
  const d = itemsDaten();
  if (!i) return `<p>Item »${esc(r.a)}« gibt es nicht. <a href="#items">Zur Liste</a></p>`;
  titel(i.name || i.id, "Item");
  const meld = S.meld.filter((m) => m.bereich === "item" && m.id === i.id);
  const kopf = `
  <div class="zeile">
    <span class="ava gross" data-bild="items/${esc(i.id)}.png">${esc((i.name || "?")[0])}</span>
    <div class="wachs"><b style="font-size:18px">${esc(i.name || i.id)}</b>
      <div class="hilfe">${esc(i.text || "")}</div>
      ${itemGeaendert(i) ? `<span class="marke m-g">geändert</span>` : ""}
    </div>
  </div>
  ${meld.length ? `<ul class="fehlerliste">${meld.map(meldungZeile).join("")}</ul>` : ""}`;
  const verwendet = [];
  for (const g of M.gespraeche(S.doc)) for (const k of g.nodes) for (const a of k.answers) for (const x of a.extras)
    if ((x.k === "gibt" || x.k === "kostet") && Object.keys(M.mengen(x.v)).includes(i.id)) verwendet.push({ g, k, a, x });
  const start = `<div class="karte"><h3>Am Spielanfang</h3>
    <label class="lbl" for="s-anzahl">Anzahl im Startbestand</label>
    <input id="s-anzahl" data-c="start" data-v="anzahl" inputmode="numeric" value="${esc((d.start || {})[i.id] ?? "")}">
    <label class="lbl" for="s-angelegt">Lord Een trägt es zu Beginn</label>
    <select id="s-angelegt" data-c="start" data-v="angelegt"><option value="0">nein</option><option value="1" ${(d.start_angelegt || []).includes(i.id) ? "selected" : ""}>ja</option></select>
    <label class="lbl" for="s-legendaer">In der Start-Schatzkammer (legendär)</label>
    <select id="s-legendaer" data-c="start" data-v="legendaer"><option value="0">nein</option><option value="1" ${(d.start_legendaer || []).includes(i.id) ? "selected" : ""}>ja</option></select>
  </div>
  <div class="karte"><h3>In Gesprächen (Handel)</h3>
    ${verwendet.length ? `<div class="liste">${verwendet.map((v) => `<a class="eintrag" href="#k/${enc(v.g.key)}/${enc(v.k.id)}"><span class="wachs"><b>${esc(kurzName(v.g))} · ${esc(v.k.id)}</b><small>„${esc(M.kurz(v.a.text, 40))}“ ${esc(v.x.k)}: ${esc(v.x.v)}</small></span><span class="mut">›</span></a>`).join("")}</div>` : `<p class="mut klein">Kein Gespräch gibt oder verlangt dieses Item.</p>`}
  </div>`;
  const fuss = `<div class="zeile" style="margin-top:16px">
    <button class="knopf" data-a="itemkopie">Kopie anlegen</button>
    <button class="knopf rot" data-a="itemweg">Löschen</button>
  </div>`;
  return datenEditor(i, D.ITEM_FELDER, d.items || [], kopf) + start + fuss;
}

// ---------- Speichern

function zeilenDiff(alt, neu) {
  const u = M.unterschied(alt, neu);
  const ops = u.ops;
  const zeig = new Array(ops.length).fill(false);
  ops.forEach((o, i) => {
    if (o[0] !== "=") for (let j = Math.max(0, i - 2); j <= Math.min(ops.length - 1, i + 2); j++) zeig[j] = true;
  });
  const zeilen = [];
  let luecke = false;
  ops.forEach((o, i) => {
    if (!zeig[i]) {
      if (!luecke) zeilen.push(`<div class="u">⋯</div>`);
      luecke = true;
      return;
    }
    luecke = false;
    zeilen.push(`<div class="${o[0] === "+" ? "p" : o[0] === "-" ? "m" : "u"}">${o[0] === "=" ? " " : o[0]} ${esc(o[1]) || " "}</div>`);
  });
  return zeilen.join("");
}

/** Geänderte Einträge einer JSON-Datei mit ihren Feldern */
function eintragsAenderungen(name) {
  const b = basisObj(name), n = S.json[name].obj;
  const r = [];
  const liste = name === "prototyp" ? (o) => D.npcs(o) : (o) => o.items || [];
  const schl = (x) => x.id + "|" + (x._ereignis || "");
  const B = new Map(liste(b).map((x) => [schl(x), x]));
  const N = new Map(liste(n).map((x) => [schl(x), x]));
  for (const [k, x] of N) {
    const alt = B.get(k);
    if (!alt) r.push({ id: x.id, x, art: "neu", felder: [] });
    else if (!D.gleich(alt, x)) r.push({ id: x.id, x, art: "geändert", felder: D.feldUnterschiede(alt, x) });
  }
  for (const [k, x] of B) if (!N.has(k)) r.push({ id: x.id, x, art: "gelöscht", felder: [] });
  // alles andere in der Datei (Startbestand usw.)
  const rest = (o) => {
    const c = { ...o };
    delete c.personen;
    delete c.items;
    delete c.ereignisse;
    return c;
  };
  const sonst = D.feldUnterschiede(rest(b), rest(n));
  if (name === "prototyp") {
    const ev = (o) => (o.ereignisse || []).map((e) => ({ ...e, personen: undefined }));
    sonst.push(...D.feldUnterschiede({ ereignisse: ev(b) }, { ereignisse: ev(n) }));
  }
  if (sonst.length) r.push({ id: "", art: "geändert", felder: sonst, sonst: true });
  return r;
}

const kurzWert = (v) => (v === undefined ? "—" : M.kurz(v, 80));

function ansichtSpeichern() {
  const ae = aenderungen();
  const je = jsonAenderungen();
  const zahl = ae.length + je.length;
  titel("Speichern", zahl ? `${ae.length ? ae.length + " Gespräche" : ""}${ae.length && je.length ? ", " : ""}${je.length ? je.map((j) => j.pfad.split("/").pop()).join(", ") : ""} geändert` : "Keine Änderungen");
  const fehler = S.meld.filter((m) => m.stufe === "fehler");
  if (!zahl) return `<p class="mut" style="margin-top:20vh;text-align:center">Keine Änderungen. Alles ist auf GitHub.</p>
    <p style="text-align:center"><button class="knopf" data-a="neuladen">Von GitHub neu laden</button></p>`;
  const teile = [];
  const namen = [];
  if (ae.length) {
    namen.push(...ae.slice(0, 4).map((a) => { const g = gespraech(a.key); return g ? kurzName(g) : a.key; }));
    teile.push(`<div class="karte"><h3>Gespräche</h3>
      <div class="chips">${ae.map((a) => `<a class="chip ${a.art === "gelöscht" ? "drohung" : "ziel"}" href="${a.art === "gelöscht" ? "#speichern" : "#p/" + enc(a.key)}">${esc(a.key)} · ${a.art}</a>`).join("")}</div>
      <details style="margin-top:8px"><summary class="klein">Geänderte Zeilen zeigen</summary><div class="diff">${zeilenDiff(S.basis, M.schreiben(S.doc))}</div></details></div>`);
  }
  for (const j of je) {
    const eintraege = eintragsAenderungen(j.name);
    const was = j.name === "prototyp" ? "Personen" : "Items";
    namen.push(...eintraege.filter((e) => e.id).slice(0, 4).map((e) => (e.x && e.x.name) || e.id));
    teile.push(`<div class="karte"><h3>${was} <span class="mut klein">(${esc(j.pfad.split("/").pop())})</span></h3>
      ${eintraege.map((e) => `<div class="aend">
        ${e.sonst ? `<b>Startbestand und weitere Einstellungen</b>` : `<a href="${e.art === "gelöscht" ? "#speichern" : (j.name === "prototyp" ? "#n/" : "#i/") + enc(e.id)}"><b>${esc((e.x && e.x.name) || e.id)}</b></a> <span class="marke ${e.art === "gelöscht" ? "m-f" : "m-g"}">${e.art}</span>`}
        ${e.felder.slice(0, 12).map((f) => `<div class="klein"><span class="mut">${esc(f.pfad)}:</span> <s class="mut">${esc(kurzWert(f.alt))}</s> → ${esc(kurzWert(f.neu))}</div>`).join("")}
        ${e.felder.length > 12 ? `<div class="klein mut">… ${e.felder.length - 12} weitere</div>` : ""}
      </div>`).join("")}
    </div>`);
  }
  const vorschlag = "Editor: " + [...new Set(namen)].slice(0, 5).join(", ") + (namen.length > 5 ? " …" : "");
  return `
  ${fehler.length ? `<div class="karte fehl"><b>${fehler.length} Fehler</b> verhindern das Speichern. <a href="#pruefung">Zur Prüfung</a></div>` : ""}
  <label class="lbl" for="commit-text" style="margin-top:0">Beschreibung der Änderung</label>
  <input id="commit-text" value="${esc(vorschlag)}">
  <div class="zeile" style="margin-top:10px">
    <button class="knopf haupt wachs" data-a="speichern" ${fehler.length ? "disabled" : ""}>Nach GitHub speichern (${esc(S.cfg.branch)})</button>
  </div>
  ${teile.join("")}
  <div class="zeile" style="margin-top:12px">
    <button class="knopf rot" data-a="verwerfen">Alle Änderungen verwerfen</button>
  </div>`;
}

async function speichernJetzt() {
  const nachricht = ($("#commit-text").value || "Mit dem Editor bearbeitet").trim();
  const dialogText = M.schreiben(S.doc);
  const dateien = [];
  if (dialogText !== S.basis) dateien.push({ pfad: S.cfg.path, text: dialogText });
  const je = jsonAenderungen();
  for (const j of je) dateien.push({ pfad: j.pfad, text: j.text });
  if (S.lokal) {
    S.basis = dialogText;
    for (const j of je) jsonUebernehmen(j.name, j.pfad, j.text, "lokal");
    uebernehmen(dialogText);
    melden("Testbetrieb: nicht wirklich gespeichert.");
    return zeigen();
  }
  const knopf = $('[data-a="speichern"]');
  knopf.disabled = true;
  knopf.textContent = "Speichere …";
  const erwartet = { [S.cfg.path]: S.sha };
  for (const f of Object.values(S.json)) erwartet[f.pfad] = f.sha;
  try {
    const r = await G.commit(S.cfg, dateien, erwartet, nachricht + "\n\n(mit dem Crownfall-Editor)");
    if (r.shas[S.cfg.path]) S.sha = r.shas[S.cfg.path];
    S.basis = dialogText;
    for (const j of je) jsonUebernehmen(j.name, j.pfad, j.text, r.shas[j.pfad]);
    uebernehmen(dialogText);
    try {
      localStorage.removeItem(SPEICHER + ".entwurf");
    } catch {}
    melden("Gespeichert. Das nächste Spiel-Update übernimmt die Änderungen.");
    location.hash = "#personen";
    zeigen();
  } catch (e) {
    if (e.status === 409 || e.status === 422) {
      // Jemand anderes hat gespeichert: Änderungen auf die neuen Fassungen übertragen
      try {
        const konflikte = [];
        const neu = await G.laden(S.cfg, S.cfg.path);
        const r = M.uebertragen(S.basis, S.doc, neu.text);
        konflikte.push(...r.konflikte);
        S.basis = neu.text;
        S.sha = neu.sha;
        S.basisGespraeche = new Map(M.gespraeche(M.lesen(S.basis)).map((g) => [g.key, M.schreiben({ blocks: [g] })]));
        S.doc = r.doc;
        for (const [name, f] of Object.entries(S.json)) {
          const n = await G.laden(S.cfg, f.pfad);
          if (n.sha === f.sha) continue;
          const z = D.zusammenfuehren(D.jsonLesen(f.basis), f.obj, D.jsonLesen(n.text));
          konflikte.push(...z.konflikte);
          jsonUebernehmen(name, f.pfad, n.text, n.sha);
          S.json[name].obj = z.wert;
        }
        geaendert();
        melden("Die Dateien wurden inzwischen woanders geändert. Deine Änderungen sind übertragen, bitte noch einmal speichern." + (konflikte.length ? " " + konflikte.join(" ") : ""), true);
      } catch (e2) {
        melden(e2.message, true);
      }
    } else melden(e.message, true);
    zeigen();
  }
}

// ---------- Einstellungen

function ansichtEinstellungen() {
  titel("Einstellungen", "");
  return `
  <div class="karte">
    <h3>GitHub-Zugang</h3>
    <p class="klein">Der Editor liest und speichert Gespräche, Personen und Items direkt im Repo. Dafür braucht er einen persönlichen Schlüssel (Fine-grained token) mit dem Recht <b>Contents: Read and write</b> für das Repo. Der gleiche Schlüssel wie im Sprite-Manager geht auch.</p>
    <p class="klein"><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Neuen Schlüssel auf GitHub erstellen</a></p>
    <label class="lbl" for="e-token">Schlüssel</label>
    <input id="e-token" type="password" value="${esc(S.cfg.token)}" autocomplete="off" placeholder="github_pat_…">
    <div class="hilfe">Bleibt nur auf diesem Gerät gespeichert.</div>
    <label class="lbl" for="e-repo">Repo</label>
    <input id="e-repo" value="${esc(S.cfg.repo)}" autocapitalize="off">
    <label class="lbl" for="e-branch">Branch</label>
    <input id="e-branch" value="${esc(S.cfg.branch)}" autocapitalize="off">
    <label class="lbl" for="e-path">Gesprächsdatei</label>
    <input id="e-path" value="${esc(S.cfg.path)}" autocapitalize="off">
    <div class="zeile" style="margin-top:14px">
      <button class="knopf haupt wachs" data-a="einstsichern">Sichern und laden</button>
    </div>
  </div>
  ${S.doc ? `<div class="karte"><h3>Datei</h3><p class="klein mut">${esc(S.cfg.repo)} · ${esc(S.cfg.branch)} · Stand ${esc(S.sha.slice(0, 7))}</p>
    <button class="knopf" data-a="neuladen">Von GitHub neu laden</button></div>` : ""}
  <div class="karte"><h3>So ist die Datei aufgebaut</h3>
    <p class="klein">Jede Person hat Beginn-Regeln und Abschnitte. Ein Abschnitt ist, was die Person sagt, mit den Antworten, die Lord Een geben kann. Jede Antwort führt zu einem anderen Abschnitt oder beendet das Gespräch. Zusätze unter einer Antwort lassen das Spiel etwas merken, etwas auslösen oder die Antwort nur unter Bedingungen zeigen.</p>
    <ul class="klein">${M.ZUSAETZE.filter((z) => !M.ROHSTOFFE.includes(z.k) || z.k === "gold").map((z) => `<li><b>${esc(z.k === "gold" ? "gold, erz, korn, knochen, kraeuter, seelensteine" : z.k)}</b>: ${esc(z.hilfe)}</li>`).join("")}</ul>
  </div>`;
}

// ------------------------------------------------------------------ Nach dem Zeichnen

function nachZeigen(r) {
  if (r.ansicht === "p") {
    const g = gespraech(r.a);
    if (g) {
      const a1 = $("#ava-person"), a2 = $("#ava-probe");
      if (a1) portraet(g.key, a1);
      if (a2) portraet(g.key, a2);
    }
  }
  // Bilder (Porträts, Item-Symbole) laden, sobald sie zu sehen sind
  document.querySelectorAll("[data-bild]").forEach((el) => {
    if (!el.dataset.bild) return;
    if (sichtbar) sichtbar.observe(el);
    else bildLaden(el.dataset.bild, el);
  });
  // Suchfelder: bei jeder Eingabe neu zeichnen, Cursor behalten
  const suchen = { "suche-personen": (v) => (personSuche = v), "suche-merkmale": (v) => (merkSuche = v.toLowerCase()), "suche-npcs": (v) => (npcSuche = v), "suche-items": (v) => (itemSuche = v) };
  for (const [id, setze] of Object.entries(suchen)) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.addEventListener("input", () => {
      setze(el.value);
      const pos = el.selectionStart;
      zeigen();
      const n = document.getElementById(id);
      n.focus();
      n.setSelectionRange(pos, pos);
    });
  }
}

// ------------------------------------------------------------------ Eingaben

function neuerName(g, vorschlag = "") {
  const n = (prompt("Name des neuen Abschnitts (nur Buchstaben, Ziffern, _):", vorschlag) || "").trim().replace(/\s+/g, "_");
  if (!n) return null;
  if (knoten(g, n)) {
    melden(`»${n}« gibt es schon.`, true);
    return null;
  }
  return n;
}

document.addEventListener("change", (ev) => {
  const el = ev.target.closest("[data-c]");
  if (!el) return;
  const r = route();
  const c = el.dataset.c;
  const i = +el.dataset.i, j = +el.dataset.j;
  const g = gespraech(el.dataset.g || r.a);
  const k = r.ansicht === "k" ? knoten(g, r.b) : null;
  const v = el.value;
  if (c === "feld") {
    // Eigenschaft einer Person oder eines Items
    const rec = aktuellerDatensatz(r);
    if (!rec) return;
    const pfad = JSON.parse(el.dataset.p);
    let wert;
    try {
      wert = deuten(v, el.dataset.t);
    } catch (e) {
      melden(e.message, true);
      return zeigen();
    }
    if (el.dataset.leer !== undefined && v === el.dataset.leer) wert = undefined; // leer = Feld weglassen
    if (JSON.stringify(holen(rec, pfad)) === JSON.stringify(wert)) return;
    aendern(() => setzen(rec, pfad, wert));
    return zeigen();
  }
  if (c === "start") {
    const d = itemsDaten();
    const id = r.a;
    aendern(() => {
      if (el.dataset.v === "anzahl") {
        const n = parseInt(v, 10);
        if (!d.start) d.start = {};
        if (n > 0) d.start[id] = n;
        else delete d.start[id];
      } else {
        const key = el.dataset.v === "angelegt" ? "start_angelegt" : "start_legendaer";
        const l = d[key] || (d[key] = []);
        const i2 = l.indexOf(id);
        if (v === "1" && i2 < 0) l.push(id);
        if (v !== "1" && i2 >= 0) l.splice(i2, 1);
      }
    });
    return zeigen();
  }
  if (c === "gname") aendern(() => (g.rest = v.trim() ? " · " + v.trim() : ""));
  else if (c === "bedneg") aendern(() => (g.begin[i].conds[j].neg = v === "1"));
  else if (c === "bedflag") aendern(() => (g.begin[i].conds[j].flag = v.trim()));
  else if (c === "beginziel") {
    if (v === "__neu") {
      const n = neuerName(g);
      if (n) aendern(() => { g.nodes.push(M.neuerKnoten(n)); g.begin[i].target = n; });
    } else aendern(() => (g.begin[i].target = v));
  } else if (c === "text") aendern(() => (k.texts[i] = v));
  else if (c === "atext") aendern(() => (k.answers[i].text = v.replace(/\s*\n\s*/g, " ")));
  else if (c === "aziel") {
    if (v === "__neu") {
      const n = neuerName(g, k.id + "_" + (i + 1));
      if (n) {
        aendern(() => {
          g.nodes.splice(g.nodes.indexOf(k) + 1, 0, M.neuerKnoten(n));
          k.answers[i].target = n;
        });
        zeigen();
        if (confirm(`Abschnitt »${n}« ist angelegt. Gleich bearbeiten?`)) location.hash = `#k/${enc(g.key)}/${enc(n)}`;
        return;
      }
    } else aendern(() => (k.answers[i].target = v));
  } else if (c === "zkey") aendern(() => (k.answers[i].extras[j].k = v));
  else if (c === "zwert") aendern(() => (k.answers[i].extras[j].v = v.trim()));
  else if (c === "notizen") aendern(() => (k.notes = v.split("\n").map((z) => z.trim()).filter(Boolean).map((z) => "> " + z)));
  zeigen();
});

document.addEventListener("click", (ev) => {
  const el = ev.target.closest("[data-a]");
  if (!el) return;
  const a = el.dataset.a;
  const r = route();
  const i = +el.dataset.i, j = +el.dataset.j;
  const v = el.dataset.v;
  const g = gespraech(el.dataset.g || r.a);
  const k = r.ansicht === "k" ? knoten(g, r.b) : null;
  const tun = {
    go: () => (location.hash = v),
    springe: () => {
      ev.preventDefault();
      if (!v) return;
      const z = document.getElementById("kn-" + v);
      if (z) z.scrollIntoView({ behavior: "smooth", block: "center" });
    },
    personfilter: () => ((personFilter = v), zeigen()),
    npcfilter: () => ((npcFilter = v), zeigen()),
    itemfilter: () => ((itemFilter = v), zeigen()),
    // Eigenschaften von Personen und Items
    feldweg: () => {
      const rec = aktuellerDatensatz(r);
      const pfad = JSON.parse(el.dataset.p);
      if (rec && confirm(`»${pfad.join(".")}« entfernen?`)) aendern(() => setzen(rec, pfad, undefined));
    },
    feldplus: () => {
      const rec = aktuellerDatensatz(r);
      if (!rec) return;
      const pfad = JSON.parse(el.dataset.p);
      const dl = el.dataset.dl ? [...document.querySelectorAll("#" + el.dataset.dl + " option")].map((o) => o.value) : [];
      const k = (prompt("Name der Eigenschaft:" + (dl.length ? "\n\nBekannt: " + dl.slice(0, 14).join(", ") : "")) || "").trim();
      if (!k) return;
      if (holen(rec, pfad.concat(k)) !== undefined) return melden(`»${k}« gibt es schon.`, true);
      const w = prompt(`Wert für »${k}« (Zahl, ja/nein oder Text):`, "");
      if (w === null) return;
      aendern(() => setzen(rec, pfad.concat(k), deuten(w, "")));
    },
    npckopie: () => {
      const p = aktuellerDatensatz(r);
      const id = (prompt("Schlüssel der neuen Person (nur Kleinbuchstaben, Ziffern, _):", p.id + "_2") || "").trim();
      if (!id) return;
      if (npcVon(id)) return melden(`»${id}« gibt es schon.`, true);
      aendern(() => {
        const neu = structuredClone(p);
        neu.id = id;
        neu.name = (p.name || "") + " (Kopie)";
        delete neu.gespraech;
        const l = proto().personen;
        l.splice(l.indexOf(p) + 1, 0, neu);
      });
      location.hash = "#n/" + enc(id);
    },
    npcweg: () => {
      const p = aktuellerDatensatz(r);
      const g = gespraechZuNpc(p);
      if (!confirm(`${p.name || p.id} löschen?` + (g ? ` Das Gespräch »${g.key}« bleibt in der Gesprächsdatei.` : ""))) return;
      aendern(() => {
        const l = p._ereignis ? proto().ereignisse.find((e) => e.id === p._ereignis).personen : proto().personen;
        l.splice(l.indexOf(p), 1);
      });
      location.hash = "#npcs";
    },
    npcgespraech: () => {
      const p = aktuellerDatensatz(r);
      if (gespraech(p.id)) return (location.hash = "#p/" + enc(p.id));
      aendern(() => {
        const neu = M.neuesGespraech(p.id, (p.name || p.id) + (p.titel ? ` (${p.titel})` : ""));
        const idx = S.doc.blocks.findIndex((b) => b.t === "raw" && b.lines.some((z) => /^# .*automatisch/i.test(z)));
        if (idx >= 0) S.doc.blocks.splice(idx, 0, neu);
        else S.doc.blocks.push(neu);
      });
      location.hash = "#p/" + enc(p.id);
    },
    itemkopie: () => {
      const it = aktuellerDatensatz(r);
      const id = (prompt("Schlüssel des neuen Items (nur Kleinbuchstaben, Ziffern, _):", it.id + "_2") || "").trim();
      if (!id) return;
      if (itemVon(id)) return melden(`»${id}« gibt es schon.`, true);
      aendern(() => {
        const neu = structuredClone(it);
        neu.id = id;
        neu.name = (it.name || "") + " (Kopie)";
        const l = itemsDaten().items;
        l.splice(l.indexOf(it) + 1, 0, neu);
      });
      melden("Kopie angelegt. Ein eigenes Bild bekommt sie über den Sprite-Manager (items/" + id + ".png).");
      location.hash = "#i/" + enc(id);
    },
    itemweg: () => {
      const it = aktuellerDatensatz(r);
      if (!confirm(`${it.name || it.id} löschen? Auch aus dem Startbestand.`)) return;
      aendern(() => {
        const d = itemsDaten();
        d.items.splice(d.items.indexOf(it), 1);
        if (d.start) delete d.start[it.id];
        for (const k of ["start_angelegt", "start_legendaer"]) if (d[k]) d[k] = d[k].filter((x) => x !== it.id);
      });
      location.hash = "#items";
    },
    merkfilter: () => ((merkFilter = v), zeigen()),
    pruefstufe: () => ((pruefStufe = v), zeigen()),
    zoom: () => {
      S.graphZoom = Math.min(2.5, Math.max(0.35, S.graphZoom * +v));
      zeigen();
    },
    // Beginn
    bedplus: () => aendern(() => g.begin[i].conds.push({ neg: false, flag: "" })),
    bedweg: () => aendern(() => g.begin[i].conds.splice(j, 1)),
    beginplus: () => aendern(() => g.begin.splice(Math.max(0, g.begin.findIndex((e) => !e.conds.length)) , 0, { conds: [{ neg: false, flag: "" }], target: g.begin[0] ? g.begin[0].target : (g.nodes[0] || {}).id || "" })),
    beginauf: () => aendern(() => g.begin.splice(i - 1, 0, g.begin.splice(i, 1)[0])),
    beginweg: () => aendern(() => g.begin.splice(i, 1)),
    // Abschnitt
    fassungplus: () => aendern(() => k.texts.push("")),
    fassungweg: () => confirm("Diese Fassung löschen?") && aendern(() => k.texts.splice(i, 1)),
    antplus: () => aendern(() => k.answers.push({ text: "", target: "", extras: [] })),
    antweg: () => confirm(`Antwort »${k.answers[i].text}« löschen?`) && aendern(() => k.answers.splice(i, 1)),
    antauf: () => aendern(() => k.answers.splice(i - 1, 0, k.answers.splice(i, 1)[0])),
    zusplus: () => aendern(() => k.answers[i].extras.push({ k: "merkt sich", v: "" })),
    zusweg: () => aendern(() => k.answers[i].extras.splice(j, 1)),
    knotenplus: () => {
      const n = neuerName(g);
      if (!n) return;
      aendern(() => g.nodes.push(M.neuerKnoten(n)));
      location.hash = `#k/${enc(g.key)}/${enc(n)}`;
    },
    umbenennen: () => {
      const n = (prompt("Neuer Name für den Abschnitt:", k.id) || "").trim().replace(/\s+/g, "_");
      if (!n || n === k.id) return;
      if (knoten(g, n)) return melden(`»${n}« gibt es schon.`, true);
      aendern(() => M.knotenUmbenennen(g, k.id, n));
      location.replace(`#k/${enc(g.key)}/${enc(n)}`);
    },
    knotenweg: () => {
      const ein = M.eingaenge(g, k.id).length;
      if (!confirm(`Abschnitt »${k.id}« löschen?` + (ein ? ` ${ein} Verweise darauf werden dann als Fehler gemeldet.` : ""))) return;
      aendern(() => g.nodes.splice(g.nodes.indexOf(k), 1));
      location.hash = `#p/${enc(g.key)}`;
    },
    probehier: () => {
      probeStart(g, k.id);
      location.hash = `#p/${enc(g.key)}/probe`;
    },
    // Probespielen
    probewahl: () => (probeWahl(g, i), zeigen()),
    probeneu: () => (probeStart(g), zeigen()),
    probemerk: () => {
      const m = S.probe.merk;
      m.has(v) ? m.delete(v) : m.add(v);
      zeigen();
    },
    probemerkneu: () => {
      const f = (prompt("Merkmal, das das Spiel sich gemerkt haben soll:") || "").trim();
      if (f) S.probe.merk.add(f), zeigen();
    },
    // Merkmale
    merkumbenennen: () => {
      const n = (prompt(`Neuer Name für »${v}« (in allen Gesprächen):`, v) || "").trim();
      if (!n || n === v) return;
      let z = 0;
      aendern(() => (z = M.merkmalUmbenennen(S.doc, v, n)));
      melden(`${z} Stellen umbenannt.`);
      location.replace(`#m/${enc(n)}`);
    },
    // Gespräche
    neuesgespraech: () => {
      const auto = M.automatische(S.doc).filter((p) => !gespraech(p.key));
      const tipp = auto.length ? "\n\nOhne eigenes Gespräch sind z. B.: " + auto.slice(0, 8).map((p) => p.key).join(", ") : "";
      const key = (prompt("Schlüssel der Person (wie im Spiel, z. B. tilo):" + tipp) || "").trim();
      if (!key) return;
      if (gespraech(key)) return (location.hash = "#p/" + enc(key));
      const bekannt = auto.find((p) => p.key === key);
      const name = (prompt("Name (Rolle):", bekannt ? bekannt.name : "") || "").trim();
      aendern(() => {
        const neu = M.neuesGespraech(key, name);
        // vor die Liste der automatischen Gespräche setzen, sonst ans Ende
        const idx = S.doc.blocks.findIndex((b) => b.t === "raw" && b.lines.some((z) => /^# .*automatisch/i.test(z)));
        if (idx >= 0) S.doc.blocks.splice(idx, 0, neu);
        else S.doc.blocks.push(neu);
      });
      location.hash = "#p/" + enc(key);
    },
    // Speichern
    speichern: () => speichernJetzt(),
    verwerfen: () => {
      if (!confirm("Alle Änderungen verwerfen? Das kann man nicht rückgängig machen.")) return;
      uebernehmen(S.basis);
      try {
        localStorage.removeItem(SPEICHER + ".entwurf");
      } catch {}
      zeigen();
    },
    neuladen: async () => {
      if (aenderungen().length && !confirm("Neu laden? Deine Änderungen werden auf die neue Fassung übertragen.")) return;
      try {
        if (!S.lokal) await laden();
      } catch (e) {
        melden(e.message, true);
      }
    },
    einstsichern: async () => {
      const alt = cfgSchluessel();
      S.cfg.token = $("#e-token").value.trim();
      S.cfg.repo = $("#e-repo").value.trim() || STANDARD.repo;
      S.cfg.branch = $("#e-branch").value.trim() || STANDARD.branch;
      S.cfg.path = $("#e-path").value.trim() || STANDARD.path;
      sichereEinstellungen();
      if (alt !== cfgSchluessel()) bilder.clear();
      try {
        await laden();
        location.hash = "#personen";
        melden("Geladen.");
      } catch (e) {
        melden(e.message, true);
      }
    },
  }[a];
  if (!tun) return;
  if (el.tagName === "A" && a !== "springe") ev.preventDefault();
  const vorher = S.doc && S.rueck.length;
  tun();
  if (S.doc && S.rueck.length !== vorher && !["knotenplus", "umbenennen", "knotenweg", "merkumbenennen", "neuesgespraech", "npckopie", "npcweg", "npcgespraech", "itemkopie", "itemweg"].includes(a)) zeigen();
});

$("#zurueck").addEventListener("click", () => history.back());
$("#rueck").addEventListener("click", rueckgaengig);
$("#vor").addEventListener("click", wiederholen);
$("#einst").addEventListener("click", () => (location.hash = "#einstellungen"));
window.addEventListener("hashchange", zeigen);
window.addEventListener("beforeunload", (e) => {
  if (S.doc && !S.lokal) entwurfMerken(true);
});

// ------------------------------------------------------------------ Start

ladeEinstellungen();
laden().catch((e) => {
  melden(e.message, true);
  location.hash = "#einstellungen";
  zeigen();
});
if (route().ansicht === "einstellungen") zeigen();
