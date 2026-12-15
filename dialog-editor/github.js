// Zugriff auf GitHub (Contents-API) mit dem persönlichen Schlüssel.
// Der Schlüssel bleibt im Browser (localStorage) und geht nur an api.github.com.

const API = "https://api.github.com";

function kopf(token, extra = {}) {
  return { Authorization: "Bearer " + token, "X-GitHub-Api-Version": "2022-11-28", ...extra };
}

function pfadUrl(cfg, pfad) {
  return `${API}/repos/${cfg.repo}/contents/${pfad.split("/").map(encodeURIComponent).join("/")}`;
}

export class GitFehler extends Error {
  constructor(status, text) {
    super(text);
    this.status = status;
  }
}

async function pruefeAntwort(r) {
  if (r.ok) return r;
  let t = "";
  try {
    t = (await r.json()).message || "";
  } catch {}
  const deutsch = {
    401: "Der Schlüssel ist ungültig oder abgelaufen.",
    403: "Der Schlüssel darf das nicht (Rechte: Contents lesen und schreiben).",
    404: "Nicht gefunden. Stimmen Repo, Branch und Pfad, und darf der Schlüssel dieses Repo sehen?",
    409: "Jemand anderes hat die Datei inzwischen geändert.",
    422: "GitHub hat die Änderung abgelehnt.",
  };
  throw new GitFehler(r.status, (deutsch[r.status] || "GitHub-Fehler " + r.status) + (t ? " (" + t + ")" : ""));
}

const dekodieren = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, "")), (c) => c.charCodeAt(0)));

function kodieren(text) {
  const bytes = new TextEncoder().encode(text);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Textdatei laden: {text, sha} */
export async function laden(cfg, pfad) {
  const r = await pruefeAntwort(
    await fetch(pfadUrl(cfg, pfad) + "?ref=" + encodeURIComponent(cfg.branch) + "&t=" + Date.now(), { headers: kopf(cfg.token), cache: "no-store" })
  );
  const j = await r.json();
  if (j.content) return { text: dekodieren(j.content), sha: j.sha };
  // große Dateien (über 1 MB) kommen ohne Inhalt: als Blob nachladen
  const b = await pruefeAntwort(await fetch(`${API}/repos/${cfg.repo}/git/blobs/${j.sha}`, { headers: kopf(cfg.token) }));
  return { text: dekodieren((await b.json()).content), sha: j.sha };
}

/** Bild oder andere Datei als Blob (für Porträts). null, wenn es sie nicht gibt. */
export async function blob(cfg, pfad) {
  const r = await fetch(pfadUrl(cfg, pfad) + "?ref=" + encodeURIComponent(cfg.branch), {
    headers: kopf(cfg.token, { Accept: "application/vnd.github.raw" }),
  });
  if (!r.ok) return null;
  return await r.blob();
}

/** Datei speichern (ein Commit). Gibt die neue sha zurück. */
export async function speichern(cfg, pfad, text, sha, nachricht) {
  const r = await pruefeAntwort(
    await fetch(pfadUrl(cfg, pfad), {
      method: "PUT",
      headers: kopf(cfg.token, { "Content-Type": "application/json" }),
      body: JSON.stringify({ message: nachricht, content: kodieren(text), sha, branch: cfg.branch }),
    })
  );
  const j = await r.json();
  return { sha: j.content.sha, commit: j.commit && j.commit.html_url };
}

/**
 * Mehrere Dateien in einem Commit speichern (Git-Daten-API).
 * dateien: [{pfad, text}]. erwartet: {pfad: sha} der Fassungen, auf denen die
 * Änderungen beruhen. Hat sich eine davon auf GitHub geändert, gibt es einen
 * GitFehler mit status 409. Ergebnis: {shas: {pfad: neue sha}, commit: url}
 */
export async function commit(cfg, dateien, erwartet, nachricht) {
  const h = kopf(cfg.token, { "Content-Type": "application/json" });
  const api = `${API}/repos/${cfg.repo}/git`;
  const ref = await (await pruefeAntwort(await fetch(`${api}/ref/heads/${encodeURIComponent(cfg.branch)}`, { headers: kopf(cfg.token), cache: "no-store" }))).json();
  const kopfCommit = await (await pruefeAntwort(await fetch(`${api}/commits/${ref.object.sha}`, { headers: kopf(cfg.token) }))).json();
  // stimmen die Dateien auf GitHub noch mit unserer Grundlage überein?
  for (const d of dateien) {
    const r = await fetch(pfadUrl(cfg, d.pfad) + "?ref=" + ref.object.sha, { headers: kopf(cfg.token, { Accept: "application/vnd.github.object" }), cache: "no-store" });
    if (r.status === 404 && !erwartet[d.pfad]) continue;
    const j = await (await pruefeAntwort(r)).json();
    if (j.sha !== erwartet[d.pfad]) throw new GitFehler(409, "Jemand anderes hat " + d.pfad.split("/").pop() + " inzwischen geändert.");
  }
  const baum = [];
  for (const d of dateien) {
    const b = await (await pruefeAntwort(await fetch(`${api}/blobs`, { method: "POST", headers: h, body: JSON.stringify({ content: kodieren(d.text), encoding: "base64" }) }))).json();
    baum.push({ path: d.pfad, mode: "100644", type: "blob", sha: b.sha });
  }
  const tree = await (await pruefeAntwort(await fetch(`${api}/trees`, { method: "POST", headers: h, body: JSON.stringify({ base_tree: kopfCommit.tree.sha, tree: baum }) }))).json();
  const c = await (await pruefeAntwort(await fetch(`${api}/commits`, { method: "POST", headers: h, body: JSON.stringify({ message: nachricht, tree: tree.sha, parents: [ref.object.sha] }) }))).json();
  // ohne force: ist der Branch inzwischen weiter, lehnt GitHub ab (422)
  await pruefeAntwort(await fetch(`${api}/refs/heads/${encodeURIComponent(cfg.branch)}`, { method: "PATCH", headers: h, body: JSON.stringify({ sha: c.sha, force: false }) }));
  const shas = {};
  for (const e of baum) shas[e.path] = e.sha;
  return { shas, commit: c.html_url };
}
