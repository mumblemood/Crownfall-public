// Crownfall Dialog-Editor: Oberfläche.
// Die Logik (Lesen, Schreiben, Prüfen) steht in model.js, GitHub in github.js.
import * as M from "./model.js";
import * as G from "./github.js";

// ------------------------------------------------------------------ Zustand

const SPEICHER = "crownfallDialogEditor";
const STANDARD = { repo: "mumblemood/Crownfall", branch: "main", path: "packs/beispiel_pack/data/gespraeche.md", token: "" };

const S = {
  cfg: { ...STANDARD },
  basis: "", // Text, wie er auf GitHub liegt
  sha: "",
  doc: null,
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

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const enc = encodeURIComponent;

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
      if (!aenderungen().length) localStorage.removeItem(SPEICHER + ".entwurf");
      else localStorage.setItem(SPEICHER + ".entwurf", JSON.stringify({ cfg: cfgSchluessel(), basis: S.basis, text: M.schreiben(S.doc), zeit: Date.now() }));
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
    // Testbetrieb: Datei direkt vom selben Server lesen, Speichern nur als Anzeige
    S.lokal = true;
    S.basis = await (await fetch(p.get("datei"))).text();
    if (p.get("spiel")) S.spiel = await (await fetch(p.get("spiel"))).json();
    S.sha = "lokal";
    uebernehmen(S.basis);
    return entwurfPruefen();
  }
  if (!S.cfg.token) {
    location.hash = "#einstellungen";
    return;
  }
  $("#haupt").innerHTML = `<p class="laden">Lade ${esc(S.cfg.path.split("/").pop())} aus ${esc(S.cfg.repo)} …</p>`;
  const datei = await G.laden(S.cfg, S.cfg.path);
  S.basis = datei.text;
  S.sha = datei.sha;
  try {
    S.spiel = JSON.parse((await G.laden(S.cfg, "tools/dialog_editor/spielwissen.json")).text);
  } catch {
    S.spiel = null;
  }
  uebernehmen(S.basis);
  entwurfPruefen();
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
    geaendert(false);
    const n = aenderungen().length;
    if (n) melden(`Dein Entwurf mit ${n} geänderten Gesprächen ist wieder da.` + (r.konflikte.length ? " " + r.konflikte.join(" ") : ""));
  }
  zeigen();
}

// ------------------------------------------------------------------ Ändern

function schnappschuss() {
  return structuredClone(S.doc);
}

/** Vor jeder Änderung aufrufen: merkt den alten Stand fürs Rückgängigmachen. */
function aendern(fn) {
  S.rueck.push(schnappschuss());
  if (S.rueck.length > 40) S.rueck.shift();
  S.vor = [];
  fn();
  geaendert();
}

function geaendert(merken = true) {
  S.meld = M.pruefen(S.doc, S.spiel);
  S.register = M.merkmalRegister(S.doc, S.spiel);
  if (merken) entwurfMerken();
  const f = S.meld.filter((m) => m.stufe === "fehler").length;
  const w = S.meld.filter((m) => m.stufe === "warnung").length;
  const ni = $("#n-pruef");
  ni.textContent = f || w || "";
  ni.className = f ? "" : "gold";
  $("#n-aend").textContent = aenderungen().length || "";
  $("#n-aend").className = "gold";
  $("#rueck").disabled = !S.rueck.length;
  $("#vor").disabled = !S.vor.length;
}

function rueckgaengig() {
  if (!S.rueck.length) return;
  S.vor.push(schnappschuss());
  S.doc = S.rueck.pop();
  geaendert();
  zeigen();
}
function wiederholen() {
  if (!S.vor.length) return;
  S.rueck.push(schnappschuss());
  S.doc = S.vor.pop();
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

// ------------------------------------------------------------------ Porträts

const bilder = new Map();
function portraet(key, el) {
  if (S.lokal || !S.cfg.token) return;
  const ordner = S.cfg.path.replace(/data\/[^/]+$/, "portraets/");
  if (!bilder.has(key))
    bilder.set(
      key,
      G.blob(S.cfg, ordner + key + ".png").then((b) => (b ? URL.createObjectURL(b) : null)).catch(() => null)
    );
  bilder.get(key).then((url) => {
    if (url && el.isConnected) {
      el.style.backgroundImage = `url(${url})`;
      el.textContent = "";
    }
  });
}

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
  const nav = { personen: "personen", p: "personen", k: "personen", merkmale: "merkmale", m: "merkmale", pruefung: "pruefung", speichern: "speichern" }[r.ansicht];
  document.querySelectorAll("#unten a").forEach((a) => a.classList.toggle("an", a.dataset.nav === nav));
  $("#zurueck").hidden = !["p", "k", "m"].includes(r.ansicht);
  const html = {
    personen: ansichtPersonen,
    p: ansichtPerson,
    k: ansichtKnoten,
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
  titel("Dialog-Editor", `${M.gespraeche(S.doc).length} Personen · ${S.cfg.branch}`);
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
        <span class="ava">${esc(kurzName(g)[0] || "?")}</span>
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
  titel("Merkmale", `${S.register.size} in den Gesprächen`);
  const q = merkSuche.toLowerCase();
  const alle = [...S.register.values()].sort((a, b) => a.name.localeCompare(b.name));
  const liste = alle.filter((e) => {
    if (q && !e.name.includes(q)) return false;
    if (merkFilter === "offen") return (e.prueft.length && !e.setzt.length && !e.spielSetzt) || (e.setzt.length && !e.prueft.length && !e.spielPrueft);
    if (merkFilter === "mehrere") return new Set([...e.setzt, ...e.prueft, ...e.vergisst].map((r) => r.g)).size > 1;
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
      const personen = new Set([...e.setzt, ...e.prueft, ...e.vergisst].map((r) => r.g));
      return `<a class="eintrag" href="#m/${enc(e.name)}">
        <span class="wachs"><b>${esc(e.name)}</b><small>${[...personen].slice(0, 4).map(esc).join(", ")}${personen.size > 4 ? " …" : ""}</small></span>
        ${e.setzt.length ? `<span class="marke m-w">setzt ${e.setzt.length}</span>` : e.spielSetzt ? `<span class="marke m-l">Spiel</span>` : `<span class="marke m-f">nie gesetzt</span>`}
        ${e.prueft.length ? `<span class="marke m-g">prüft ${e.prueft.length}</span>` : e.spielPrueft ? `<span class="marke m-l">Spiel</span>` : `<span class="marke m-h">unbenutzt</span>`}
      </a>`;
    }).join("") || `<p class="mut">Nichts gefunden.</p>`}
  </div>`;
}

function refLink(r) {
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

// ---------- Speichern

function ansichtSpeichern() {
  const ae = aenderungen();
  titel("Speichern", ae.length ? `${ae.length} Gespräche geändert` : "Keine Änderungen");
  const fehler = S.meld.filter((m) => m.stufe === "fehler");
  if (!ae.length) return `<p class="mut" style="margin-top:20vh;text-align:center">Keine Änderungen. Alles ist auf GitHub.</p>
    <p style="text-align:center"><button class="knopf" data-a="neuladen">Von GitHub neu laden</button></p>`;
  const neu = M.schreiben(S.doc);
  const u = M.unterschied(S.basis, neu);
  // Unterschied mit 2 Zeilen Umgebung anzeigen
  const zeilen = [];
  const ops = u.ops;
  const zeig = new Array(ops.length).fill(false);
  ops.forEach((o, i) => {
    if (o[0] !== "=") for (let j = Math.max(0, i - 2); j <= Math.min(ops.length - 1, i + 2); j++) zeig[j] = true;
  });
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
  const vorschlag = "Dialoge: " + ae.slice(0, 5).map((a) => { const g = gespraech(a.key); return g ? kurzName(g) : a.key; }).join(", ") + (ae.length > 5 ? " …" : "");
  return `
  <div class="karte">
    <h3>Geändert</h3>
    <div class="chips">${ae.map((a) => `<a class="chip ${a.art === "gelöscht" ? "drohung" : "ziel"}" href="${a.art === "gelöscht" ? "#speichern" : "#p/" + enc(a.key)}">${esc(a.key)} · ${a.art}</a>`).join("")}</div>
  </div>
  ${fehler.length ? `<div class="karte fehl"><b>${fehler.length} Fehler</b> verhindern das Speichern. <a href="#pruefung">Zur Prüfung</a></div>` : ""}
  <label class="lbl" for="commit-text">Beschreibung der Änderung</label>
  <input id="commit-text" value="${esc(vorschlag)}">
  <div class="zeile" style="margin-top:10px">
    <button class="knopf haupt wachs" data-a="speichern" ${fehler.length ? "disabled" : ""}>Nach GitHub speichern (${esc(S.cfg.branch)})</button>
  </div>
  <div class="zeile" style="margin-top:8px">
    <button class="knopf rot" data-a="verwerfen">Alle Änderungen verwerfen</button>
  </div>
  <h3 style="margin-top:20px">Was sich in der Datei ändert</h3>
  <div class="diff">${zeilen.join("")}</div>`;
}

async function speichernJetzt() {
  const nachricht = ($("#commit-text").value || "Dialoge bearbeitet").trim();
  const text = M.schreiben(S.doc);
  if (S.lokal) {
    S.basis = text;
    uebernehmen(text, S.doc);
    S.basisGespraeche = new Map(M.gespraeche(M.lesen(S.basis)).map((g) => [g.key, M.schreiben({ blocks: [g] })]));
    geaendert();
    melden("Testbetrieb: nicht wirklich gespeichert.");
    return zeigen();
  }
  const knopf = $('[data-a="speichern"]');
  knopf.disabled = true;
  knopf.textContent = "Speichere …";
  try {
    const r = await G.speichern(S.cfg, S.cfg.path, text, S.sha, nachricht + "\n\n(mit dem Dialog-Editor)");
    S.sha = r.sha;
    S.basis = text;
    uebernehmen(text);
    try {
      localStorage.removeItem(SPEICHER + ".entwurf");
    } catch {}
    melden("Gespeichert. Das nächste Spiel-Update übernimmt die Änderungen.");
    location.hash = "#personen";
    zeigen();
  } catch (e) {
    if (e.status === 409 || e.status === 422) {
      // Jemand anderes hat gespeichert: Änderungen auf die neue Fassung übertragen
      try {
        const neu = await G.laden(S.cfg, S.cfg.path);
        const r = M.uebertragen(S.basis, S.doc, neu.text);
        S.basis = neu.text;
        S.sha = neu.sha;
        S.basisGespraeche = new Map(M.gespraeche(M.lesen(S.basis)).map((g) => [g.key, M.schreiben({ blocks: [g] })]));
        S.doc = r.doc;
        geaendert();
        melden("Die Datei wurde inzwischen woanders geändert. Deine Änderungen sind übertragen, bitte noch einmal speichern." + (r.konflikte.length ? " " + r.konflikte.join(" ") : ""), true);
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
    <p class="klein">Der Editor liest und speichert die Gesprächsdatei direkt im Repo. Dafür braucht er einen persönlichen Schlüssel (Fine-grained token) mit dem Recht <b>Contents: Read and write</b> für das Repo. Der gleiche Schlüssel wie im Sprite-Manager geht auch.</p>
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
  const sp = $("#suche-personen");
  if (sp)
    sp.addEventListener("input", () => {
      personSuche = sp.value;
      const pos = sp.selectionStart;
      zeigen();
      const n = $("#suche-personen");
      n.focus();
      n.setSelectionRange(pos, pos);
    });
  const sm = $("#suche-merkmale");
  if (sm)
    sm.addEventListener("input", () => {
      merkSuche = sm.value.toLowerCase();
      const pos = sm.selectionStart;
      zeigen();
      const n = $("#suche-merkmale");
      n.focus();
      n.setSelectionRange(pos, pos);
    });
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
  if (S.doc && S.rueck.length !== vorher && !["knotenplus", "umbenennen", "knotenweg", "merkumbenennen", "neuesgespraech"].includes(a)) zeigen();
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
